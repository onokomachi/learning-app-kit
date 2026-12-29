import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { kokugoSync, kokugoSavePut, kokugoSaveGet, KOKUGO_UNITS, kokugoUnitName, KOKUGO_ITEM_NAMES, kokugoItemName, type KokugoDayRow, type KokugoSummary } from './index.js';
import { _resetTrialForTest } from '../sync/trialMode.js';

const config = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'pk' };
interface Call { url: string; body: any; keepalive?: boolean }
function serve(reply: unknown | ((c: Call) => unknown), status = 200): Call[] {
  const calls: Call[] = [];
  (globalThis as any).fetch = async (url: string, init: { body: string; keepalive?: boolean }) => {
    const c = { url, body: JSON.parse(init.body), keepalive: init.keepalive };
    calls.push(c);
    const data = typeof reply === 'function' ? (reply as (c: Call) => unknown)(c) : reply;
    if (data === 'throw') throw new Error('offline');
    return { ok: status < 400, status, json: async () => data };
  };
  return calls;
}
beforeEach(() => {
  delete (globalThis as any).location;
  delete (globalThis as any).sessionStorage;
  delete (globalThis as any).localStorage;
  _resetTrialForTest();
});

const row = (i: number): KokugoDayRow => ({ d: '2026-12-29', u: 'kanji-read', s: `s${i}`, n: 1, ok: 1 });
const summary: KokugoSummary = { v: 1, grade: 4, star: 1, gold: 0, mastered: 1, learned: 1, goals: 0, days: 1, boss: {}, weak: [], playMin: 3 };

test('単元は29・id は重ならない・名前が引ける', () => {
  assert.equal(KOKUGO_UNITS.length, 29);
  assert.equal(new Set(KOKUGO_UNITS.map((u) => u.id)).size, 29);
  assert.equal(kokugoUnitName('keigo'), '敬語');
  assert.equal(kokugoUnitName('nai'), 'nai');
});

test('kokugoSync：300行ごとに分ける。summary は最初の回だけ', async () => {
  const calls = serve({ ok: true });
  const r = await kokugoSync(config, 's1', { device: 'dev', days: Array.from({ length: 650 }, (_, i) => row(i)), summary });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls.map((c) => c.body.p_days.length), [300, 300, 50]);
  assert.deepEqual(calls.map((c) => c.body.p_summary?.v ?? null), [1, null, null]);
  assert.ok(calls[0]!.url.endsWith('/rest/v1/rpc/kokugo_sync'));
});

test('kokugoSync：送るものが無ければ通信しない。summary だけなら p_days は null', async () => {
  const calls = serve({ ok: true });
  await kokugoSync(config, 's1', { device: 'dev', days: [] });
  assert.equal(calls.length, 0);
  await kokugoSync(config, 's1', { device: 'dev', summary });
  assert.equal(calls[0]!.body.p_days, null);
});

test('kokugoSync：失敗は ok:false（status つき／通信の失敗は status 無し）。途中で止める', async () => {
  let calls = serve(null, 400);
  const r = await kokugoSync(config, 's1', { device: 'dev', days: Array.from({ length: 650 }, (_, i) => row(i)) });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.status, 400);
  assert.equal(calls.length, 1);
  calls = serve('throw');
  const r2 = await kokugoSync(config, 's1', { device: 'dev', summary });
  assert.ok(!r2.ok && r2.status === undefined);
});

test('kokugoSavePut：置けた・conflict・古い ver・通信の失敗', async () => {
  const input = { data: { w: 1 }, savedAt: 10, baseSavedAt: 5, ver: 2 };
  let calls = serve({ ok: true, saved_at: 10, ver: 2 });
  assert.deepEqual(await kokugoSavePut(config, 's1', input), { ok: true, savedAt: 10, ver: 2 });
  assert.deepEqual(calls[0]!.body, { p_student_id: 's1', p_data: { w: 1 }, p_saved_at: 10, p_base_saved_at: 5, p_ver: 2 });
  serve({ ok: false, conflict: true, saved_at: 99, ver: 2 });
  assert.deepEqual(await kokugoSavePut(config, 's1', input), { ok: false, conflict: true, savedAt: 99, ver: 2 });
  serve({ ok: false, conflict: false, old_ver: true, saved_at: 7, ver: 3 });
  assert.deepEqual(await kokugoSavePut(config, 's1', input), { ok: false, conflict: false, oldVer: true, savedAt: 7, ver: 3 });
  serve('throw');
  const f = await kokugoSavePut(config, 's1', input);
  assert.ok(!f.ok && f.conflict === false && !f.oldVer);
});

