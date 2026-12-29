/** 学習記録の送信の まとめ（batch.ts）。時計は にせもの（実時間で 30秒 待たない） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSyncedStorage } from './storage.js';
import { flushEvents, getSentMark, clearSentMark } from './events.js';
import { fetchMyProgress } from './pull.js';
import { flushPendingSync, syncFetch, _resetBatchForTest } from './batch.js';
import { fetchSanmonStatus, spendStamina } from '../sanmon/index.js';

const map = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => map.get(k) ?? null,
  setItem: (k: string, v: string) => void map.set(k, v),
  removeItem: (k: string) => void map.delete(k),
};
// 画面を隠す／閉じる。最初の batcher を作る前に置く
const listeners: Record<string, () => void> = {};
const doc = { visibilityState: 'visible', addEventListener: (t: string, f: () => void) => { listeners[t] = f; } };
(globalThis as any).document = doc;
(globalThis as any).window = { addEventListener: (t: string, f: () => void) => { listeners[t] = f; } };

const URL_ = 'https://x.supabase.co';
const CFG = { supabaseUrl: URL_, supabaseKey: 'k' };

interface Call { fn: string; body: any; keepalive: boolean; at: number }
const okRes = (body = '1') => ({ ok: true, status: 200, text: async () => body, json: async () => ({ stamina: 1, apps: {} }) }) as any;
let calls: Call[] = [];
let respond: (c: Call) => Promise<any> | any = () => okRes();
(globalThis as any).fetch = async (url: string, init: any) => {
  const c = { fn: url.split('/rpc/')[1]!, body: JSON.parse(init.body), keepalive: init.keepalive === true, at: Date.now() };
  calls.push(c);
  return respond(c);
};

// にせの時計（node の mock.timers は、reset をはさむと 予約が 鳴らないことが あった）
let now = 0;
let seq = 0;
const timers = new Map<number, { at: number; f: () => void }>();
(globalThis as any).setTimeout = (f: () => void, ms = 0) => { timers.set(++seq, { at: now + ms, f }); return seq; };
(globalThis as any).clearTimeout = (id: number) => { timers.delete(id); };
Date.now = () => now;

const drain = () => new Promise<void>((r) => setImmediate(r));
/** 時計を ms すすめる。鳴る順に 鳴らし、返事の後しまつも まわす */
async function advance(ms: number) {
  const end = now + ms;
  for (;;) {
    await drain();
    const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
    if (!next) break;
    timers.delete(next[0]);
    now = next[1].at;
    next[1].f();
  }
  now = end;
  await drain();
}

function setup() {
  _resetBatchForTest();
  map.clear();
  calls = [];
  respond = () => okRes();
  doc.visibilityState = 'visible';
  timers.clear();
  now = 1_000_000;
}

/** n 問ぶんの保存 */
const saved = (n: number, label = 'a') => JSON.stringify({
  state: {
    mastery: { s1: { attempts: n, corrects: n } },
    logs: Array.from({ length: n }, (_, i) => ({ id: `e${i}`, ts: 1000 + i, skillId: 's1', moduleId: 'm', correct: true, label })),
  },
});
const sends = (appId: string, fn = 'sync_events') => calls.filter((c) => c.fn === fn && c.body.p_app_id === appId);
const storage = (appId: string, over: { debounceMs?: number } = {}) => createSyncedStorage({ appId, ...CFG, ...over });

test('5秒ごとに60秒 書いても、送信は 約30秒に1回（2〜3回）', async () => {
  setup();
  const s = storage('b-every5');
  for (let i = 0; i < 12; i++) { s.setItem('k', saved(i + 1)); await advance(5000); }
  await advance(37_000); // 最後の書きこみの分が 出るまで
  const n = sends('b-every5').length;
  assert.ok(n >= 2 && n <= 3, `送信 ${n} 回`);
  assert.equal(sends('b-every5', 'sync_skill_state').length, n);
});

test('あとの書きこみで 待ちは のびない（最初の書きこみから 24〜36秒）', async () => {
  setup();
  const s = storage('b-nostretch');
  const t0 = Date.now();
  for (let i = 0; i < 36; i++) { s.setItem('k', saved(i + 1)); await advance(1000); }
  const first = sends('b-nostretch')[0];
  assert.ok(first, '書きつづけていても送る');
  assert.ok(first!.at - t0 >= 24_000 && first!.at - t0 <= 36_500, `${first!.at - t0}ms`);
});

