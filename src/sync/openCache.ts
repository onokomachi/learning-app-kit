/**
 * 開け閉めの読み取りの「覚え」と「やり直し」（2026-12-10 先生と決めた。通信が切れたとき閉じたものを開けない）。
 *
 * これまでは「読めないときは開く（学習を止めない）」だった。すると、先生が閉じた単元・ゲームが、通信障害のときに
 * 開いてしまう（サーバが重いときに起きる。しかも授業中に）。そこで読み取りぜんぶ（単元の開け閉め・モードの鍵・
 * ポータルの設定・体験に出すアプリ）を、次のきまりにそろえる：
 *
 *   1. 読めたら、結果と時刻を端末（localStorage。学級・番号ごと＝studentId ごと）に覚える
 *   2. 読めないときは、覚えた結果を使う（**日本時間で日付が変わったら使わない**）
 *   3. 覚えが無い（または日付が変わった）ときは、**閉じる**（呼ぶ側が 開かない）
 *   4. 読めた結果は短い時間（60秒。モードは30秒）使い回す。同じ画面で何度も呼んでも、通信は1回
 *   5. 読めなかったら、次に読むまでの間をのばす（5秒→10秒→20秒…最大2分。±3割のばらつき）。
 *      そのあいだに呼ばれても通信しない（サーバが重いときに みんなで たたかない）
 *
 * 名乗っていない子（おためし・デモ）は、そもそも開け閉めを読まないので、ここには来ない（今までどおり）。
 * 覚えは localStorage が使えない端末でも、このページの間は（メモリに）持つ。
 */
import type { ResolveConfig } from './student.js';

const PREFIX = 'lak_open_v1|';

/** 読めた結果を そのまま使い回す時間 */
export const OPEN_FRESH_MS = 60_000;
/** 1回の読み取りを待つ長さ（これを過ぎたら「読めなかった」。待ちっぱなしで 閉じた単元が開いたままにならない） */
export const RPC_TIMEOUT_MS = 8_000;
/** やり直しの間: はじめ 5秒、倍々で、最大 2分 */
export const RETRY_BASE_MS = 5_000;
export const RETRY_MAX_MS = 120_000;
/** 端末の時計が戻されたとき（覚えが未来になっている）に「新しい」と信じすぎない幅 */
const FUTURE_SKEW_MS = 5 * 60_000;

let nowFn: () => number = () => Date.now();
let randomFn: () => number = () => Math.random();

/** いまの時刻（ミリ秒）。テストで時計を差しかえられるように、ここを通す */
export function nowMs(): number { return nowFn(); }

/** 日本時間の日付 'YYYY-MM-DD'（覚えの有効期限は、この日付が変わるまで） */
export function jstDay(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}

interface Entry { v: unknown; at: number; day: string }
const mem = new Map<string, Entry>();
let pruned = false;

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; key?(i: number): string | null; length?: number };
function store(): Store | null {
  try { return (globalThis as { localStorage?: Store }).localStorage ?? null; } catch { return null; }
}

function parseEntry(raw: string | null): Entry | null {
  if (!raw) return null;
  try {
    const e = JSON.parse(raw) as Partial<Entry>;
    return typeof e.at === 'number' && typeof e.day === 'string' && 'v' in e ? (e as Entry) : null;
  } catch { return null; }
}

/** きのう以前の覚えを消す（localStorage が育ちすぎないように。1ページに1回） */
function prune(today: string): void {
  if (pruned) return;
  pruned = true;
  const s = store();
  if (!s || typeof s.key !== 'function' || typeof s.length !== 'number') return;
  try {
    const dead: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (!k || !k.startsWith(PREFIX)) continue;
      const e = parseEntry(s.getItem(k));
      if (!e || e.day !== today) dead.push(k);
    }
    for (const k of dead) s.removeItem(k);
  } catch { /* 消せなくても動く */ }
}

export interface CacheHit<T> {
  value: T;
  at: number;
  /** 使い回してよいほど新しいか（freshMs 以内） */
  fresh: boolean;
}

/** 覚えを取り出す。日本時間で日付が変わっていたら（きのうの覚えは）無いものとして null */
export function cacheGet<T>(key: string, freshMs = OPEN_FRESH_MS, now = nowFn()): CacheHit<T> | null {
  let e = mem.get(key) ?? null;
  if (!e) {
    const s = store();
    if (s) { try { e = parseEntry(s.getItem(PREFIX + key)); } catch { e = null; } }
    if (e) mem.set(key, e);
  }
  if (!e) return null;
  if (e.day !== jstDay(now)) {
    mem.delete(key);
    try { store()?.removeItem(PREFIX + key); } catch { /* noop */ }
    return null;
  }
  const age = now - e.at;
  return { value: e.v as T, at: e.at, fresh: age > -FUTURE_SKEW_MS && age < freshMs };
}

