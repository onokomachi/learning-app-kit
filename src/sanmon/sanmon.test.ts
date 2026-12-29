import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SANMON_TRIAL_RULES, sanmonTrialUnits, sanmonTrialEarn, sanmonTownOfSubtopic, sanmonBattleCost, sanmonTownMastery, SCHOOL_HOURS_MODES, SCHOOL_HOURS_DEFAULT, SANMON_MODES_DEFAULT_CLOSED, SANMON_RULES, isSchoolHoursLocked, staminaForTown, sanmonTownKeyOf, sanmonUnits, sanmonMeterOpenKeys, openUnitKeys, fetchSanmonStatus, SANMON_UNITS, SANMON_MODES, isModeOpen, modeLockMessage, inSchoolHoursLocal, offlineModes, sanmonShards, levelCapFor, SANMON_GROWTH, type SanmonStatus, type SanmonModes, type SanmonModeKey } from './index.js';
import { CATALOGS } from '../catalog/index.js';

const empty: SanmonStatus = { stamina: 0, earnedToday: 0, apps: {} };

test('アプリが無い3つの町だけが、はじめから開いている', () => {
  assert.deepEqual([...openUnitKeys(sanmonUnits(empty))].sort(), ['angle', 'bignum', 'graph']);
});

test('町のアプリは、どれもカタログに登録されている', () => {
  for (const u of SANMON_UNITS) if (u.appId) assert.ok(CATALOGS[u.appId], `${u.key}: ${u.appId} のカタログが無い`);
});

test('4つのうち1つでも足りなければ開かない／全部そろえば開く', () => {
  const c = CATALOGS.gaisu;
  const all = c.modules.flatMap((m) => m.skills.map((s) => s.skill_id));
  const full = { mastered: all, tests: { 'mock-test': 3 }, trial: 0.5, solo_days: 3 };
  const unit = (rec: SanmonStatus['apps'][string]) => sanmonUnits({ ...empty, apps: { gaisu: rec } }).find((u) => u.key === 'rounding')!;
  assert.equal(unit(full).open, true);
  assert.equal(unit({ ...full, tests: { 'mock-test': 2 } }).open, false, 'テストはちがう日に3回');
  assert.equal(unit({ ...full, trial: 0.3 }).open, false, '階段は半分');
  assert.equal(unit({ ...full, solo_days: 2 }).open, false, 'ねばりは3日');
  assert.equal(unit({ ...full, mastered: all.slice(0, Math.floor(all.length * 0.6)) }).open, false, '練習は7割');
  // ボス戦など、カタログの練習項目でないものは練習の数に入らない
  assert.equal(unit({ ...full, mastered: ['boss-normal', 'mock-test', 'eh-judge'] }).practice!.have, 0);
});

test('小数の2つの町は、テストとモジュールで分けて判定する', () => {
  const s = CATALOGS.syousu;
  const all = s.modules.flatMap((m) => m.skills.map((x) => x.skill_id));
  const units = sanmonUnits({ ...empty, apps: { syousu: { mastered: all, tests: { 'mock-test': 3 }, trial: 1, solo_days: 5 } } });
  assert.equal(units.find((u) => u.key === 'decimal')!.open, true);
  assert.equal(units.find((u) => u.key === 'decmuldiv')!.open, false, 'かけ算わり算のテストはまだ');
});

test('わり算の筆算の2つの町は、筆算そのものの項目も練習に数え、同じ条件で開く', () => {
  const core = ['hissan-2-1', 'hissan-3-1', 'hissan-2-2', 'hissan-3-2', 'hissan-3-3'];
  const units = sanmonUnits({ ...empty, apps: { hissan: { mastered: core, tests: {}, trial: 0, solo_days: 0 } } });
  const d1 = units.find((u) => u.key === 'div1')!;
  const d2 = units.find((u) => u.key === 'div2')!;
  assert.equal(d1.practice!.have, 5);
  assert.deepEqual(d1.practice, d2.practice);
});

test('モードの開け閉め: 書いていないモードは開いている・false だけ閉じる', () => {
  assert.equal(isModeOpen({}, 'speed'), true);
  assert.equal(isModeOpen(null, 'class_duel'), true);
  assert.equal(isModeOpen({ speed: false }, 'speed'), false);
  assert.equal(isModeOpen({ speed: false }, 'adventure'), true);
  assert.equal(new Set(SANMON_MODES.map((m) => m.key)).size, SANMON_MODES.length, 'キーが重ならない');
});

