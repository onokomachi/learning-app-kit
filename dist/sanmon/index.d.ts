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
import { type AppCatalog } from '../catalog/index.js';
import type { ResolveConfig } from '../sync/student.js';
import { type ReadOptions } from '../sync/openCache.js';
export { loadOpenedTowns, markOpenedTowns, openedTownsOnDevice, rememberOpenedTowns, noteServerOpened, type OpenedTownsRead, } from './openedTowns.js';
export declare const SANMON_APP_ID = "sanmon";
export declare const SANMON_RULES: {
    readonly practiceRatio: 0.7;
    readonly testRatio: 0.8;
    readonly testPassDays: 3;
    readonly trialRatio: 0.5;
    readonly soloDays: 3;
    readonly battleCost: 5;
    readonly dailyCap: 30;
    /** 共通スタミナ（がんばりボーナス・2026-11-09 より前の分）の上限 */
    readonly maxStamina: 100;
    /** 町のスタミナ（その単元アプリの正解でたまる。その町のぼうけんでだけ使える。2026-11-09〜）の上限 */
    readonly townCap: 50;
    /** アプリの無い町（大きい数・折れ線グラフ・角）のバトル1回（2026-11-12〜。サーバの _sanmon_town_cost） */
    readonly noAppTownCost: 3;
};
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
export declare const SANMON_UNITS: SanmonUnitRule[];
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
export interface Meter {
    have: number;
    need: number;
    done: boolean;
}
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
/** 町ごとの「あと どれだけ」。判定はこの関数だけでする */
export declare function sanmonUnits(status: SanmonStatus | null, catalogs?: Record<string, AppCatalog>): SanmonUnitProgress[];
/**
 * メーターだけで決めたとき（sticky なし）に 開いている町の key。サーバに「ここまで開いた」と知らせる材料。
 * sanmonUnits(status) は 今 開いている町（いちど開いた町をふくむ）。これは いちど開いた町を 数に入れない版。
 */
export declare function sanmonMeterOpenKeys(status: SanmonStatus | null, catalogs?: Record<string, AppCatalog>): string[];
/**
 * 単元の「かけら」とレベルの上限の数え方（2026-10 先生と決めた）。
 *
 * モンスターのレベルの上限は、その単元のかけらでしか上がらない。かけらは単元アプリでの成果でもらう
 * （本番テストで8割の日・実力の階段で高い段まで）。アプリが無い単元は SANMON の練習（5回連続ノーミスの項目）でもらう。
 * 上限まで育てるには SANMON で そのモンスターの問題を解く。だから「アプリでがんばる」と「SANMON で練習する」の両方に理由ができる。
 * かけらで直接強くはしない（強さがふくらみすぎて、すぐにバランスが崩れるため）。
 */
export declare const SANMON_GROWTH: {
    /** かけらが0のときの上限 */
    readonly baseCap: 20;
    /** かけら1つで上がる上限 */
    readonly capPerShard: 5;
    readonly maxCap: 60;
    /** 本番テストで8割の日は、5日ぶんまで数える */
    readonly testShardsMax: 5;
    /** 実力の階段：この割合の段まで登るごとに1つ（半分・4分の3・てっぺん） */
    readonly trialMilestones: readonly number[];
    /** アプリが無い単元：SANMON の練習で、この数ぶんに分けてもらう */
    readonly practiceShardsMax: 8;
};
export interface SanmonShards {
    key: string;
    name: string;
    /** その単元のかけらの数 */
    shards: number;
    /** その単元のモンスターのレベルの上限 */
    cap: number;
    /** どこでもらったか（画面で「つぎは ここで もらえるよ」に使う） */
    from: {
        test: number;
        trial: number;
        practice: number;
    };
}
/** かけらの数 → レベルの上限 */
export declare function levelCapFor(shards: number): number;
/** 単元ごとの かけら と レベルの上限。サーバの記録（sanmon_status）から決めるので、端末を変えても同じ */
export declare function sanmonShards(status: SanmonStatus | null, catalogs?: Record<string, AppCatalog>): SanmonShards[];
/** 開いている町の記号（SANMON の UNIT_KEYS）の集合 */
export declare function openUnitKeys(units: readonly SanmonUnitProgress[]): Set<string>;
/**
 * スタミナと、町を開ける判定に使う記録を読む。
 * opts.lite（prev つき）はスタミナと町だけを軽く読み、apps は prev のまま返す（バトルの前後など）。
 * このページに 送る前の記録があれば、先に送る（今の正解が スタミナに入るように。長くても2.5秒）。
 */
