import { isTrial, type PortalAppConfig } from '../sync/index.js';
/** いまの設定（読めたら更新される） */
export declare function usePortalConfig(): PortalAppConfig | null;
/** 設定が読めず、きょうの覚えも無いか（体験の項目を閉じる合図。読めたら false にもどる） */
export declare function usePortalConfigUnavailable(): boolean;
/** 体験中で、その項目が閉じていれば そのキー。使えるなら null（体験中でなければ いつも null） */
export declare function useTrialLocked(key: string | null | undefined): string | null;
/** 体験中に、項目ごとに使えるかを調べる関数を返す（画面の中で何度も調べるとき） */
export declare function useTrialAllows(): (key: string | null | undefined) => boolean;
/** 体験で閉じた項目の画面の代わり。onBack で前の画面（メニュー）にもどる */
export declare function TrialLock({ onBack, label }: {
    onBack: () => void;
    label?: string;
}): import("react").JSX.Element;
/** 体験中の記録の あつかい（画面に出す文。JoinGate の設定の行も同じ文を使う） */
export declare const TRIAL_RECORD_NOTE = "\u304D\u308D\u304F\u306F \u3053\u306E \u305F\u3093\u307E\u3064\u306B \u306E\u3053\u308B\u3088\u3002\u305F\u3044\u3051\u3093\u306E \u3042\u3044\u3060\u306F \u5148\u751F\u306B \u304A\u304F\u3089\u306A\u3044\u3088\u3002";
/**
 * 体験中のタブのしるし（2027-01-01〜）。ふだんは左下の小さな札「たいけんばん」だけ。押すと 記録のあつかいと「おわる」を出す。
 * - 前は 幅316pxの帯で「きろくは のこらないよ」と出していたが、記録は端末に残るので誤りだった。下のボタンにも重なっていた。
 * - 札の見た目は小さく、押せる広さは 44px を守る（外の button が 44px・中の span が見た目）。
 */
export declare function TrialBanner(): import("react").JSX.Element;
/**
 * PRISM で「体験に出さない」にしたアプリを、体験で開いたとき。
 * unavailable：設定が読めず、きょうの覚えも無いとき（通信障害。体験に出してよいか分からないので閉じる。2026-12-10）
 */
export declare function TrialNotListed({ unavailable }?: {
    unavailable?: boolean;
}): import("react").JSX.Element;
export { isTrial };
//# sourceMappingURL=TrialGate.d.ts.map