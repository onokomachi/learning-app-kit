/**
 * skill_state（到達状況）の「送れた中身」の覚え（2026-12-14）。
 *
 * これが要る理由: 送信は毎回その単元の全部の行（SANMON は150行ほど）を送っていた。同じ中身を
 * 送り直すだけで、サーバの skill_state は行ごとに書きかわる（274万回の更新。docs/DATA.md）。
 * 前に送れた中身と同じ行は送らないようにして、通信と書きこみをへらす。
 *
 * 覚えかた: 行ごとに中身のハッシュを localStorage `lak_ss_sent_<app>` に持つ（{ s: 名乗りの studentId か ''、h: { skill_id: ハッシュ } }）。
 * - **送れたとき（HTTP ok）だけ**更新する。失敗したら覚えないので、次にまた送る。
 * - **名乗りが変わったら全部送り直す**（覚えの `s` がいまの名乗りとちがう・subscribeStudent で消す）。
 *   サーバは student_id ごとに行を持つので、名乗りが変わる前に送った分は、新しい名乗りには届いていない。
 * - localStorage が使えない端末では何も覚えない（毎回ぜんぶ送る＝今までどおり）。
 * サーバの形・引数は変えない（送る行がへるだけ）。
 */

import { pageOwner, slotKey } from './owner.js';

/** 覚えに使う行の形（push.ts の PushRow・storage.ts の toRows の どちらでも合う） */
export interface SentRow {
  skill_id: string;
  attempts: number;
  corrects: number;
  perfect_streak?: number;
  box?: number | null;
  next_due_ts?: number | null;
  last_ts?: number | null;
}

interface SentCache { s: string; h: Record<string, string> }

const cacheKey = (appId: string) => slotKey(`lak_ss_sent_${appId}`, pageOwner().slot);

/** 文字列の 53bit ハッシュ（cyrb53）。行の中身がかわったかを見分けるだけなので暗号用ではない */
function hash53(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** 送る中身（skill_id 以外の全部）のハッシュ。同じ中身なら同じ文字列 */
export function rowHash(r: SentRow): string {
  return hash53([r.attempts, r.corrects, r.perfect_streak ?? 0, r.box ?? '', r.next_due_ts ?? '', r.last_ts ?? ''].join('|'));
}

function load(appId: string): SentCache | null {
  try {
    const raw = localStorage.getItem(cacheKey(appId));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SentCache>;
    if (!p || typeof p.s !== 'string' || !p.h || typeof p.h !== 'object') return null;
    return { s: p.s, h: p.h };
  } catch {
    return null;
  }
}

function save(appId: string, c: SentCache): void {
  try { localStorage.setItem(cacheKey(appId), JSON.stringify(c)); } catch { /* 容量超過など。覚えないだけ（次は ぜんぶ送る） */ }
}

/** 覚えを消す（次の送信で ぜんぶ送りなおす）。名乗りが変わったとき */
export function clearSkillSentMark(appId: string): void {
  try { localStorage.removeItem(cacheKey(appId)); } catch { /* noop */ }
}

/**
 * 送る行から、前に送れた中身と同じ行をのぞく。
 * 返る commit() は「その行を送れた」あとに呼ぶ（失敗したら呼ばない）。
 */
export function unsentRows<T extends SentRow>(
  appId: string, studentId: string | null | undefined, rows: T[],
): { rows: T[]; commit: () => void } {
  const who = studentId ?? '';
  const prev = load(appId);
  const known = prev && prev.s === who ? prev.h : {};
  const hashes = new Map<string, string>();
  const changed: T[] = [];
  for (const r of rows) {
    const h = rowHash(r);
    hashes.set(r.skill_id, h);
    if (known[r.skill_id] !== h) changed.push(r);
  }
  const commit = () => {
    // 送っているあいだに ほかの送信が覚えを書いたかもしれないので、いまの覚えを読みなおして足す
    const cur = load(appId);
    const base = cur && cur.s === who ? cur.h : {};
    const next: Record<string, string> = { ...base };
    for (const r of changed) next[r.skill_id] = hashes.get(r.skill_id)!;
    save(appId, { s: who, h: next });
  };
  return { rows: changed, commit };
}
