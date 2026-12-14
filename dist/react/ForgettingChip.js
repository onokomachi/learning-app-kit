import { jsx as _jsx } from "react/jsx-runtime";
const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
export function ForgettingChip({ kind, style }) {
    const forgetting = kind === 'forgetting';
    return (_jsx("span", { style: {
            display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: FONT, fontSize: 12, fontWeight: 800, lineHeight: 1.3,
            padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap',
            background: forgetting ? '#fef3c7' : '#e0e7ff', color: forgetting ? '#92400e' : '#3730a3',
            ...style,
        }, children: forgetting ? '🍂 わすれかけ' : '💪 にがて' }));
}
//# sourceMappingURL=ForgettingChip.js.map