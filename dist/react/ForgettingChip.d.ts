/**
 * 「🍂 わすれかけ」の小さなしるし。熟達していたのに復習の期限が来た項目（kind:'forgetting'）に付ける。
 * 熟達まだの期限切れ（kind:'weak'）は「にがて」。見た目は inline style で自己完結（字は 12px 以上）。
 */
import type { CSSProperties } from 'react';
import type { DueKind } from '../sync/dueCache.js';
export interface ForgettingChipProps {
    kind: DueKind;
    style?: CSSProperties;
}
export declare function ForgettingChip({ kind, style }: ForgettingChipProps): import("react").JSX.Element;
//# sourceMappingURL=ForgettingChip.d.ts.map