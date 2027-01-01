import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTrial, endTrial, hashHasTrial, trialBlockedByStudent, _resetTrialForTest } from './trialMode.js';
import { _resetOpenCacheForTest } from './openCache.js';
import { getStudent, resolveStudent, clearStudent } from './student.js';
import { createSyncedStorage } from './storage.js';
import { saveTrial, loadTrials, flushTrials } from '../trial/index.js';
import { flushEvents, getSentMark } from './events.js';
import { pushSkillState } from './push.js';
import { trialAllows, _setPortalConfigForTest, buildTrialUrl, loadPortalConfig, getPortalConfig, isPortalConfigUnavailable, fetchTrialApps } from './portalConfig.js';
import { trialFamilyOf, mathTrialKey, TRIAL_FEATURE_SETS } from './trialFeatures.js';

function stubStorage() {
  const mk = () => {
    const map = new Map<string, string>();
    return { map, api: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } };
  };
  const ls = mk(); const ss = mk();
  (globalThis as any).localStorage = ls.api;
  (globalThis as any).sessionStorage = ss.api;
  return { ls: ls.map, ss: ss.map };
}

function stubLocation(hash: string) {
  const loc = { hash, pathname: '/', search: '', origin: 'https://app.example' };
  (globalThis as any).location = loc;
  (globalThis as any).history = { replaceState: (_a: unknown, _b: string, url: string) => { loc.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } };
  return loc;
}

function clearEnv() {
  delete (globalThis as any).location;
  delete (globalThis as any).history;
  _resetTrialForTest();
  _setPortalConfigForTest(null);
  _resetOpenCacheForTest();
}

test('hashHasTrial: #trial・#trial=1・ほかと並んだ trial を受け取る', () => {
  assert.equal(hashHasTrial('#trial'), true);
  assert.equal(hashHasTrial('#trial=1'), true);
  assert.equal(hashHasTrial('#c=4-2&trial'), true);
  assert.equal(hashHasTrial('#c=4-2&n=12'), false);
  assert.equal(hashHasTrial(''), false);
  assert.equal(hashHasTrial('#trials'), false);
});

test('#trial で開くと体験中になり、URL から消え、同じタブでは覚えている', () => {
  const { ss } = stubStorage();
  const loc = stubLocation('#trial');
  _resetTrialForTest();
  assert.equal(isTrial(), true);
  assert.equal(loc.hash, '', '#trial は URL から消す');
  assert.equal(ss.get('lak_trial_v1'), '1');
  _resetTrialForTest();
  assert.equal(isTrial(), true, '読みなおしても（同じタブなら）体験中のまま');
  clearEnv();
});

test('ブラウザ以外・#trial なしでは体験中にならない', () => {
  stubStorage();
  clearEnv();
  assert.equal(isTrial(), false);
  stubLocation('#c=4-2&n=12');
  _resetTrialForTest();
  assert.equal(isTrial(), false);
  clearEnv();
});

test('名乗っていない端末の体験中は、名乗っていない扱い（学級の記録にさわらない）', () => {
  stubStorage();
  clearEnv();
  stubLocation('#trial');
  _resetTrialForTest();
  assert.equal(isTrial(), true);
  assert.equal(getStudent(), null);
  assert.equal(trialBlockedByStudent(), false);
  clearEnv();
});

test('学級コードで名乗った端末では、#trial を開いても体験にならない（名乗りはそのまま・URL から消す・止めたことが分かる）', () => {
  const { ls, ss } = stubStorage();
  ls.set('lak_student_v1', JSON.stringify({ studentId: 's1', joinCode: '4-2', number: 12 }));
  clearEnv();
  const loc = stubLocation('#trial');
  _resetTrialForTest();
  assert.equal(isTrial(), false, '名乗りのある端末は体験にしない');
  assert.equal(getStudent()?.studentId, 's1', '名乗りはそのまま（ふつうの名乗り）');
  assert.equal(trialBlockedByStudent(), true, '止めたことが SOL の入口に分かる');
  assert.equal(loc.hash, '', '#trial は URL から消す');
  assert.equal(ss.get('lak_trial_v1'), undefined, '体験のしるしは付けない');
  clearEnv();
});

