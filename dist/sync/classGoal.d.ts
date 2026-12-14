/**
 * 学級の「今週の協力目標」（2026-12-14）。学級みんなで 今週 まちがえずに 何問 とけたか。
 *
 * サーバの my_class_week_goal(p_student_id) は、学級の合計（solved）と人数（members）だけを返す。
 * **子どもに個人の数・順位は出さない（返さない）**。目標は 1人あたり CLASS_WEEK_GOAL_PER_MEMBER 問 × 人数。
 *
 * 通信は少なく：10分（±20%）は通信しない・失敗は 5秒→最大10分の間をのばす・同時に呼ばれたら 1本・
 * 覚えは端末（localStorage `lak_cgoal_v1_<studentId>`。週（日本時間の月曜はじまり）がかわったら捨てる）。
 * 名乗っていない・体験中は 通信せず null。学級が無い（サーバが null）ときも null。
 */
import type { ResolveConfig } from './student.js';
/** 1人あたり 週150問（まちがえずに）。学級の目標＝これ × 人数 */
export declare const CLASS_WEEK_GOAL_PER_MEMBER = 150;
export declare const GOAL_FRESH_MS: number;
export declare const GOAL_FRESH_JITTER = 0.2;
export declare const GOAL_RETRY_BASE_MS = 5000;
export declare const GOAL_RETRY_MAX_MS: number;
export interface ClassWeekGoal {
    /** いま読めた（または新しい覚えを使った）か。読めず覚えもないとき false（このとき goal は 0） */
    ok: boolean;
    /** 週の始まり 'YYYY-MM-DD' */
    weekStart: string;
    /** 学級みんなで 今週 まちがえずに とけた数 */
    solved: number;
    /** 学級の人数 */
    members: number;
    /** 目標＝人数 × CLASS_WEEK_GOAL_PER_MEMBER */
    goal: number;
    /** solved / goal（0〜1。目標が 0 なら 0） */
    ratio: number;
    /** 目標に とどいたか */
    achieved: boolean;
}
/** サーバの返り値から、目標の数を出す（純粋。テストできる） */
export declare function goalFromCounts(solved: number, members: number): {
    goal: number;
    ratio: number;
    achieved: boolean;
};
export declare function goalRetryDelayMs(failures: number, random?: () => number): number;
/** 通信せずに、覚えだけを見る（画面の最初の描きに使う）。覚えが無い・学級なしは null */
export declare function peekClassWeekGoal(studentId: string | null | undefined): ClassWeekGoal | null;
/**
 * 学級の今週の目標を読む。名乗っていない・体験中・学級なしは null（通信もしない／しても覚えるだけ）。
 * 読めなくて覚えも無いときは ok:false（goal 0）を返す（メーターは出さなくてよい）。
 */
export declare function loadClassWeekGoal(config: ResolveConfig, studentId: string | null | undefined): Promise<ClassWeekGoal | null>;
/** テスト用 */
export declare function _setGoalClockForTest(now: (() => number) | null, random?: (() => number) | null): void;
export declare function _resetClassGoalForTest(): void;
//# sourceMappingURL=classGoal.d.ts.map