/**
 * 学習記録の送信を まとめる（2026-12-29。無料枠の CPU を へらす）。
 *
 * 前は「書きこみが3秒止まったら送る」で、1問ごとに 通信していた。いまは **最初の 未送信の書きこみから 約30秒**で
 * まとめて1回送る（あとの書きこみで 待ちは のびない）。正本は 端末の localStorage なので、送れなかった分は 次の機会に届く。
 * 画面を隠すとき（visibilitychange・pagehide）は、予定がある分を keepalive つきで すぐ送る。
 * すぐ 最新の記録が要る読み（fetchSanmonStatus など）は、先に flushPendingSync() を待つ。
 */

/** 最初の書きこみから送るまで（±20% ばらつかせる。学級で いっせいに 送らないため） */
export const BATCH_MS = 30_000;
/** 起動時・名乗りが決まったときの 送りなおし */
export const SOON_MS = 3000;
const JITTER = 0.2;
/** 返事の来ない送信を 待つのは ここまで（次の送信を いつまでも 止めない） */
const STUCK_MS = 60_000;
/** keepalive を付ける 本文の上限。ブラウザの上限（64KiB）は、送っている途中の分を 合わせた数 */
const KEEPALIVE_MAX_BYTES = 60_000;

export interface SendOptions {
  /** 画面を閉じても 送りきる（本文が大きいときは 付けない） */
  keepalive?: boolean;
}

export interface Batcher {
  /** 予約する。waitMs を省くと まとめ送り（約30秒）。早い予定があれば そのまま（待ちを のばさない） */
  request(waitMs?: number): void;
  /** いまから waitMs に 予約しなおす（debounceMs・wait を 明示したとき） */
  restart(waitMs: number): void;
  /** 予定があれば いま送る。送っている途中なら 終わってから（keepalive のときは 途中でも すぐ） */
  flush(opts?: SendOptions): void;
  /** 送っている途中・順番待ちが あれば、終わると 解ける Promise。無ければ null */
  settled(): Promise<void> | null;
}

const batchers = new Set<Batcher>();
let listening = false;
let keepaliveBytes = 0;

function batchWaitMs(): number {
  return Math.round(BATCH_MS * (1 - JITTER + Math.random() * JITTER * 2));
}

/** 画面を隠すときに 全部送る。登録は1回だけ（document の無い環境では 何もしない） */
function listen(): void {
  if (listening) return;
  const g = globalThis as {
    document?: { visibilityState?: string; addEventListener?: (t: string, f: () => void) => void };
    window?: { addEventListener?: (t: string, f: () => void) => void };
  };
  const doc = g.document;
  const win = g.window;
  if (!doc?.addEventListener && !win?.addEventListener) return;
  listening = true;
  const flushAll = () => { for (const b of batchers) b.flush({ keepalive: true }); };
  doc?.addEventListener?.('visibilitychange', () => { if (doc.visibilityState === 'hidden') flushAll(); });
  win?.addEventListener?.('pagehide', flushAll);
}

/** run は 呼んだ瞬間に（await の前に）送る中身を 決めること */
export function createBatcher(run: (opts: SendOptions) => Promise<unknown>): Batcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dueAt = 0;
  /** 送る時刻は来たが、前の送信が 終わるのを 待っている */
  let waiting = false;
  const inflight = new Set<Promise<void>>();
  const idle: Array<() => void> = [];

  const disarm = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const start = (opts: SendOptions = {}) => {
    let p: Promise<unknown>;
    try { p = run(opts); } catch (e) { p = Promise.reject(e); }
    const done = new Promise<void>((resolve) => {
      const guard = setTimeout(resolve, STUCK_MS);
      const end = () => { clearTimeout(guard); resolve(); };
      p.then(end, end);
    });
    inflight.add(done);
    void done.then(() => {
      inflight.delete(done);
      if (inflight.size > 0) return;
      if (waiting) { waiting = false; start(); return; }
      for (const resolve of idle.splice(0)) resolve();
    });
  };

  const arm = (waitMs: number) => {
    disarm();
    dueAt = Date.now() + waitMs;
    timer = setTimeout(() => {
      timer = undefined;
      if (inflight.size > 0) waiting = true;
      else start();
    }, waitMs);
  };

  const batcher: Batcher = {
    request: (waitMs) => {
      if (waiting) return;
      if (timer !== undefined && (waitMs === undefined || dueAt <= Date.now() + waitMs)) return;
      arm(waitMs ?? batchWaitMs());
    },
    restart: (waitMs) => {
      waiting = false;
      arm(waitMs);
    },
    flush: (opts = {}) => {
      if (timer === undefined && !waiting) return;
      disarm();
      if (inflight.size > 0 && !opts.keepalive) { waiting = true; return; }
      waiting = false;
      start(opts);
    },
    settled: () => (inflight.size === 0 && !waiting ? null : new Promise<void>((resolve) => { idle.push(resolve); })),
  };

  batchers.add(batcher);
  listen();
  return batcher;
}

/**
 * まだ送っていない記録を いま送り、終わるまで（長くても maxWaitMs）待つ。
 * 予定も 送信中も 無ければ 通信0件で すぐ返る。投げない。返すのは「送るもの（送信中を ふくむ）が あったか」。
 */
export async function flushPendingSync(maxWaitMs = 2500): Promise<boolean> {
  const waits: Promise<void>[] = [];
  for (const b of batchers) {
    try {
      b.flush();
      const p = b.settled();
      if (p) waits.push(p);
    } catch { /* 送れなくても 読む側は 止めない */ }
  }
  if (waits.length === 0) return false;
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, maxWaitMs);
    void Promise.all(waits).then(() => { clearTimeout(t); resolve(); });
  });
  return true;
}

/** 送信用の fetch。keepalive は 本文（送っている途中の分も 合わせる）が 上限以下のときだけ 付ける */
export async function syncFetch(
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
  opts: SendOptions = {},
): Promise<Response> {
  const size = opts.keepalive ? new TextEncoder().encode(init.body).length : 0;
  const keep = !!opts.keepalive && keepaliveBytes + size <= KEEPALIVE_MAX_BYTES;
  if (keep) keepaliveBytes += size;
  try {
    return await fetch(url, keep ? { ...init, keepalive: true } : init);
  } finally {
    if (keep) keepaliveBytes -= size;
  }
}

/** テスト用：登録した送信を 忘れる */
export function _resetBatchForTest(): void { batchers.clear(); keepaliveBytes = 0; }
