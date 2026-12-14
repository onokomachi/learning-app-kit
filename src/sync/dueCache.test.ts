import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadDueSkills, peekDueSkills, isForgetting, dueByApp, dueForApps, dueRetryDelayMs,
  _resetDueCacheForTest, _setDueClockForTest, DUE_FRESH_MS, DUE_RETRY_MAX_MS,
} from './dueCache.js';
import { _resetTrialForTest } from './trialMode.js';

const CFG = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
const SID = '00000000-0000-0000-0000-000000000001';
const T0 = Date.parse('2026-12-14T01:00:00Z'); // 日本時間 10:00
let clock = T0;
let calls = 0;
let respond: () => { ok: boolean; status?: number; json?: unknown } = () => ({ ok: true, json: [] });

function row(app: string, skill: string, o: Partial<{ attempts: number; corrects: number; perfect_streak: number; next_due_ts: number | null }> = {}) {
  return { app_id: app, skill_id: skill, attempts: 10, corrects: 9, perfect_streak: 0, box: 2, next_due_ts: T0 - 1000, last_ts: T0 - 5000, ...o };
}

beforeEach(() => {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  delete (globalThis as any).location;
  _resetTrialForTest();
  _resetDueCacheForTest();
  clock = T0;
  _setDueClockForTest(() => clock, () => 0.5);
  calls = 0;
  respond = () => ({ ok: true, json: [] });
  (globalThis as any).fetch = async () => {
    calls++;
    const r = respond();
    return { ok: r.ok, status: r.status ?? (r.ok ? 200 : 500), json: async () => r.json };
  };
});

test('読めたら覚える：30分は通信しない／ふえる時刻で期限を数えなおす', async () => {
  respond = () => ({ ok: true, json: [row('a', 's1'), row('a', 's2', { next_due_ts: T0 + 10 * 60_000 })] });
  const r1 = await loadDueSkills(CFG, SID);
  assert.equal(calls, 1);
  assert.equal(r1.ok, true);
  assert.equal(r1.rows.length, 2);
  assert.deepEqual(r1.due.map((d) => d.skill_id), ['s1']);
  clock = T0 + 29 * 60_000;
  const r2 = await loadDueSkills(CFG, SID);
  assert.equal(calls, 1, '29分後は通信しない');
  assert.deepEqual(r2.due.map((d) => d.skill_id).sort(), ['s1', 's2'], 's2 の期限は覚えた時刻ではなく いまで数える');
  clock = T0 + 31 * 60_000;
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 2, '31分後は読みなおす');
});

test('30分のばらつき：±20%（乱数 0 で 24分・1 で 36分）', async () => {
  _setDueClockForTest(() => clock, () => 0);
  await loadDueSkills(CFG, SID);
  clock = T0 + 0.8 * DUE_FRESH_MS + 1000;
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 2);
  _resetDueCacheForTest();
  _setDueClockForTest(() => clock, () => 0.999999);
  clock = T0; calls = 0;
  await loadDueSkills(CFG, SID);
  clock = T0 + 1.19 * DUE_FRESH_MS;
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 1);
});

test('日本時間で日付が変わったら 30分たたなくても読みなおす', async () => {
  clock = Date.parse('2026-12-14T14:50:00Z'); // 日本時間 23:50
  await loadDueSkills(CFG, SID);
  clock = Date.parse('2026-12-14T15:05:00Z'); // 日本時間 翌 00:05（15分後）
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 2);
});

test('端末に覚える：ページを読みなおしても（メモリが空でも）通信しない・必要な列だけ', async () => {
  respond = () => ({ ok: true, json: [row('a', 's1')] });
  await loadDueSkills(CFG, SID);
  const raw = (globalThis as any).localStorage.getItem('lak_due_v1_' + SID) as string;
  const saved = JSON.parse(raw);
  assert.deepEqual(Object.keys(saved.rows[0]).sort(), ['app_id', 'attempts', 'corrects', 'next_due_ts', 'perfect_streak', 'skill_id']);
  _resetDueCacheForTest();
  _setDueClockForTest(() => clock, () => 0.5);
  const r = await loadDueSkills(CFG, SID);
  assert.equal(calls, 1);
  assert.equal(r.due.length, 1);
  assert.equal(peekDueSkills(SID)?.due.length, 1);
});

test('失敗：5秒→10秒→…最大10分の間。そのあいだは通信しない・覚えがあれば覚えを返す（ok:false）', async () => {
  respond = () => ({ ok: false });
  const r1 = await loadDueSkills(CFG, SID);
  assert.deepEqual({ ok: r1.ok, n: r1.rows.length, at: r1.at }, { ok: false, n: 0, at: 0 });
  assert.equal(calls, 1);
  clock += 4_000;
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 1, '5秒たつまで通信しない');
  clock += 2_000;
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 2);
  clock += 9_000;
  await loadDueSkills(CFG, SID);
  assert.equal(calls, 2, '2回目の失敗のあとは 10秒');
  assert.equal(dueRetryDelayMs(1, () => 0.5), 5000);
  assert.equal(dueRetryDelayMs(2, () => 0.5), 10000);
  assert.equal(dueRetryDelayMs(20, () => 0.5), DUE_RETRY_MAX_MS);
  assert.equal(dueRetryDelayMs(1, () => 0), 3500);
  assert.equal(dueRetryDelayMs(1, () => 1), 6500);
});