export declare function fetchSanmonStatus(config: ResolveConfig, studentId: string, opts?: FetchSanmonStatusOptions): Promise<{
    ok: false;
    message: string;
    status?: number;
} | {
    ok: true;
    status: SanmonStatus;
}>;
/** その町で使えるスタミナ（町＋共通）。町の key は SANMON_UNITS の key。アプリの無い町は共通だけ */
export declare function staminaForTown(status: Pick<SanmonStatus, 'stamina' | 'towns'> | null | undefined, townKey: string | null | undefined): {
    town: number;
    common: number;
    total: number;
};
/** SANMON の単元名（MATH_CATEGORIES の name）→ 町の key。ぼうけんでスタミナを使うとき reason の「@町」に付ける */
export declare function sanmonTownKeyOf(unitName: string | null | undefined): string | null;
/**
 * その町の達成度（0〜1）＝その町の単元アプリの練習の項目のうち、熟達（5問れんぞくノーミス）した割合。
 * 項目は町の解放の「練習」のメーターと同じ（カタログの modules。サーバの表 sanmon_town_skill も同じ一覧から作る）。
 * アプリの無い町・知らない町は null。
 */
export declare function sanmonTownMastery(status: Pick<SanmonStatus, 'apps'> | null | undefined, townKey: string | null | undefined, catalogs?: Record<string, AppCatalog>): number | null;
/**
 * バトル1回（SANMON のぼうけん・CAT-WARS の出撃）のスタミナ（2026-11-11・11-12 先生と決めた）。
 *   達成度 100％ → 2、75％以上 → 3、50％以上 → 4、それより下 → 5。アプリの無い町は 3。町の無いバトル・知らない町は 5。
 * 決めるのはサーバ（sanmon_spend が _sanmon_town_cost で計算する。送った数は使われない）。
 * ここは画面に「1回 n」「あと n回」を出すための同じ数え方（SANMON の utils/townCost.ts と CAT-WARS の portal/stamina.ts の写しを1つにしたもの）。
 */
export declare function sanmonBattleCost(status: Pick<SanmonStatus, 'apps'> | null | undefined, townKey: string | null | undefined, catalogs?: Record<string, AppCatalog>): number;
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
export declare const SANMON_TRIAL_RULES: {
    readonly unlockMastered: 3;
    readonly masteryStreak: 5;
    readonly startStamina: 20;
    readonly townCap: 50;
    readonly battleCost: 3;
    readonly perSkillDaily: 5;
    readonly masteredFactor: 0.5;
};
/** サブトピック（カタログ sanmon の skill_id）→ 町の key（SANMON_UNITS の key）。カタログに無ければ null */
export declare function sanmonTownOfSubtopic(skillId: string, catalogs?: Record<string, AppCatalog>): string | null;
/**
 * 体験・おためしの「町ごとの あと どれだけ」。mastered は SANMON の熟達したサブトピックの skill_id（端末に覚えたもの）。
 * SANMON_UNITS の並びで返す。アプリの無い町は はじめから開く。ほかは practice のメーター（have／need）だけで開く
 * （test・trial・days は体験では使わないので undefined）。カタログ sanmon が無いときは閉じたまま。
 */
