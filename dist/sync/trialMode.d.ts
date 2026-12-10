/** URL のハッシュに trial が入っているか（#trial ／ #trial=1 ／ #c=..&trial） */
export declare function hashHasTrial(hash: string): boolean;
/** このタブは体験中か。はじめて呼ばれたときに URL の #trial を受け取る（名乗りのある端末では受け取らない） */
export declare function isTrial(): boolean;
/**
 * 体験の入口（#trial）を開いたが、この端末に名乗りがあるので体験にしなかったか。
 * SOL の体験の入口が「この たんまつでは たいけんは つかえないよ」を出すために使う。
 * 単元アプリは 見なくてよい（ふつうの名乗りのまま動く）。
 */
export declare function trialBlockedByStudent(): boolean;
/** 体験を おわる（このタブを ふつうにもどして、読みなおす） */
export declare function endTrial(): void;
/** テスト用：覚えている状態を消す */
export declare function _resetTrialForTest(): void;
//# sourceMappingURL=trialMode.d.ts.map