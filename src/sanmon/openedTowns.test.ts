import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadOpenedTowns, markOpenedTowns, openedTownsOnDevice, rememberOpenedTowns, _resetOpenedTownsForTest,
} from './openedTowns.js';
import { _resetOpenCacheForTest, _setClockForTest, OPEN_FRESH_MS } from '../sync/openCache.js';

const config = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'pk' };
// 2026-12-15 10:00 日本時間（UTC 01:00）
const T0 = Date.parse('2026-12-15T01:00:00Z');

function stubLocalStorage() {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
  return map;
}

function mockFetch(handler: (fn: string, body: any) => { status: number; json?: unknown } | 'throw') {
  const calls: { fn: string; body: any }[] = [];
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const fn = url.split('/rpc/')[1] ?? url;
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ fn, body });
    const r = handler(fn, body);
    if (r === 'throw') throw new Error('offline');
    return { ok: r.status < 400, status: r.status, json: async () => r.json } as Response;
  }) as typeof fetch;
  return calls;
}

let clock = T0;
beforeEach(() => {
  stubLocalStorage();
  _resetOpenCacheForTest();
  _resetOpenedTownsForTest();
  clock = T0;
  _setClockForTest(() => clock, () => 0.5);
});

test('ひらいた 町の 一覧を 読む（サーバの sanmon_town_open_list）', async () => {
  const calls = mockFetch(() => ({ status: 200, json: ['rounding', 'angle'] }));
  const r = await loadOpenedTowns(config, 'stu-1');
  assert.deepEqual(r.towns.sort(), ['angle', 'rounding']);
  assert.equal(r.ok, true);
  assert.equal(calls[0]!.fn, 'sanmon_town_open_list');
  assert.deepEqual(calls[0]!.body, { p_student_id: 'stu-1' });
});

test('60秒は 通信しない・60秒を こえたら 読む', async () => {
  const calls = mockFetch(() => ({ status: 200, json: ['rounding'] }));
  await loadOpenedTowns(config, 'stu-1');
  await loadOpenedTowns(config, 'stu-1');
  clock += OPEN_FRESH_MS - 1;
  await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 1, '60秒いないは 1回だけ');
  clock += 2;
  await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 2);
});

test('通信障害：読めなくても 端末に 覚えた「ひらいた」は 残る（閉じなおさない）', async () => {
  mockFetch(() => ({ status: 200, json: ['rounding', 'angle'] }));
  await loadOpenedTowns(config, 'stu-1');
  // 日づけが かわって（きょうの 覚えが 切れて）サーバも 読めない
  clock += 24 * 3600_000 + 1;
  mockFetch(() => 'throw');
  const r = await loadOpenedTowns(config, 'stu-1');
  assert.equal(r.ok, false);
  assert.equal(r.source, 'none');
  assert.deepEqual(r.towns.sort(), ['angle', 'rounding'], '端末の 覚えは 日づけで 消えない');
});

test('覚えが 何も 無くて 読めない → 空（ok:false。呼ぶ側は 4つの 条件で 決める＝閉じる）', async () => {
  mockFetch(() => 'throw');
  const r = await loadOpenedTowns(config, 'stu-9');
  assert.deepEqual(r.towns, []);
  assert.equal(r.ok, false);
  assert.ok(r.retryInMs > 0);
});

test('失敗の あとは 間を のばす（5秒 → 10秒）。そのあいだは 通信しない', async () => {
  const calls = mockFetch(() => 'throw');
  await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 1);
  clock += 2000;
  const r = await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 1, '間の あいだは 読まない');
  assert.ok(r.retryInMs > 0);
  clock += 4000;       // 5秒を こえた
  await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 2);
  clock += 6000;       // 2回めの 失敗の 間は 10秒
  await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 2);
  clock += 5000;
  await loadOpenedTowns(config, 'stu-1');
  assert.equal(calls.length, 3);
});

test('サーバの SQL が まだ 無い（404）でも 落ちない：端末の 覚えだけ', async () => {
  rememberOpenedTowns('stu-1', ['angle']);
  mockFetch(() => ({ status: 404 }));
  const r = await loadOpenedTowns(config, 'stu-1');
  assert.equal(r.ok, false);
  assert.deepEqual(r.towns, ['angle']);
});

