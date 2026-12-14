/**
 * skill_state（到達状況）の「送れた中身」の覚え（2026-12-14）。
 *
 * これが要る理由: 送信は毎回その単元の全部の行（SANMON は150行ほど）を送っていた。同じ中身を
 * 送り直すだけで、サーバの skill_state は行ごとに書きかわる（274万回の更新。docs/DATA.md）。
 * 前に送れた中身と同じ行は送らないようにして、通信と書きこみをへらす。
 *
 * 覚えかた: 行ごとに中身のハッシュを localStorage `lak_ss_sent_<app>` に持つ（{ s: 名乗りの studentId か ''、h: { skill_id: ハッシュ } }）。
 * - **送れたとき（HTTP ok）だけ**更新する。失敗したら覚えないので、次にまた送る。
 * - **名乗りが変わったら全部送り直す**（覚えの `s` がいまの名乗りとちがう・subscribeStudent で消す）。
 *   サーバは student_id ごとに行を持つので、名乗りが変わる前に送った分は、新しい名乗りには届いていない。
 * - localStorage が使えない端末では何も覚えない（毎回ぜんぶ送る＝今までどおり）。
 * サーバの形・引数は変えない（送る行がへるだけ）。
 */
/** 覚えに使う行の形（push.ts の PushRow・storage.ts の toRows の どちらでも合う） */
export interface SentRow {
    skill_id: string;
    attempts: number;
    corrects: number;
    perfect_streak?: number;
    box?: number | null;
    next_due_ts?: number | null;
    last_ts?: number | null;
}
/** 送る中身（skill_id 以外の全部）のハッシュ。同じ中身なら同じ文字列 */
export declare function rowHash(r: SentRow): string;
/** 覚えを消す（次の送信で ぜんぶ送りなおす）。名乗りが変わったとき */
export declare function clearSkillSentMark(appId: string): void;
/**
 * 送る行から、前に送れた中身と同じ行をのぞく。
 * 返る commit() は「その行を送れた」あとに呼ぶ（失敗したら呼ばない）。
 */
export declare function unsentRows<T extends SentRow>(appId: string, studentId: string | null | undefined, rows: T[]): {
    rows: T[];
    commit: () => void;
};
//# sourceMappingURL=skillSent.d.ts.map