/**
 * SANMON:04（小4算数のゲーム）と学級ポータルをつなぐ「きまり」。
 *
 * 子ども用ハブ（町の解放メーターとスタミナを見せる）と SANMON（町に入れるか・バトルでスタミナを使う）が
 * 同じきまりで判定するよう、ここ1か所に置く。どちらかだけ直すと、ハブでは「開いた」のに SANMON では入れない、が起きる。
 *
 * きまり（2026-10 先生と決めたこと）:
 * - 町（単元）を開けるには、その単元アプリで 4つ を **すべて** 満たす。誰かに1回だけクリアしてもらう、運でクリア、を防ぐため。
 *     練習  … 練習の項目の7割を「できた」（5回連続ノーミス）にする
 *     テスト … 本番テストで8割以上を取った日が、**ちがう日に3日**（ペアの時間は数えない）。
 *              「ぜんぶ」で8割、または同じ日に「表」と「裏」の両方で8割なら、その日を1日と数える（数えるのはサーバの sanmon_status）。
 *              同じ日に何回合格しても1日。
 *     階段  … 実力の階段を、ひとりで 半分の段 まで登る
 *     ねばり … その単元を ひとりで **3日以上** 練習する
 * - アプリが無い単元（大きい数・折れ線グラフと表・角の大きさ）は はじめから開いている。
 *   2026-12-11 にこの3つにも単元アプリができたが、`alwaysOpen` で はじめから開いたまま（かけら・祠は 下がらない形で アプリのぶんを足す。バトル1回は 3 固定のまま）。
 * - スタミナは各単元アプリの正解1問で1たまる（1つの項目で1日5まで・熟達した項目は半分・ためておけるのは100まで・ペアの時間は半分。
 *   2026-10-25〜 サーバの _sanmon_stamina が決める。dailyCap はもう使っていない）。
 *   SANMON のバトル1回で5使う。SANMON の練習・復習・本番テストはスタミナなしで使える。
 *   計算はサーバ（sanmon_status / sanmon_spend）がする。端末の数字を書きかえても増えない。
 */
import { CATALOGS, type AppCatalog } from '../catalog/index.js';
import type { ResolveConfig } from '../sync/student.js';
import { cachedRead, rpcRead, nowMs, type ReadOptions } from '../sync/openCache.js';
import { noteServerOpened } from './openedTowns.js';
import { flushPendingSync } from '../sync/batch.js';

export {
  loadOpenedTowns, markOpenedTowns, openedTownsOnDevice, rememberOpenedTowns, noteServerOpened,
  type OpenedTownsRead,
} from './openedTowns.js';

export const SANMON_APP_ID = 'sanmon';

export const SANMON_RULES = {
  practiceRatio: 0.7,
  testRatio: 0.8,
  testPassDays: 3,
  trialRatio: 0.5,
  soloDays: 3,
  battleCost: 5,
  dailyCap: 30,
  /** 共通スタミナ（がんばりボーナス・2026-11-09 より前の分）の上限 */
  maxStamina: 100,
  /** 町のスタミナ（その単元アプリの正解でたまる。その町のぼうけんでだけ使える。2026-11-09〜）の上限 */
  townCap: 50,
  /** アプリの無い町（大きい数・折れ線グラフ・角）のバトル1回（2026-11-12〜。サーバの _sanmon_town_cost） */
  noAppTownCost: 3,
} as const;

export interface SanmonUnitRule {
  /** SANMON の UNIT_KEYS と同じ記号 */
  key: string;
  /** SANMON の単元名（MATH_CATEGORIES の name） */
  name: string;
  /** その単元の学級ポータルのアプリ。無ければ はじめから開いている */
  appId?: string;
  /** 練習の数に入れるカタログのモジュール（省略＝アプリのすべて） */
  modules?: string[];
  /** 本番テストの記録の skill_id（省略＝'mock-test'） */
  testSkill?: string;
  /**
   * はじめから開いている町（メーターを出さない）。appId があっても開いたまま（2026-12-11 先生と決めた）。
   * 大きい数・折れ線グラフ・角は 単元アプリができた（ookiikazu・oresen・kakudo）が、それまで はじめから開いていたので、
   * アプリを足しても 子どもの町は閉じない。アプリの熟達は「祠」「かけら」を 下げない形で足すだけ（バトル1回は 3 固定のまま）。
   */
  alwaysOpen?: boolean;
}

/** SANMON の町（はじめ14、2026-10 に 垂直・平行と四角形 を足して15）。並びは SANMON の学習順（MATH_CATEGORIES）と同じ */
export const SANMON_UNITS: SanmonUnitRule[] = [
  // 単元アプリができた（2026-12-11）が、はじめから開いている（alwaysOpen）。かけら・祠は 下がらないように 足す。バトル1回は 3 固定（下の各関数）
  { key: 'bignum', name: '大きい数のしくみ', appId: 'ookiikazu', alwaysOpen: true },
  { key: 'graph', name: '折れ線グラフと表', appId: 'oresen', alwaysOpen: true },
  { key: 'div1', name: 'わり算の筆算(÷1けた)', appId: 'hissan' },
  { key: 'angle', name: '角の大きさ', appId: 'kakudo', alwaysOpen: true },
  // 2026-10 に足した町（ヘイコウ台地）。SANMON の問題は このアプリと同じ画面で出す
  { key: 'suihei', name: '垂直・平行と四角形', appId: 'suihei' },
  { key: 'decimal', name: '小数のしくみ', appId: 'syousu', modules: ['place-value', 'number-line', 'decimal-addsub'] },
  { key: 'div2', name: 'わり算の筆算(÷2けた)', appId: 'hissan' },
  { key: 'rounding', name: 'がい数', appId: 'gaisu' },
  { key: 'calcrules', name: '計算のきまり', appId: 'karakuri' },
  { key: 'area', name: '面積', appId: 'menseki4' },
  { key: 'decmuldiv', name: '小数のかけ算とわり算', appId: 'syousu', modules: ['decimal-muldiv'], testSkill: 'mock-test-muldiv' },
  { key: 'fraction', name: '分数', appId: 'bunsuu4' },
  { key: 'change', name: '変わり方調べ', appId: 'kawari' },
  { key: 'solid', name: '直方体と立方体', appId: 'rippoutai' },
  { key: 'ratio', name: '倍の見方', appId: 'bai' },
];