test('かけら: アプリの単元はテストの日（5日まで）と階段の段、アプリが無い単元は SANMON の練習', () => {
  const none = sanmonShards(null);
  assert.ok(none.every((u) => u.shards === 0 && u.cap === SANMON_GROWTH.baseCap));
  const sanmonBig = CATALOGS.sanmon!.modules.find((m) => m.module_id === 'bignum')!.skills.map((s) => s.skill_id);
  const st: SanmonStatus = {
    stamina: 0, earnedToday: 0,
    apps: {
      gaisu: { mastered: [], tests: { 'mock-test': 9 }, trial: 0.75, solo_days: 3 },
      sanmon: { mastered: sanmonBig.slice(0, Math.ceil(sanmonBig.length / 2)), tests: {}, trial: 0, solo_days: 0 },
    },
  };
  const by = Object.fromEntries(sanmonShards(st).map((u) => [u.key, u]));
  assert.deepEqual(by.rounding!.from, { test: 5, trial: 2, practice: 0 });
  assert.equal(by.rounding!.shards, 7);
  assert.equal(by.rounding!.cap, 55);
  assert.ok(by.bignum!.from.practice >= 4 && by.bignum!.from.practice <= 5);
  assert.equal(by.div1!.shards, 0);
  // 町が開く条件（テスト3日・階段半分）をそろえた単元は、上限40まで育てられる
  const opened = sanmonShards({ ...st, apps: { hissan: { mastered: [], tests: { 'mock-test': 3 }, trial: 0.5, solo_days: 3 } } });
  assert.equal(opened.find((u) => u.key === 'div1')!.cap, 40);
  assert.equal(levelCapFor(100), SANMON_GROWTH.maxCap);
});


const sh = { enabled: true, active: true, start: '08:00', end: '15:30', modes: ['adventure', 'speed', 'monster', 'class_duel'] as SanmonModeKey[], base: { speed: false } };

test('平日モード: サーバが閉じたモードは、授業の時間の文を出す。先生が閉じただけのモードは前の文', () => {
  const modes: SanmonModes = { adventure: false, speed: false, monster: false, class_duel: false, _school_hours: sh };
  assert.ok(String(modeLockMessage(modes, 'adventure')).includes('15:30から'));
  assert.equal(modeLockMessage(modes, 'practice'), null);
  const teacherOnly: SanmonModes = { speed: false, _school_hours: { ...sh, active: false } };
  assert.equal(modeLockMessage(teacherOnly, 'speed'), '先生が まだ ひらいていないよ');
  assert.equal(modeLockMessage(teacherOnly, 'adventure'), null);
});

test('平日モード: 端末の時計の判定は日本時間の 月〜金・開始以上・終了より前', () => {
  // 2026-10-26 は月曜。UTC 0:00 = 日本時間 9:00
  assert.equal(inSchoolHoursLocal(sh, new Date('2026-10-26T00:00:00Z')), true);
  assert.equal(inSchoolHoursLocal(sh, new Date('2026-10-26T06:30:00Z')), false); // 15:30 ちょうどは開く
  assert.equal(inSchoolHoursLocal(sh, new Date('2026-10-25T22:59:00Z')), false); // 7:59
  assert.equal(inSchoolHoursLocal(sh, new Date('2026-10-25T00:00:00Z')), false); // 日曜
});

test('平日モード: 通信が切れたときは、前に読めた設定で閉じる（先生の開け閉めは base から）', () => {
  const cached: SanmonModes = { _school_hours: { ...sh, active: false } };
  const m = offlineModes(cached, new Date('2026-10-26T01:00:00Z'));
  assert.equal(isModeOpen(m, 'adventure'), false);
  assert.equal(isModeOpen(m, 'practice'), true);
  const after = offlineModes(cached, new Date('2026-10-26T07:00:00Z'));
  assert.equal(isModeOpen(after, 'adventure'), true);
  assert.equal(isModeOpen(after, 'speed'), false); // 先生が閉じている
  const opened = offlineModes({ _school_hours: { ...sh, open_until: '2026-10-26T02:00:00Z' } }, new Date('2026-10-26T01:00:00Z'));
  assert.equal(isModeOpen(opened, 'adventure'), true); // 「いまだけ開ける」のあいだ
});


test('町のスタミナ：その町で使える分は 町＋共通。アプリの無い町は共通だけ', () => {
  const st = { stamina: 10, towns: { rounding: 23 } };
  assert.deepEqual(staminaForTown(st, 'rounding'), { town: 23, common: 10, total: 33 });
  assert.deepEqual(staminaForTown(st, 'angle'), { town: 0, common: 10, total: 10 });
  assert.deepEqual(staminaForTown({ stamina: 4 }, null), { town: 0, common: 4, total: 4 });
  assert.equal(sanmonTownKeyOf('がい数'), 'rounding');
  assert.equal(sanmonTownKeyOf('わり算の筆算(÷2けた)'), 'div2');
  assert.equal(sanmonTownKeyOf('ないもの'), null);
});