export declare function sanmonTrialUnits(mastered: Iterable<string>, catalogs?: Record<string, AppCatalog>): SanmonUnitProgress[];
/**
 * 体験・おためしで、その町の問題を1問 正解したときの 町のスタミナ。
 * 本物（サーバの _sanmon_stamina）と同じ たまり方：+1（熟達した項目は +0.5）。
 * 1つの項目で1日 perSkillDaily まで（earnedToday はその項目のきょうの獲得ぶん）。町のスタミナは townCap で切る。
 * 返す gain は 実際に増えた数（上限で切れた分は入らない）、earnedToday はその項目の きょうの獲得ぶんの新しい値、
 * stamina は新しい町のスタミナ。上限で増えなかった分は、その項目の1日の枠を使わない。
 */
export declare function sanmonTrialEarn(input: {
    /** その項目（サブトピック）がきょう この町でたまった数 */
    earnedToday: number;
    /** その項目は もう熟達しているか（熟達していれば半分） */
    mastered: boolean;
    /** いまの その町のスタミナ */
    stamina: number;
}): {
    gain: number;
    earnedToday: number;
    stamina: number;
};
/**
 * スタミナを使う。足りなければ ok=false（使わない）。
 * eventId はバトルごとに1つ。同じ eventId で送り直しても二重に減らない。
 * ぼうけんの町のバトルは reason の後ろに「@町の key」を付ける（例 'wild@div1'）。サーバが 町 → 共通 の順に使う。@ が無いと共通だけ。
 */
export declare function spendStamina(config: ResolveConfig, studentId: string, eventId: string, amount?: number, reason?: string): Promise<{
    ok: false;
    stamina: null;
    message: string;
} | {
    ok: true;
    stamina: number;
    message?: undefined;
} | {
    ok: false;
    stamina: number;
    message: string;
}>;
/** SANMON のセーブデータ（端末をまたいで続きから遊ぶ） */
export declare function loadSanmonSave(config: ResolveConfig, studentId: string): Promise<{
    ok: false;
    message: string;
    status?: number;
} | {
    ok: true;
    data: Record<string, unknown> | null;
}>;
export declare function saveSanmonSave(config: ResolveConfig, studentId: string, data: Record<string, unknown>): Promise<boolean>;
/** CAT-WARS のセーブデータ（SANMON と同じ形。サーバの表 catwars_save。2026-11-16〜） */
export declare function loadCatwarsSave(config: ResolveConfig, studentId: string): Promise<{
    ok: false;
    message: string;
    status?: number;
} | {
    ok: true;
    data: Record<string, unknown> | null;
}>;
export declare function saveCatwarsSave(config: ResolveConfig, studentId: string, data: Record<string, unknown>): Promise<boolean>;
/**
 * 先生が開け閉めできる SANMON のモード。サーバの表 sanmon_mode_settings の modes のキー。
 * 「きろく」は いつも開いている（自分の記録を見るだけなので）。
 */
export declare const SANMON_MODES: readonly [{
    readonly key: "adventure";
    readonly label: "ぼうけん";
    readonly desc: "3Dの町を歩いて、モンスターと算数バトル";
}, {
    readonly key: "speed";
    readonly label: "スピードデュエル";
    readonly desc: "コンピュータと早押し";
}, {
    readonly key: "monster";
    readonly label: "モンスター対戦（コンピュータ）";
    readonly desc: "つかまえたモンスターのパーティ（3匹か5匹）で、コンピュータと対戦";
}, {
    readonly key: "class_duel";
    readonly label: "クラス対戦";
    readonly desc: "同じ学級の友だちと、モンスターのパーティで対戦";
}, {
    readonly key: "catwars";
    readonly label: "CAT-WARS";
    readonly desc: "ネコ軍団の タワーディフェンス（問題を といて ⚡。はじめは閉じている）";
}, {
    readonly key: "practice";
    readonly label: "練習";
    readonly desc: "分野をえらんで問題をとく";
}, {
    readonly key: "review";
    readonly label: "復習";
    readonly desc: "まちがえた問題を ちょうどよいころに";
}, {
    readonly key: "mock_test";
    readonly label: "本番テスト";
    readonly desc: "学校のテストの形で";
}];
/**
 * CAT-WARS の中の 1つずつのモード（2026-12-23 先生と決めた。PRISM の CAT-WARS タブで開け閉めする）。
 * 全体の鍵 catwars が閉じていれば、サーバはぜんぶ false で返す。同時対戦だけは、書いていなければ閉じている。
 * 名乗っていない子（おためし・体験）はモードを読まないので、ここでは止まらない。
 */
