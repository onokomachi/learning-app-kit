import { test } from 'node:test';
import assert from 'node:assert/strict';
import { _resetOwnerForTest, pageOwner, studentStorage } from './owner.js';
import { createSyncedStorage } from './storage.js';
import { createPusher } from './push.js';
import { clearStudent, resolveStudent, claimDevice, _resetStudentListenersForTest } from './student.js';
import { loadTrials, saveTrial, flushTrials } from '../trial/index.js';

/** 1台の端末。open() が「画面を読みなおす」 */
function device(old: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(old));
  const sent: { fn: string; body: any }[] = [];
  let reloads = 0;
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k),
  };
  (globalThis as any).fetch = async (u: string, init: any) => {
    const fn = u.split('/').pop()!; const body = JSON.parse(init.body); sent.push({ fn, body });
    const id = body.p_number !== undefined ? `s${body.p_number}` : 1;
    return { ok: true, status: 200, json: async () => (fn === 'claim_device' ? {} : id), text: async () => '1' } as any;
  };
  (globalThis as any).location = { hash: '', reload: () => { reloads++; } };
  const cfg = { appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
  return {
    map, sent, cfg, reloads: () => reloads,
    open() { _resetOwnerForTest(); _resetStudentListenersForTest(); return createSyncedStorage({ ...cfg, debounceMs: 5 }); },
    join: async (n: number) => { const r = await resolveStudent(cfg, '4-2', n); assert.ok(r.ok, JSON.stringify(r)); },
    skills: (sid: string | null) => sent.filter((s) => s.fn === 'sync_skill_state' && s.body.p_student_id === sid).flatMap((s) => s.body.p_rows.map((r: any) => r.skill_id)),
    events: (sid: string | null) => sent.filter((s) => s.fn === 'sync_events' && s.body.p_student_id === sid).flatMap((s) => s.body.p_events.map((r: any) => r.event_id)),
  };
}
const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const save = (id: string) => JSON.stringify({ state: { mastery: { [id]: { attempts: 1, corrects: 1 } }, logs: [{ id: `e-${id}`, ts: Date.now(), skillId: id, moduleId: 'm', correct: true }] }, version: 1 });

test('番号を A → B に変えても、A の記録は B のものにならない・A にもどると もとのまま', async () => {
  const d = device();
  let s = d.open(); s.getItem('p'); await d.join(1);
  s.setItem('p', save('qa')); await wait();
  assert.deepEqual(d.events('s1'), ['e-qa']);
  const keyA = d.sent.find((x) => x.fn === 'sync_events')!.body.p_device_key;

  await d.join(2); await wait(450);
  assert.equal(d.reloads(), 1, '画面を読みなおす');
  s = d.open();
  assert.equal(s.getItem('p'), null, 'B は まっさら');
  s.setItem('p', save('qb')); await wait();
  assert.deepEqual(d.events('s2'), ['e-qb']); assert.deepEqual(d.skills('s2'), ['qb']);
  assert.notEqual(d.sent.at(-1)!.body.p_device_key, keyA, 'サーバの行も まざらない');

  await d.join(1); await wait(450); s = d.open();
  assert.equal(s.getItem('p'), d.map.get('p')); assert.match(String(s.getItem('p')), /qa/);
  await wait();
});

test('前からある記録は 動かさず、いま名乗っている子のもの', () => {
  const d = device({ p: 'OLD', lak_device_key_v1: 'dev', lak_student_v1: JSON.stringify({ studentId: 's1', joinCode: '4-2', number: 1 }) });
  assert.equal(d.open().getItem('p'), 'OLD');
  assert.equal(pageOwner().deviceKey, 'dev'); assert.equal(pageOwner().slot, '');
});

test('名乗る前の分は はじめて名乗った子のもの（読みなおさない）・「けす」のあとの分は 前の子と まざらない', async () => {
  const d = device();
  let s = d.open(); s.setItem('p', save('q0')); await wait();
  await d.join(1); await wait(450);
  assert.equal(d.reloads(), 0); assert.deepEqual(d.events('s1'), ['e-q0']);
  clearStudent(); await wait(450); assert.equal(d.reloads(), 1);
  s = d.open(); assert.equal(s.getItem('p'), null); s.setItem('p', save('qx')); await wait();
  assert.deepEqual(d.events(null), ['e-q0', 'e-qx']);
  await d.join(2); await wait(450);
  assert.equal(d.reloads(), 1, '同じ場所のまま'); assert.match(String(s.getItem('p')), /qx/);
  await claimDevice(d.cfg);
  assert.equal(d.sent.at(-1)!.body.p_device_key, pageOwner().deviceKey);
  assert.ok(!d.events('s2').includes('e-q0'));
});

test('「けす」のあとの分は、もとの子が もどっても その子のものにしない', async () => {
  const d = device(); d.open().getItem('p'); await d.join(1);
  clearStudent(); d.open().setItem('p', save('qx')); await wait();
  await d.join(1); await wait(450);
  assert.match(String(d.open().getItem('p') ?? 'none'), /none/); await wait();
  assert.ok(!d.events('s1').includes('e-qx'));
});

test('切りかえた直後（読みなおす前）の書きこみ・まだ送っていない分は 前の子の名前で送る', async () => {
  const d = device(); const s = d.open(); s.getItem('p'); await d.join(1);
  s.setItem('p', save('qa')); await d.join(2); s.setItem('p', save('qa2')); await wait();
  assert.deepEqual(d.events('s2'), []); assert.deepEqual(d.skills('s2'), []);
  assert.ok(d.events('s1').includes('e-qa2')); assert.match(d.map.get('p')!, /qa2/);
});

test('まだ記録を持っていないページは、読みなおさずに 新しい子のものになる', async () => {
  const d = device(); d.open(); await d.join(1); pageOwner(); await d.join(2); await wait(450);
  assert.equal(d.reloads(), 0); assert.equal(pageOwner().studentId, 's2');
});

test('createPusher・実力の階段・studentStorage も 子どもごと', async () => {
  const d = device(); d.open(); await d.join(1);
  const push = createPusher(d.cfg, 5); push([{ skill_id: 'q-1', attempts: 1, corrects: 1 }]); await wait();
  studentStorage.setItem('wrongLog', 'A');
  await saveTrial(d.cfg, { mode: '極限', floor: 2, floors: 5, score: 10, soloComplete: false } as any);
  await d.join(2); await wait(450);
  assert.deepEqual(d.skills('s2'), []);
  d.open();
  assert.equal(studentStorage.getItem('wrongLog'), null); assert.equal(loadTrials('suihei').length, 0);
  const n = d.sent.length; await flushTrials(d.cfg); assert.equal(d.sent.length, n, 'A の段は B で送らない');
  await d.join(1); d.open();
  assert.equal(studentStorage.getItem('wrongLog'), 'A'); assert.equal(loadTrials('suihei').length, 1);
});
