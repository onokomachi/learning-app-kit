/**
 * 学習記録の送信を まとめる（2026-12-29。無料枠の CPU を へらす）。
 *
 * 前は「書きこみが3秒止まったら送る」で、1問ごとに 通信していた。いまは **最初の 未送信の書きこみから 約30秒**で
 * まとめて1回送る（あとの書きこみで 待ちは のびない）。正本は 端末の localStorage なので、送れなかった分は 次の機会に届く。
 * 画面を隠すとき（visibilitychange・pagehide）は、予定がある分を keepalive つきで すぐ送る。
 * すぐ 最新の記録が要る読み（fetchSanmonStatus など）は、先に flushPendingSync() を待つ。
 */
/** 最初の書きこみから送るまで（±20% ばらつかせる。学級で いっせいに 送らないため） */
export declare const BATCH_MS = 30000;
/** 起動時・名乗りが決まったときの 送りなおし */
export declare const SOON_MS = 3000;
export interface SendOptions {
    /** 画面を閉じても 送りきる（本文が大きいときは 付けない） */
    keepalive?: boolean;
}
export interface Batcher {
    /** 予約する。waitMs を省くと まとめ送り（約30秒）。早い予定があれば そのまま（待ちを のばさない） */
    request(waitMs?: number): void;
    /** いまから waitMs に 予約しなおす（debounceMs・wait を 明示したとき） */
    restart(waitMs: number): void;
    /** 予定があれば いま送る。送っている途中なら 終わってから（keepalive のときは 途中でも すぐ） */
    flush(opts?: SendOptions): void;
    /** 送っている途中・順番待ちが あれば、終わると 解ける Promise。無ければ null */
    settled(): Promise<void> | null;
}
/** run は 呼んだ瞬間に（await の前に）送る中身を 決めること */
export declare function createBatcher(run: (opts: SendOptions) => Promise<unknown>): Batcher;
/**
 * まだ送っていない記録を いま送り、終わるまで（長くても maxWaitMs）待つ。
 * 予定も 送信中も 無ければ 通信0件で すぐ返る。投げない。返すのは「送るもの（送信中を ふくむ）が あったか」。
 */
export declare function flushPendingSync(maxWaitMs?: number): Promise<boolean>;
/** 送信用の fetch。keepalive は 本文（送っている途中の分も 合わせる）が 上限以下のときだけ 付ける */
export declare function syncFetch(url: string, init: {
    method: string;
    headers: Record<string, string>;
    body: string;
}, opts?: SendOptions): Promise<Response>;
/** テスト用：登録した送信を 忘れる */
export declare function _resetBatchForTest(): void;
//# sourceMappingURL=batch.d.ts.map