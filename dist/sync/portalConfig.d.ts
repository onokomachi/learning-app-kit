/**
 * 学級ポータル全体の設定を、単元アプリが読む（2026-11-07）。
 *
 * - requireJoin：普通のリンクでは 学級コード＋番号を必須にする（PRISM の管理タブのスイッチ。はじめは切）
 * - trialListed / trialFeatures：体験版で このアプリを出すか、どの項目を使えるか（PRISM の管理タブ）
 *
 * サーバの portal_app_config（apps.url の origin と location.origin で、どのアプリかを見分ける）。
 * 読めたら端末に覚えておく（openCache.ts。60秒は使い回し、日本時間で日付が変わるまで有効）。通信が切れたときは、きょう読めた値を使う。
 * きょうの覚えも無く読めなかったとき（2026-12-10 先生と決めた）：
 *   - 体験中は、体験の項目を すべて閉じる・「体験に出さない」扱いにする（閉じたものを通信障害で開けない）
 *   - 名乗っていない子の「ログイン必須」は今までどおり（読めなければ必須にしない。そもそも通信できないので）
 */
import type { ResolveConfig } from './student.js';
import { type ReadOptions } from './openCache.js';
export interface PortalAppConfig {
    requireJoin: boolean;
    appId: string | null;
    trialListed: boolean;
    /** 閉じた項目だけ false。キーが無い項目は使える */
    trialFeatures: Record<string, boolean>;
}
/** SOL の体験の入口 */
export declare const SOL_TRIAL_URL = "https://class-portal-kids.vercel.app/#trial";
/** いまわかっている設定（まだ読んでいなければ、きょう覚えた値。それも無ければ null） */
export declare function getPortalConfig(): PortalAppConfig | null;
/** 読めず、きょうの覚えも無いか（体験中は、項目をぜんぶ閉じる） */
export declare function isPortalConfigUnavailable(): boolean;
export declare function subscribePortalConfig(cb: (c: PortalAppConfig | null) => void): () => void;
/**
 * サーバから読みなおす（60秒以内に読めていれば、通信せずに その値）。
 * 読めなければ null を返す（きょう覚えた値があれば、getPortalConfig() はそれを返す）。
 */
export declare function loadPortalConfig(config: ResolveConfig, opts?: ReadOptions): Promise<PortalAppConfig | null>;
/**
 * 体験中に、その項目を使えるか。体験中でなければ いつも true。
 * 項目の設定が無いときは使える（はじめの設定は「全部使える」）。
 * 読んでいる途中は使える（すぐ読める）。読めず、きょうの覚えも無いときは、閉じる（2026-12-10）。
 */
export declare function trialAllows(key: string | null | undefined, cfg?: PortalAppConfig | null): boolean;
/** 体験を1回数える（タブごとに1回だけ。答えの中身は送らない） */
export declare function trialHit(config: ResolveConfig): Promise<void>;
export interface TrialAppEntry {
    appId: string;
    title: string;
    subject: string | null;
    grade: number | null;
    url: string;
}
/**
 * SOL の体験の入口に並べるアプリ（体験に出す設定のものだけ）。
 * 読めなければ、きょう読めた一覧（無ければ null＝並べない）。
 */
export declare function fetchTrialApps(config: ResolveConfig, opts?: ReadOptions): Promise<TrialAppEntry[] | null>;
/** 体験の入口から開くリンク（アプリのアドレスの最後に #trial） */
export declare function buildTrialUrl(appUrl: string): string;
/** テスト用 */
export declare function _setPortalConfigForTest(c: PortalAppConfig | null): void;
//# sourceMappingURL=portalConfig.d.ts.map