test('CAT-WARS の鍵: 書いていなければ閉じている・true で開く。既存の鍵は今までどおり', () => {
  assert.deepEqual([...SANMON_MODES_DEFAULT_CLOSED], ['catwars', 'cw_versus']);
  assert.ok(SANMON_MODES.some((m) => m.key === 'catwars'));
  assert.equal(isModeOpen({}, 'catwars'), false);
  assert.equal(isModeOpen(null, 'catwars'), false);
  assert.equal(isModeOpen(undefined, 'catwars'), false);
  assert.equal(isModeOpen({ catwars: true }, 'catwars'), true);
  assert.equal(isModeOpen({ catwars: false }, 'catwars'), false);
  for (const k of ['adventure', 'speed', 'monster', 'class_duel', 'practice', 'review', 'mock_test'] as SanmonModeKey[]) {
    assert.equal(isModeOpen({}, k), true, k);
    assert.equal(isModeOpen(null, k), true, k);
    assert.equal(isModeOpen({ [k]: false }, k), false, k);
  }
  assert.equal(modeLockMessage({}, 'catwars'), '先生が まだ ひらいていないよ');
  assert.equal(modeLockMessage({ catwars: true }, 'catwars'), null);
});

test('CAT-WARS の鍵: 平日モードの対象・はじめの値に入る。授業の時間の文は 先生が開いているときだけ', () => {
  assert.ok((SCHOOL_HOURS_MODES as readonly string[]).includes('catwars'));
  assert.ok(SCHOOL_HOURS_DEFAULT.modes.includes('catwars'));
  const sh5 = { ...sh, modes: [...SCHOOL_HOURS_MODES] as SanmonModeKey[] };
  // 先生が開いている → 授業の時間で閉じている
  const opened: SanmonModes = { catwars: false, adventure: false, _school_hours: { ...sh5, base: { catwars: true } } };
  assert.equal(isSchoolHoursLocked(opened, 'catwars'), true);
  assert.ok(String(modeLockMessage(opened, 'catwars')).includes('15:30から'));
  // 先生がまだ開いていない → 時間がきても開かないので「先生が まだ」
  const notYet: SanmonModes = { catwars: false, _school_hours: { ...sh5, base: { catwars: false } } };
  assert.equal(modeLockMessage(notYet, 'catwars'), '先生が まだ ひらいていないよ');
  // 古いサーバ（base に catwars が無い）も「先生が まだ」
  assert.equal(modeLockMessage({ _school_hours: { ...sh5, base: {} } }, 'catwars'), '先生が まだ ひらいていないよ');
});

test('CAT-WARS の鍵: 通信が切れたとき', () => {
  // 先生が開いていて、授業の時間 → 閉じる。時間外 → 開く
  const cached: SanmonModes = { _school_hours: { ...sh, modes: [...SCHOOL_HOURS_MODES] as SanmonModeKey[], active: false, base: { catwars: true } } };
  assert.equal(isModeOpen(offlineModes(cached, new Date('2026-10-26T01:00:00Z')), 'catwars'), false);
  assert.equal(isModeOpen(offlineModes(cached, new Date('2026-10-26T07:00:00Z')), 'catwars'), true);
  // 古いサーバの base（catwars が無い）・平日モードの対象外 → 書いていないので閉じたまま
  const oldBase: SanmonModes = { _school_hours: { ...sh, active: false, base: {} } };
  assert.equal(isModeOpen(offlineModes(oldBase, new Date('2026-10-26T07:00:00Z')), 'catwars'), false);
  assert.equal(isModeOpen(offlineModes(oldBase, new Date('2026-10-26T07:00:00Z')), 'adventure'), true);
});

