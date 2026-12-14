/**
 * 学級の今週の協力目標のメーター（がっきゅう みんなで 今週 まちがえずに ○ / ○ 問）。
 * 個人の数・順位は出さない（goal は学級の合計だけ）。見た目は inline style で自己完結（アプリのテーマに沈まない）。
 * 字は 12px 以上。goal が 0（学級なし・読めない）のときは何も出さない。
 */
import type { CSSProperties } from 'react';
import type { ClassWeekGoal } from '../sync/classGoal.js';

const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';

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

export function ClassGoalMeter({
  goal, accent = '#22d3ee', doneColor = '#fbbf24', textColor = '#ffffff', trackColor = 'rgba(255,255,255,0.18)', style,
}: ClassGoalMeterProps) {
  if (!goal || !goal.ok || goal.goal <= 0) return null;
  const pct = Math.round(goal.ratio * 100);
  const done = goal.achieved;
  return (
    <div
      role="group"
      aria-label={`がっきゅう みんなで 今週 まちがえずに ${goal.solved} 問。目標 ${goal.goal} 問`}
      style={{ fontFamily: FONT, color: textColor, boxSizing: 'border-box', minHeight: 44, padding: '8px 12px', ...style }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 14, fontWeight: 800, lineHeight: 1.4 }}>
        <span>がっきゅう みんなで 今週 まちがえずに</span>
        <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{goal.solved} / {goal.goal} 問</span>
      </div>
      <div
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        style={{ marginTop: 6, height: 12, borderRadius: 999, background: trackColor, overflow: 'hidden' }}
      >
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: done ? doneColor : accent }} />
      </div>
      {done && <div style={{ marginTop: 6, fontSize: 14, fontWeight: 900, color: doneColor }}>🎉 みんなで たっせい！</div>}
    </div>
  );
}