test('名乗りのある端末では、ほかの値と並んだ trial（#c=..&trial）も、前に付けた体験のしるしも 効かない', () => {
  const { ls, ss } = stubStorage();
  ls.set('lak_student_v1', JSON.stringify({ studentId: 's1', joinCode: '4-2', number: 12 }));
  clearEnv();
  const loc = stubLocation('#c=4-2&trial');
  _resetTrialForTest();
  assert.equal(isTrial(), false);
  assert.equal(loc.hash, '#c=4-2', 'trial だけ消す');
  // 体験のタブだったところに、あとから名乗りができた（別のタブで名乗った）→ 読みなおすと体験をやめる
  ss.set('lak_trial_v1', '1');
  stubLocation('');
  _resetTrialForTest();
  assert.equal(isTrial(), false);
  assert.equal(ss.get('lak_trial_v1'), undefined);
  assert.equal(trialBlockedByStudent(), true);
  clearEnv();
});

test('名乗りが壊れている・名乗りのない端末は、これまでどおり体験できる（先生の端末・説明会）', () => {
  const { ls } = stubStorage();
  ls.set('lak_student_v1', '{broken');
  clearEnv();
  stubLocation('#trial');
  _resetTrialForTest();
  assert.equal(isTrial(), true);
  clearEnv();
  ls.set('lak_student_v1', JSON.stringify({ joinCode: '4-2' }));
  stubLocation('#trial');
  _resetTrialForTest();
  assert.equal(isTrial(), true, 'studentId が無いものは名乗りではない');
  clearEnv();
});

