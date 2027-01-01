import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unsentRows, rowHash, clearSkillSentMark } from './skillSent.js';
import { pushSkillState } from './push.js';
import { createSyncedStorage } from './storage.js';
import { clearStudent } from './student.js';
import { _resetOwnerForTest } from './owner.js';

function installLocalStorage() {
  _resetOwnerForTest();
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  return map;
}
const CFG = { appId: 'hitotsunohana', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
const named = (id: string) => localStorage.setItem('lak_student_v1', JSON.stringify({ studentId: id, joinCode: '4-2', number: 12 }));
const row = (skill_id: string, attempts = 3, corrects = 2, extra: object = {}) => ({ skill_id, attempts, corrects, ...extra });

test('rowHash: 中身が同じなら同じ・どの項目がちがっても別', () => {
  const base = row('a', 3, 2, { perfect_streak: 1, box: 2, next_due_ts: 100, last_ts: 50 });
  assert.equal(rowHash(base), rowHash({ ...base }));
  assert.equal(rowHash(row('a', 3, 2)), rowHash(row('b', 3, 2)), 'skill_id は鍵なのでハッシュには入れない');
  for (const diff of [{ attempts: 4 }, { corrects: 1 }, { perfect_streak: 2 }, { box: 3 }, { next_due_ts: 101 }, { last_ts: 51 }]) {
    assert.notEqual(rowHash(base), rowHash({ ...base, ...diff }), JSON.stringify(diff));
  }
  assert.equal(rowHash(row('a', 3, 2)), rowHash(row('a', 3, 2, { perfect_streak: 0, box: null })), '省略と 0/null は同じ');
});

test('unsentRows: 送れた行（commit した行）は、中身が同じなら次は のぞく', () => {
  installLocalStorage();
  const rows = [row('a'), row('b'), row('c')];
  const first = unsentRows('app', 's1', rows);
  assert.equal(first.rows.length, 3);
  first.commit();
  assert.equal(unsentRows('app', 's1', rows).rows.length, 0);
  const second = unsentRows('app', 's1', [row('a'), row('b', 4, 3), row('c'), row('d')]);
  assert.deepEqual(second.rows.map((r) => r.skill_id), ['b', 'd'], '変わった行と新しい行だけ');
});

test('unsentRows: commit しなければ（送れなかったら）覚えない', () => {
  installLocalStorage();
  unsentRows('app', 's1', [row('a')]); // commit しない
  assert.equal(unsentRows('app', 's1', [row('a')]).rows.length, 1);
});

test('unsentRows: 名乗りがちがえば ぜんぶ送る・アプリごとに別の覚え', () => {
  const map = installLocalStorage();
  unsentRows('app', 's1', [row('a')]).commit();
  assert.ok(map.has('lak_ss_sent_app'), 'キーは lak_ss_sent_<app>');
  assert.equal(unsentRows('app', 's2', [row('a')]).rows.length, 1, '別の子');
  assert.equal(unsentRows('app', null, [row('a')]).rows.length, 1, '名乗りなし');
  assert.equal(unsentRows('other', 's1', [row('a')]).rows.length, 1, '別のアプリ');
  clearSkillSentMark('app');
  assert.equal(unsentRows('app', 's1', [row('a')]).rows.length, 1, '消せば ぜんぶ');
});

test('unsentRows: 覚えが壊れていても ぜんぶ送る', () => {
  const map = installLocalStorage();
  map.set('lak_ss_sent_app', 'こわれたJSON');
  assert.equal(unsentRows('app', 's1', [row('a')]).rows.length, 1);
  map.set('lak_ss_sent_app', '{"s":"s1","h":null}');
  assert.equal(unsentRows('app', 's1', [row('a')]).rows.length, 1);
});

test('unsentRows: localStorage が使えなくても投げない（毎回ぜんぶ送る＝今までどおり）', () => {
  (globalThis as any).localStorage = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('denied'); },
    removeItem: () => { throw new Error('denied'); },
  };
  const u = unsentRows('app', 's1', [row('a')]);
  assert.equal(u.rows.length, 1);
  u.commit();
  assert.equal(unsentRows('app', 's1', [row('a')]).rows.length, 1);
});