/** サーバ（sanmon_status）が返す、アプリごとの記録 */
export interface SanmonAppRecord {
  mastered: string[];
  /** テストの skill_id → 8割以上を取った日数（ぜんぶで8割、または同じ日に表と裏の両方で8割の日） */
  tests: Record<string, number>;
  /** ひとりで登った いちばん高い段の割合（0〜1） */
  trial: number;
  solo_days: number;
}

export interface SanmonStatus {
  /** 共通スタミナ（どこでも使える） */
  stamina: number;
  /**
   * 町のスタミナ（SANMON_UNITS の key → その町で使える分。共通はふくまない。2026-11-09〜）。
   * その単元アプリの正解でたまり、その町のぼうけんで 町 → 共通 の順に使う。アプリの無い町は無い（共通だけ）。
   */
  towns?: Record<string, number>;
  earnedToday: number;
  apps: Record<string, SanmonAppRecord>;
  /**
   * いちど開いた町の key（SANMON_UNITS の key。2026-12-11 先生と決めた「いちど開いた町は、あとで練習で まちがえても閉じない」）。
   * サーバの sanmon_status が opened_towns で返す（表 sanmon_town_open）。fetchSanmonStatus が この名前に入れる。
   * サーバがまだ返さないとき・読めなかったときは 無い（＝今までどおり メーターだけで決める）。
   */
  opened?: string[];
  /**
   * サーバが「古い保存のまま」返した（2026-12-29〜。同時に数えなおせる2枠が埋まっていた、など）。apps が少し古いかもしれない。
   * sanmon_status（全部の読み）の結果にだけ付く。画面は前の値のまま出し、少し待ってから1回だけ読みなおすとよい。
   */
  stale?: boolean;
}

export interface FetchSanmonStatusOptions {
  /** 前に読んだ status（lite のとき apps をここから引きつぐ） */
  prev?: SanmonStatus | null;
  /**
   * スタミナと町だけを軽く読む（sanmon_status_lite。2026-12-29〜）。prev があるときだけ。apps は prev のまま（熟達・テスト・階段・日数は読まない）。
   * サーバに関数が無い（404）ときは ふつうの読み（sanmon_status）にして、このページでは もう軽い読みを試さない。
   */
  lite?: boolean;
}

export interface Meter { have: number; need: number; done: boolean }

export interface SanmonUnitProgress {
  key: string;
  name: string;
  appId?: string;
  appTitle?: string;
  appUrl?: string;
  /** アプリが無いので はじめから開いている */
  always: boolean;
  open: boolean;
  practice?: Meter;
  test?: Meter;
  /** 段の数で表す（例: 8段の階段なら need=4） */
  trial?: Meter;
  days?: Meter;
}

const meter = (have: number, need: number): Meter => ({ have, need, done: have >= need });

function skillsOf(c: AppCatalog, modules?: string[]): string[] {
  return c.modules.filter((m) => !modules || modules.includes(m.module_id)).flatMap((m) => m.skills.map((s) => s.skill_id));
}

/** 町ごとの「あと どれだけ」。判定はこの関数だけでする */
export function sanmonUnits(status: SanmonStatus | null, catalogs: Record<string, AppCatalog> = CATALOGS): SanmonUnitProgress[] {
  const sticky = new Set(status?.opened ?? []);
  return SANMON_UNITS.map((u) => {
    if (!u.appId || u.alwaysOpen) {
      const c0 = u.appId ? catalogs[u.appId] : undefined;
      return { key: u.key, name: u.name, ...(u.appId ? { appId: u.appId, appTitle: c0?.title, appUrl: c0?.url } : {}), always: true, open: true };
    }
    const c = catalogs[u.appId];
    const rec = status?.apps[u.appId];
    const skills = c ? skillsOf(c, u.modules) : [];
    const mastered = new Set(rec?.mastered ?? []);
    const practice = meter(skills.filter((s) => mastered.has(s)).length, Math.max(1, Math.ceil(skills.length * SANMON_RULES.practiceRatio)));
    const test = meter(rec?.tests[u.testSkill ?? 'mock-test'] ?? 0, SANMON_RULES.testPassDays);
    const floors = trialFloors(u.appId);
    const trial = meter(Math.floor((rec?.trial ?? 0) * floors + 1e-9), Math.ceil(floors * SANMON_RULES.trialRatio));
    const days = meter(rec?.solo_days ?? 0, SANMON_RULES.soloDays);
    return {
      key: u.key, name: u.name, appId: u.appId, appTitle: c?.title, appUrl: c?.url,
      // いちど開いた町は 開いたまま（練習で まちがえて 熟達が 7割を 下回っても 閉じない。メーターは いまの数のまま出す）
      always: false, open: sticky.has(u.key) || (practice.done && test.done && trial.done && days.done),
      practice, test, trial, days,
    };
  });
}

/**
 * メーターだけで決めたとき（sticky なし）に 開いている町の key。サーバに「ここまで開いた」と知らせる材料。
 * sanmonUnits(status) は 今 開いている町（いちど開いた町をふくむ）。これは いちど開いた町を 数に入れない版。
 */
export function sanmonMeterOpenKeys(status: SanmonStatus | null, catalogs: Record<string, AppCatalog> = CATALOGS): string[] {
  const units = sanmonUnits(status ? { ...status, opened: [] } : status, catalogs);
  return units.filter((u) => !u.always && u.open).map((u) => u.key);
}

/**
 * 実力の階段の段の数（記録の floors と同じ）。メーターを「段」で見せるためだけに使う。
 * サーバは割合で返すので、ここが実物とずれても判定（半分以上）は変わらない。
 */
const TRIAL_FLOORS: Record<string, number> = { bai: 7, karakuri: 8, suihei: 8 };
function trialFloors(appId: string): number { return TRIAL_FLOORS[appId] ?? 8; }