export declare const CATWARS_MODES: readonly [{
    readonly key: "cw_chapter";
    readonly label: "章の出撃";
    readonly desc: "ストーリー（第1章〜第8章）";
}, {
    readonly key: "cw_territory";
    readonly label: "月のちず";
    readonly desc: "区画の戦い・主・研究所";
}, {
    readonly key: "cw_expedition";
    readonly label: "週がわりの遠征";
    readonly desc: "週ごとに変わる戦場とルール";
}, {
    readonly key: "cw_patrol";
    readonly label: "パトロール";
    readonly desc: "わすれかけの項目から3問のミニ戦";
}, {
    readonly key: "cw_legend";
    readonly label: "伝説の宇宙ネコ";
    readonly desc: "伝説のげきたい戦と試練";
}, {
    readonly key: "cw_friend";
    readonly label: "なかまの基地";
    readonly desc: "同じ学級の基地（名前・番号は出ない）に攻める";
}, {
    readonly key: "cw_versus";
    readonly label: "同時対戦";
    readonly desc: "同じ学級の2人が、その場で対戦（はじめは閉じている）";
}, {
    readonly key: "cw_training";
    readonly label: "くんれんじょう";
    readonly desc: "単元の問題をといて、スタミナをためる";
}];
export type CatwarsModeKey = (typeof CATWARS_MODES)[number]['key'];
/**
 * KOKUGO-CRAFT（国語の ゲーム。2026-12-29〜）の 2つの モード。開け閉めは CAT-WARS と 同じ しくみ（PRISM の KOKUGO-CRAFT タブ）。
 * 書いていなければ 開いている（アプリ全体は class_app_access で 閉じて 始まる）。
 * 平日モードで 閉じるのは せかい だけ（_kokugo_hours）。番号ごとの 停止（_kokugo_student_lock）も せかい だけ。
 */
export declare const KOKUGO_MODES: readonly [{
    readonly key: "kc_world";
    readonly label: "せかい";
    readonly desc: "ブロックの 世界を ぼうけんする";
}, {
    readonly key: "kc_book";
    readonly label: "ことばの本";
    readonly desc: "国語の 問題を といて 行動力を ためる";
}];
export type KokugoModeKey = (typeof KOKUGO_MODES)[number]['key'];
/** 平日モードで閉じられる KOKUGO-CRAFT のモード（ことばの本は学習なので閉じない） */
export declare const KOKUGO_SCHOOL_HOURS_MODES: readonly ["kc_world"];
/** 番号ごとの停止で せかいが閉じているときの文（理由は出さない。SANMON・CAT-WARS と同じ） */
export declare const KOKUGO_STUDENT_LOCK_MESSAGE = "\u305B\u3093\u305B\u3044\u3068 \u304A\u306F\u306A\u3057\u3057\u3066\u306D";
export type SanmonModeKey = (typeof SANMON_MODES)[number]['key'] | CatwarsModeKey | KokugoModeKey;
/**
 * 先生が開けるまで閉じているモード（サーバの表に書いていなければ閉じている）。
 * サーバの _sanmon_effective_modes も、書いていなければ false を返す（古い kit のアプリでも閉じて見える）。
 * ここに無いモードは今までどおり「書いていなければ開いている」。
 */