test('pushSkillState: 同じ中身は2回目から送らない・変わった行だけ送る', async () => {
  installLocalStorage();
  named('s1');
  const bodies: any[] = [];
  (globalThis as any).fetch = async (_u: string, init: any) => {
    bodies.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => String(bodies.at(-1).p_rows.length) } as any;
  };
  const rows = [row('q1'), row('q2')];
  assert.deepEqual(await pushSkillState(CFG, rows), { ok: true, pushed: 2 });
  assert.deepEqual(await pushSkillState(CFG, rows), { ok: true, pushed: 0 });
  assert.equal(bodies.length, 1, '同じ中身は通信しない');
  const r = await pushSkillState(CFG, [row('q1'), row('q2', 4, 3)]);
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1].p_rows.map((x: any) => x.skill_id), ['q2']);
  assert.equal(bodies[1].p_student_id, 's1');
  assert.deepEqual(Object.keys(bodies[1]).sort(), ['p_app_id', 'p_device_key', 'p_rows', 'p_student_id'], 'サーバの引数は変えない');
  assert.deepEqual(r, { ok: true, pushed: 1 });
});

test('pushSkillState: 送れなかったら（HTTPエラー・ネット断）覚えず、次にまた送る', async () => {
  installLocalStorage();
  let mode: 'http' | 'net' | 'ok' = 'http', calls = 0;
  (globalThis as any).fetch = async () => {
    calls++;
    if (mode === 'net') throw new Error('offline');
    return mode === 'http' ? ({ ok: false, status: 504, text: async () => '' } as any) : ({ ok: true, status: 200, text: async () => '1' } as any);
  };
  assert.equal((await pushSkillState(CFG, [row('q1')])).ok, false);
  mode = 'net';
  assert.equal((await pushSkillState(CFG, [row('q1')])).ok, false);
  mode = 'ok';
  assert.deepEqual(await pushSkillState(CFG, [row('q1')]), { ok: true, pushed: 1 });
  assert.equal(calls, 3);
  assert.deepEqual(await pushSkillState(CFG, [row('q1')]), { ok: true, pushed: 0 });
  assert.equal(calls, 3);
});

test('pushSkillState: 名乗りが変わったら ぜんぶ送りなおす', async () => {
  installLocalStorage();
  const bodies: any[] = [];
  (globalThis as any).fetch = async (_u: string, init: any) => {
    bodies.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  const rows = [row('q1'), row('q2')];
  await pushSkillState(CFG, rows);              // 名乗りなし
  named('s1');
  await pushSkillState(CFG, rows);              // 名乗った → ぜんぶ
  assert.equal(bodies.length, 2);
  assert.equal(bodies[1].p_rows.length, 2);
  assert.equal(bodies[1].p_student_id, 's1');
  named('s2'); _resetOwnerForTest();
  await pushSkillState(CFG, rows);              // 別の子（画面を読みなおしたあと）→ ぜんぶ
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].p_student_id, 's2');
  assert.notEqual(bodies[2].p_device_key, bodies[1].p_device_key, '端末の番号も 子どもごと');
});

test('createSyncedStorage: 同じ中身は2回目から送らない・名乗りが変わったら ぜんぶ送る', async () => {
  installLocalStorage();
  named('s1');
  const bodies: any[] = [];
  (globalThis as any).fetch = async (_u: string, init: any) => {
    const b = JSON.parse(init.body);
    if (b.p_rows) bodies.push(b); // 出来事（flushEvents）の送信はここでは数えない
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  const s = createSyncedStorage({ appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 5 });
  const state = (n: number) => JSON.stringify({ state: { mastery: { a: { attempts: 1, corrects: 1 }, b: { attempts: n, corrects: n } } }, version: 2 });
  const wait = () => new Promise((r) => setTimeout(r, 30));
  s.setItem('k', state(1)); await wait();
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].p_rows.length, 2);
  s.setItem('k', state(1)); await wait();
  assert.equal(bodies.length, 1, '同じ中身は送らない');
  s.setItem('k', state(2)); await wait();
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1].p_rows.map((r: any) => r.skill_id), ['b'], '変わった行だけ');
  // 名乗りが変わる（けす→ 別の子）：サブスクライバが覚えを消し、新しい名乗りでぜんぶ送る
  clearStudent(); named('s2'); await wait(); _resetOwnerForTest();   // 画面を読みなおした
  s.setItem('k', state(2)); await wait();
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].p_rows.length, 2, '名乗りが変わったら ぜんぶ');
  assert.equal(bodies[2].p_student_id, 's2');
});
