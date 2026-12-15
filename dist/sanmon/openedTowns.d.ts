/**
 * 「いちど ひらいた 町（区画・マップ）」の一覧を 軽く読む・足す（0.48.0・2026-12-15 先生と決めた）。
 *
 * 町を ひらく 4つの 条件（kit の sanmonUnits）は、練習で まちがえると 熟達が 下がって 閉じなおる。先生の決め：
 * 「いちど ひらいた 町は 閉じない」。その覚えは サーバの 表 sanmon_town_open（student_id・town_key・opened_at。足すだけ）。
 * **3つの ゲーム（SANMON・CAT-WARS の 月の ちず・ムシカードバトルの マップ）が この 1つの 一覧を 読む。**
 *
 * - 読む（loadOpenedTowns）：サーバの `sanmon_town_open_list`（行が 少ない＝読む 量が 小さい。sanmon_status の 重い 計算を しない）。
 *   openCache の きまり：きょう 読めた 結果を 覚える・60秒は 通信しない・失敗は 5秒 → 最大2分（ばらつきつき）・8秒で 打ち切る。
 *   **読めないときは 端末の 覚え**（このファイルの 端末の 覚え＝下）。何も 無ければ 空（＝ひらいた 町は 無い。呼ぶ側は 4つの 条件で 決める）。
 * - **端末に 覚えた「ひらいた」は 閉じなおさない**：読めた 一覧と 足した 町を 端末に 足していく（減らさない・日づけで 消さない）。
 *   子ども別（studentId つき）。ほかの子の 覚えは 使わない。
 * - 足す（markOpenedTowns）：ゲームが「この町は ひらいた」と 分かったとき（4つの 条件を 満たした・セーブに 残っている）に 呼ぶ。
 *   サーバが まだ 知らない 町だけ、`sanmon_town_open_mark` で 1回の 通信で あずける（足すだけ・同じ行は 何もしない）。
 *   失敗しても 学習は つづける（端末には もう 覚えた）。失敗の あとは 間を のばす。同じ町を 二度 送らない。
 *   fetchSanmonStatus も 同じ 道（reportOpenTowns）で メーターで ひらいた 町を あずけている。
 * - **名乗っていない 子（おためし・体験・デモ）は 呼ばない**（通信 0 件。呼ぶ側の きまり。ここは studentId が 無ければ 何もしない）。
 *
 * サーバの SQL は PRISM の supabase/sql/2026-12-15-town-open-list.sql（`sanmon_town_open_list`）。まだ 流していない あいだは
 * 読めない（失敗の あつかい）ので 端末の 覚えだけで 動く。
 */
import type { ResolveConfig } from '../sync/student.js';
import { type ReadOptions, type ReadSource } from '../sync/openCache.js';
/** この子が いちど ひらいた 町（端末の 覚え。ほかの子の 分は 返さない。通信しない） */
export declare function openedTownsOnDevice(studentId: string | null | undefined): string[];
/**
 * 端末に 足す（減らさない）。新しく 足したら true。
 * べつの子の 覚えが 残っていたら その子の 分は すてて、この子の 分から はじめる。
 */
export declare function rememberOpenedTowns(studentId: string | null | undefined, keys: readonly string[]): boolean;
/**
 * サーバの 一覧を 読めた：端末に 足し、「サーバが 知っている」に 入れる。
 * fetchSanmonStatus（opened_towns）と loadOpenedTowns・markOpenedTowns が 呼ぶ。
 */
export declare function noteServerOpened(studentId: string, keys: readonly string[] | undefined): void;
export interface OpenedTownsRead {
    /** ひらいた 町の key（サーバの 一覧 ∪ 端末の 覚え）。読めなくても 端末の 覚えは 入る */
    towns: string[];
    /** サーバの 一覧を 読めた（きょうの 覚えを 含む）。false＝端末の 覚えだけ */
    ok: boolean;
    source: ReadSource;
    /** 読めなかったとき、次に 読んで よい まで（ミリ秒） */
    retryInMs: number;
}
/**
 * ひらいた 町の 一覧。ok が false でも towns には 端末の 覚えが 入る（**ひらいた 町は 通信障害で 閉じない**）。
 * 空なら「ひらいた 町は まだ 無い」か「読めない・覚えも 無い」：どちらでも 呼ぶ側は 4つの 条件で 決める（閉じる側）。
 * 名乗っていない（studentId が 無い）ときは 何も 読まない。
 */
export declare function loadOpenedTowns(config: ResolveConfig, studentId: string | null | undefined, opts?: ReadOptions): Promise<OpenedTownsRead>;
/**
 * 「この町は ひらいた」を 足す（端末に すぐ・サーバへは まだ 知らない 町だけ）。サーバへ 渡せたか（または 知らせる ことが 無い）なら true。
 * 同じ 子の 呼び出しは 順番に 1つずつ（重なっても 同じ町を 二度 送らない）。失敗は 5秒 → … 最大2分 あける（そのあいだは 通信しない）。
 */
export declare function markOpenedTowns(config: ResolveConfig, studentId: string | null | undefined, keys: readonly string[]): Promise<boolean>;
/** テスト用 */
export declare function _resetOpenedTownsForTest(): void;
//# sourceMappingURL=openedTowns.d.ts.map