test('子ども別：ほかの子の 覚えは 使わない・べつの子が 足したら 入れかわる', async () => {
  rememberOpenedTowns('stu-1', ['angle', 'rounding']);
  assert.deepEqual(openedTownsOnDevice('stu-1').sort(), ['angle', 'rounding']);
  assert.deepEqual(openedTownsOnDevice('stu-2'), []);
  rememberOpenedTowns('stu-2', ['bai']);
  assert.deepEqual(openedTownsOnDevice('stu-2'), ['bai']);
  assert.deepEqual(openedTownsOnDevice('stu-1'), [], '前の子の 分は すてる');
  assert.equal(rememberOpenedTowns(null, ['x']), false);
  assert.deepEqual(openedTownsOnDevice(null), []);
});

test('名乗っていない（studentId なし）は 通信 0 件', async () => {
  const calls = mockFetch(() => ({ status: 200, json: ['angle'] }));
  const r = await loadOpenedTowns(config, null);
  assert.deepEqual(r.towns, []);
  assert.equal(await markOpenedTowns(config, null, ['angle']), false);
  assert.equal(await markOpenedTowns(config, undefined, ['angle']), false);
  assert.equal(calls.length, 0);
});

test('足す：サーバが 知らない 町だけ 1回で あずける・端末にも 覚える', async () => {
  const calls = mockFetch((fn) => (fn === 'sanmon_town_open_mark' ? { status: 200, json: ['angle', 'rounding'] } : { status: 200, json: ['angle'] }));
  await loadOpenedTowns(config, 'stu-1');             // サーバは angle を 知っている
  const ok = await markOpenedTowns(config, 'stu-1', ['angle', 'rounding']);
  assert.equal(ok, true);
  const marks = calls.filter((c) => c.fn === 'sanmon_town_open_mark');
  assert.equal(marks.length, 1);
  assert.deepEqual(marks[0]!.body, { p_student_id: 'stu-1', p_towns: ['rounding'] });
  assert.deepEqual(openedTownsOnDevice('stu-1').sort(), ['angle', 'rounding']);
});

test('足す：同じ町を 二度 送らない・かさなった 呼び出しも 1回', async () => {
  const calls = mockFetch((fn) => (fn === 'sanmon_town_open_mark' ? { status: 200, json: ['angle'] } : { status: 200, json: [] }));
  const [a, b] = await Promise.all([markOpenedTowns(config, 'stu-1', ['angle']), markOpenedTowns(config, 'stu-1', ['angle'])]);
  assert.equal(a && b, true);
  await markOpenedTowns(config, 'stu-1', ['angle']);
  assert.equal(calls.filter((c) => c.fn === 'sanmon_town_open_mark').length, 1);
});

test('足す：失敗しても 端末には 覚える・失敗の あいだは 通信しない・間が あけば 送りなおす', async () => {
  let up = false;
  const calls = mockFetch((fn) => (up && fn === 'sanmon_town_open_mark' ? { status: 200, json: ['angle'] } : 'throw'));
  assert.equal(await markOpenedTowns(config, 'stu-1', ['angle']), false);
  assert.deepEqual(openedTownsOnDevice('stu-1'), ['angle']);
  clock += 1000;
  assert.equal(await markOpenedTowns(config, 'stu-1', ['angle']), false);
  assert.equal(calls.length, 1, '間の あいだは 通信しない');
  up = true; clock += 10_000;
  assert.equal(await markOpenedTowns(config, 'stu-1', ['angle']), true);
  assert.equal(calls.length, 2);
});

test('足す：町の key の 形が ちがう ものは 無視（サーバの check と同じ）・1回 20町まで', async () => {
  const calls = mockFetch(() => ({ status: 200, json: [] }));
  const keys = Array.from({ length: 25 }, (_, i) => `t${i}`);
  await markOpenedTowns(config, 'stu-1', ['A B', '', 'x'.repeat(40), ...keys]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.body.p_towns.length, 20);
  assert.ok(calls[0]!.body.p_towns.every((k: string) => /^[a-z0-9_-]{1,32}$/.test(k)));
});