export declare const SANMON_MODES_DEFAULT_CLOSED: readonly ["catwars", "cw_versus"];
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
export declare const SCHOOL_HOURS_MODES: readonly ["adventure", "speed", "monster", "class_duel", "catwars"];
/** 平日モードの はじめの値 */
/** SANMON だけの平日モードの対象（2026-12-23〜 CAT-WARS は _catwars_hours に分けた。PRISM の SANMON タブが使う） */
export declare const SANMON_SCHOOL_HOURS_MODES: readonly ["adventure", "speed", "monster", "class_duel"];
export declare const SCHOOL_HOURS_DEFAULT: {
    start: string;
    end: string;
    modes: SanmonModeKey[];
};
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
export declare const MODES_UNAVAILABLE_MESSAGE = "\u3064\u3046\u3057\u3093\u304C \u3046\u307E\u304F \u3044\u304B\u306A\u3044\u3088\u3002\u3059\u3053\u3057 \u307E\u3063\u3066\u306D";
export declare function isModeOpen(modes: SanmonModes | null | undefined, key: SanmonModeKey): boolean;
/** そのモードが見る平日モード（CAT-WARS は _catwars_hours、KOKUGO-CRAFT は _kokugo_hours、ほかは _school_hours） */
export declare function schoolHoursOf(modes: SanmonModes | null | undefined, key: SanmonModeKey): SanmonSchoolHours | undefined;
/** そのモードが平日モード（授業の時間）で閉じているか */
export declare function isSchoolHoursLocked(modes: SanmonModes | null | undefined, key: SanmonModeKey): boolean;
/**
 * 閉じているモードを押したときに子どもに出す文。開いていれば null。
 * 授業の時間で閉じているときは「いつ開くか」と「いまできること」を出す（ただ閉じるより、こわれたと思われない）。
 */
export declare function modeLockMessage(modes: SanmonModes | null | undefined, key: SanmonModeKey): string | null;
/** 平日モードの時間か（端末の時計。通信が切れたときだけ使う。祝日は分からないので 月〜金 で見る） */
export declare function inSchoolHoursLocal(sh: Pick<SanmonSchoolHours, 'start' | 'end'>, now?: Date): boolean;
/**
 * 通信が切れたとき：前に読めた結果から、いまの開け閉めを作る。
 * 平日モードの時刻は、覚えた結果の active をそのまま信じず、端末の時計（日本時間・月〜金）でやりなおす
 * （授業の時間なら閉じる側。先生が「いまだけ開ける」を押した時刻 open_until より前だけ開ける）。
 * 先生の開け閉め（base。平日モードを入れる前）と、番号ごとの停止（_student_lock）は そのまま守る。
 */
export declare function offlineModes(cached: SanmonModes, now?: Date): SanmonModes;
/** 読めなくて、きょうの覚えも無いとき：ゲームのモード（平日モードの対象の5つ・CAT-WARS・KOKUGO-CRAFT のせかい）をぜんぶ閉じる。練習・復習・本番テスト・ことばの本は今までどおり */
export declare function unavailableModes(): SanmonModes;
/** モードを使い回す時間。先生が授業中に開ける・授業の時間の境目があるので、ほかの読み取り（60秒）より短い */
export declare const MODES_FRESH_MS = 30000;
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
export declare function fetchSanmonModes(config: ResolveConfig, studentId: string, opts?: Pick<ReadOptions, 'force'>): Promise<{
    ok: false;
    message: string;
    modes?: undefined;
    offline?: undefined;
} | {
    ok: true;
    modes: SanmonModes;
    message?: undefined;
    offline?: undefined;
} | {
    ok: true;
    modes: SanmonModes;
    offline: true;
    message?: undefined;
}>;
/**
 * 平日モードで閉じているモードを押したことをサーバに残す（先生の PRISM に「押した回数」として出る。ばつではなく声かけのため）。
 * サーバは、本当に平日モードで閉じているときだけ・同じモードは3分に1回だけ残す。失敗しても何もしない。
 */
export declare function reportLockHit(config: ResolveConfig, studentId: string, key: SanmonModeKey): Promise<void>;
//# sourceMappingURL=index.d.ts.map