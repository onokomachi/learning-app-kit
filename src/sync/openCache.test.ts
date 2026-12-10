import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { cacheGet, cachePut, jstDay, retryDelayMs, rpcRead, cachedRead, _resetOpenCacheForTest, _setClockForTest, RETRY_MAX_MS } from './openCache.js';

function stubLocalStorage() {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
  return map;
}
const T0 = Date.parse('2026-12-10T01:00:00Z');
let clock = T0;
beforeEach(() => { stubLocalStorage(); _resetOpenCacheForTest(); clock = T0; _setClockForTest(() => clock, () => 0.5); });

test('jstDay: 日本時間の日付（UTC 15:00 で変わる）', () => {
  assert.equal(jstDay(Date.parse('2026-12-10T14:59:59Z')), '2026-12-10');
  assert.equal(jstDay(Date.parse('2026-12-10T15:00:00Z')), '2026-12-11');
});

test('覚え: 端末に書き、ページを読みなおしても（メモリが空でも）読める。日付が変わると消える', () => {
  const ls = stubLocalStorage();
  cachePut('k', { a: 1 });
  assert.ok([...ls.keys()][0]!.startsWith('lak_open_v1|k'));
  _resetOpenCacheForTest();
  _setClockForTest(() => clock);
  assert.deepEqual(cacheGet<{ a: number }>('k')?.value, { a: 1 });
  clock = Date.parse('2026-12-10T15:00:01Z');
  assert.equal(cacheGet('k'), null);
  assert.equal(ls.size, 0, '古い覚えは消す');
});

test('覚え: きのうの覚えは、ほかの鍵を書くときに掃除される', () => {
  const ls = stubLocalStorage();
  ls.set('lak_open_v1|old', JSON.stringify({ v: 1, at: T0 - 86400_000 * 2, day: '2026-12-08' }));
  ls.set('other_key', 'x');
  cachePut('new', 1);
  assert.equal(ls.has('lak_open_v1|old'), false);
  assert.equal(ls.has('other_key'), true, 'ほかのキーにはさわらない');
});

test('覚え: localStorage が使えない端末でも、このページの間は持つ', () => {
  (globalThis as any).localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  cachePut('k', 5);
  assert.equal(cacheGet<number>('k')?.value, 5);
});

test('覚え: 壊れた中身は無いものとして扱う', () => {
  const ls = stubLocalStorage();
  ls.set('lak_open_v1|k', '{oops');
  assert.equal(cacheGet('k'), null);
});

test('やり直しの間: 5秒・10秒・20秒…最大2分。±3割のばらつき', () => {
  assert.equal(retryDelayMs(1, () => 0.5), 5000);
  assert.equal(retryDelayMs(2, () => 0.5), 10000);
  assert.equal(retryDelayMs(3, () => 0.5), 20000);
  assert.equal(retryDelayMs(10, () => 0.5), RETRY_MAX_MS);
  assert.equal(retryDelayMs(1, () => 0), 3500);
  assert.equal(retryDelayMs(1, () => 1), 6500);
  const seen = new Set<number>();
  for (let i = 0; i < 20; i++) seen.add(retryDelayMs(3, Math.random));
  assert.ok(seen.size > 3, 'ばらつきが入る');
});

test('rpcRead: 時間切れ（8秒）は 読めなかった扱い', async () => {
  (globalThis as any).fetch = (_u: string, init: { signal?: AbortSignal }) => new Promise((_res, rej) => {
    init.signal?.addEventListener('abort', () => rej(new Error('aborted')));
  });
  const t0 = Date.now();
  const r = await rpcRead({ supabaseUrl: 'https://x', supabaseKey: 'k' }, 'f', {}, 30);
  assert.equal(r.ok, false);
  assert.ok(Date.now() - t0 < 1000);
});

test('cachedRead: fetcher が投げても 読めなかった扱い', async () => {
  const r = await cachedRead('x', async () => { throw new Error('boom'); });
  assert.equal(r.source, 'none');
  assert.equal(r.value, null);
});