/* ------------------------------------------------------------------ */
/* モンスターの育て方：かけら と レベルの上限                           */
/* ------------------------------------------------------------------ */

/**
 * 単元の「かけら」とレベルの上限の数え方（2026-10 先生と決めた）。
 *
 * モンスターのレベルの上限は、その単元のかけらでしか上がらない。かけらは単元アプリでの成果でもらう
 * （本番テストで8割の日・実力の階段で高い段まで）。アプリが無い単元は SANMON の練習（5回連続ノーミスの項目）でもらう。
 * 上限まで育てるには SANMON で そのモンスターの問題を解く。だから「アプリでがんばる」と「SANMON で練習する」の両方に理由ができる。
 * かけらで直接強くはしない（強さがふくらみすぎて、すぐにバランスが崩れるため）。
 */
export const SANMON_GROWTH = {
  /** かけらが0のときの上限 */
  baseCap: 20,
  /** かけら1つで上がる上限 */
  capPerShard: 5,
  maxCap: 60,
  /** 本番テストで8割の日は、5日ぶんまで数える */
  testShardsMax: 5,
  /** 実力の階段：この割合の段まで登るごとに1つ（半分・4分の3・てっぺん） */
  trialMilestones: [0.5, 0.75, 1] as readonly number[],
  /** アプリが無い単元：SANMON の練習で、この数ぶんに分けてもらう */
  practiceShardsMax: 8,
} as const;

export interface SanmonShards {
  key: string;
  name: string;
  /** その単元のかけらの数 */
  shards: number;
  /** その単元のモンスターのレベルの上限 */
  cap: number;
  /** どこでもらったか（画面で「つぎは ここで もらえるよ」に使う） */
  from: { test: number; trial: number; practice: number };
}

/** かけらの数 → レベルの上限 */
export function levelCapFor(shards: number): number {
  return Math.min(SANMON_GROWTH.maxCap, SANMON_GROWTH.baseCap + SANMON_GROWTH.capPerShard * Math.max(0, Math.floor(shards)));
}

/** 単元ごとの かけら と レベルの上限。サーバの記録（sanmon_status）から決めるので、端末を変えても同じ */
export function sanmonShards(status: SanmonStatus | null, catalogs: Record<string, AppCatalog> = CATALOGS): SanmonShards[] {
  const sanmonMastered = new Set(status?.apps[SANMON_APP_ID]?.mastered ?? []);
  const sanmonCatalog = catalogs[SANMON_APP_ID];
  return SANMON_UNITS.map((u) => {
    let test = 0; let trial = 0; let practice = 0;
    // SANMON の練習ぶん（アプリの無い町と、alwaysOpen の町）
    const sanmonPractice = (): number => {
      const skills = sanmonCatalog ? skillsOf(sanmonCatalog, [u.key]) : [];
      const done = skills.filter((s) => sanmonMastered.has(s)).length;
      return skills.length ? Math.floor((SANMON_GROWTH.practiceShardsMax * done) / skills.length) : 0;
    };
    if (u.appId) {
      const rec = status?.apps[u.appId];
      test = Math.min(SANMON_GROWTH.testShardsMax, rec?.tests[u.testSkill ?? 'mock-test'] ?? 0);
      trial = SANMON_GROWTH.trialMilestones.filter((m) => (rec?.trial ?? 0) + 1e-9 >= m).length;
      if (u.alwaysOpen) {
        // 単元アプリができる前から SANMON の練習で かけらをもらっていた町：アプリのぶん と SANMON の練習ぶん の 大きいほう（下がらない）
        const p = sanmonPractice();
        if (p > test + trial) { test = 0; trial = 0; practice = p; }
      }
    } else {
      practice = sanmonPractice();
    }
    const shards = test + trial + practice;
    return { key: u.key, name: u.name, shards, cap: levelCapFor(shards), from: { test, trial, practice } };
  });
}

/** 開いている町の記号（SANMON の UNIT_KEYS）の集合 */
export function openUnitKeys(units: readonly SanmonUnitProgress[]): Set<string> {
  return new Set(units.filter((u) => u.open).map((u) => u.key));
}

async function rpc<T>(config: ResolveConfig, fn: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; message: string; status?: number }> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: false, message: 'がっきゅうポータルに つながっていません' };
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { ok: false, message: `よみこめませんでした (${res.status})`, status: res.status };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, message: 'ネットに つながっていないようです' };
  }
}

/** いちど開いた町を、サーバにあずけた（このページの中で）町。同じ組を何度も送らない */
const reportedOpen = new Set<string>();

/**
 * メーターで開いている町のうち、サーバがまだ「いちど開いた」と覚えていない町を、1回の通信であずける（2026-12-11）。
 * 失敗しても なにもしない（SQL をまだ流していない・つながらない、など）。同じページでは 同じ町を 二度送らない。
 */
function reportOpenTowns(config: ResolveConfig, studentId: string, status: SanmonStatus): void {
  try {
    const known = new Set(status.opened ?? []);
    const fresh = sanmonMeterOpenKeys(status).filter((k) => !known.has(k) && !reportedOpen.has(`${studentId}:${k}`));
    if (fresh.length === 0) return;
    for (const k of fresh) reportedOpen.add(`${studentId}:${k}`);
    void rpc(config, 'sanmon_town_open_mark', { p_student_id: studentId, p_towns: fresh });
  } catch { /* あずけられなくても、次の読みこみでまた試す */ }
}

/** sanmon_status_lite が無かったサーバ（このページの中だけ覚える） */
const liteMissing = new Set<string>();

/** opened_towns を status.opened に入れて、端末にも覚え、まだあずけていない町をあずける */
function finishStatus(config: ResolveConfig, studentId: string, status: SanmonStatus, openedTowns: unknown): { ok: true; status: SanmonStatus } {
  // サーバが opened_towns を返すとき（SQL を流したあと）だけ opened を付ける。返さないときは 今までどおり メーターだけ
  if (Array.isArray(openedTowns)) {
    status.opened = openedTowns.filter((k): k is string => typeof k === 'string');
    noteServerOpened(studentId, status.opened);   // 端末にも 覚える（足すだけ。loadOpenedTowns が 読めないとき つかう）
  }
  reportOpenTowns(config, studentId, status);
  return { ok: true as const, status };
}

