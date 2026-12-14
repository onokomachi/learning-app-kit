import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
export function ClassGoalMeter({ goal, accent = '#22d3ee', doneColor = '#fbbf24', textColor = '#ffffff', trackColor = 'rgba(255,255,255,0.18)', style, }) {
    if (!goal || !goal.ok || goal.goal <= 0)
        return null;
    const pct = Math.round(goal.ratio * 100);
    const done = goal.achieved;
    return (_jsxs("div", { role: "group", "aria-label": `がっきゅう みんなで 今週 まちがえずに ${goal.solved} 問。目標 ${goal.goal} 問`, style: { fontFamily: FONT, color: textColor, boxSizing: 'border-box', minHeight: 44, padding: '8px 12px', ...style }, children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 14, fontWeight: 800, lineHeight: 1.4 }, children: [_jsx("span", { children: "\u304C\u3063\u304D\u3085\u3046 \u307F\u3093\u306A\u3067 \u4ECA\u9031 \u307E\u3061\u304C\u3048\u305A\u306B" }), _jsxs("span", { style: { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }, children: [goal.solved, " / ", goal.goal, " \u554F"] })] }), _jsx("div", { role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": pct, style: { marginTop: 6, height: 12, borderRadius: 999, background: trackColor, overflow: 'hidden' }, children: _jsx("div", { style: { width: `${pct}%`, height: '100%', borderRadius: 999, background: done ? doneColor : accent } }) }), done && _jsx("div", { style: { marginTop: 6, fontSize: 14, fontWeight: 900, color: doneColor }, children: "\uD83C\uDF89 \u307F\u3093\u306A\u3067 \u305F\u3063\u305B\u3044\uFF01" })] }));
}
//# sourceMappingURL=ClassGoalMeter.js.map