test('keepalive は 本文が小さいときだけ付く', async () => {
  const calls = serve({ ok: true, saved_at: 1, ver: 1 });
  await kokugoSavePut(config, 's1', { data: { w: 'a' }, savedAt: 1, baseSavedAt: 0, ver: 1 }, { keepalive: true });
  await kokugoSavePut(config, 's1', { data: { w: 'a'.repeat(70_000) }, savedAt: 1, baseSavedAt: 0, ver: 1 }, { keepalive: true });
  assert.deepEqual(calls.map((c) => c.keepalive), [true, undefined]);
});

test('kokugoSaveGet：無い・同じ（data なし）・中身あり', async () => {
  serve({ saved_at: 0, ver: 0 });
  assert.deepEqual(await kokugoSaveGet(config, 's1'), { ok: true, savedAt: 0, ver: 0 });
  const calls = serve({ saved_at: 5, ver: 1 });
  assert.deepEqual(await kokugoSaveGet(config, 's1', 5), { ok: true, savedAt: 5, ver: 1 });
  assert.equal(calls[0]!.body.p_known_saved_at, 5);
  serve({ saved_at: 6, ver: 1, data: { a: 1 } });
  assert.deepEqual(await kokugoSaveGet(config, 's1'), { ok: true, savedAt: 6, ver: 1, data: { a: 1 } });
});

test('体験中と接続先なしは 通信しない', async () => {
  const calls = serve({ ok: true });
  assert.equal((await kokugoSync({}, 's1', { device: 'd', summary })).ok, false);
  (globalThis as any).location = { hash: '#trial', pathname: '/', search: '' };
  _resetTrialForTest();
  assert.equal((await kokugoSync(config, 's1', { device: 'd', summary })).ok, false);
  assert.equal((await kokugoSavePut(config, 's1', { data: {}, savedAt: 1, baseSavedAt: 0, ver: 1 })).ok, false);
  assert.equal((await kokugoSaveGet(config, 's1')).ok, false);
  assert.equal(calls.length, 0);
});

test('項目の名前：漢字以外の 23単元・366件。ふりがなが 残らない・空が ない・同じ単元に 同じ名前が ない', () => {
  const units = Object.keys(KOKUGO_ITEM_NAMES);
  assert.deepEqual(units, KOKUGO_UNITS.map((u) => u.id).filter((id) => !id.startsWith('kanji-')));
  assert.equal(units.length, 23);
  let total = 0;
  for (const unit of units) {
    const names = Object.values(KOKUGO_ITEM_NAMES[unit]!);
    total += names.length;
    for (const name of names) assert.ok(name.trim() && !/[《》｜]/.test(name), `${unit}: 「${name}」`);
    assert.equal(new Set(names).size, names.length, `${unit} に 同じ名前が ある`);
  }
  assert.equal(total, 366);
});

test('kokugoItemName：一覧の名前・漢字は id から・無いものは id', () => {
  assert.equal(kokugoItemName('tsunagi', 'junsetsu-easy'), 'まっすぐ（やさしい）');
  assert.equal(kokugoItemName('kanji-read', 'r-4fe1'), '「信」');
  assert.equal(kokugoItemName('kanji-write-6', 'w-20b9f'), '「𠮟」');
  assert.equal(kokugoItemName('kanji-read', 'r-ffffff'), 'r-ffffff');
  assert.equal(kokugoItemName('tsunagi', 'nashi'), 'nashi');
  assert.equal(kokugoItemName('nashi', 'nashi'), 'nashi');
  // 子どもの端末が 送る 文字列なので、Object の 持ちものの 名前でも 落ちない
  assert.equal(kokugoItemName('constructor', 'name'), 'name');
  assert.equal(kokugoItemName('tsunagi', 'constructor'), 'constructor');
});