/**
 * スタミナと、町を開ける判定に使う記録を読む。
 * opts.lite（prev つき）はスタミナと町だけを軽く読み、apps は prev のまま返す（バトルの前後など）。
 * このページに 送る前の記録があれば、先に送る（今の正解が スタミナに入るように。長くても2.5秒）。
 */
export async function fetchSanmonStatus(config: ResolveConfig, studentId: string, opts: FetchSanmonStatusOptions = {}) {
  await flushPendingSync();
  const url = config.supabaseUrl ?? '';
  const prev = opts.prev;
  if (opts.lite && prev && !liteMissing.has(url)) {
    const r = await rpc<{ stamina: number; earned_today: number; towns?: Record<string, number>; opened_towns?: string[] }>(config, 'sanmon_status_lite', { p_student_id: studentId });
    if (r.ok) {
      const d = r.data;
      const status: SanmonStatus = { stamina: d.stamina ?? 0, earnedToday: d.earned_today ?? 0, apps: prev.apps, towns: d.towns ?? {} };
      if (prev.opened) status.opened = prev.opened;
      return finishStatus(config, studentId, status, d.opened_towns);
    }
    if (r.status !== 404) return r;
    liteMissing.add(url);
  }
  const r = await rpc<{ stamina: number; earned_today: number; apps: Record<string, SanmonAppRecord>; towns?: Record<string, number>; opened_towns?: string[]; stale?: boolean }>(config, 'sanmon_status', { p_student_id: studentId });
  if (!r.ok) return r;
  const d = r.data;
  const status: SanmonStatus = { stamina: d.stamina ?? 0, earnedToday: d.earned_today ?? 0, apps: d.apps ?? {}, towns: d.towns ?? {} };
  if (d.stale === true) status.stale = true;
  return finishStatus(config, studentId, status, d.opened_towns);
}

/** その町で使えるスタミナ（町＋共通）。町の key は SANMON_UNITS の key。アプリの無い町は共通だけ */
export function staminaForTown(status: Pick<SanmonStatus, 'stamina' | 'towns'> | null | undefined, townKey: string | null | undefined): { town: number; common: number; total: number } {
  const common = status?.stamina ?? 0;
  const town = townKey ? (status?.towns?.[townKey] ?? 0) : 0;
  return { town, common, total: town + common };
}

/** SANMON の単元名（MATH_CATEGORIES の name）→ 町の key。ぼうけんでスタミナを使うとき reason の「@町」に付ける */
export function sanmonTownKeyOf(unitName: string | null | undefined): string | null {
  return SANMON_UNITS.find((u) => u.name === unitName)?.key ?? null;
}

/**
 * その町の達成度（0〜1）＝その町の単元アプリの練習の項目のうち、熟達（5問れんぞくノーミス）した割合。
 * 項目は町の解放の「練習」のメーターと同じ（カタログの modules。サーバの表 sanmon_town_skill も同じ一覧から作る）。
 * アプリの無い町・知らない町は null。
 */
export function sanmonTownMastery(
  status: Pick<SanmonStatus, 'apps'> | null | undefined,
  townKey: string | null | undefined,
  catalogs: Record<string, AppCatalog> = CATALOGS,
): number | null {
  const unit = townKey ? SANMON_UNITS.find((u) => u.key === townKey) : undefined;
  if (!unit?.appId) return null;
  const c = catalogs[unit.appId];
  const skills = c ? skillsOf(c, unit.modules) : [];
  if (skills.length === 0) return null;
  const mastered = new Set(status?.apps?.[unit.appId]?.mastered ?? []);
  return skills.filter((s) => mastered.has(s)).length / skills.length;
}

/**
 * バトル1回（SANMON のぼうけん・CAT-WARS の出撃）のスタミナ（2026-11-11・11-12 先生と決めた）。
 *   達成度 100％ → 2、75％以上 → 3、50％以上 → 4、それより下 → 5。アプリの無い町は 3。町の無いバトル・知らない町は 5。
 * 決めるのはサーバ（sanmon_spend が _sanmon_town_cost で計算する。送った数は使われない）。
 * ここは画面に「1回 n」「あと n回」を出すための同じ数え方（SANMON の utils/townCost.ts と CAT-WARS の portal/stamina.ts の写しを1つにしたもの）。
 */
export function sanmonBattleCost(
  status: Pick<SanmonStatus, 'apps'> | null | undefined,
  townKey: string | null | undefined,
  catalogs: Record<string, AppCatalog> = CATALOGS,
): number {
  const unit = townKey ? SANMON_UNITS.find((u) => u.key === townKey) : undefined;
  // alwaysOpen の町（大きい数・折れ線グラフ・角）は 今までどおり 3 固定（サーバの _sanmon_town_cost も この3町を 3 に固定。画面とサーバをずらさない）
  if (unit && (!unit.appId || unit.alwaysOpen)) return SANMON_RULES.noAppTownCost;
  const r = sanmonTownMastery(status, townKey, catalogs);
  return r == null ? SANMON_RULES.battleCost : r >= 1 ? 2 : r >= 0.75 ? 3 : r >= 0.5 ? 4 : SANMON_RULES.battleCost;
}

/* ------------------------------------------------------------------ */
/* 体験・おためしのきまり（端末の中だけで数える）                        */
/* ------------------------------------------------------------------ */

/**
 * 体験版（SOL の体験の入口 #trial）と「おためし」（学級コードなし）のきまり（2026-11-26 先生と決めた）。
 * 学級コードで名乗っていない子は記録をサーバに送らないので、町の解放とスタミナを **端末の中だけ** で数える。
 * 名乗った子（学級）のきまり（SANMON_RULES・sanmonUnits・サーバの sanmon_status）は変わらない。
 *
 * - 町の解放：アプリの無い町は はじめから開く。ほかの町は、SANMON の「れんしゅう・ふくしゅう」で
 *   その町のサブトピックのうち unlockMastered 個を熟達（masteryStreak 問れんぞくノーミス）にしたら開く
 *   （町のサブトピックが それより少なければ その数）。
 * - スタミナ（町ごと）：町が開いたとき（はじめから開いている町は体験の最初に）startStamina。上限 townCap。バトル1回 battleCost。
 *   たまり方は本物と同じ：その町の正解1問 +1、1つの項目で1日 perSkillDaily まで、熟達した項目は masteredFactor（半分）。
 * - スピードデュエル・モンスター対戦は、体験ではスタミナを使わない（判定は SANMON 側）。
 */
