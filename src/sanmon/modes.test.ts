import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchSanmonModes, isModeOpen, modeLockMessage, MODES_UNAVAILABLE_MESSAGE, SCHOOL_HOURS_MODES, SANMON_MODES, CATWARS_MODES, offlineModes, unavailableModes,
  type SanmonModes, type SanmonModeKey, type SanmonSchoolHours,
} from './index.js';
import { _resetOpenCacheForTest, _setClockForTest } from '../sync/openCache.js';

const config = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'pk' };
// 2026-12-10（木）日本時間 10:00 = UTC 01:00 （授業の時間）
const MORNING = Date.parse('2026-12-10T01:00:00Z');
let clock = MORNING;

function stubLocalStorage() {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
}
function serve(modes: SanmonModes | 'throw' | number) {
  const calls: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    calls.push(url);
    if (modes === 'throw') throw new Error('offline');
    if (typeof modes === 'number') return { ok: false, status: modes, json: async () => null };
    return { ok: true, status: 200, json: async () => modes };
  };
  return calls;
}
beforeEach(() => { stubLocalStorage(); _resetOpenCacheForTest(); clock = MORNING; _setClockForTest(() => clock, () => 0.5); });

const sh = (o: Partial<SanmonSchoolHours> = {}): SanmonSchoolHours => ({
  enabled: true, active: false, start: '08:00', end: '15:30', modes: [...SCHOOL_HOURS_MODES] as SanmonModeKey[], base: { adventure: true, speed: false, catwars: true }, ...o,
});

test('読めたら、そのまま返す（ok:true・offline なし）', async () => {
  serve({ adventure: true, catwars: true });
  const r = await fetchSanmonModes(config, 's1');
  assert.deepEqual(r, { ok: true, modes: { adventure: true, catwars: true } });
});

test('読めないとき、きょう覚えた結果を使う（offline:true）', async () => {
  serve({ adventure: true, speed: false, catwars: true });
  await fetchSanmonModes(config, 's1');
  clock += 10 * 60_000;
  serve('throw');
  const r = await fetchSanmonModes(config, 's1');
  assert.ok(r.ok && 'offline' in r && r.offline);
  assert.equal(isModeOpen((r as any).modes, 'adventure'), true);
  assert.equal(isModeOpen((r as any).modes, 'speed'), false, '先生が閉じたものは 閉じたまま');
  assert.equal(isModeOpen((r as any).modes, 'catwars'), true);
});

test('覚えが無いとき（はじめて・日付が変わった）は、ゲームのモードをぜんぶ閉じる。練習・復習・本番テストは今までどおり', async () => {
  serve('throw');
  const r = await fetchSanmonModes(config, 's1');
  assert.ok(r.ok);
  const modes = (r as any).modes as SanmonModes;
  for (const k of SCHOOL_HOURS_MODES) assert.equal(isModeOpen(modes, k), false, k);
  for (const k of ['practice', 'review', 'mock_test'] as SanmonModeKey[]) assert.equal(isModeOpen(modes, k), true, k);
  assert.equal(modes._unavailable, true);
  assert.equal(modeLockMessage(modes, 'adventure'), MODES_UNAVAILABLE_MESSAGE);
  assert.equal(modeLockMessage(modes, 'practice'), null);
  assert.ok(SANMON_MODES.length >= 8);
});

test('日本時間で日付が変わると、きのうの覚えは使わない（閉じる）', async () => {
  serve({ adventure: true, speed: true, catwars: true });
  await fetchSanmonModes(config, 's1');
  clock = Date.parse('2026-12-10T15:00:10Z'); // 12/11 0:00
  serve('throw');
  const modes = (await fetchSanmonModes(config, 's1') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'adventure'), false);
  assert.equal(isModeOpen(modes, 'catwars'), false);
});

test('学級・番号ごとに覚える（ほかの子の覚えで開けない）', async () => {
  serve({ adventure: true });
  await fetchSanmonModes(config, 's1');
  clock += 5 * 60_000;
  serve('throw');
  const modes = (await fetchSanmonModes(config, 's2') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'adventure'), false);
});

