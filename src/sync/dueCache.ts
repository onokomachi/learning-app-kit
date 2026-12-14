/**
 * 「わすれかけ」（復習の期限が来た項目）を、SANMON・CAT-WARS・ムシカードバトルが同じしくみで読むための覚え（2026-12-14）。
 *
 * 読むのは既存の fetchMyProgress（サーバの my_skill_state。自分の行だけ）。ここは通信をふやさないための層：
 *   1. 読めたら端末（localStorage `lak_due_v1_<studentId>`。必要な列だけ）に覚える
 *   2. **30分（±20%のばらつき）は通信しない**。日本時間で日付が変わったら読みなおす
 *   3. 読めなかったら 5秒→10秒→20秒…最大10分（±30%）まで間をのばす。そのあいだは通信しない
 *   4. 読めないときは覚えを返す（無ければ空で ok:false）。「わすれかけ」は 開け閉めの鍵ではないので、昨日の覚えも使う
 *   5. 同時に呼ばれたら 1本にまとめる（35人が同時に開いても 1人あたりの通信は ふえない）
 *   6. 名乗っていない（studentId なし）・体験中は 通信せず 空を返す
 *
 * 熟達（isMasteredRow）しているのに期限が来た項目は kind:'forgetting'（わすれかけ）、熟達していないものは 'weak'（にがて）。
 * 期限が来ているかは 呼んだ時刻で数えなおす（覚えた時刻ではない）。
 */
import { fetchMyProgress, dueFromRows, isMasteredRow, type MySkillRow } from './pull.js';
import type { ResolveConfig } from './student.js';
import { isTrial } from './trialMode.js';
import { jstDay } from './openCache.js';

const KEY_PREFIX = 'lak_due_v1_';

/** 読めた結果を そのまま使い回す時間（これに ±20% のばらつき。端末ごとに少しずらす） */
export const DUE_FRESH_MS = 30 * 60_000;
export const DUE_FRESH_JITTER = 0.2;
/** 1回の読み取りを待つ長さ */
export const DUE_TIMEOUT_MS = 8_000;
/** 失敗後のやり直しの間：はじめ 5秒、倍々で、最大 10分 */
export const DUE_RETRY_BASE_MS = 5_000;
export const DUE_RETRY_MAX_MS = 10 * 60_000;

export type DueKind = 'forgetting' | 'weak';
/** 期限が来た1項目。kind: 熟達ずみ＝わすれかけ／熟達まだ＝にがて */
export type DueItem = MySkillRow & { kind: DueKind };

export interface DueResult {
  /** いま読めた（または新しい覚えを使った）か。読めず覚えもないとき false */
  ok: boolean;
  /** 自分の全項目（必要な列だけ。box・last_ts は null） */
  rows: MySkillRow[];
  /** 期限が来ている項目（期限超過が大きい順） */
  due: DueItem[];
  /** 覚えた時刻（ミリ秒）。覚えが無ければ 0 */
  at: number;
}

export interface LoadDueOptions {
  /** 新しさの判定だけ無視して読む（やり直しの間は守る＝サーバが重いときに たたかない） */
  force?: boolean;
}

interface Entry { at: number; day: string; ttl: number; rows: SlimRow[] }
type SlimRow = Pick<MySkillRow, 'app_id' | 'skill_id' | 'attempts' | 'corrects' | 'perfect_streak' | 'next_due_ts'>;

let nowFn: () => number = () => Date.now();
let randomFn: () => number = () => Math.random();

const mem = new Map<string, Entry>();
const fails = new Map<string, { n: number; until: number }>();
const inflight = new Map<string, Promise<DueResult>>();

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };
function store(): Store | null {
  try { return (globalThis as { localStorage?: Store }).localStorage ?? null; } catch { return null; }
}

function slim(r: MySkillRow): SlimRow {
  return {
    app_id: String(r.app_id), skill_id: String(r.skill_id),
    attempts: Number(r.attempts) || 0, corrects: Number(r.corrects) || 0, perfect_streak: Number(r.perfect_streak) || 0,
    next_due_ts: r.next_due_ts == null ? null : Number(r.next_due_ts),
  };
}

function parseEntry(raw: string | null): Entry | null {
  if (!raw) return null;
  try {
    const e = JSON.parse(raw) as Partial<Entry>;
    if (typeof e.at !== 'number' || typeof e.day !== 'string' || typeof e.ttl !== 'number' || !Array.isArray(e.rows)) return null;
    return e as Entry;
  } catch { return null; }
}

function getEntry(studentId: string): Entry | null {
  let e = mem.get(studentId) ?? null;
  if (!e) {
    const s = store();
    if (s) { try { e = parseEntry(s.getItem(KEY_PREFIX + studentId)); } catch { e = null; } }
    if (e) mem.set(studentId, e);
  }
  return e;
}