export const SANMON_TRIAL_RULES = {
  unlockMastered: 3,
  masteryStreak: 5,
  startStamina: 20,
  townCap: 50,
  battleCost: 3,
  perSkillDaily: 5,
  masteredFactor: 0.5,
} as const;

/** サブトピック（カタログ sanmon の skill_id）→ 町の key（SANMON_UNITS の key）。カタログに無ければ null */
export function sanmonTownOfSubtopic(skillId: string, catalogs: Record<string, AppCatalog> = CATALOGS): string | null {
  const c = catalogs[SANMON_APP_ID];
  if (!c) return null;
  return c.modules.find((m) => m.skills.some((s) => s.skill_id === skillId))?.module_id ?? null;
}

/**
 * 体験・おためしの「町ごとの あと どれだけ」。mastered は SANMON の熟達したサブトピックの skill_id（端末に覚えたもの）。
 * SANMON_UNITS の並びで返す。アプリの無い町は はじめから開く。ほかは practice のメーター（have／need）だけで開く
 * （test・trial・days は体験では使わないので undefined）。カタログ sanmon が無いときは閉じたまま。
 */
export function sanmonTrialUnits(mastered: Iterable<string>, catalogs: Record<string, AppCatalog> = CATALOGS): SanmonUnitProgress[] {
  const done = new Set(mastered);
  const sanmon = catalogs[SANMON_APP_ID];
  return SANMON_UNITS.map((u) => {
    // 体験・おためしは 今までどおり（アプリの無い町と同じ：はじめから開く）。単元アプリができても 体験の数え方は変えない
    if (!u.appId || u.alwaysOpen) return { key: u.key, name: u.name, always: true, open: true };
    const c = catalogs[u.appId];
    const skills = sanmon ? skillsOf(sanmon, [u.key]) : [];
    const need = skills.length ? Math.min(SANMON_TRIAL_RULES.unlockMastered, skills.length) : SANMON_TRIAL_RULES.unlockMastered;
    const practice = meter(skills.filter((s) => done.has(s)).length, need);
    return {
      key: u.key, name: u.name, appId: u.appId, appTitle: c?.title, appUrl: c?.url,
      always: false, open: practice.done, practice,
    };
  });
}

/**
 * 体験・おためしで、その町の問題を1問 正解したときの 町のスタミナ。
 * 本物（サーバの _sanmon_stamina）と同じ たまり方：+1（熟達した項目は +0.5）。
 * 1つの項目で1日 perSkillDaily まで（earnedToday はその項目のきょうの獲得ぶん）。町のスタミナは townCap で切る。
 * 返す gain は 実際に増えた数（上限で切れた分は入らない）、earnedToday はその項目の きょうの獲得ぶんの新しい値、
 * stamina は新しい町のスタミナ。上限で増えなかった分は、その項目の1日の枠を使わない。
 */
export function sanmonTrialEarn(input: {
  /** その項目（サブトピック）がきょう この町でたまった数 */
  earnedToday: number;
  /** その項目は もう熟達しているか（熟達していれば半分） */
  mastered: boolean;
  /** いまの その町のスタミナ */
  stamina: number;
}): { gain: number; earnedToday: number; stamina: number } {
  const R = SANMON_TRIAL_RULES;
  const unit = input.mastered ? R.masteredFactor : 1;
  const dailyLeft = Math.max(0, R.perSkillDaily - Math.max(0, input.earnedToday));
  const capLeft = Math.max(0, R.townCap - Math.max(0, input.stamina));
  const gain = Math.min(unit, dailyLeft, capLeft);
  return { gain, earnedToday: Math.max(0, input.earnedToday) + gain, stamina: Math.max(0, input.stamina) + gain };
}

/**
 * スタミナを使う。足りなければ ok=false（使わない）。
 * eventId はバトルごとに1つ。同じ eventId で送り直しても二重に減らない。
 * ぼうけんの町のバトルは reason の後ろに「@町の key」を付ける（例 'wild@div1'）。サーバが 町 → 共通 の順に使う。@ が無いと共通だけ。
 */
export async function spendStamina(config: ResolveConfig, studentId: string, eventId: string, amount: number = SANMON_RULES.battleCost, reason = '') {
  const spend = () => rpc<{ ok: boolean; stamina: number }>(config, 'sanmon_spend', { p_student_id: studentId, p_event_id: eventId, p_amount: amount, p_reason: reason });
  let r = await spend();
  // たりないと言われても、いま解いたぶんが まだ サーバに届いていないだけかもしれない（記録は約30秒で まとめて送る）。
  // あれば送ってから 1回だけ やりなおす。ふだんの出撃は 待たせない。サーバは event_id で見分けるので 二重に引かれない
  if (r.ok && !r.data.ok && await flushPendingSync()) r = await spend();
  if (!r.ok) return { ok: false as const, stamina: null, message: r.message };
  return r.data.ok
    ? { ok: true as const, stamina: r.data.stamina }
    : { ok: false as const, stamina: r.data.stamina, message: 'スタミナが たりないよ' };
}

/** SANMON のセーブデータ（端末をまたいで続きから遊ぶ） */
export async function loadSanmonSave(config: ResolveConfig, studentId: string) {
  const r = await rpc<Record<string, unknown> | null>(config, 'sanmon_save_get', { p_student_id: studentId });
  return r.ok ? { ok: true as const, data: r.data } : r;
}

export async function saveSanmonSave(config: ResolveConfig, studentId: string, data: Record<string, unknown>) {
  const r = await rpc<boolean>(config, 'sanmon_save_put', { p_student_id: studentId, p_data: data });
  return r.ok;
}

