import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchClosedApps, fetchClosedAppsDetail, checkAppOpen, checkAppAccess, peekAppAccess, peekClosedApps } from './access.js';
import { _resetOpenCacheForTest, _setClockForTest, jstDay, OPEN_FRESH_MS } from './openCache.js';

const config = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'pk' };
// 2026-12-10 10:00 日本時間（月〜金の授業中。UTC 01:00）
const T0 = Date.parse('2026-12-10T01:00:00Z');

function stubLocalStorage() {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
  return map;
}

function mockFetch(handler: (url: string, body: unknown) => { status: number; json?: unknown } | 'throw') {
  const calls: { url: string; body: unknown }[] = [];
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, body });
    const r = handler(url, body);
    if (r === 'throw') throw new Error('offline');
    return { ok: r.status < 400, status: r.status, json: async () => r.json } as Response;
  }) as typeof fetch;
  return calls;
}

let clock = T0;
beforeEach(() => {
  stubLocalStorage();
  _resetOpenCacheForTest();
  clock = T0;
  _setClockForTest(() => clock, () => 0.5); // ばらつきなし（5秒→5秒・2回目 10秒…）
});

test('閉じた単元の一覧を読む', async () => {
  const calls = mockFetch(() => ({ status: 200, json: ['gaisu', 'bai'] }));
  const s = await fetchClosedApps(config, 'stu-1');
  assert.deepEqual([...s!].sort(), ['bai', 'gaisu']);
  assert.ok(calls[0]!.url.endsWith('/rpc/my_closed_apps'));
  assert.deepEqual(calls[0]!.body, { p_student_id: 'stu-1' });
});

test('読めないとき、きょうの覚えが無ければ null（分からない＝呼ぶ側は閉じる）', async () => {
  mockFetch(() => 'throw');
  assert.equal(await fetchClosedApps(config, 'stu-1'), null);
  assert.equal(peekClosedApps('stu-1'), null);
});

test('読めないとき、きょう読めた一覧を使う（学級・番号ごと）。ほかの子の覚えは使わない', async () => {
  mockFetch(() => ({ status: 200, json: ['gaisu'] }));
  await fetchClosedApps(config, 'stu-1');
  clock += 5 * 60_000; // 覚えは古い（60秒をこえた）
  mockFetch(() => 'throw');
  const r = await fetchClosedAppsDetail(config, 'stu-1');
  assert.deepEqual([...r.closed!], ['gaisu']);
  assert.equal(r.source, 'cache');
  assert.equal(await fetchClosedApps(config, 'stu-2'), null, 'ほかの子の覚えは使わない');
});

test('日本時間で日付が変わったら、覚えは使わない（読めなければ null）', async () => {
  mockFetch(() => ({ status: 200, json: ['gaisu'] }));
  await fetchClosedApps(config, 'stu-1');
  assert.equal(jstDay(clock), '2026-12-10');
  // 日本時間 0:00 をこえる（UTC 15:00）
  clock = Date.parse('2026-12-10T15:00:30Z');
  assert.equal(jstDay(clock), '2026-12-11');
  mockFetch(() => 'throw');
  assert.equal(peekClosedApps('stu-1'), null);
  assert.equal(await fetchClosedApps(config, 'stu-1'), null);
});

test('同じ日の 23:59（日本時間）までは覚えを使える', async () => {
  mockFetch(() => ({ status: 200, json: ['bai'] }));
  clock = Date.parse('2026-12-10T14:58:00Z'); // 23:58
  await fetchClosedApps(config, 'stu-1');
  clock = Date.parse('2026-12-10T14:59:30Z'); // 23:59:30
  mockFetch(() => 'throw');
  assert.deepEqual([...(await fetchClosedApps(config, 'stu-1'))!], ['bai']);
});

test('このアプリが閉じていれば closed・開いていれば open', async () => {
  const calls = mockFetch(() => ({ status: 200, json: false }));
  assert.equal(await checkAppOpen(config, 'stu-1', 'https://syo4-gaisu.vercel.app'), false);
  assert.deepEqual(calls[0]!.body, { p_student_id: 'stu-1', p_origin: 'https://syo4-gaisu.vercel.app' });
  assert.equal(peekAppAccess('stu-1', 'https://syo4-gaisu.vercel.app'), 'closed');
  mockFetch(() => ({ status: 200, json: true }));
  assert.equal(await checkAppOpen(config, 'stu-1', 'https://a'), true);
});