test('バトル1回のスタミナ: 町の達成度（サーバの _sanmon_town_cost と同じ）', () => {
  const all = (appId: string, mods?: string[]) => CATALOGS[appId]!.modules.filter((m) => !mods || mods.includes(m.module_id)).flatMap((m) => m.skills.map((s) => s.skill_id));
  const g = all('gaisu');
  const st = (mastered: string[]) => ({ apps: { gaisu: { mastered, tests: {}, trial: 0, solo_days: 0 } } });
  assert.equal(sanmonBattleCost(st([]), 'rounding'), 5);
  assert.equal(sanmonBattleCost(st(g.slice(0, Math.ceil(g.length / 2))), 'rounding'), 4);
  assert.equal(sanmonBattleCost(st(g.slice(0, Math.ceil(g.length * 0.75))), 'rounding'), 3);
  assert.equal(sanmonBattleCost(st(g), 'rounding'), 2);
  assert.equal(sanmonTownMastery(st(g), 'rounding'), 1);
  // アプリの無い町は 3、町の無いバトル・知らない町は 5
  for (const k of ['bignum', 'graph', 'angle']) assert.equal(sanmonBattleCost(null, k), SANMON_RULES.noAppTownCost);
  assert.equal(sanmonBattleCost(null, null), SANMON_RULES.battleCost);
  assert.equal(sanmonBattleCost(null, 'nowhere'), 5);
  // 単元アプリができた3町（alwaysOpen）は 達成度が出る（記録が無ければ 0）
  assert.equal(sanmonTownMastery(null, 'bignum'), 0);
  // 小数の2つの町は、それぞれのモジュールだけで数える
  const dec = all('syousu', ['place-value', 'number-line', 'decimal-addsub']);
  const s2 = { apps: { syousu: { mastered: dec, tests: {}, trial: 0, solo_days: 0 } } };
  assert.equal(sanmonBattleCost(s2, 'decimal'), 2);
  assert.equal(sanmonBattleCost(s2, 'decmuldiv'), 5);
});

