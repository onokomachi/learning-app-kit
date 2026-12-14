/**
 * 学級の今週の協力目標のメーター（がっきゅう みんなで 今週 まちがえずに ○ / ○ 問）。
 * 個人の数・順位は出さない（goal は学級の合計だけ）。見た目は inline style で自己完結（アプリのテーマに沈まない）。
 * 字は 12px 以上。goal が 0（学級なし・読めない）のときは何も出さない。
 */
import type { CSSProperties } from 'react';
import type { ClassWeekGoal } from '../sync/classGoal.js';
export interface ClassGoalMeterProps {
    goal: ClassWeekGoal | null;
    /** メーターの色（たっせい前）。既定は水色 */
    accent?: string;
    /** 達成したときの色。既定は金 */
    doneColor?: string;
    /** 文字の色。既定は白 */
    textColor?: string;
    /** メーターのみぞの色 */
    trackColor?: string;
    style?: CSSProperties;
}
export declare function ClassGoalMeter({ goal, accent, doneColor, textColor, trackColor, style, }: ClassGoalMeterProps): import("react").JSX.Element | null;
//# sourceMappingURL=ClassGoalMeter.d.ts.map