/**
 * 学級の「今週の協力目標」（2026-12-14）。学級みんなで 今週 まちがえずに 何問 とけたか。
 *
 * サーバの my_class_week_goal(p_student_id) は、学級の合計（solved）と人数（members）だけを返す。
 * **子どもに個人の数・順位は出さない（返さない）**。目標は 1人あたり CLASS_WEEK_GOAL_PER_MEMBER 問 × 人数。
 *
 * 通信は少なく：10分（±20%）は通信しない・失敗は 5秒→最大10分の間をのばす・同時に呼ばれたら 1本・
 * 覚えは端末（localStorage `lak_cgoal_v1_<studentId>`。週（日本時間の月曜はじまり）がかわったら捨てる）。
 * 名乗っていない・体験中は 通信せず null。学級が無い（サーバが null）ときも null。
 */
import type { ResolveConfig } from './student.js';
import { isTrial } from './trialMode.js';
import { jstDay, rpcRead } from './openCache.js';
import { weekStart } from './pull.js';

/** 1人あたり 週150問（まちがえずに）。学級の目標＝これ × 人数 */
export const CLASS_WEEK_GOAL_PER_MEMBER = 150;

const KEY_PREFIX = 'lak_cgoal_v1_';
export const GOAL_FRESH_MS = 10 * 60_000;
export const GOAL_FRESH_JITTER = 0.2;
export const GOAL_RETRY_BASE_MS = 5_000;
export const GOAL_RETRY_MAX_MS = 10 * 60_000;

export interface ClassWeekGoal {
  /** いま読めた（または新しい覚えを使った）か。読めず覚えもないとき false（このとき goal は 0） */
  ok: boolean;
  /** 週の始まり 'YYYY-MM-DD' */
  weekStart: string;
  /** 学級みんなで 今週 まちがえずに とけた数 */
  solved: number;
  /** 学級の人数 */
  members: number;
  /** 目標＝人数 × CLASS_WEEK_GOAL_PER_MEMBER */
  goal: number;
  /** solved / goal（0〜1。目標が 0 なら 0） */
  ratio: number;
  /** 目標に とどいたか */
  achieved: boolean;
}

interface Raw { week_start: string; solved: number; members: number }
interface Entry { at: number; week: string; ttl: number; data: Raw | null }

let nowFn: () => number = () => Date.now();
let randomFn: () => number = () => Math.random();
const mem = new Map<string, Entry>();
const fails = new Map<string, { n: number; until: number }>();
const inflight = new Map<string, Promise<ClassWeekGoal | null>>();

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
function store(): Store | null {
  try { return (globalThis as { localStorage?: Store }).localStorage ?? null; } catch { return null; }
}

/** サーバの返り値から、目標の数を出す（純粋。テストできる） */
export function goalFromCounts(solved: number, members: number): { goal: number; ratio: number; achieved: boolean } {
  const s = Math.max(0, Math.floor(Number(solved) || 0));
  const m = Math.max(0, Math.floor(Number(members) || 0));
  const goal = m * CLASS_WEEK_GOAL_PER_MEMBER;
  return { goal, ratio: goal > 0 ? Math.min(1, s / goal) : 0, achieved: goal > 0 && s >= goal };
}

function toGoal(raw: Raw, ok: boolean): ClassWeekGoal {
  const solved = Math.max(0, Math.floor(Number(raw.solved) || 0));
  const members = Math.max(0, Math.floor(Number(raw.members) || 0));
  return { ok, weekStart: String(raw.week_start), solved, members, ...goalFromCounts(solved, members) };
}

function parseRaw(v: unknown): Raw | null | undefined {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Partial<Raw>;
  if (typeof o.week_start !== 'string') return undefined;
  return { week_start: o.week_start, solved: Number(o.solved) || 0, members: Number(o.members) || 0 };
}

function currentWeek(now: number): string { return weekStart(jstDay(now)); }