test('読めないときは 古い覚えを返す（ok:false・昨日の覚えでも）。読めれば ok:true にもどる', async () => {
  respond = () => ({ ok: true, json: [row('a', 's1')] });
  await loadDueSkills(CFG, SID);
  clock = T0 + 26 * 3600_000;
  respond = () => ({ ok: false, status: 504 });
  const r = await loadDueSkills(CFG, SID);
  assert.equal(r.ok, false);
  assert.equal(r.due.length, 1);
  assert.equal(r.at, T0);
  clock += 60_000;
  respond = () => ({ ok: true, json: [] });
  const r2 = await loadDueSkills(CFG, SID);
  assert.equal(r2.ok, true);
  assert.equal(r2.due.length, 0);
});

test('通信が例外・時間切れでも ok:false で返る', async () => {
  (globalThis as any).fetch = async () => { calls++; throw new Error('net'); };
  const r = await loadDueSkills(CFG, SID);
  assert.equal(r.ok, false);
  assert.equal(calls, 1);
});

test('名乗っていない・設定なし・体験中は 通信 0 件で空', async () => {
  assert.deepEqual((await loadDueSkills(CFG, null)).due, []);
  assert.deepEqual((await loadDueSkills(CFG, undefined)).due, []);
  assert.deepEqual((await loadDueSkills({ supabaseUrl: '', supabaseKey: '' }, SID)).due, []);
  (globalThis as any).location = { hash: '#trial', pathname: '/', search: '' };
  (globalThis as any).history = { replaceState() {} };
  const ss = new Map<string, string>();
  (globalThis as any).sessionStorage = { getItem: (k: string) => ss.get(k) ?? null, setItem: (k: string, v: string) => void ss.set(k, v), removeItem: (k: string) => void ss.delete(k) };
  _resetTrialForTest();
  const r = await loadDueSkills(CFG, SID);
  assert.equal(r.ok, true);
  assert.deepEqual(r.due, []);
  assert.equal(calls, 0);
  delete (globalThis as any).location; delete (globalThis as any).history; delete (globalThis as any).sessionStorage;
  _resetTrialForTest();
});

test('同時に呼ばれたら 1本にまとめる（35人が同時に開いても 1人1通信）', async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((res) => { release = res; });
  (globalThis as any).fetch = async () => { calls++; await gate; return { ok: true, status: 200, json: async () => [row('a', 's1')] }; };
  const ps = Array.from({ length: 10 }, () => loadDueSkills(CFG, SID));
  const forced = loadDueSkills(CFG, SID, { force: true });
  release();
  const rs = await Promise.all([...ps, forced]);
  assert.equal(calls, 1);
  assert.ok(rs.every((r) => r.due.length === 1));
});

test('force は新しさだけ無視する（やり直しの間は守る）', async () => {
  await loadDueSkills(CFG, SID);
  await loadDueSkills(CFG, SID, { force: true });
  assert.equal(calls, 2);
  respond = () => ({ ok: false });
  await loadDueSkills(CFG, SID, { force: true });
  assert.equal(calls, 3);
  await loadDueSkills(CFG, SID, { force: true });
  assert.equal(calls, 3, '失敗の直後は force でも たたかない');
});

test('kind：熟達（5問れんぞくノーミス・正解5以上）は わすれかけ、まだなら にがて。熟達の数え方は isMasteredRow', async () => {
  respond = () => ({
    ok: true,
    json: [
      row('a', 'mastered', { perfect_streak: 5, corrects: 8, attempts: 8 }),
      row('a', 'weak', { perfect_streak: 2 }),
      row('a', 'fake5', { perfect_streak: 5, corrects: 3, attempts: 3 }), // 正解が5に足りない 5 は 熟達にしない
      row('b', 'later', { next_due_ts: T0 + 1000 }),
      row('b', 'never', { next_due_ts: null }),
    ],
  });
  const r = await loadDueSkills(CFG, SID);
  const kinds = Object.fromEntries(r.due.map((d) => [d.skill_id, d.kind]));
  assert.deepEqual(kinds, { mastered: 'forgetting', weak: 'weak', fake5: 'weak' });
  assert.equal(isForgetting(r.due, 'a', 'mastered'), true);
  assert.equal(isForgetting(r.due, 'a', 'weak'), false);
  assert.equal(isForgetting(r.due, 'b', 'later'), false, '期限が来ていない');
  assert.equal(isForgetting(r.due, 'x', 'mastered'), false, 'app_id もそろえる');
});

test('dueByApp・dueForApps：アプリごと／出せる単元だけにしぼる。期限超過が大きい順', async () => {
  respond = () => ({
    ok: true,
    json: [row('a', 's2', { next_due_ts: T0 - 10 }), row('b', 't1', { next_due_ts: T0 - 500 }), row('a', 's1', { next_due_ts: T0 - 900 }), row('c', 'u1')],
  });
  const r = await loadDueSkills(CFG, SID);
  const m = dueByApp(r.due);
  assert.deepEqual([...m.get('a')!], ['s1', 's2']);
  assert.deepEqual([...m.keys()].sort(), ['a', 'b', 'c']);
  assert.deepEqual(dueForApps(r.due, ['a', 'c']).map((d) => d.skill_id).sort(), ['s1', 's2', 'u1']);
  assert.deepEqual(dueForApps(r.due, []), []);
});