test('画面を隠したら・閉じたら、すぐ keepalive で送る', async () => {
  setup();
  const s = storage('b-hidden');
  s.setItem('k', saved(1));
  doc.visibilityState = 'hidden';
  listeners.visibilitychange!();
  // 同期的に始まる
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.keepalive));
  await drain();
  listeners.pagehide!();
  assert.equal(calls.length, 2, '予定が無ければ何も送らない');
  s.setItem('k', saved(2));
  listeners.pagehide!();
  assert.equal(calls.length, 4);
});

test('本文が大きいときは keepalive を付けない', async () => {
  setup();
  const s = storage('b-big');
  s.setItem('k', saved(200, 'あ'.repeat(200)));
  doc.visibilityState = 'hidden';
  listeners.visibilitychange!();
  assert.equal(sends('b-big')[0]!.keepalive, false);
  assert.equal(sends('b-big', 'sync_skill_state')[0]!.keepalive, true);
});

test('keepalive の上限は、送っている途中の分と 合わせて数える', async () => {
  setup();
  const release: Array<() => void> = [];
  respond = () => new Promise((r) => release.push(() => r(okRes())));
  const post = () => syncFetch(`${URL_}/rest/v1/rpc/x`, { method: 'POST', headers: {}, body: JSON.stringify('x'.repeat(40_000)) }, { keepalive: true });
  const a = post();
  const b = post();
  assert.deepEqual(calls.map((c) => c.keepalive), [true, false]);
  release.forEach((f) => f());
  await Promise.all([a, b]);
  const c = post();
  assert.equal(calls[2]!.keepalive, true, '終わった分は 数えない');
  release[2]!();
  await c;
});

test('何も無いときの flushPendingSync は 通信0件で すぐ返る', async () => {
  setup();
  storage('b-idle');
  await flushPendingSync();
  assert.equal(calls.length, 0);
});

test('flushPendingSync は 予定の分を いま送り、終わるまで待つ', async () => {
  setup();
  const s = storage('b-flush');
  s.setItem('k', saved(1));
  await flushPendingSync();
  assert.equal(sends('b-flush').length, 1);
  assert.equal(getSentMark('b-flush'), 1000);
  await advance(60_000);
  assert.equal(sends('b-flush').length, 1, '予定は 消えている');
});

test('送っている途中に 次の時刻が来たら、終わってから送る（同時に2本 送らない）', async () => {
  setup();
  let release = () => {};
  respond = (c) => (c.fn === 'sync_events' && sends('b-serial').length === 1
    ? new Promise((r) => { release = () => r(okRes()); })
    : okRes());
  const s = storage('b-serial');
  s.setItem('k', saved(1));
  await advance(36_500);
  s.setItem('k', saved(2));
  await advance(36_500);
  assert.equal(sends('b-serial').length, 1, '前の返事を待っている');
  release();
  await advance(500);
  assert.equal(sends('b-serial').length, 2);
  assert.equal(sends('b-serial')[1]!.body.p_events.length, 1, '送れた分は もう送らない');
});

test('送っている途中でも、画面を隠すときは すぐ送る', async () => {
  setup();
  respond = () => new Promise(() => {});
  const s = storage('b-hidden-busy');
  s.setItem('k', saved(1));
  await advance(36_500);
  s.setItem('k', saved(2));
  doc.visibilityState = 'hidden';
  listeners.visibilitychange!();
  assert.equal(sends('b-hidden-busy').length, 2);
  await advance(61_000);
});

test('fetchSanmonStatus は、未送信の分を送ってから読む', async () => {
  setup();
  const s = storage('b-sanmon');
  s.setItem('k', saved(1));
  const r = await fetchSanmonStatus(CFG, 'stu-batch-1');
  assert.ok(r.ok);
  assert.deepEqual(calls.slice(0, 3).map((c) => c.fn), ['sync_events', 'sync_skill_state', 'sanmon_status']);
});

test('fetchSanmonStatus: 送信が返ってこなくても、上限で読む', async () => {
  setup();
  respond = (c) => (c.fn.startsWith('sync_') ? new Promise(() => {}) : okRes());
  const s = storage('b-hang');
  s.setItem('k', saved(1));
  const p = fetchSanmonStatus(CFG, 'stu-batch-2');
  await advance(2000);
  assert.equal(calls.some((c) => c.fn === 'sanmon_status'), false, 'まだ待っている');
  await advance(1000);
  assert.equal(calls.some((c) => c.fn === 'sanmon_status'), true);
  assert.ok((await p).ok);
  await advance(61_000);
});