/** CAT-WARS のセーブデータ（SANMON と同じ形。サーバの表 catwars_save。2026-11-16〜） */
export async function loadCatwarsSave(config: ResolveConfig, studentId: string) {
  const r = await rpc<Record<string, unknown> | null>(config, 'catwars_save_get', { p_student_id: studentId });
  return r.ok ? { ok: true as const, data: r.data } : r;
}

export async function saveCatwarsSave(config: ResolveConfig, studentId: string, data: Record<string, unknown>) {
  const r = await rpc<boolean>(config, 'catwars_save_put', { p_student_id: studentId, p_data: data });
  return r.ok;
}

/* ------------------------------------------------------------------ */
/* モードの開け閉め（先生が PRISM の SANMON タブで、学級ごとに決める）     */
/* ------------------------------------------------------------------ */

/**
 * 先生が開け閉めできる SANMON のモード。サーバの表 sanmon_mode_settings の modes のキー。
 * 「きろく」は いつも開いている（自分の記録を見るだけなので）。
 */
export const SANMON_MODES = [
  { key: 'adventure', label: 'ぼうけん', desc: '3Dの町を歩いて、モンスターと算数バトル' },
  { key: 'speed', label: 'スピードデュエル', desc: 'コンピュータと早押し' },
  { key: 'monster', label: 'モンスター対戦（コンピュータ）', desc: 'つかまえたモンスターのパーティ（3匹か5匹）で、コンピュータと対戦' },
  { key: 'class_duel', label: 'クラス対戦', desc: '同じ学級の友だちと、モンスターのパーティで対戦' },
  // CAT-WARS（2026-11-16〜。SANMON とは別のゲームだが、開け閉め・平日モード・番号ごとの停止は同じしくみ）。はじめは閉じている
  { key: 'catwars', label: 'CAT-WARS', desc: 'ネコ軍団の タワーディフェンス（問題を といて ⚡。はじめは閉じている）' },
  { key: 'practice', label: '練習', desc: '分野をえらんで問題をとく' },
  { key: 'review', label: '復習', desc: 'まちがえた問題を ちょうどよいころに' },
  { key: 'mock_test', label: '本番テスト', desc: '学校のテストの形で' },
] as const;

/**
 * CAT-WARS の中の 1つずつのモード（2026-12-23 先生と決めた。PRISM の CAT-WARS タブで開け閉めする）。
 * 全体の鍵 catwars が閉じていれば、サーバはぜんぶ false で返す。同時対戦だけは、書いていなければ閉じている。
 * 名乗っていない子（おためし・体験）はモードを読まないので、ここでは止まらない。
 */
export const CATWARS_MODES = [
  { key: 'cw_chapter', label: '章の出撃', desc: 'ストーリー（第1章〜第8章）' },
  { key: 'cw_territory', label: '月のちず', desc: '区画の戦い・主・研究所' },
  { key: 'cw_expedition', label: '週がわりの遠征', desc: '週ごとに変わる戦場とルール' },
  { key: 'cw_patrol', label: 'パトロール', desc: 'わすれかけの項目から3問のミニ戦' },
  { key: 'cw_legend', label: '伝説の宇宙ネコ', desc: '伝説のげきたい戦と試練' },
  { key: 'cw_friend', label: 'なかまの基地', desc: '同じ学級の基地（名前・番号は出ない）に攻める' },
  { key: 'cw_versus', label: '同時対戦', desc: '同じ学級の2人が、その場で対戦（はじめは閉じている）' },
  { key: 'cw_training', label: 'くんれんじょう', desc: '単元の問題をといて、スタミナをためる' },
] as const;
export type CatwarsModeKey = (typeof CATWARS_MODES)[number]['key'];
const isCatwarsKey = (key: string): boolean => key === 'catwars' || key.startsWith('cw_');

/**
 * KOKUGO-CRAFT（国語の ゲーム。2026-12-29〜）の 2つの モード。開け閉めは CAT-WARS と 同じ しくみ（PRISM の KOKUGO-CRAFT タブ）。
 * 書いていなければ 開いている（アプリ全体は class_app_access で 閉じて 始まる）。
 * 平日モードで 閉じるのは せかい だけ（_kokugo_hours）。番号ごとの 停止（_kokugo_student_lock）も せかい だけ。
 */
export const KOKUGO_MODES = [
  { key: 'kc_world', label: 'せかい', desc: 'ブロックの 世界を ぼうけんする' },
  { key: 'kc_book', label: 'ことばの本', desc: '国語の 問題を といて 行動力を ためる' },
] as const;
export type KokugoModeKey = (typeof KOKUGO_MODES)[number]['key'];
const isKokugoKey = (key: string): boolean => key.startsWith('kc_');
/** 平日モードで閉じられる KOKUGO-CRAFT のモード（ことばの本は学習なので閉じない） */
export const KOKUGO_SCHOOL_HOURS_MODES = ['kc_world'] as const satisfies readonly KokugoModeKey[];
/** 番号ごとの停止で せかいが閉じているときの文（理由は出さない。SANMON・CAT-WARS と同じ） */
export const KOKUGO_STUDENT_LOCK_MESSAGE = 'せんせいと おはなししてね';

export type SanmonModeKey = (typeof SANMON_MODES)[number]['key'] | CatwarsModeKey | KokugoModeKey;

/**
 * 先生が開けるまで閉じているモード（サーバの表に書いていなければ閉じている）。
 * サーバの _sanmon_effective_modes も、書いていなければ false を返す（古い kit のアプリでも閉じて見える）。
 * ここに無いモードは今までどおり「書いていなければ開いている」。
 */
export const SANMON_MODES_DEFAULT_CLOSED = ['catwars', 'cw_versus'] as const satisfies readonly SanmonModeKey[];

/**
 * 平日モード（2026-10-26 先生と決めた）。先生が PRISM で学級ごとにオンにすると、
 * 月〜金（祝日をのぞく）の start〜end は、modes のモード（ゲームの5つ（SANMON の4つと CAT-WARS）から えらぶ）が閉じる。
 * 判定はサーバの時計（日本時間。サーバの _sanmon_effective_modes）でする。iPad の時計を変えても抜けられない。
 * サーバは閉じたモードを false にして返すので、isModeOpen だけで効く（古いアプリでも効く）。
 */