test('通信障害：覚えが無ければ閉じる（false・unknown）。以前の「読めなければ開く」は やめた', async () => {
  for (const h of [{ status: 500 }, 'throw', { status: 200, json: null }, { status: 200, json: 'yes' }] as const) {
    _resetOpenCacheForTest();
    _setClockForTest(() => clock, () => 0.5);
    mockFetch(() => h as any);
    assert.equal(await checkAppOpen(config, 'stu-1', 'https://a'), false, JSON.stringify(h));
    assert.equal((await checkAppAccess(config, 'stu-1', 'https://a', { force: true })).access, 'unknown');
  }
});

test('通信障害：きょう「閉じている」と読めていれば閉じたまま・「開いている」と読めていれば開いたまま', async () => {
  mockFetch(() => ({ status: 200, json: false }));
  await checkAppOpen(config, 'stu-1', 'https://closed');
  mockFetch(() => ({ status: 200, json: true }));
  await checkAppOpen(config, 'stu-1', 'https://open');
  clock += 10 * 60_000;
  mockFetch(() => 'throw');
  assert.equal(await checkAppOpen(config, 'stu-1', 'https://closed'), false);
  assert.equal(await checkAppOpen(config, 'stu-1', 'https://open'), true);
});

test('接続先の無いアプリは 鍵の対象ではない（true）', async () => {
  assert.equal(await checkAppOpen({}, 'stu-1', 'https://a'), true);
});

test('60秒は通信せずに使い回す。同じ画面で何度呼んでも通信は1回（同時に呼んでも1回）', async () => {
  const calls = mockFetch(() => ({ status: 200, json: ['gaisu'] }));
  await Promise.all([fetchClosedApps(config, 'stu-1'), fetchClosedApps(config, 'stu-1'), fetchClosedApps(config, 'stu-1')]);
  assert.equal(calls.length, 1, '同時に呼んでも1回');
  clock += OPEN_FRESH_MS - 1000;
  await fetchClosedApps(config, 'stu-1');
  assert.equal(calls.length, 1, '60秒以内は通信しない');
  clock += 2000;
  await fetchClosedApps(config, 'stu-1');
  assert.equal(calls.length, 2, '60秒をこえたら読みなおす');
});

test('読めなかったあとは間をのばす（5秒→10秒）。そのあいだは通信しない・force なら読む', async () => {
  const calls = mockFetch(() => 'throw');
  let r = await checkAppAccess(config, 'stu-1', 'https://a');
  assert.equal(r.access, 'unknown');
  assert.equal(r.retryInMs, 5000, '1回目の失敗のあとは5秒');
  assert.equal(calls.length, 1);
  clock += 2000;
  r = await checkAppAccess(config, 'stu-1', 'https://a');
  assert.equal(calls.length, 1, 'やり直しの間は通信しない');
  assert.equal(r.retryInMs, 3000);
  clock += 3100;
  r = await checkAppAccess(config, 'stu-1', 'https://a');
  assert.equal(calls.length, 2, '間がすぎたら読む');
  assert.equal(r.retryInMs, 10000, '2回目の失敗のあとは10秒');
  r = await checkAppAccess(config, 'stu-1', 'https://a', { force: true });
  assert.equal(calls.length, 3, 'force は間を待たない');
});

test('読めたら、やり直しの間はなくなる', async () => {
  mockFetch(() => 'throw');
  await checkAppAccess(config, 'stu-1', 'https://a');
  clock += 6000;
  mockFetch(() => ({ status: 200, json: true }));
  assert.equal((await checkAppAccess(config, 'stu-1', 'https://a')).access, 'open');
  clock += OPEN_FRESH_MS + 1000;
  mockFetch(() => 'throw');
  const r = await checkAppAccess(config, 'stu-1', 'https://a');
  assert.equal(r.retryInMs, 5000, '失敗の数は 読めたらもどる');
  assert.equal(r.access, 'open', 'きょうの覚えを使う');
});