test('カタログ catwars: 教科「ゲーム」・学年4・町ごとに単元アプリの項目。SANMON の町の計算には入らない', () => {
  const c = CATALOGS.catwars!;
  assert.equal(c.subject, 'ゲーム');
  assert.equal(c.grade, 4);
  assert.equal(c.url, 'https://battlemath04catwars.vercel.app', 'apps.url と同じ（SOL の SANMON タブ・体験の入口が使う）');
  assert.deepEqual(c.modules.map((m) => m.module_id), SANMON_UNITS.filter((u) => u.appId).map((u) => u.key));
  for (const m of c.modules) {
    const u = SANMON_UNITS.find((x) => x.key === m.module_id)!;
    const src = CATALOGS[u.appId!]!;
    for (const s of m.skills) {
      const orig = src.modules.flatMap((x) => x.skills).find((x) => x.skill_id === s.skill_id);
      assert.ok(orig, `${m.module_id}: ${s.skill_id} が ${u.appId} に無い`);
      assert.equal(s.label, orig!.label);
    }
    assert.ok(m.skills.length > 0, m.module_id);
  }
  const div1 = c.modules.find((m) => m.module_id === 'div1')!.skills.map((s) => s.skill_id);
  const div2 = c.modules.find((m) => m.module_id === 'div2')!.skills.map((s) => s.skill_id);
  assert.ok(div1.includes('hissan-2-1') && !div1.includes('hissan-2-2'));
  assert.ok(div2.includes('hissan-2-2') && !div2.includes('hissan-2-1'));
  // 町をまたいで同じ項目は入れない（共有の項目は先の町）
  const ids = c.modules.flatMap((m) => m.skills.map((s) => s.skill_id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(c.skill_count, ids.length);
  // SANMON の町の解放・かけら は SANMON_UNITS を回すので、catwars があっても変わらない
  assert.ok(sanmonUnits(empty).every((u) => u.appId !== 'catwars'));
  assert.equal(sanmonShards(null).length, SANMON_UNITS.length);
});

/* ---- 体験・おためしのきまり（2026-11-26） ---- */

const subs = (key: string) => CATALOGS.sanmon.modules.find((m) => m.module_id === key)!.skills.map((s) => s.skill_id);

test('体験: 町の key は sanmon カタログの module_id と全部一致する', () => {
  const ids = new Set(CATALOGS.sanmon.modules.map((m) => m.module_id));
  for (const u of SANMON_UNITS) assert.ok(ids.has(u.key), `${u.key} が module_id に無い`);
  assert.equal(sanmonTownOfSubtopic(subs('div2')[0]), 'div2');
  assert.equal(sanmonTownOfSubtopic(subs('decmuldiv')[0]), 'decmuldiv');
  assert.equal(sanmonTownOfSubtopic('nothing'), null);
  assert.equal(sanmonTownOfSubtopic(subs('graph')[0], {}), null);
});

test('体験: 何も熟達していなければ、アプリの無い3町だけ開いている', () => {
  const units = sanmonTrialUnits([]);
  assert.deepEqual(units.map((u) => u.key), SANMON_UNITS.map((u) => u.key));
  assert.deepEqual([...openUnitKeys(units)].sort(), ['angle', 'bignum', 'graph']);
  const d = units.find((u) => u.key === 'div1')!;
  assert.deepEqual(d.practice, { have: 0, need: 3, done: false });
  assert.equal(d.test, undefined); assert.equal(d.trial, undefined); assert.equal(d.days, undefined);
  assert.equal(d.appId, 'hissan');
});

test('体験: その町のサブトピック3つで開く（2つでは開かない）。ほかの町の分は数えない', () => {
  const s = subs('area');
  assert.equal(sanmonTrialUnits(s.slice(0, 2)).find((u) => u.key === 'area')!.open, false);
  const u = sanmonTrialUnits(s.slice(0, 3)).find((x) => x.key === 'area')!;
  assert.equal(u.open, true);
  assert.deepEqual(u.practice, { have: 3, need: 3, done: true });
  // 別の町のサブトピックでは開かない
  assert.equal(sanmonTrialUnits(subs('ratio').slice(0, 5)).find((x) => x.key === 'area')!.open, false);
  // 町のぜんぶを熟達しても、ほかの町は開かない
  assert.deepEqual([...openUnitKeys(sanmonTrialUnits(s))].sort(), ['angle', 'area', 'bignum', 'graph']);
});

test('体験: 同じアプリの2つの町（小数・わり算の筆算）は それぞれのサブトピックで数える', () => {
  const open = (m: string[]) => [...openUnitKeys(sanmonTrialUnits(m))].filter((k) => !['angle', 'bignum', 'graph'].includes(k));
  assert.deepEqual(open(subs('decimal').slice(0, 3)), ['decimal']);
  assert.deepEqual(open(subs('decmuldiv').slice(0, 3)), ['decmuldiv']);
  assert.deepEqual(open(subs('div1').slice(0, 3)), ['div1']);
  assert.deepEqual(open(subs('div2').slice(0, 3)), ['div2']);
});

test('体験: 町のサブトピックが3つ未満なら、その数で開く', () => {
  const small = { sanmon: { ...CATALOGS.sanmon, modules: CATALOGS.sanmon.modules.map((m) => (m.module_id === 'solid' ? { ...m, skills: m.skills.slice(0, 2) } : m)) } };
  const two = small.sanmon.modules.find((m) => m.module_id === 'solid')!.skills.map((s) => s.skill_id);
  const before = sanmonTrialUnits([two[0]], { ...CATALOGS, ...small }).find((u) => u.key === 'solid')!;
  assert.deepEqual(before.practice, { have: 1, need: 2, done: false });
  assert.equal(before.open, false);
  const after = sanmonTrialUnits(two, { ...CATALOGS, ...small }).find((u) => u.key === 'solid')!;
  assert.deepEqual(after.practice, { have: 2, need: 2, done: true });
  assert.equal(after.open, true);
});

test('体験: カタログ sanmon が無いときは、アプリのある町は閉じたまま', () => {
  const { sanmon: _omit, ...rest } = CATALOGS;
  const units = sanmonTrialUnits(['x', 'y', 'z'], rest);
  assert.deepEqual([...openUnitKeys(units)].sort(), ['angle', 'bignum', 'graph']);
  assert.deepEqual(units.find((u) => u.key === 'area')!.practice, { have: 0, need: SANMON_TRIAL_RULES.unlockMastered, done: false });
});

test('体験: 学級の判定（sanmonUnits）は変わらない', () => {
  assert.deepEqual([...openUnitKeys(sanmonUnits(empty))].sort(), ['angle', 'bignum', 'graph']);
  assert.equal(SANMON_RULES.battleCost, 5);
  assert.equal(SANMON_RULES.townCap, 50);
});

test('体験: スタミナのきまりの数', () => {
  assert.deepEqual(SANMON_TRIAL_RULES, { unlockMastered: 3, masteryStreak: 5, startStamina: 20, townCap: 50, battleCost: 3, perSkillDaily: 5, masteredFactor: 0.5 });
});

test('体験: 正解1問で +1。1つの項目は1日5まで', () => {
  let r = { earnedToday: 0, stamina: SANMON_TRIAL_RULES.startStamina };
  for (let i = 0; i < 5; i++) {
    const e = sanmonTrialEarn({ ...r, mastered: false });
    assert.equal(e.gain, 1);
    r = { earnedToday: e.earnedToday, stamina: e.stamina };
  }
  assert.deepEqual(r, { earnedToday: 5, stamina: 25 });
  const sixth = sanmonTrialEarn({ ...r, mastered: false });
  assert.deepEqual(sixth, { gain: 0, earnedToday: 5, stamina: 25 });
});

test('体験: 熟達した項目は半分（0.5）。1日5までは同じ', () => {
  const e = sanmonTrialEarn({ earnedToday: 0, mastered: true, stamina: 20 });
  assert.deepEqual(e, { gain: 0.5, earnedToday: 0.5, stamina: 20.5 });
  // 4.5 のあと 0.5 で ちょうど5。そのあとは 0
  assert.equal(sanmonTrialEarn({ earnedToday: 4.5, mastered: true, stamina: 30 }).gain, 0.5);
  assert.equal(sanmonTrialEarn({ earnedToday: 5, mastered: true, stamina: 30 }).gain, 0);
  // 熟達していない項目が 4.5 のとき、+1 は枠の残り 0.5 で切れる
  assert.equal(sanmonTrialEarn({ earnedToday: 4.5, mastered: false, stamina: 30 }).gain, 0.5);
});

test('体験: 町のスタミナは50で切る（切れた分は項目の1日の枠を使わない）', () => {
  assert.deepEqual(sanmonTrialEarn({ earnedToday: 0, mastered: false, stamina: 49 }), { gain: 1, earnedToday: 1, stamina: 50 });
  assert.deepEqual(sanmonTrialEarn({ earnedToday: 2, mastered: false, stamina: 50 }), { gain: 0, earnedToday: 2, stamina: 50 });
  assert.deepEqual(sanmonTrialEarn({ earnedToday: 0, mastered: true, stamina: 49.75 }), { gain: 0.25, earnedToday: 0.25, stamina: 50 });
});

test('いちど開いた町は、練習で まちがえて メーターが下がっても 閉じない（opened）', () => {
  const c = CATALOGS.gaisu;
  const all = c.modules.flatMap((m) => m.skills.map((s) => s.skill_id));
  const full = { mastered: all, tests: { 'mock-test': 3 }, trial: 0.5, solo_days: 3 };
  const open = { ...empty, apps: { gaisu: full } };
  assert.ok(sanmonMeterOpenKeys(open).includes('rounding'), 'メーターで開いている町を数える');
  // 熟達が ぜんぶ 0 に もどった（まちがえて perfect_streak が 0）
  const dropped: SanmonStatus = { ...empty, apps: { gaisu: { ...full, mastered: [] } } };
  assert.equal(sanmonUnits(dropped).find((u) => u.key === 'rounding')!.open, false, 'opened が無ければ 今までどおり 閉じる');
  const sticky: SanmonStatus = { ...dropped, opened: ['rounding'] };
  const u = sanmonUnits(sticky).find((x) => x.key === 'rounding')!;
  assert.equal(u.open, true, 'opened に あれば 開いたまま');
  assert.equal(u.practice!.have, 0, 'メーターは いまの数のまま');
  assert.equal(sanmonMeterOpenKeys(sticky).includes('rounding'), false, 'sticky は メーターの数に入れない');
  // ほかの町は ひらかない
  assert.equal(sanmonUnits(sticky).filter((x) => x.open && !['angle', 'bignum', 'graph', 'rounding'].includes(x.key)).length, 0);
  // opened が 空・未定義でも 落ちない
  assert.equal(sanmonUnits({ ...empty, opened: [] }).filter((x) => x.open).length, 3);
});

test('fetchSanmonStatus: opened_towns を opened に入れ、メーターで開いて いて まだ あずけていない町だけ sanmon_town_open_mark で送る', async () => {
  const c = CATALOGS.gaisu;
  const all = c.modules.flatMap((m) => m.skills.map((s) => s.skill_id));
  const apps = { gaisu: { mastered: all, tests: { 'mock-test': 3 }, trial: 0.5, solo_days: 3 } };
  const calls: { fn: string; body: any }[] = [];
  const orig = globalThis.fetch;
  let reply: any = { stamina: 1, earned_today: 0, apps, towns: {} };
  globalThis.fetch = (async (url: any, init: any) => {
    const fn = String(url).split('/rpc/')[1];
    calls.push({ fn, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => (fn === 'sanmon_status' ? reply : {}) } as any;
  }) as any;
  try {
    const cfg = { supabaseUrl: 'https://x.test', supabaseKey: 'k' } as any;
    // サーバが opened_towns を まだ返さない（SQL 前）: opened は 付かず、メーターで開いた町を あずける
    const r1 = await fetchSanmonStatus(cfg, 'stu-sticky-1');
    assert.ok(r1.ok);
    if (r1.ok) assert.equal(r1.status.opened, undefined);
    await new Promise((r) => setTimeout(r, 0));
    const mark = calls.filter((x) => x.fn === 'sanmon_town_open_mark');
    assert.equal(mark.length, 1);
    assert.equal(mark[0].body.p_student_id, 'stu-sticky-1');
    assert.deepEqual(mark[0].body.p_towns, ['rounding']);
    // 同じページで もう一度: 二度は あずけない
    await fetchSanmonStatus(cfg, 'stu-sticky-1');
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls.filter((x) => x.fn === 'sanmon_town_open_mark').length, 1);
    // サーバが opened_towns を返す（すでに覚えている）: opened に入り、あずけない
    reply = { stamina: 1, earned_today: 0, apps, towns: {}, opened_towns: ['rounding'] };
    const r2 = await fetchSanmonStatus(cfg, 'stu-sticky-2');
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(r2.ok);
    if (r2.ok) assert.deepEqual(r2.status.opened, ['rounding']);
    assert.equal(calls.filter((x) => x.fn === 'sanmon_town_open_mark' && x.body.p_student_id === 'stu-sticky-2').length, 0);
  } finally {
    globalThis.fetch = orig;
  }
});

test('単元アプリができた3町（大きい数・折れ線・角）：アプリ未実施の子の 開閉・かけら・バトル1回の数は 今までと同じ（下がらない）', () => {
  const NOAPP = { bignum: 'ookiikazu', graph: 'oresen', angle: 'kakudo' } as const;
  const sanmonSkills = (k: string) => CATALOGS.sanmon!.modules.find((m) => m.module_id === k)!.skills.map((x) => x.skill_id);
  for (const [key, appId] of Object.entries(NOAPP)) {
    const unit = SANMON_UNITS.find((u) => u.key === key)!;
    assert.equal(unit.appId, appId); assert.equal(unit.alwaysOpen, true);
    assert.ok(CATALOGS[appId]!.skill_count > 0);
    // 開閉：記録が何も無くても はじめから開いている。メーター（練習・テスト・階段・ねばり）は出さない
    for (const st of [null, empty]) {
      const u = sanmonUnits(st).find((x) => x.key === key)!;
      assert.equal(u.open, true); assert.equal(u.always, true); assert.equal(u.practice, undefined);
      assert.equal(u.appId, appId);
    }
    assert.ok(!sanmonMeterOpenKeys(null).includes(key), 'いちど開いた町として あずけない（もともと開いている）');
    // 体験・おためしも 今までどおり（はじめから開く）
    assert.equal(sanmonTrialUnits([]).find((x) => x.key === key)!.open, true);
    // かけら：アプリ未実施でも、SANMON の練習ぶんは 今までと同じ（前の式）。下がらない
    const subs = sanmonSkills(key);
    for (const done of [0, 1, Math.ceil(subs.length / 2), subs.length]) {
      const st: SanmonStatus = { stamina: 0, earnedToday: 0, apps: { sanmon: { mastered: subs.slice(0, done), tests: {}, trial: 0, solo_days: 0 } } };
      const before = Math.floor((SANMON_GROWTH.practiceShardsMax * done) / subs.length);
      const got = sanmonShards(st).find((x) => x.key === key)!;
      assert.equal(got.shards, before, `${key}: SANMON の練習 ${done} 個のかけら`);
      assert.equal(got.cap, levelCapFor(before));
    }
    // アプリで かけらを積んだら 足りるぶんだけ 増える（アプリのぶんが SANMON の練習ぶんより大きいとき）。小さいときは 下がらない
    const appRec = { mastered: [], tests: { 'mock-test': 3 }, trial: 0.5, solo_days: 3 };
    const withApp = sanmonShards({ stamina: 0, earnedToday: 0, apps: { [appId]: appRec } }).find((x) => x.key === key)!;
    assert.equal(withApp.shards, 3 + 1);
    const both = sanmonShards({ stamina: 0, earnedToday: 0, apps: { [appId]: appRec, sanmon: { mastered: subs, tests: {}, trial: 0, solo_days: 0 } } }).find((x) => x.key === key)!;
    assert.equal(both.shards, SANMON_GROWTH.practiceShardsMax, '新旧の大きいほう（足し算にしない）');
    // バトル1回：今までどおり 3 固定（サーバの _sanmon_town_cost と同じ。画面とサーバをずらさない）
    assert.equal(sanmonBattleCost(null, key), 3);
    assert.equal(sanmonBattleCost({ apps: {} }, key), 3);
    const skills = CATALOGS[appId]!.modules.flatMap((m) => m.skills.map((x) => x.skill_id));
    assert.equal(sanmonBattleCost({ apps: { [appId]: { mastered: skills.slice(0, Math.ceil(skills.length / 2)), tests: {}, trial: 0, solo_days: 0 } } }, key), 3);
    assert.equal(sanmonBattleCost({ apps: { [appId]: { mastered: skills, tests: {}, trial: 0, solo_days: 0 } } }, key), 3);
    // 祠の熟達（アプリ側）：どちらかで満たす材料として 出る
    assert.equal(sanmonTownMastery({ apps: { [appId]: { mastered: skills, tests: {}, trial: 0, solo_days: 0 } } }, key), 1);
  }
  // ほかの町は そのまま（アプリ未実施は 閉じている・かけら 0・1回 5）
  assert.equal(sanmonUnits(empty).find((u) => u.key === 'rounding')!.open, false);
  assert.equal(sanmonBattleCost(null, 'rounding'), 5);
});

test('fetchSanmonStatus lite: prev の apps を引きつぎ、スタミナと町だけ新しくする／関数が無ければ sanmon_status に落ちて、以後は試さない', async () => {
  const calls: string[] = [];
  const orig = globalThis.fetch;
  let liteStatus = 200;
  let full: any = { stamina: 9, earned_today: 2, apps: { gaisu: { mastered: ['x'], tests: {}, trial: 0, solo_days: 1 } }, towns: { rounding: 4 }, opened_towns: ['rounding'] };
  globalThis.fetch = (async (url: any) => {
    const fn = String(url).split('/rpc/')[1];
    calls.push(fn);
    if (fn === 'sanmon_status_lite') {
      return liteStatus === 200
        ? { ok: true, status: 200, json: async () => ({ stamina: 3, earned_today: 5, towns: { rounding: 1 }, opened_towns: ['rounding', 'area'], lite: true }) }
        : { ok: false, status: liteStatus, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => (fn === 'sanmon_status' ? full : {}) };
  }) as any;
  const prev: SanmonStatus = { stamina: 0, earnedToday: 0, apps: { gaisu: { mastered: ['a'], tests: {}, trial: 0.2, solo_days: 2 } }, opened: ['rounding'] };
  const reads = () => calls.filter((c) => c === 'sanmon_status' || c === 'sanmon_status_lite');
  try {
    const cfg = { supabaseUrl: 'https://lite.test', supabaseKey: 'k' } as any;
    // prev が無ければ ふつうの読み
    await fetchSanmonStatus(cfg, 'stu-lite-1', { lite: true });
    // ふつうの呼び方（2引数）も 変わらない
    await fetchSanmonStatus(cfg, 'stu-lite-1');
    assert.deepEqual(reads(), ['sanmon_status', 'sanmon_status']);
    calls.length = 0;
    const r = await fetchSanmonStatus(cfg, 'stu-lite-1', { lite: true, prev });
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.status.apps, prev.apps);
      assert.equal(r.status.stamina, 3);
      assert.equal(r.status.earnedToday, 5);
      assert.deepEqual(r.status.towns, { rounding: 1 });
      assert.deepEqual(r.status.opened, ['rounding', 'area']);
      assert.equal(r.status.stale, undefined);
    }
    assert.deepEqual(reads(), ['sanmon_status_lite']);
    // 500 は 失敗のまま（全部の読みに 逃げない＝読み直しを 増やさない）
    calls.length = 0; liteStatus = 500;
    const f = await fetchSanmonStatus(cfg, 'stu-lite-1', { lite: true, prev });
    assert.equal(f.ok, false);
    assert.deepEqual(reads(), ['sanmon_status_lite']);
    // 404（関数が無い）は sanmon_status に落ち、そのページでは もう lite を試さない
    calls.length = 0; liteStatus = 404;
    const g = await fetchSanmonStatus(cfg, 'stu-lite-1', { lite: true, prev });
    assert.ok(g.ok);
    if (g.ok) assert.equal(g.status.stamina, 9);
    assert.deepEqual(reads(), ['sanmon_status_lite', 'sanmon_status']);
    calls.length = 0; liteStatus = 200;
    await fetchSanmonStatus(cfg, 'stu-lite-1', { lite: true, prev });
    assert.deepEqual(reads(), ['sanmon_status']);
    // stale は 全部の読みの 結果にだけ 付く
    full = { ...full, stale: true };
    const s1 = await fetchSanmonStatus(cfg, 'stu-lite-1');
    assert.ok(s1.ok && s1.status.stale === true);
  } finally {
    globalThis.fetch = orig;
  }
});