function getEntry(studentId: string, now: number): Entry | null {
  let e = mem.get(studentId) ?? null;
  if (!e) {
    const s = store();
    if (s) {
      try {
        const raw = s.getItem(KEY_PREFIX + studentId);
        if (raw) {
          const j = JSON.parse(raw) as Partial<Entry>;
          const data = parseRaw(j.data);
          if (typeof j.at === 'number' && typeof j.week === 'string' && typeof j.ttl === 'number' && data !== undefined) e = { at: j.at, week: j.week, ttl: j.ttl, data };
        }
      } catch { e = null; }
    }
    if (e) mem.set(studentId, e);
  }
  if (!e) return null;
  if (e.week !== currentWeek(now)) {
    // 週がかわった覚えは捨てる（先週の数を「今週」に出さない）
    mem.delete(studentId);
    try { store()?.removeItem(KEY_PREFIX + studentId); } catch { /* noop */ }
    return null;
  }
  return e;
}

function putEntry(studentId: string, data: Raw | null, now: number): Entry {
  const jitter = 1 + (randomFn() * 2 - 1) * GOAL_FRESH_JITTER;
  const e: Entry = { at: now, week: currentWeek(now), ttl: Math.round(GOAL_FRESH_MS * jitter), data };
  mem.set(studentId, e);
  const s = store();
  if (s) { try { s.setItem(KEY_PREFIX + studentId, JSON.stringify(e)); } catch { /* 覚えられなくても、このページの間は持っている */ } }
  return e;
}

function isFresh(e: Entry, now: number): boolean {
  const age = now - e.at;
  return age > -5 * 60_000 && age < e.ttl;
}

export function goalRetryDelayMs(failures: number, random: () => number = randomFn): number {
  const base = Math.min(GOAL_RETRY_MAX_MS, GOAL_RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.7 + random() * 0.6));
}

const UNREADABLE: ClassWeekGoal = { ok: false, weekStart: '', solved: 0, members: 0, goal: 0, ratio: 0, achieved: false };

function fromEntry(e: Entry, ok: boolean): ClassWeekGoal | null {
  return e.data ? toGoal(e.data, ok) : null;
}

/** 通信せずに、覚えだけを見る（画面の最初の描きに使う）。覚えが無い・学級なしは null */
export function peekClassWeekGoal(studentId: string | null | undefined): ClassWeekGoal | null {
  if (!studentId) return null;
  const e = getEntry(studentId, nowFn());
  return e ? fromEntry(e, true) : null;
}

/**
 * 学級の今週の目標を読む。名乗っていない・体験中・学級なしは null（通信もしない／しても覚えるだけ）。
 * 読めなくて覚えも無いときは ok:false（goal 0）を返す（メーターは出さなくてよい）。
 */
export async function loadClassWeekGoal(
  config: ResolveConfig,
  studentId: string | null | undefined,
): Promise<ClassWeekGoal | null> {
  if (!studentId || !config.supabaseUrl || !config.supabaseKey || isTrial()) return null;
  const now = nowFn();
  const e = getEntry(studentId, now);
  if (e && isFresh(e, now)) return fromEntry(e, true);
  const running = inflight.get(studentId);
  if (running) return running;
  const f = fails.get(studentId);
  if (f && f.until > now) return e ? fromEntry(e, false) : UNREADABLE;

  const p = (async (): Promise<ClassWeekGoal | null> => {
    const r = await rpcRead<unknown>(config, 'my_class_week_goal', { p_student_id: studentId });
    const t = nowFn();
    const data = r.ok ? parseRaw(r.data) : undefined;
    if (r.ok && data !== undefined) {
      fails.delete(studentId);
      return fromEntry(putEntry(studentId, data, t), true);
    }
    const n = (fails.get(studentId)?.n ?? 0) + 1;
    fails.set(studentId, { n, until: t + goalRetryDelayMs(n) });
    const again = getEntry(studentId, t);
    return again ? fromEntry(again, false) : UNREADABLE;
  })().finally(() => { inflight.delete(studentId); });
  inflight.set(studentId, p);
  return p;
}

/** テスト用 */
export function _setGoalClockForTest(now: (() => number) | null, random?: (() => number) | null): void {
  nowFn = now ?? (() => Date.now());
  if (random !== undefined) randomFn = random ?? (() => Math.random());
}
export function _resetClassGoalForTest(): void {
  mem.clear(); fails.clear(); inflight.clear();
  nowFn = () => Date.now(); randomFn = () => Math.random();
}
