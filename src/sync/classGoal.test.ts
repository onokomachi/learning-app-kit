import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadClassWeekGoal, peekClassWeekGoal, goalFromCounts, goalRetryDelayMs, CLASS_WEEK_GOAL_PER_MEMBER,
  _resetClassGoalForTest, _setGoalClockForTest, GOAL_FRESH_MS, GOAL_RETRY_MAX_MS,
} from './classGoal.js';
import { _resetTrialForTest } from './trialMode.js';

const CFG = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
const SID = '00000000-0000-0000-0000-000000000002';
const T0 = Date.parse('2026-12-14T01:00:00Z'); // 月曜 日本時間 10:00
let clock = T0;
let calls = 0;
let bodies: unknown[] = [];
let urls: string[] = [];
let respond: () => { ok: boolean; json?: unknown } = () => ({ ok: true, json: null });

beforeEach(() => {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  delete (globalThis as any).location;
  _resetTrialForTest();
  _resetClassGoalForTest();
  clock = T0;
  _setGoalClockForTest(() => clock, () => 0.5);
  calls = 0; bodies = []; urls = [];
  respond = () => ({ ok: true, json: { week_start: '2026-12-14', solved: 1541, members: 31 } });
  (globalThis as any).fetch = async (url: string, init: { body: string }) => {
    calls++; urls.push(url); bodies.push(JSON.parse(init.body));
    const r = respond();
    return { ok: r.ok, status: r.ok ? 200 : 500, json: async () => r.json };
  };
});

test('goal の計算：1人あたり 150問 × 人数・ratio は 0〜1・たっせい', () => {
  assert.equal(CLASS_WEEK_GOAL_PER_MEMBER, 150);
  assert.deepEqual(goalFromCounts(1541, 31), { goal: 4650, ratio: 1541 / 4650, achieved: false });
  assert.deepEqual(goalFromCounts(4650, 31), { goal: 4650, ratio: 1, achieved: true });
  assert.deepEqual(goalFromCounts(9999, 31), { goal: 4650, ratio: 1, achieved: true }, '超えても ratio は 1');
  assert.deepEqual(goalFromCounts(10, 0), { goal: 0, ratio: 0, achieved: false }, '人数 0 は 目標なし');
  assert.deepEqual(goalFromCounts(-5, 2), { goal: 300, ratio: 0, achieved: false });
});

test('読む：my_class_week_goal を 児童ID だけで呼ぶ・返すのは学級の合計と人数だけ', async () => {
  const g = await loadClassWeekGoal(CFG, SID);
  assert.ok(urls[0]!.endsWith('/rpc/my_class_week_goal'));
  assert.deepEqual(bodies[0], { p_student_id: SID });
  assert.deepEqual(g, { ok: true, weekStart: '2026-12-14', solved: 1541, members: 31, goal: 4650, ratio: 1541 / 4650, achieved: false });
});

test('10分は通信しない（±20%）・過ぎたら読みなおす', async () => {
  await loadClassWeekGoal(CFG, SID);
  clock = T0 + 9 * 60_000;
  await loadClassWeekGoal(CFG, SID);
  assert.equal(calls, 1);
  clock = T0 + 11 * 60_000;
  await loadClassWeekGoal(CFG, SID);
  assert.equal(calls, 2);
  assert.equal(GOAL_FRESH_MS, 600_000);
});

test('週がかわったら 覚えを捨てる（先週の数を 今週に出さない）。日曜は前の週', async () => {
  await loadClassWeekGoal(CFG, SID);
  assert.ok(peekClassWeekGoal(SID));
  // 日本時間 日曜の夜（同じ週）
  clock = Date.parse('2026-12-20T14:00:00Z');
  assert.ok(peekClassWeekGoal(SID), '日曜までは同じ週');
  // 日本時間 月曜 0:30（新しい週）
  clock = Date.parse('2026-12-20T15:30:00Z');
  assert.equal(peekClassWeekGoal(SID), null);
  assert.equal((globalThis as any).localStorage.getItem('lak_cgoal_v1_' + SID), null);
  respond = () => ({ ok: true, json: { week_start: '2026-12-21', solved: 3, members: 31 } });
  const g = await loadClassWeekGoal(CFG, SID);
  assert.equal(calls, 2);
  assert.equal(g?.solved, 3);
});

