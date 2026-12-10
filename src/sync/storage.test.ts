import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSyncable, toRows, createSyncedStorage, localAdapter } from './storage.js';
import { lookupSkill, skillLabel, listApps } from '../catalog/index.js';

/* ---------- localStorage の最小スタブ（Node には無いので用意する） ---------- */
function installLocalStorage() {
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  return map;
}

test('parseSyncable: persist の形から state を取り出す / 壊れていたら null', () => {
  assert.deepEqual(parseSyncable('{"state":{"mastery":{}},"version":2}'), { mastery: {} });
  assert.equal(parseSyncable('こわれたJSON'), null);
  assert.equal(parseSyncable(null), null);
});

test('toRows: mastery と review を1行にまとめる（device_key/app_id は行に入れない）', () => {
  const rows = toRows({
    mastery: { 'rel-perp': { attempts: 6, corrects: 5, perfectStreak: 2 } },
    review: { 'rel-perp': { box: 2, lastTs: 100, nextDueTs: 200 } },
  });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    skill_id: 'rel-perp', attempts: 6, corrects: 5, perfect_streak: 2,
    box: 2, next_due_ts: 200, last_ts: 100,
  });
});

test('toRows: review が無いスキルでも欠落させず null で送る', () => {
  const rows = toRows({ mastery: { 'rel-para': { attempts: 1, corrects: 0 } } });
  assert.equal(rows[0]!.box, null);
  assert.equal(rows[0]!.perfect_streak, 0);
});

test('設定が無ければ localAdapter と同じ＝今までどおり端末内だけで動く', () => {
  installLocalStorage();
  const s = createSyncedStorage({ appId: 'suihei' });
  assert.equal(s.getItem, localAdapter.getItem);
  s.setItem('k', 'v');
  assert.equal(s.getItem('k'), 'v');
});

test('同期ありでも、読み書きは localStorage に対して即座に効く（オフラインファースト）', async () => {
  const map = installLocalStorage();
  const calls: any[] = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  let synced: any = null;
  const s = createSyncedStorage({
    appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k',
    debounceMs: 5, onSync: (r) => { synced = r; },
  });
  const payload = JSON.stringify({ state: { mastery: { 'rel-perp': { attempts: 2, corrects: 2 } } }, version: 2 });
  s.setItem('suihei_progress_v1', payload);

  // 送信を待たずに、その場で端末から読めている
  assert.equal(map.get('suihei_progress_v1'), payload);
  assert.equal(calls.length, 0, 'デバウンス中はまだ送らない');

  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls.length, 1, 'デバウンス後に1回だけ送る');
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/sync_skill_state$/, 'テーブルではなくRPCへ送る');
  assert.equal(calls[0].body.p_app_id, 'suihei');
  assert.ok(calls[0].body.p_device_key, '端末IDが付く');
  assert.equal(calls[0].body.p_rows[0].skill_id, 'rel-perp');
  assert.deepEqual(synced, { ok: true, pushed: 1 });
});

test('サーバが受理した件数を報告する（巻き戻しで弾かれた行は含まれない）', async () => {
  installLocalStorage();
  (globalThis as any).fetch = async () => ({ ok: true, status: 200, text: async () => '0' }) as any;
  let synced: any = null;
  const s = createSyncedStorage({
    appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k',
    debounceMs: 5, onSync: (r) => { synced = r; },
  });
  s.setItem('k', JSON.stringify({ state: { mastery: { a: { attempts: 1, corrects: 1 } } } }));
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(synced, { ok: true, pushed: 0 }, '2件送っても受理0なら pushed は 0');
});