test('平日モードの時刻：朝（授業の前）に「active:false」と覚えても、授業の時間に通信が切れたら 端末の時計で閉じる', async () => {
  clock = Date.parse('2026-12-09T22:30:00Z'); // 7:30（授業の前）
  serve({ adventure: true, speed: false, catwars: true, _school_hours: sh({ active: false }) });
  await fetchSanmonModes(config, 's1');
  clock = MORNING; // 10:00
  serve('throw');
  const modes = (await fetchSanmonModes(config, 's1') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'adventure'), false, '授業の時間は閉じる');
  assert.equal(isModeOpen(modes, 'catwars'), false);
  assert.equal(modes._school_hours?.active, true);
});

test('平日モードの時刻：授業の時間に「active:true」と覚えても、放課後になれば 端末の時計で（先生の開け閉めに）もどる', async () => {
  serve({ adventure: false, speed: false, catwars: false, _school_hours: sh({ active: true }) });
  await fetchSanmonModes(config, 's1');
  clock = Date.parse('2026-12-10T07:00:00Z'); // 16:00
  serve('throw');
  const modes = (await fetchSanmonModes(config, 's1') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'adventure'), true);
  assert.equal(isModeOpen(modes, 'speed'), false, '先生が閉じたものは閉じたまま');
});

test('平日モードの時刻：「いまだけ開ける」の時刻まえは開く／祝日は端末では分からないので 閉じる側（月〜金）', async () => {
  serve({ adventure: true, _school_hours: sh({ open_until: '2026-12-10T02:00:00Z' }) });
  await fetchSanmonModes(config, 's1');
  clock = Date.parse('2026-12-10T01:30:00Z');
  serve('throw');
  assert.equal(isModeOpen((await fetchSanmonModes(config, 's1') as any).modes, 'adventure'), true);
  clock = Date.parse('2026-12-10T02:30:00Z'); // いまだけ開ける が終わった・まだ授業
  serve('throw');
  assert.equal(isModeOpen((await fetchSanmonModes(config, 's1') as any).modes, 'adventure'), false);
});

test('番号ごとの停止（_student_lock）は、通信が切れても時間では開かない', async () => {
  const locked = { adventure: false, speed: false, monster: false, class_duel: false, catwars: false, _student_lock: true, _school_hours: sh({ active: false }) } as SanmonModes;
  serve(locked);
  await fetchSanmonModes(config, 's1');
  clock = Date.parse('2026-12-10T07:00:00Z'); // 放課後
  serve('throw');
  const modes = (await fetchSanmonModes(config, 's1') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'adventure'), false);
  assert.equal((modes as any)._student_lock, true);
});

test('base の無い古いサーバでも、先生が閉じたモードは開かない', async () => {
  serve({ speed: false, _school_hours: { enabled: true, active: false, start: '08:00', end: '15:30', modes: ['adventure'] } });
  await fetchSanmonModes(config, 's1');
  clock = Date.parse('2026-12-10T07:00:00Z');
  serve('throw');
  const modes = (await fetchSanmonModes(config, 's1') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'speed'), false);
  assert.equal(isModeOpen(modes, 'adventure'), true);
});

test('30秒は通信せずに使い回す。force で読みなおす', async () => {
  const calls = serve({ adventure: true });
  await Promise.all([fetchSanmonModes(config, 's1'), fetchSanmonModes(config, 's1')]);
  assert.equal(calls.length, 1);
  clock += 20_000;
  await fetchSanmonModes(config, 's1');
  assert.equal(calls.length, 1);
  await fetchSanmonModes(config, 's1', { force: true });
  assert.equal(calls.length, 2);
  clock += 31_000;
  await fetchSanmonModes(config, 's1');
  assert.equal(calls.length, 3);
});