test('体験中は答えを送らず、送ったことにして進める（あとで名乗っても体験の分は送られない）', async () => {
  stubStorage();
  stubLocation('#trial');
  _resetTrialForTest();
  let calls = 0;
  (globalThis as any).fetch = async () => { calls++; return { ok: true, text: async () => '1' } as any; };
  const cfg = { appId: 'trial-test', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
  const r = await flushEvents(cfg, [{ id: 'a', ts: 5000, skillId: 's', moduleId: 'm', correct: true }]);
  assert.equal(r.pushed, 0);
  assert.equal(calls, 0, 'サーバに送らない');
  assert.equal(getSentMark('trial-test'), 5000, '送ったことにして進める');
  const p = await pushSkillState(cfg, [{ skill_id: 's', attempts: 1, corrects: 1 } as any]);
  assert.equal(p.pushed, 0);
  assert.equal(calls, 0);
  clearEnv();
});

test('trialAllows: 体験中でなければ いつも使える。体験中は false の項目だけ閉じる。設定が無ければ使える', () => {
  stubStorage();
  clearEnv();
  _setPortalConfigForTest({ requireJoin: false, appId: 'gaisu', trialListed: true, trialFeatures: { boss: false } });
  assert.equal(trialAllows('boss'), true, '体験中でない');
  stubLocation('#trial');
  _resetTrialForTest();
  assert.equal(trialAllows('boss'), false);
  assert.equal(trialAllows('practice'), true, 'キーが無い＝使える');
  assert.equal(trialAllows(null), true);
  _setPortalConfigForTest(null);
  assert.equal(trialAllows('boss'), true, 'まだ読んでいる途中＝止めない');
  clearEnv();
});

test('体験の設定が読めず、きょうの覚えも無いときは、体験の項目を閉じる（通信障害で開けない）', async () => {
  stubStorage();
  clearEnv();
  stubLocation('#trial');
  _resetTrialForTest();
  (globalThis as any).fetch = async () => { throw new Error('offline'); };
  assert.equal(isPortalConfigUnavailable(), false, '読むまでは分からない');
  const c = await loadPortalConfig({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' });
  assert.equal(c, null);
  assert.equal(isPortalConfigUnavailable(), true);
  assert.equal(trialAllows('practice'), false, '設定が読めない＝ぜんぶ閉じる');
  assert.equal(trialAllows('boss'), false);
  // あとで読めたら、設定どおりに
  (globalThis as any).fetch = async () => ({ ok: true, json: async () => ({ require_join: false, app_id: 'x', trial_listed: true, trial_features: { boss: false } }) });
  await loadPortalConfig({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' }, { force: true });
  assert.equal(isPortalConfigUnavailable(), false);
  assert.equal(trialAllows('practice'), true);
  assert.equal(trialAllows('boss'), false);
  clearEnv();
});

test('loadPortalConfig: サーバの値を読み、端末に覚える。読めなければ きょうの覚えの値のまま', async () => {
  const { ls } = stubStorage();
  stubLocation('');
  clearEnv();
  stubLocation('');
  _resetTrialForTest();
  let body: any = null;
  let calls = 0;
  (globalThis as any).fetch = async (_u: string, init: any) => {
    calls++;
    body = JSON.parse(init.body);
    return { ok: true, json: async () => ({ require_join: true, app_id: 'gaisu', trial_listed: false, trial_features: { test: false } }) } as any;
  };
  const cfg = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
  const c = await loadPortalConfig(cfg);
  assert.deepEqual(body, { p_origin: 'https://app.example' });
  assert.deepEqual(c, { requireJoin: true, appId: 'gaisu', trialListed: false, trialFeatures: { test: false } });
  assert.ok([...ls.keys()].some((k) => k.startsWith('lak_open_v1|cfg|')), '端末に覚える');
  // 60秒以内は通信しない
  await loadPortalConfig(cfg);
  assert.equal(calls, 1);
  (globalThis as any).fetch = async () => { throw new Error('offline'); };
  const d = await loadPortalConfig(cfg, { force: true });
  assert.equal(d, null);
  assert.equal(getPortalConfig()?.requireJoin, true, '通信が切れても きょうの値');
  assert.equal(isPortalConfigUnavailable(), false);
  clearEnv();
});

test('fetchTrialApps: 読めなければ きょう読めた一覧。無ければ null', async () => {
  stubStorage();
  clearEnv();
  const cfg = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' };
  (globalThis as any).fetch = async () => { throw new Error('offline'); };
  assert.equal(await fetchTrialApps(cfg), null);
  _resetOpenCacheForTest();
  (globalThis as any).fetch = async () => ({ ok: true, json: async () => [{ app_id: 'gaisu', title: 'がい数', subject: '算数', grade: 4, url: 'https://g' }] });
  const a = await fetchTrialApps(cfg);
  assert.equal(a?.[0]?.appId, 'gaisu');
  (globalThis as any).fetch = async () => { throw new Error('offline'); };
  const b = await fetchTrialApps(cfg, { force: true });
  assert.equal(b?.[0]?.appId, 'gaisu', '読めなくても、きょう読めた一覧');
  clearEnv();
});

test('体験のリンク・種類・算数の画面のキー', () => {
  assert.equal(buildTrialUrl('https://syo4-gaisu.vercel.app/'), 'https://syo4-gaisu.vercel.app/#trial');
  assert.equal(buildTrialUrl('https://a.vercel.app/#c=1&n=2'), 'https://a.vercel.app/#trial');
  assert.equal(trialFamilyOf('gongitsune'), 'kokugo');
  assert.equal(trialFamilyOf('eigo4'), 'eigo');
  assert.equal(trialFamilyOf('sanmon'), 'sanmon');
  assert.equal(trialFamilyOf('tsunagi'), 'whole');
  assert.equal(trialFamilyOf('gaisu'), 'math');
  // CAT-WARS は算数の4つ（練習・本番テスト…）ではなく、ホームの入口の3つ（2026-11-16 CW-5c）
  assert.equal(trialFamilyOf('catwars'), 'catwars');
  assert.deepEqual(TRIAL_FEATURE_SETS.catwars.map((f) => f.key), ['sortie', 'army', 'collection']);
  assert.equal(mathTrialKey('BOSS'), 'boss');
  assert.equal(mathTrialKey('REFLECT'), 'test');
  assert.equal(mathTrialKey('HUB'), null);
  assert.ok(!TRIAL_FEATURE_SETS.sanmon.some((f) => f.key === 'class_duel'), 'クラス対戦は体験では いつも閉じるので一覧に出さない');
});

/** 体験 → 読みなおして ふつうに開く → 名乗る。体験の分が その子の記録として送られないこと（2027-01-01） */
test('体験中の記録は別の場所にしまい、あとで名乗っても送らない。体験の前の分は 送る', async () => {
  const { ls, ss } = stubStorage();
  const calls: { fn: string; body: any }[] = [];
  (globalThis as any).fetch = async (u: string, o: any) => {
    const fn = u.split('/').pop()!;
    if (fn === 'resolve_student') return new Response('"S1"');
    calls.push({ fn, body: JSON.parse(o.body) });
    return new Response('1');
  };
  const cfg = { appId: 'taiken-test', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k', debounceMs: 2 };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const state = (id: string, ts: number) => JSON.stringify({ state: {
    logs: [{ id, ts, skillId: id, moduleId: 'm', correct: true }], mastery: { [id]: { attempts: 1, corrects: 1, perfectStreak: 1 } },
  } });
  const floor = { mode: '極限', floor: 1, floors: 10, score: 1, soloComplete: false } as any;
  ls.set('p_v1', state('before', 1000)); // 体験の前に、コードなしで といた分

  stubLocation('#trial');
  _resetTrialForTest();
  const inTrial = createSyncedStorage(cfg);
  assert.equal(inTrial.getItem('p_v1'), null, '体験は まっさらから（ふつうの記録を 見せない・さわらない）');
  inTrial.setItem('p_v1', state('taiken', 5000));
  await saveTrial(cfg, floor);
  await wait(20);
  assert.equal(calls.length, 0, '体験中は 送らない');
  assert.equal(getSentMark('taiken-test'), 0, '「どこまで送れたか」の印に さわらない');
  assert.match(String(inTrial.getItem('p_v1')), /taiken/, '体験の記録は 端末に のこる');
  assert.equal(loadTrials('taiken-test').length, 1);

  stubLocation('');
  ss.clear();
  _resetTrialForTest();
  const normal = createSyncedStorage(cfg);
  assert.match(String(normal.getItem('p_v1')), /before/);
  assert.equal(loadTrials('taiken-test').length, 0, '階段の体験の分も 見えない');
  const r = await resolveStudent(cfg, 'DEMO', 1);
  assert.equal(r.ok, true);
  await flushTrials(cfg);
  await wait(20);
  normal.setItem('p_v1', state('before', 1000));
  await wait(20);
  const sent = JSON.stringify(calls);
  assert.match(sent, /before/, '体験の前の分は 送る');
  assert.doesNotMatch(sent, /taiken"|trial-kyokugen/, '体験の分は 送らない');
  clearStudent();
  clearEnv();
});

test('体験を おわるとき、読みなおすまでは 体験中のまま（閉じるときの書きこみが ふつうの記録に入らない）', () => {
  const { ls, ss } = stubStorage();
  stubLocation('#trial');
  _resetTrialForTest();
  const st = createSyncedStorage({ appId: 'taiken-end', supabaseUrl: 'https://x.supabase.co', supabaseKey: 'k' });
  st.setItem('q', '1');
  let reloaded = 0;
  (globalThis as any).location.reload = () => { reloaded++; };
  endTrial();
  st.setItem('q', '2');
  assert.equal(reloaded, 1);
  assert.equal(ls.get('q'), undefined);
  assert.equal(ls.get('q__taiken'), '2');
  assert.equal(ss.get('lak_trial_v1'), undefined, '読みなおしたら ふつうにもどる');
  clearEnv();
});