test('ネットが落ちていても setItem は投げない（学習を止めない）', async () => {
  installLocalStorage();
  (globalThis as any).fetch = async () => { throw new Error('offline'); };
  let synced: any = null;
  const s = createSyncedStorage({
    appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k',
    debounceMs: 5, onSync: (r) => { synced = r; },
  });
  s.setItem('k', JSON.stringify({ state: { mastery: { a: { attempts: 1, corrects: 1 } } } }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(synced.ok, false);
  assert.equal(synced.error, 'offline');
});

/* ---------- カタログ ---------- */
test('lookupSkill: 記号を人が読めるものに戻す', () => {
  const r = lookupSkill('suihei', 'rel-perp');
  assert.ok(r, 'rel-perp が引ける');
  assert.equal(r!.app_title, '垂直・平行と四角形');
  assert.equal(r!.module_title, 'すいちょく・平行はっけん');
  assert.match(r!.label, /垂直をみつける/);
});

test('lookupSkill: 未知の記号は null（黙って捨てない）', () => {
  assert.equal(lookupSkill('suihei', 'nope'), null);
  assert.equal(lookupSkill('unknown-app', 'rel-perp'), null);
});

test('skillLabel: カタログに無くても画面が空にならない', () => {
  assert.equal(skillLabel('suihei', 'nope'), 'nope');
});

test('誤概念が skillId に結びついている', () => {
  const r = lookupSkill('suihei', 'eh-diag');
  assert.ok(r!.misconceptions.length >= 3, 'eh-diag に誤概念が3件以上ぶら下がる');
  assert.ok(r!.misconceptions.some((m) => m.label.includes('長方形の対角線も垂直')));
});

test('listApps: 全単元が登録され、学年順にならぶ', () => {
  const apps = listApps();
  assert.ok(apps.length >= 10, `単元数 ${apps.length}`);
  const grades = apps.map((a) => a.grade);
  assert.deepEqual(grades, [...grades].sort((x, y) => x - y), '学年の昇順');
  assert.ok(apps.every((a) => a.skill_count > 0), '全単元にスキルがある');
  assert.ok(apps.every((a) => a.modules.length > 0), '全単元にモジュールがある');
});

test('skill_count が modules の実数と一致する（生成のとりこぼし検出）', () => {
  for (const a of listApps()) {
    const actual = a.modules.reduce((s, m) => s + m.skills.length, 0);
    assert.equal(actual, a.skill_count, `${a.app_id} の件数が食いちがう`);
  }
});

test('app_id と skill_id が全単元で一意（衝突すると別単元の記録が混ざる）', () => {
  const seen = new Set<string>();
  for (const a of listApps()) for (const m of a.modules) for (const s of m.skills) {
    const key = `${a.app_id}/${s.skill_id}`;
    assert.ok(!seen.has(key), `重複: ${key}`);
    seen.add(key);
  }
});

test('他単元の記号を引いても null（単元をまたいで混ざらない）', () => {
  assert.equal(lookupSkill('gaisu', 'rel-perp'), null);
  assert.ok(lookupSkill('suihei', 'rel-perp'));
});

test('接頭辞つきで記録される単元も正しく引ける（syousu の addsub-）', () => {
  const r = lookupSkill('syousu', 'addsub-add-basic');
  assert.ok(r, 'addsub-add-basic が引ける');
  assert.equal(r!.module_id, 'decimal-addsub');
});

test('算数と国語が同じ仕組みで並ぶ（教科を問わない）', () => {
  const subjects = new Set(listApps().map((a) => a.subject));
  assert.ok(subjects.has('算数'), '算数がある');
  assert.ok(subjects.has('国語'), '国語がある');
});

test('国語アプリも記号を引ける（設問ごと・場面ごと）', () => {
  const r = lookupSkill('hitotsunohana', 'q-1');
  assert.ok(r, 'q-1 が引ける');
  assert.equal(r!.module_title, '場面1 戦争中の日常');
  assert.match(r!.label, /設問1/);
});

test('起動時に、すでに端末に溜まっている記録を1回だけ送る', async () => {
  const map = installLocalStorage();
  // アプリを繋ぐ前から使っていた子の記録が、端末に残っている状態
  map.set('suihei_progress_v1', JSON.stringify({
    version: 2,
    state: { mastery: { 'rel-perp': { attempts: 40, corrects: 31 } } },
  }));
  const calls: any[] = [];
  (globalThis as any).fetch = async (_u: string, init: any) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  const s = createSyncedStorage({
    appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 5,
  });

  s.getItem('suihei_progress_v1');          // persist の復元で呼ばれる
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls.length, 1, '起動時に1回送る');
  assert.equal(calls[0].p_rows[0].attempts, 40, '溜まっていた分がそのまま送られる');

  s.getItem('suihei_progress_v1');          // 2回目以降の読み出しでは送らない
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls.length, 1, '読み出すたびには送らない');
});

test('端末が空なら、起動時には送らない', async () => {
  installLocalStorage();
  let called = false;
  (globalThis as any).fetch = async () => { called = true; return { ok: true } as any; };
  const s = createSyncedStorage({
    appId: 'suihei', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 5,
  });
  s.getItem('suihei_progress_v1');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(called, false);
});

test('国語7単元が登録され、それぞれ違う切り口で並ぶ', () => {
  const kokugo = listApps().filter((a) => a.subject === '国語');
  assert.equal(kokugo.length, 7);
  assert.ok(lookupSkill('yujo', 'q-1'), '友情のかべ新聞も設問で引ける');
  // 物語文・説明文は設問ごと、つなぎ言葉はカテゴリ×難易度
  assert.ok(lookupSkill('upandloose', 'q-1'), '説明文は設問で引ける');
  assert.ok(lookupSkill('kougeihin', 'q-50'), '未来につなぐ工芸品も設問で引ける');
  const t = lookupSkill('tsunagi', 'gyakusetsu-normal');
  assert.ok(t, 'つなぎ言葉はカテゴリ×難易度で引ける');
  assert.match(t!.module_title, /逆接/);
});

