/**
 * 「🍂 わすれかけ」の小さなしるし。熟達していたのに復習の期限が来た項目（kind:'forgetting'）に付ける。
 * 熟達まだの期限切れ（kind:'weak'）は「にがて」。見た目は inline style で自己完結（字は 12px 以上）。
 */
import type { CSSProperties } from 'react';
import type { DueKind } from '../sync/dueCache.js';

const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';

export interface ForgettingChipProps {
  kind: DueKind;
  style?: CSSProperties;
}

export function ForgettingChip({ kind, style }: ForgettingChipProps) {
  const forgetting = kind === 'forgetting';
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: FONT, fontSize: 12, fontWeight: 800, lineHeight: 1.3,
        padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap',
        background: forgetting ? '#fef3c7' : '#e0e7ff', color: forgetting ? '#92400e' : '#3730a3',
        ...style,
      }}
    >
      {forgetting ? '🍂 わすれかけ' : '💪 にがて'}
    </span>
  );
}
