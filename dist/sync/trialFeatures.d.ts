/**
 * 体験版で オン・オフできる項目（2026-11-07 先生と決めた）。PRISM の管理タブと、各アプリの画面が同じ一覧を使う。
 *
 * アプリの種類ごとに項目がちがう。キーはサーバの trial_settings.features にそのまま入る（変えると設定がずれる）。
 * - 算数：練習・本番テスト・実力の階段・ボス戦
 * - 国語（本文あり）：本文・問題・漢字・組み立て（対比）
 * - 英語：教材A・教材B・Can-Do チェック
 * - SANMON：モード（クラス対戦は学級が要るので、体験ではいつも閉じる）
 * - CAT-WARS：ホームの入口の3つ（出撃・ネコ部隊・あつめる。2026-11-16 CW-5c）。SANMON と同じく 少なく
 * - KOKUGO-CRAFT（国語のゲーム。2026-12-29〜）：せかい・ことばの本（'kokugo' は本文のある国語の単元なので別の種類）
 * - つなぎ言葉：項目なし（アプリ全体を出す／出さないだけ）
 */
export type TrialFamily = 'math' | 'kokugo' | 'eigo' | 'sanmon' | 'catwars' | 'kokugo-craft' | 'whole';
export interface TrialFeature {
    key: string;
    label: string;
}
export declare const TRIAL_FEATURE_SETS: Record<TrialFamily, readonly TrialFeature[]>;
/** app_id から種類を決める。一覧に無いものは算数（算数の単元アプリはみな同じ4つの画面を持つ） */
export declare function trialFamilyOf(appId: string): TrialFamily;
/** 算数アプリの画面（App.tsx の view.kind）→ 項目のキー。HUB・LOG など 項目に入らない画面は null */
export declare function mathTrialKey(kind: string): string | null;
//# sourceMappingURL=trialFeatures.d.ts.map