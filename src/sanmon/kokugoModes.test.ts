import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchSanmonModes, isModeOpen, modeLockMessage, offlineModes, unavailableModes, reportLockHit, schoolHoursOf,
  KOKUGO_MODES, KOKUGO_SCHOOL_HOURS_MODES, KOKUGO_STUDENT_LOCK_MESSAGE, SANMON_MODES, SCHOOL_HOURS_MODES, MODES_UNAVAILABLE_MESSAGE,
  type SanmonModes, type SanmonSchoolHours,
} from './index.js';
import { TRIAL_FEATURE_SETS, trialFamilyOf } from '../sync/trialFeatures.js';
import { _resetOpenCacheForTest } from '../sync/openCache.js';

beforeEach(() => _resetOpenCacheForTest());

const jst = (s: string) => new Date(`${s}+09:00`);
const hours = (over: Partial<SanmonSchoolHours> = {}): SanmonSchoolHours => ({
  enabled: true, active: true, start: '08:00', end: '15:30', modes: ['kc_world'], base: { catwars: false, cw_versus: false }, ...over,
});

test('KOKUGO-CRAFT：書いていなければ開く。SANMON のモードの一覧には まざらない', () => {
  for (const m of KOKUGO_MODES) assert.equal(isModeOpen({}, m.key), true, m.key);
  assert.equal(isModeOpen({ kc_book: false }, 'kc_book'), false);
  assert.ok(!SANMON_MODES.some((m) => m.key.startsWith('kc_')));
  assert.ok(!(SCHOOL_HOURS_MODES as readonly string[]).some((k) => k.startsWith('kc_')));
  assert.deepEqual([...KOKUGO_SCHOOL_HOURS_MODES], ['kc_world']);
});

test('授業の時間は せかいの文。ことばの本が開いていれば そう言う。SANMON の平日モードでは閉じない', () => {
  const m: SanmonModes = { kc_world: false, kc_book: true, _kokugo_hours: hours({ end: '14:00' }) };
  assert.equal(modeLockMessage(m, 'kc_world'), 'いまは じゅぎょうの じかん。14:00から せかいに はいれるよ（ことばの本は できるよ）');
  assert.equal(modeLockMessage({ ...m, kc_book: false }, 'kc_world'), 'いまは じゅぎょうの じかん。14:00から せかいに はいれるよ');
  assert.equal(modeLockMessage(m, 'kc_book'), null);
  assert.equal(schoolHoursOf({ _school_hours: hours() }, 'kc_world'), undefined);
  // 先生が閉じている（base で閉じ）なら 時間の文は出さない
  assert.equal(modeLockMessage({ kc_world: false, _kokugo_hours: hours({ base: { kc_world: false } }) }, 'kc_world'), '先生が まだ ひらいていないよ');
});

test('番号ごとの停止は せかいだけ。文は「せんせいと おはなししてね」', () => {
  const m: SanmonModes = { kc_world: false, kc_book: true, _kokugo_student_lock: true };
  assert.equal(modeLockMessage(m, 'kc_world'), KOKUGO_STUDENT_LOCK_MESSAGE);
  assert.equal(modeLockMessage(m, 'kc_book'), null);
  assert.equal(modeLockMessage(m, 'adventure'), null);
  assert.equal(isModeOpen(offlineModes({ ...m, _kokugo_hours: hours() }, jst('2026-12-23T20:00:00')), 'kc_world'), false, '時間では開かない');
});

test('通信が切れたとき：KOKUGO の時間は 端末の時計でやりなおす。ほかのゲームの時間は KOKUGO に効かない', () => {
  const cached: SanmonModes = {
    adventure: true, kc_world: true, kc_book: true,
    _school_hours: { enabled: true, active: false, start: '08:00', end: '10:00', modes: ['adventure'], base: { kc_world: false } },
    _kokugo_hours: hours({ active: false, start: '12:00', end: '15:30' }),
  };
  const am = offlineModes(cached, jst('2026-12-23T09:00:00'));
  assert.equal(isModeOpen(am, 'adventure'), false);
  assert.equal(isModeOpen(am, 'kc_world'), true, 'SANMON の base は KOKUGO に使わない');
  const pm = offlineModes(cached, jst('2026-12-23T13:00:00'));
  assert.equal(isModeOpen(pm, 'kc_world'), false);
  assert.equal(isModeOpen(pm, 'kc_book'), true);
  const after = offlineModes({ ...cached, kc_world: false, _kokugo_hours: hours() }, jst('2026-12-23T16:00:00'));
  assert.equal(isModeOpen(after, 'kc_world'), true, '放課後は もどる');
});

test('読めず 覚えも無いとき：せかいは閉じ、ことばの本は開く', async () => {
  const m = unavailableModes();
  assert.equal(isModeOpen(m, 'kc_world'), false);
  assert.equal(isModeOpen(m, 'kc_book'), true);
  assert.equal(modeLockMessage(m, 'kc_world'), MODES_UNAVAILABLE_MESSAGE);
  (globalThis as any).fetch = async () => { throw new Error('offline'); };
  const r = await fetchSanmonModes({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'pk' }, 'kc-s1');
  assert.ok(r.ok);
  assert.equal(isModeOpen((r as { modes: SanmonModes }).modes, 'kc_world'), false);
});

test('押した回数は kc_world も送れる', async () => {
  let body = '';
  (globalThis as any).fetch = async (_u: string, i: { body: string }) => { body = i.body; return { ok: true, json: async () => true }; };
  await reportLockHit({ supabaseUrl: 'https://x.supabase.co', supabaseKey: 'pk' }, 's1', 'kc_world');
  assert.deepEqual(JSON.parse(body), { p_student_id: 's1', p_mode: 'kc_world' });
});

test('体験版の項目：kokugo-craft は せかい・ことばの本。本文のある国語の単元（kokugo）とは別', () => {
  assert.equal(trialFamilyOf('kokugo-craft'), 'kokugo-craft');
  assert.deepEqual(TRIAL_FEATURE_SETS['kokugo-craft'].map((f) => f.key), ['world', 'book']);
  assert.equal(trialFamilyOf('gongitsune'), 'kokugo');
});