export interface SanmonSchoolHours {
  enabled: boolean;
  /** いま閉じているか */
  active: boolean;
  /** 'HH:MM'（日本時間） */
  start: string;
  end: string;
  modes: SanmonModeKey[];
  /** 先生が「いまだけ開ける」を押したとき、その時刻まで開いている */
  open_until?: string | null;
  /** 先生の開け閉め（平日モードを入れる前）。通信が切れたときの判定に使う */
  base?: Partial<Record<SanmonModeKey, boolean>>;
}

/** 平日モードで閉じられるモード（ゲームだけ。練習・復習・本番テストは学習なので閉じない） */
export const SCHOOL_HOURS_MODES = ['adventure', 'speed', 'monster', 'class_duel', 'catwars'] as const satisfies readonly SanmonModeKey[];
/** 平日モードの はじめの値 */
/** SANMON だけの平日モードの対象（2026-12-23〜 CAT-WARS は _catwars_hours に分けた。PRISM の SANMON タブが使う） */
export const SANMON_SCHOOL_HOURS_MODES = ['adventure', 'speed', 'monster', 'class_duel'] as const satisfies readonly SanmonModeKey[];
export const SCHOOL_HOURS_DEFAULT = { start: '08:00', end: '15:30', modes: [...SCHOOL_HOURS_MODES] as SanmonModeKey[] };

/** 書いていないモードは開いている（false のときだけ閉じる）。SANMON_MODES_DEFAULT_CLOSED のモードだけは、書いていなければ閉じている */
export type SanmonModes = Partial<Record<SanmonModeKey, boolean>> & {
  /** SANMON の平日モード */
  _school_hours?: SanmonSchoolHours;
  /** CAT-WARS の平日モード（2026-12-23〜。SANMON とは別） */
  _catwars_hours?: SanmonSchoolHours;
  /** 番号ごとの停止（SANMON） */
  _student_lock?: boolean;
  /** 番号ごとの停止（CAT-WARS。2026-12-23〜） */
  _catwars_student_lock?: boolean;
  /** KOKUGO-CRAFT の平日モード（2026-12-29〜） */
  _kokugo_hours?: SanmonSchoolHours;
  /** 番号ごとの停止（KOKUGO-CRAFT。せかいだけ止まる） */
  _kokugo_student_lock?: boolean;
  /** 読めなくて、きょうの覚えも無いので、ゲームのモードをぜんぶ閉じている（kit が付ける。サーバは返さない。2026-12-10） */
  _unavailable?: boolean;
};

/** 通信が切れていて、モードが分からないときに子どもに出す文 */
export const MODES_UNAVAILABLE_MESSAGE = 'つうしんが うまく いかないよ。すこし まってね';

export function isModeOpen(modes: SanmonModes | null | undefined, key: SanmonModeKey): boolean {
  const v = modes?.[key];
  if (v === undefined || v === null) return !(SANMON_MODES_DEFAULT_CLOSED as readonly string[]).includes(key);
  return v !== false;
}

/** そのモードが見る平日モード（CAT-WARS は _catwars_hours、KOKUGO-CRAFT は _kokugo_hours、ほかは _school_hours） */
export function schoolHoursOf(modes: SanmonModes | null | undefined, key: SanmonModeKey): SanmonSchoolHours | undefined {
  if (isKokugoKey(key)) return modes?._kokugo_hours;
  if (!isCatwarsKey(key)) return modes?._school_hours;
  // むかしのサーバの結果（きょうの覚え）では、catwars が _school_hours に入っている
  return modes?._catwars_hours ?? (modes?._school_hours?.modes.includes('catwars') ? modes._school_hours : undefined);
}

/** そのモードが平日モード（授業の時間）で閉じているか */
export function isSchoolHoursLocked(modes: SanmonModes | null | undefined, key: SanmonModeKey): boolean {
  const sh = schoolHoursOf(modes, key);
  return !!sh?.enabled && !!sh.active && sh.modes.includes(key);
}

/**
 * 閉じているモードを押したときに子どもに出す文。開いていれば null。
 * 授業の時間で閉じているときは「いつ開くか」と「いまできること」を出す（ただ閉じるより、こわれたと思われない）。
 */
export function modeLockMessage(modes: SanmonModes | null | undefined, key: SanmonModeKey): string | null {
  if (isModeOpen(modes, key)) return null;
  // 読めなくて閉じているときは、先生が閉じたのではないので、そう言う（こわれたと思われない）
  if (modes?._unavailable) return MODES_UNAVAILABLE_MESSAGE;
  if (key === 'kc_world' && modes?._kokugo_student_lock) return KOKUGO_STUDENT_LOCK_MESSAGE;
  // 先生がまだ開いていない（平日モードの前の開け閉め base で閉じている）なら、時間の文は出さない（時間がきても開かないため）
  const sh = schoolHoursOf(modes, key);
  const base = sh?.base;
  if (isSchoolHoursLocked(modes, key) && (!base || (isModeOpen(base, key) && (!key.startsWith('cw_') || isModeOpen(base, 'catwars'))))) {
    if (isKokugoKey(key)) {
      return `いまは じゅぎょうの じかん。${sh!.end}から せかいに はいれるよ${isModeOpen(modes, 'kc_book') ? '（ことばの本は できるよ）' : ''}`;
    }
    return `いまは じゅぎょうの じかん。${sh!.end}から あそべるよ（れんしゅう・ふくしゅう・テストは できるよ）`;
  }
  return '先生が まだ ひらいていないよ';
}

/** 平日モードの時間か（端末の時計。通信が切れたときだけ使う。祝日は分からないので 月〜金 で見る） */
export function inSchoolHoursLocal(sh: Pick<SanmonSchoolHours, 'start' | 'end'>, now = new Date()): boolean {
  const jst = new Date(now.getTime() + (9 * 60 + now.getTimezoneOffset()) * 60000);
  const day = jst.getDay();
  if (day === 0 || day === 6) return false;
  const hm = `${String(jst.getHours()).padStart(2, '0')}:${String(jst.getMinutes()).padStart(2, '0')}`;
  return hm >= sh.start && hm < sh.end;
}