export function cachePut(key: string, value: unknown, now = nowFn()): void {
  const e: Entry = { v: value, at: now, day: jstDay(now) };
  mem.set(key, e);
  const s = store();
  if (!s) return;
  prune(e.day);
  try { s.setItem(PREFIX + key, JSON.stringify(e)); } catch { /* 覚えられなくても、このページの間は持っている */ }
}

/** やり直しまでの間（失敗が n 回目）。5秒・10秒・20秒…最大2分、±3割のばらつき */
export function retryDelayMs(failures: number, random: () => number = randomFn): number {
  const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.7 + random() * 0.6));
}

const fails = new Map<string, { n: number; until: number }>();

/** 読めなかったことを覚える。次に読んでよいまでの ミリ秒を返す */
export function noteFailure(key: string, now = nowFn()): number {
  const n = (fails.get(key)?.n ?? 0) + 1;
  const delay = retryDelayMs(n);
  fails.set(key, { n, until: now + delay });
  return delay;
}

export function noteSuccess(key: string): void { fails.delete(key); }

/** 次に読んでよいまで あと何ミリ秒か（0 ならいま読める） */
export function backoffLeftMs(key: string, now = nowFn()): number {
  const f = fails.get(key);
  return f ? Math.max(0, f.until - now) : 0;
}

export type RpcRead<T> = { ok: true; data: T } | { ok: false };

/** サーバの関数を1回呼ぶ。8秒で打ち切る。失敗（通信・HTTP エラー・時間切れ）は ok:false */
export async function rpcRead<T>(config: ResolveConfig, fn: string, body: unknown, timeoutMs = RPC_TIMEOUT_MS): Promise<RpcRead<T>> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: false };
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (!res.ok) return { ok: false };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * どこから答えを得たか。
 * - fresh：覚えが新しいので、通信しなかった
 * - network：いま読めた
 * - cache：読めなかった（または やり直しの間）ので、きょう覚えた結果を使った
 * - none：読めなかった・覚えも無い（→ 呼ぶ側は閉じる）
 */
export type ReadSource = 'fresh' | 'network' | 'cache' | 'none';

export interface ReadResult<T> {
  value: T | null;
  source: ReadSource;
  /** 読めなかったとき、次に読んでよいまでの ミリ秒（読めたときは 0） */
  retryInMs: number;
}

export interface ReadOptions {
  /** 覚えを使い回す時間（既定 60秒） */
  freshMs?: number;
  /** 覚えも やり直しの間も 無視して読む（「もういちど ためす」を押したとき） */
  force?: boolean;
}

const inflight = new Map<string, Promise<ReadResult<unknown>>>();

/**
 * 覚え付きの読み取り。fetcher は ok:true で値を返す（形が合わなければ ok:false にする）。
 * 同じ key の読み取りが 走っているあいだは、その結果を共有する（同じ画面で何度呼んでも通信は1回）。
 */
export function cachedRead<T>(key: string, fetcher: () => Promise<RpcRead<T>>, opts: ReadOptions = {}): Promise<ReadResult<T>> {
  const freshMs = opts.freshMs ?? OPEN_FRESH_MS;
  const now = nowFn();
  const hit = cacheGet<T>(key, freshMs, now);
  if (!opts.force && hit?.fresh) return Promise.resolve({ value: hit.value, source: 'fresh', retryInMs: 0 });
  const running = inflight.get(key);
  if (running) return running as Promise<ReadResult<T>>;
  if (!opts.force) {
    const left = backoffLeftMs(key, now);
    if (left > 0) return Promise.resolve(hit ? { value: hit.value, source: 'cache', retryInMs: left } : { value: null, source: 'none', retryInMs: left });
  }
  const p = (async (): Promise<ReadResult<T>> => {
    let r: RpcRead<T>;
    try { r = await fetcher(); } catch { r = { ok: false }; }
    if (r.ok) {
      noteSuccess(key);
      cachePut(key, r.data);
      return { value: r.data, source: 'network', retryInMs: 0 };
    }
    const delay = noteFailure(key);
    const again = cacheGet<T>(key, freshMs);
    return again ? { value: again.value, source: 'cache', retryInMs: delay } : { value: null, source: 'none', retryInMs: delay };
  })().finally(() => { inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

/** テスト用 */
export function _setClockForTest(now: (() => number) | null, random?: (() => number) | null): void {
  nowFn = now ?? (() => Date.now());
  if (random !== undefined) randomFn = random ?? (() => Math.random());
}
export function _resetOpenCacheForTest(): void {
  mem.clear(); fails.clear(); inflight.clear(); pruned = false;
  nowFn = () => Date.now(); randomFn = () => Math.random();
}