function putEntry(studentId: string, rows: MySkillRow[], now: number): Entry {
  const jitter = 1 + (randomFn() * 2 - 1) * DUE_FRESH_JITTER;
  const e: Entry = { at: now, day: jstDay(now), ttl: Math.round(DUE_FRESH_MS * jitter), rows: rows.map(slim) };
  mem.set(studentId, e);
  const s = store();
  if (s) { try { s.setItem(KEY_PREFIX + studentId, JSON.stringify(e)); } catch { /* 覚えられなくても、このページの間は持っている */ } }
  return e;
}

/** 覚えが「通信しなくてよい」ほど新しいか（ttl 以内・同じ日本時間の日付・端末の時計が戻されていない） */
function isFresh(e: Entry, now: number): boolean {
  const age = now - e.at;
  return e.day === jstDay(now) && age > -5 * 60_000 && age < e.ttl;
}

/** 失敗が n 回目のあとの間（5秒・10秒・20秒…最大10分、±30%） */
export function dueRetryDelayMs(failures: number, random: () => number = randomFn): number {
  const base = Math.min(DUE_RETRY_MAX_MS, DUE_RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.7 + random() * 0.6));
}

function build(rows: SlimRow[], ok: boolean, at: number, now: number): DueResult {
  const full: MySkillRow[] = rows.map((r) => ({ ...r, box: null, last_ts: null }));
  const due: DueItem[] = dueFromRows(full, now).map((r) => ({ ...r, kind: isMasteredRow(r) ? 'forgetting' : 'weak' }));
  return { ok, rows: full, due, at };
}

const EMPTY: DueResult = { ok: true, rows: [], due: [], at: 0 };

/** 通信せずに、覚えだけを見る（画面の最初の描きに使う）。覚えが無ければ null */
export function peekDueSkills(studentId: string | null | undefined): DueResult | null {
  if (!studentId) return null;
  const e = getEntry(studentId);
  return e ? build(e.rows, true, e.at, nowFn()) : null;
}

/**
 * わすれかけを読む。新しい覚えがあれば通信しない。名乗っていない・体験中は通信せず空を返す。
 */
export async function loadDueSkills(
  config: ResolveConfig,
  studentId: string | null | undefined,
  opts: LoadDueOptions = {},
): Promise<DueResult> {
  if (!studentId || !config.supabaseUrl || !config.supabaseKey || isTrial()) return EMPTY;
  const now = nowFn();
  const e = getEntry(studentId);
  if (!opts.force && e && isFresh(e, now)) return build(e.rows, true, e.at, now);
  const running = inflight.get(studentId);
  if (running) return running;
  const f = fails.get(studentId);
  if (f && f.until > now) return e ? build(e.rows, false, e.at, now) : { ok: false, rows: [], due: [], at: 0 };

  const p = (async (): Promise<DueResult> => {
    let res: Awaited<ReturnType<typeof fetchMyProgress>> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      res = await Promise.race([
        fetchMyProgress(config, studentId),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), DUE_TIMEOUT_MS); }),
      ]);
    } catch { res = null; } finally { if (timer) clearTimeout(timer); }
    const t = nowFn();
    if (res && res.ok) {
      fails.delete(studentId);
      const fresh = putEntry(studentId, res.rows, t);
      return build(fresh.rows, true, fresh.at, t);
    }
    const n = (fails.get(studentId)?.n ?? 0) + 1;
    fails.set(studentId, { n, until: t + dueRetryDelayMs(n) });
    const again = getEntry(studentId);
    return again ? build(again.rows, false, again.at, t) : { ok: false, rows: [], due: [], at: 0 };
  })().finally(() => { inflight.delete(studentId); });
  inflight.set(studentId, p);
  return p;
}

/** その項目が「わすれかけ」（熟達していたのに期限が来た）か */
export function isForgetting(due: readonly DueItem[], appId: string, skillId: string): boolean {
  return due.some((d) => d.app_id === appId && d.skill_id === skillId && d.kind === 'forgetting');
}

/** アプリごとに、期限が来た項目の skill_id を集める（期限超過が大きい順のまま） */
export function dueByApp(due: readonly DueItem[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const d of due) {
    const list = m.get(d.app_id);
    if (list) list.push(d.skill_id); else m.set(d.app_id, [d.skill_id]);
  }
  return m;
}

/** ゲームが「自分が出せる単元（app_id）」だけにしぼる */
export function dueForApps(due: readonly DueItem[], appIds: readonly string[]): DueItem[] {
  const set = new Set(appIds);
  return due.filter((d) => set.has(d.app_id));
}

/** テスト用 */
export function _setDueClockForTest(now: (() => number) | null, random?: (() => number) | null): void {
  nowFn = now ?? (() => Date.now());
  if (random !== undefined) randomFn = random ?? (() => Math.random());
}
export function _resetDueCacheForTest(): void {
  mem.clear(); fails.clear(); inflight.clear();
  nowFn = () => Date.now(); randomFn = () => Math.random();
}
