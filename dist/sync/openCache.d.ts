/**
 * 開け閉めの読み取りの「覚え」と「やり直し」（2026-12-10 先生と決めた。通信が切れたとき閉じたものを開けない）。
 *
 * これまでは「読めないときは開く（学習を止めない）」だった。すると、先生が閉じた単元・ゲームが、通信障害のときに
 * 開いてしまう（サーバが重いときに起きる。しかも授業中に）。そこで読み取りぜんぶ（単元の開け閉め・モードの鍵・
 * ポータルの設定・体験に出すアプリ）を、次のきまりにそろえる：
 *
 *   1. 読めたら、結果と時刻を端末（localStorage。学級・番号ごと＝studentId ごと）に覚える
 *   2. 読めないときは、覚えた結果を使う（**日本時間で日付が変わったら使わない**）
 *   3. 覚えが無い（または日付が変わった）ときは、**閉じる**（呼ぶ側が 開かない）
 *   4. 読めた結果は短い時間（60秒。モードは30秒）使い回す。同じ画面で何度も呼んでも、通信は1回
 *   5. 読めなかったら、次に読むまでの間をのばす（5秒→10秒→20秒…最大2分。±3割のばらつき）。
 *      そのあいだに呼ばれても通信しない（サーバが重いときに みんなで たたかない）
 *
 * 名乗っていない子（おためし・デモ）は、そもそも開け閉めを読まないので、ここには来ない（今までどおり）。
 * 覚えは localStorage が使えない端末でも、このページの間は（メモリに）持つ。
 */
import type { ResolveConfig } from './student.js';
/** 読めた結果を そのまま使い回す時間 */
export declare const OPEN_FRESH_MS = 60000;
/** 1回の読み取りを待つ長さ（これを過ぎたら「読めなかった」。待ちっぱなしで 閉じた単元が開いたままにならない） */
export declare const RPC_TIMEOUT_MS = 8000;
/** やり直しの間: はじめ 5秒、倍々で、最大 2分 */
export declare const RETRY_BASE_MS = 5000;
export declare const RETRY_MAX_MS = 120000;
/** いまの時刻（ミリ秒）。テストで時計を差しかえられるように、ここを通す */
export declare function nowMs(): number;
/** 日本時間の日付 'YYYY-MM-DD'（覚えの有効期限は、この日付が変わるまで） */
export declare function jstDay(ms: number): string;
export interface CacheHit<T> {
    value: T;
    at: number;
    /** 使い回してよいほど新しいか（freshMs 以内） */
    fresh: boolean;
}
/** 覚えを取り出す。日本時間で日付が変わっていたら（きのうの覚えは）無いものとして null */
export declare function cacheGet<T>(key: string, freshMs?: number, now?: number): CacheHit<T> | null;
export declare function cachePut(key: string, value: unknown, now?: number): void;
/** やり直しまでの間（失敗が n 回目）。5秒・10秒・20秒…最大2分、±3割のばらつき */
export declare function retryDelayMs(failures: number, random?: () => number): number;
/** 読めなかったことを覚える。次に読んでよいまでの ミリ秒を返す */
export declare function noteFailure(key: string, now?: number): number;
export declare function noteSuccess(key: string): void;
/** 次に読んでよいまで あと何ミリ秒か（0 ならいま読める） */
export declare function backoffLeftMs(key: string, now?: number): number;
export type RpcRead<T> = {
    ok: true;
    data: T;
} | {
    ok: false;
};
/** サーバの関数を1回呼ぶ。8秒で打ち切る。失敗（通信・HTTP エラー・時間切れ）は ok:false */
export declare function rpcRead<T>(config: ResolveConfig, fn: string, body: unknown, timeoutMs?: number): Promise<RpcRead<T>>;
/**
 * どこから答えを得たか。
 * - fresh：覚えが新しいので、通信しなかった
 * - network：いま読めた
 * - cache：読めなかった（または やり直しの間）ので、きょう覚えた結果を使った
 * - none：読めなかった・覚えも無い（→ 呼ぶ側は閉じる）
 */
export type ReadSource = 'fresh' | 'network' | 'cache' | 'none';
export interface ReadResult<T> {
    value: T | null;
    source: ReadSource;
    /** 読めなかったとき、次に読んでよいまでの ミリ秒（読めたときは 0） */
    retryInMs: number;
}
export interface ReadOptions {
    /** 覚えを使い回す時間（既定 60秒） */
    freshMs?: number;
    /** 覚えも やり直しの間も 無視して読む（「もういちど ためす」を押したとき） */
    force?: boolean;
}
/**
 * 覚え付きの読み取り。fetcher は ok:true で値を返す（形が合わなければ ok:false にする）。
 * 同じ key の読み取りが 走っているあいだは、その結果を共有する（同じ画面で何度呼んでも通信は1回）。
 */
export declare function cachedRead<T>(key: string, fetcher: () => Promise<RpcRead<T>>, opts?: ReadOptions): Promise<ReadResult<T>>;
/** テスト用 */
export declare function _setClockForTest(now: (() => number) | null, random?: (() => number) | null): void;
export declare function _resetOpenCacheForTest(): void;
//# sourceMappingURL=openCache.d.ts.map