test('名乗りが変わったら、前の送信が終わっても 印を進めない', async () => {
  setup();
  let release = () => {};
  respond = () => new Promise((r) => { release = () => r(okRes()); });
  const logs = [{ id: 'e1', ts: 5000, skillId: 's1', moduleId: 'm', correct: true }];
  const p = flushEvents({ appId: 'b-race', ...CFG }, logs);
  map.set('lak_student_v1', JSON.stringify({ studentId: 'stu-new', joinCode: 'c', number: 1 }));
  clearSentMark('b-race');
  release();
  await p;
  assert.equal(getSentMark('b-race'), 0, '名乗った子の分として もう一度送る');
});

test('あとから始めた送信が先に終わっても、印は 後ろに戻らない', async () => {
  setup();
  const release: Array<() => void> = [];
  respond = () => new Promise((r) => release.push(() => r(okRes())));
  const log = (ts: number) => ({ id: `e${ts}`, ts, skillId: 's1', moduleId: 'm', correct: true });
  const older = flushEvents({ appId: 'b-max', ...CFG }, [log(1000)]);
  const newer = flushEvents({ appId: 'b-max', ...CFG }, [log(1000), log(2000)]);
  release[1]!(); await newer;
  release[0]!(); await older;
  assert.equal(getSentMark('b-max'), 2000);
});

test('失敗したら、次の機会に また送る', async () => {
  setup();
  respond = () => { throw new Error('offline'); };
  const s = storage('b-retry');
  s.setItem('k', saved(1));
  await advance(36_500);
  assert.equal(getSentMark('b-retry'), 0);
  respond = () => okRes();
  s.setItem('k', saved(2));
  await advance(36_500);
  assert.equal(sends('b-retry')[1]!.body.p_events.length, 2);
  assert.equal(getSentMark('b-retry'), 1001);
});

test('起動時の送りは 3秒後', async () => {
  setup();
  map.set('k', saved(1));
  const s = storage('b-start');
  s.getItem('k');
  await advance(2500);
  assert.equal(calls.length, 0);
  await advance(500);
  assert.equal(sends('b-start').length, 1);
});

test('debounceMs を渡したら 今までどおり（最後の書きこみから）。画面を隠したら すぐ送る', async () => {
  setup();
  const s = storage('b-explicit', { debounceMs: 5000 });
  for (let i = 1; i <= 4; i++) { s.setItem('k', saved(i)); await advance(3000); }
  assert.equal(sends('b-explicit').length, 0, '書きつづける間は のびる');
  await advance(2000);
  assert.equal(sends('b-explicit').length, 1);
  s.setItem('k', saved(5));
  doc.visibilityState = 'hidden';
  listeners.visibilitychange!();
  assert.equal(sends('b-explicit').length, 2);
});

test('スタミナが たりないと言われたら、たまった分を送ってから 1回だけ やりなおす（同じ event_id）', async () => {
  setup();
  const s = storage('b-spend');
  s.setItem('k', saved(1));
  const arrived = () => sends('b-spend').length > 0;
  respond = (c) => (c.fn === 'sanmon_spend'
    ? { ok: true, status: 200, json: async () => (arrived() ? { ok: true, stamina: 3 } : { ok: false, stamina: 0 }) }
    : okRes());
  const r = await spendStamina(CFG, 'stu', 'ev1', 2, 'catwars@div1');
  assert.equal(r.ok, true);
  const spends = calls.filter((c) => c.fn === 'sanmon_spend');
  assert.deepEqual(spends.map((c) => c.body.p_event_id), ['ev1', 'ev1']);
});

test('スタミナが たりているときは 記録の送信を 待たず、たまった分が無ければ やりなおさない', async () => {
  setup();
  const s = storage('b-spend2');
  s.setItem('k', saved(1));
  respond = (c) => (c.fn === 'sanmon_spend' ? { ok: true, status: 200, json: async () => ({ ok: true, stamina: 3 }) } : okRes());
  assert.equal((await spendStamina(CFG, 'stu', 'ev2', 2)).ok, true);
  assert.equal(sends('b-spend2').length, 0, 'まとめ送りのまま');
  await flushPendingSync();
  calls = [];
  respond = (c) => (c.fn === 'sanmon_spend' ? { ok: true, status: 200, json: async () => ({ ok: false, stamina: 0 }) } : okRes());
  assert.equal((await spendStamina(CFG, 'stu', 'ev3', 2)).ok, false);
  assert.equal(calls.length, 1);
});

test('fetchMyProgress は たまった分を 送ってから 読む', async () => {
  setup();
  const s = storage('b-prog');
  s.setItem('k', saved(1));
  await fetchMyProgress(CFG, 'stu');
  const order = calls.map((c) => c.fn);
  assert.equal(order.at(-1), 'my_skill_state');
  assert.ok(order.includes('sync_events'));
});
