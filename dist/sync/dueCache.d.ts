/**
 * 「わすれかけ」（復習の期限が来た項目）を、SANMON・CAT-WARS・ムシカードバトルが同じしくみで読むための覚え（2026-12-14）。
 *
 * 読むのは既存の fetchMyProgress（サーバの my_skill_state。自分の行だけ）。ここは通信をふやさないための層：
 *   1. 読めたら端末（localStorage `lak_due_v1_<studentId>`。必要な列だけ）に覚える
 *   2. **30分（±20%のばらつき）は通信しない**。日本時間で日付が変わったら読みなおす
 *   3. 読めなかったら 5秒→10秒→20秒…最大10分（±30%）まで間をのばす。そのあいだは通信しない
 *   4. 読めないときは覚えを返す（無ければ空で ok:false）。「わすれかけ」は 開け閉めの鍵ではないので、昨日の覚えも使う
 *   5. 同時に呼ばれたら 1本にまとめる（35人が同時に開いても 1人あたりの通信は ふえない）
 *   6. 名乗っていない（studentId なし）・体験中は 通信せず 空を返す
 *
 * 熟達（isMasteredRow）しているのに期限が来た項目は kind:'forgetting'（わすれかけ）、熟達していないものは 'weak'（にがて）。
 * 期限が来ているかは 呼んだ時刻で数えなおす（覚えた時刻ではない）。
 */
import { type MySkillRow } from './pull.js';
import type { ResolveConfig } from './student.js';
/** 読めた結果を そのまま使い回す時間（これに ±20% のばらつき。端末ごとに少しずらす） */
export declare const DUE_FRESH_MS: number;
export declare const DUE_FRESH_JITTER = 0.2;
/** 1回の読み取りを待つ長さ */
export declare const DUE_TIMEOUT_MS = 8000;
/** 失敗後のやり直しの間：はじめ 5秒、倍々で、最大 10分 */
export declare const DUE_RETRY_BASE_MS = 5000;
export declare const DUE_RETRY_MAX_MS: number;
export type DueKind = 'forgetting' | 'weak';
/** 期限が来た1項目。kind: 熟達ずみ＝わすれかけ／熟達まだ＝にがて */
export type DueItem = MySkillRow & {
    kind: DueKind;
};
export interface DueResult {
    /** いま読めた（または新しい覚えを使った）か。読めず覚えもないとき false */
    ok: boolean;
    /** 自分の全項目（必要な列だけ。box・last_ts は null） */
    rows: MySkillRow[];
    /** 期限が来ている項目（期限超過が大きい順） */
    due: DueItem[];
    /** 覚えた時刻（ミリ秒）。覚えが無ければ 0 */
    at: number;
}
export interface LoadDueOptions {
    /** 新しさの判定だけ無視して読む（やり直しの間は守る＝サーバが重いときに たたかない） */
    force?: boolean;
}
/** 失敗が n 回目のあとの間（5秒・10秒・20秒…最大10分、±30%） */
export declare function dueRetryDelayMs(failures: number, random?: () => number): number;
/** 通信せずに、覚えだけを見る（画面の最初の描きに使う）。覚えが無ければ null */
export declare function peekDueSkills(studentId: string | null | undefined): DueResult | null;
/**
 * わすれかけを読む。新しい覚えがあれば通信しない。名乗っていない・体験中は通信せず空を返す。
 */
export declare function loadDueSkills(config: ResolveConfig, studentId: string | null | undefined, opts?: LoadDueOptions): Promise<DueResult>;
/** その項目が「わすれかけ」（熟達していたのに期限が来た）か */
export declare function isForgetting(due: readonly DueItem[], appId: string, skillId: string): boolean;
/** アプリごとに、期限が来た項目の skill_id を集める（期限超過が大きい順のまま） */
export declare function dueByApp(due: readonly DueItem[]): Map<string, string[]>;
/** ゲームが「自分が出せる単元（app_id）」だけにしぼる */
export declare function dueForApps(due: readonly DueItem[], appIds: readonly string[]): DueItem[];
/** テスト用 */
export declare function _setDueClockForTest(now: (() => number) | null, random?: (() => number) | null): void;
export declare function _resetDueCacheForTest(): void;
//# sourceMappingURL=dueCache.d.ts.map