test('接続先が無いアプリは ok:false（今までどおり）', async () => {
  const r = await fetchSanmonModes({}, 's1');
  assert.equal(r.ok, false);
});

test('サーバが 500 でも 読めなかった扱い（覚えか、閉じる）', async () => {
  serve(500);
  const modes = (await fetchSanmonModes(config, 's1') as any).modes as SanmonModes;
  assert.equal(isModeOpen(modes, 'adventure'), false);
});

/* ---- 2026-12-23 CAT-WARS の 1つずつのモード・平日モード・番号の停止は SANMON と別 ---- */
const cwHours = (over: Partial<SanmonSchoolHours> = {}): SanmonSchoolHours => ({
  enabled: true, active: true, start: '08:00', end: '15:30', modes: ['cw_friend'], base: { catwars: true, cw_versus: false }, ...over,
});
const jst = (s: string) => new Date(`${s}+09:00`);

test('CAT-WARS：同時対戦だけは書いていなければ閉じ、ほかは開く', () => {
  assert.equal(isModeOpen({ catwars: true }, 'cw_versus'), false);
  for (const m of CATWARS_MODES) if (m.key !== 'cw_versus') assert.equal(isModeOpen({ catwars: true }, m.key), true, m.key);
  for (const m of CATWARS_MODES) assert.equal(isModeOpen(unavailableModes(), m.key), false, m.key);
});

test('CAT-WARS の平日モードは CAT-WARS の時間の文、SANMON の平日モードでは閉じない', () => {
  const m: SanmonModes = { catwars: true, cw_friend: false, _catwars_hours: cwHours({ end: '14:00' }) };
  assert.match(modeLockMessage(m, 'cw_friend') ?? '', /14:00から/);
  assert.equal(modeLockMessage(m, 'cw_chapter'), null);
  assert.equal(modeLockMessage({ ...m, cw_versus: false }, 'cw_versus'), '先生が まだ ひらいていないよ');
});

test('通信が切れたとき：SANMON と CAT-WARS の時間を別々に判定しなおす', () => {
  const cached: SanmonModes = {
    adventure: true, catwars: true, cw_friend: true, cw_versus: false,
    _school_hours: { enabled: true, active: false, start: '08:00', end: '10:00', modes: ['adventure'], base: { catwars: true, cw_versus: false } },
    _catwars_hours: cwHours({ active: false, start: '12:00', end: '15:30' }),
  };
  const am = offlineModes(cached, jst('2026-12-23T09:00:00'));
  assert.equal(isModeOpen(am, 'adventure'), false); assert.equal(isModeOpen(am, 'cw_friend'), true);
  const pm = offlineModes(cached, jst('2026-12-23T13:00:00'));
  assert.equal(isModeOpen(pm, 'adventure'), true); assert.equal(isModeOpen(pm, 'cw_friend'), false);
  assert.equal(isModeOpen(pm, 'cw_versus'), false); assert.equal(isModeOpen(pm, 'cw_chapter'), true);
});

test('CAT-WARS の番号の停止は時間では開かない・SANMON の停止は CAT-WARS を止めない', () => {
  const locked: SanmonModes = { catwars: false, cw_chapter: false, _catwars_student_lock: true, _catwars_hours: cwHours() };
  assert.equal(isModeOpen(offlineModes(locked, jst('2026-12-23T20:00:00')), 'cw_chapter'), false);
  const s: SanmonModes = { adventure: false, catwars: true, _student_lock: true, _catwars_hours: cwHours({ modes: ['cw_patrol'] }) };
  assert.equal(isModeOpen(offlineModes(s, jst('2026-12-23T20:00:00')), 'cw_patrol'), true);
});

test('全体が閉じていれば、通信が切れても1つずつのモードは開かない', () => {
  const m = offlineModes({ catwars: false, _catwars_hours: cwHours({ base: { catwars: false, cw_chapter: true } }) }, jst('2026-12-23T20:00:00'));
  for (const k of CATWARS_MODES) assert.equal(isModeOpen(m, k.key), false, k.key);
});
