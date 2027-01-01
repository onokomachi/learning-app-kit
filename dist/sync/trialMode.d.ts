/** URL のハッシュに trial が入っているか（#trial ／ #trial=1 ／ #c=..&trial） */
export declare function hashHasTrial(hash: string): boolean;
/** このタブは体験中か。はじめて呼ばれたときに URL の #trial を受け取る（名乗りのある端末では受け取らない） */
export declare function isTrial(): boolean;
/**
 * 体験中の記録を しまう場所の名前（体験中でなければ そのまま）。
 *
 * 同じ場所に書くと、あとで この端末で名乗ったとき、体験の記録が その子の記録として送られてしまう
 * （名乗りが決まると 端末の記録を ぜんぶ送りなおすため。集計した数は 体験の分だけ取りのぞけない）。
 * だから はじめから 別の場所に しまう（2027-01-01 先生と決めた）。送信する側は ふつうの場所だけを読む。
 */
export declare function trialScopedKey(name: string): string;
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