/**
 * 通信が切れたとき：前に読めた結果から、いまの開け閉めを作る。
 * 平日モードの時刻は、覚えた結果の active をそのまま信じず、端末の時計（日本時間・月〜金）でやりなおす
 * （授業の時間なら閉じる側。先生が「いまだけ開ける」を押した時刻 open_until より前だけ開ける）。
 * 先生の開け閉め（base。平日モードを入れる前）と、番号ごとの停止（_student_lock）は そのまま守る。
 */
export function offlineModes(cached: SanmonModes, now = new Date()): SanmonModes {
  const out: SanmonModes = { ...cached };
  // SANMON・CAT-WARS・KOKUGO-CRAFT は 平日モード・番号ごとの停止が別々。1つずつ同じやりかたで判定しなおす
  const redo = (field: '_school_hours' | '_catwars_hours' | '_kokugo_hours', locked: boolean | undefined, mine: (key: string) => boolean) => {
    const sh = cached[field];
    // 番号ごとの停止は、時間では開かない（覚えた結果のまま）
    if (!sh?.enabled || locked === true) return;
    const openUntil = sh.open_until ? Date.parse(sh.open_until) : NaN;
    const active = inSchoolHoursLocal(sh, now) && !(openUntil > now.getTime());
    // 先生の開け閉めに戻す。base に書いていないモードは「書いていない」（CAT-WARS・同時対戦は閉じ・ほかは開く）
    // base が無い古いサーバでは、覚えた結果そのものを土台にする（先生が閉じたモードを開けない）
    if (sh.base) {
      for (const m of [...SANMON_MODES, ...CATWARS_MODES, ...KOKUGO_MODES]) {
        if (!mine(m.key)) continue;
        const v = sh.base[m.key];
        if (v === undefined) delete out[m.key]; else out[m.key] = v;
      }
    }
    if (active) for (const k of sh.modes) if (mine(k)) out[k] = false;
    out[field] = { ...sh, active };
  };
  // むかしのサーバの覚え（_catwars_hours が無い）では、catwars も _school_hours に入っている
  const old = cached._catwars_hours === undefined;
  redo('_school_hours', cached._student_lock, (k) => (!isCatwarsKey(k) && !isKokugoKey(k)) || (old && k === 'catwars'));
  redo('_catwars_hours', cached._catwars_student_lock, isCatwarsKey);
  redo('_kokugo_hours', cached._kokugo_student_lock, isKokugoKey);
  // 全体が閉じていれば、CAT-WARS の1つずつのモードも閉じる（サーバと同じ）
  if (!isModeOpen(out, 'catwars')) for (const m of CATWARS_MODES) out[m.key] = false;
  return out;
}

/** 読めなくて、きょうの覚えも無いとき：ゲームのモード（平日モードの対象の5つ・CAT-WARS・KOKUGO-CRAFT のせかい）をぜんぶ閉じる。練習・復習・本番テスト・ことばの本は今までどおり */
export function unavailableModes(): SanmonModes {
  const m: SanmonModes = { _unavailable: true };
  for (const k of SCHOOL_HOURS_MODES) m[k] = false;
  for (const c of CATWARS_MODES) m[c.key] = false;
  for (const k of KOKUGO_SCHOOL_HOURS_MODES) m[k] = false;
  return m;
}

/** モードを使い回す時間。先生が授業中に開ける・授業の時間の境目があるので、ほかの読み取り（60秒）より短い */
export const MODES_FRESH_MS = 30_000;

/**
 * 自分の学級のモードの開け閉めを読む。
 *
 * 読めたら端末に覚えておく（学級・番号ごと。30秒は通信せずに使い回す）。
 * **読めないとき（2026-12-10 先生と決めた）**：きょう覚えた結果を使う。ただし平日モードの時刻だけは、覚えた結果を信じず
 * 端末の時計で判定しなおす（offlineModes。授業の時間なら閉じる側に倒す）。覚えが無い（日付が変わった）ときは、
 * ゲームのモードをぜんぶ閉じる（unavailableModes。`_unavailable: true`）。
 * 返す形はこれまでと同じ。読めなかった結果は `ok: true` ＋ `offline: true`（呼ぶ側は何も変えなくてよい）。
 * 接続先が無いアプリだけ `ok: false`。opts.force で 覚えを無視して読む（サーバがモードを理由に ことわったあと など）。
 */
export async function fetchSanmonModes(config: ResolveConfig, studentId: string, opts?: Pick<ReadOptions, 'force'>) {
  if (!config.supabaseUrl || !config.supabaseKey) return { ok: false as const, message: 'がっきゅうポータルに つながっていません' };
  const r = await cachedRead<SanmonModes>(`modes|${studentId}`, async () => {
    const x = await rpcRead<SanmonModes | null>(config, 'sanmon_modes', { p_student_id: studentId });
    return x.ok ? { ok: true, data: x.data ?? {} } : { ok: false };
  }, { freshMs: MODES_FRESH_MS, force: opts?.force });
  if (r.value && (r.source === 'network' || r.source === 'fresh')) return { ok: true as const, modes: r.value };
  if (r.value) return { ok: true as const, modes: offlineModes(r.value, new Date(nowMs())), offline: true as const };
  return { ok: true as const, modes: unavailableModes(), offline: true as const };
}

/**
 * 平日モードで閉じているモードを押したことをサーバに残す（先生の PRISM に「押した回数」として出る。ばつではなく声かけのため）。
 * サーバは、本当に平日モードで閉じているときだけ・同じモードは3分に1回だけ残す。失敗しても何もしない。
 */
export async function reportLockHit(config: ResolveConfig, studentId: string, key: SanmonModeKey): Promise<void> {
  await rpc<boolean>(config, 'sanmon_lock_hit', { p_student_id: studentId, p_mode: key });
}