test('端末に覚える：メモリが空でも通信しない', async () => {
  await loadClassWeekGoal(CFG, SID);
  _resetClassGoalForTest();
  _setGoalClockForTest(() => clock, () => 0.5);
  const g = await loadClassWeekGoal(CFG, SID);
  assert.equal(calls, 1);
  assert.equal(g?.solved, 1541);
});

test('失敗：間をのばす（5秒→…最大10分）・覚えがあれば ok:false で覚えを返す・覚えが無ければ goal 0', async () => {
  respond = () => ({ ok: false });
  const r1 = await loadClassWeekGoal(CFG, SID);
  assert.deepEqual(r1, { ok: false, weekStart: '', solved: 0, members: 0, goal: 0, ratio: 0, achieved: false });
  clock += 3_000;
  await loadClassWeekGoal(CFG, SID);
  assert.equal(calls, 1);
  clock += 3_000;
  await loadClassWeekGoal(CFG, SID);
  assert.equal(calls, 2);
  assert.equal(goalRetryDelayMs(1, () => 0.5), 5000);
  assert.equal(goalRetryDelayMs(30, () => 0.5), GOAL_RETRY_MAX_MS);
  // 読めて覚えたあとの失敗
  clock += 60_000;
  respond = () => ({ ok: true, json: { week_start: '2026-12-14', solved: 10, members: 2 } });
  await loadClassWeekGoal(CFG, SID);
  clock += 11 * 60_000;
  respond = () => ({ ok: false });
  const r2 = await loadClassWeekGoal(CFG, SID);
  assert.equal(r2?.ok, false);
  assert.equal(r2?.solved, 10);
});

test('学級なし（サーバが null）は null。それも覚える（10分は通信しない）', async () => {
  respond = () => ({ ok: true, json: null });
  assert.equal(await loadClassWeekGoal(CFG, SID), null);
  assert.equal(await loadClassWeekGoal(CFG, SID), null);
  assert.equal(calls, 1);
});

test('名乗っていない・設定なし・体験中は 通信 0 件で null', async () => {
  assert.equal(await loadClassWeekGoal(CFG, null), null);
  assert.equal(await loadClassWeekGoal({ supabaseUrl: '', supabaseKey: '' }, SID), null);
  (globalThis as any).location = { hash: '#trial', pathname: '/', search: '' };
  (globalThis as any).history = { replaceState() {} };
  const ss = new Map<string, string>();
  (globalThis as any).sessionStorage = { getItem: (k: string) => ss.get(k) ?? null, setItem: (k: string, v: string) => void ss.set(k, v), removeItem: (k: string) => void ss.delete(k) };
  _resetTrialForTest();
  assert.equal(await loadClassWeekGoal(CFG, SID), null);
  assert.equal(calls, 0);
  delete (globalThis as any).location; delete (globalThis as any).history; delete (globalThis as any).sessionStorage;
  _resetTrialForTest();
});

test('同時に呼ばれたら 1本にまとめる', async () => {
  const rs = await Promise.all(Array.from({ length: 20 }, () => loadClassWeekGoal(CFG, SID)));
  assert.equal(calls, 1);
  assert.ok(rs.every((r) => r?.solved === 1541));
});

test('こわれた返り値は 失敗として扱う（覚えない）', async () => {
  respond = () => ({ ok: true, json: { nope: 1 } });
  const r = await loadClassWeekGoal(CFG, SID);
  assert.equal(r?.ok, false);
  assert.equal(peekClassWeekGoal(SID), null);
});