/* ---------- 出来事の送信（アプリ側は無改修で届く） ---------- */

test('保存のたびに、到達状況と一緒に「いつ何をやったか」も送る', async () => {
  installLocalStorage();
  const calls: any[] = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  const s = createSyncedStorage({
    appId: 'ev-storage', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 5,
  });
  s.setItem('k', JSON.stringify({
    state: {
      mastery: { 'meaning-man': { attempts: 2, corrects: 1 } },
      logs: [{ id: 'L1', ts: 1700, skillId: 'meaning-man', moduleId: 'meaning', correct: true, label: '約何万で' }],
    },
  }));
  await new Promise((r) => setTimeout(r, 30));

  const state = calls.filter((c) => c.url.endsWith('/sync_skill_state') && c.body.p_app_id === 'ev-storage');
  const events = calls.filter((c) => c.url.endsWith('/sync_events') && c.body.p_app_id === 'ev-storage');
  assert.equal(state.length, 1, '到達状況は今までどおり送る');
  assert.equal(events.length, 1, '出来事も送る');
  assert.equal(events[0].body.p_events[0].event_id, 'L1');
  assert.equal(events[0].body.p_events[0].label, '約何万で');
});

test('logs が無いアプリでも壊れない（出来事は送らないだけ）', async () => {
  installLocalStorage();
  const calls: any[] = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  const s = createSyncedStorage({
    appId: 'no-logs', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 5,
  });
  s.setItem('k', JSON.stringify({ state: { mastery: { a: { attempts: 1, corrects: 1 } } } }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls.filter((c) => c.url.endsWith('/sync_events') && c.body.p_app_id === 'no-logs').length, 0);
  assert.equal(calls.filter((c) => c.url.endsWith('/sync_skill_state') && c.body.p_app_id === 'no-logs').length, 1);
});

test('toRows: れんぞくノーミスが正解数を超える状態は、正解数にそろえて送る（1問で熟達にならない）', () => {
  const rows = toRows({
    mastery: {
      // ほかの端末の数（5）を種にして数え始めた端末の状態（attempts 1・perfectStreak 5）
      seeded: { attempts: 1, corrects: 1, perfectStreak: 5 },
      four: { attempts: 4, corrects: 4, perfectStreak: 5 },
      missed: { attempts: 5, corrects: 3, perfectStreak: 5 },
      // 本当に熟達している記録は そのまま
      real: { attempts: 34, corrects: 32, perfectStreak: 5 },
    },
  });
  const by = Object.fromEntries(rows.map((r) => [r.skill_id, r.perfect_streak]));
  assert.deepEqual(by, { seeded: 1, four: 4, missed: 3, real: 5 });
});

test('toRows: どんな状態でも perfect_streak <= corrects <= attempts（サーバに不正な組み合わせを送らない）', () => {
  const mastery: Record<string, { attempts: number; corrects: number; perfectStreak?: number }> = {};
  let n = 0;
  for (let attempts = 0; attempts <= 8; attempts++) {
    for (let corrects = 0; corrects <= attempts; corrects++) {
      for (const perfectStreak of [undefined, 0, 1, 2, 5, 9]) {
        mastery[`s${n++}`] = { attempts, corrects, perfectStreak };
      }
    }
  }
  for (const r of toRows({ mastery })) {
    assert.ok(r.perfect_streak >= 0);
    assert.ok(r.perfect_streak <= r.corrects, `${r.skill_id}: streak ${r.perfect_streak} > corrects ${r.corrects}`);
    assert.ok(r.corrects <= r.attempts);
  }
});

test('createSyncedStorage: 起動時に送る全量でも、れんぞくノーミス5が1問で届かない', async () => {
  const map = installLocalStorage();
  const calls: any[] = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async () => '1' } as any;
  };
  map.set('k', JSON.stringify({ state: { mastery: { 'sumdiff-sub': { attempts: 1, corrects: 1, perfectStreak: 5 } }, review: {} }, version: 3 }));
  const s = createSyncedStorage({ appId: 'gaisu', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 5 });
  s.getItem('k');
  await new Promise((r) => setTimeout(r, 40));
  const rpc = calls.find((c) => /sync_skill_state$/.test(c.url));
  assert.ok(rpc, 'sync_skill_state が呼ばれる');
  assert.equal(rpc.body.p_rows[0].perfect_streak, 1);
  // 端末の保存そのものは書きかえない（子どもの記録は消さない）
  assert.equal(JSON.parse(map.get('k')!).state.mastery['sumdiff-sub'].perfectStreak, 5);
});
