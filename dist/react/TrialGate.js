import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * 体験版の画面部品（2026-11-07）。
 *
 * - TrialBanner：体験中のタブに、画面の左下に小さな札「たいけんばん」を出す。押すと 説明と「おわる」（JoinGate が出す）
 * - TrialNotListed：PRISM で「体験に出さない」にしたアプリを体験で開いたときの画面（JoinGate が出す）
 * - TrialLock / useTrialLocked：体験で閉じた項目の画面の代わりに出す（各アプリが画面の切りかえのところで使う）
 *
 * 見た目は JoinGate と同じく、インラインスタイルで自己完結させる（アプリごとのテーマに沈まないように）。
 */
import { useEffect, useState } from 'react';
import { getPortalConfig, subscribePortalConfig, trialAllows, isTrial, endTrial, SOL_TRIAL_URL, isPortalConfigUnavailable, UNAVAILABLE_MESSAGE, } from '../sync/index.js';
const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
/** いまの設定（読めたら更新される） */
export function usePortalConfig() {
    const [cfg, setCfg] = useState(() => getPortalConfig());
    useEffect(() => subscribePortalConfig(setCfg), []);
    return cfg;
}
/** 設定が読めず、きょうの覚えも無いか（体験の項目を閉じる合図。読めたら false にもどる） */
export function usePortalConfigUnavailable() {
    const [un, setUn] = useState(() => isPortalConfigUnavailable());
    useEffect(() => subscribePortalConfig(() => setUn(isPortalConfigUnavailable())), []);
    return un;
}
/** 体験中で、その項目が閉じていれば そのキー。使えるなら null（体験中でなければ いつも null） */
export function useTrialLocked(key) {
    const cfg = usePortalConfig();
    usePortalConfigUnavailable(); // 読めなかったとき（項目を閉じる）に描きなおすため
    if (!key)
        return null;
    return trialAllows(key, cfg) ? null : key;
}
/** 体験中に、項目ごとに使えるかを調べる関数を返す（画面の中で何度も調べるとき） */
export function useTrialAllows() {
    const cfg = usePortalConfig();
    usePortalConfigUnavailable();
    return (key) => trialAllows(key, cfg);
}
function Card({ children }) {
    return (_jsx("div", { style: {
            width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: 24, textAlign: 'center', boxSizing: 'border-box',
            fontFamily: FONT, color: '#0f2540', boxShadow: '0 24px 60px -20px rgba(8,12,20,0.5)',
        }, children: children }));
}
const btn = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', borderRadius: 14, padding: '12px 14px', background: '#1d4ed8', color: '#fff', border: 0,
    fontWeight: 900, fontSize: 15, textDecoration: 'none', cursor: 'pointer', boxSizing: 'border-box', minHeight: 44, whiteSpace: 'nowrap',
};
/** 体験で閉じた項目の画面の代わり。onBack で前の画面（メニュー）にもどる */
export function TrialLock({ onBack, label }) {
    return (_jsx("div", { role: "dialog", "aria-label": "\u305F\u3044\u3051\u3093\u3070\u3093\u3067\u306F \u3064\u304B\u3048\u306A\u3044", style: {
            width: '100%', height: '100%', minHeight: 320, display: 'grid', placeItems: 'center', padding: 16, boxSizing: 'border-box',
            background: 'rgba(8,12,20,0.55)',
        }, children: _jsxs(Card, { children: [_jsx("div", { style: { fontSize: 40, lineHeight: 1 }, children: "\uD83D\uDD12" }), _jsxs("p", { style: { margin: '12px 0 6px', fontSize: 19, fontWeight: 900 }, children: [label ? `「${label}」は ` : '', "\u305F\u3044\u3051\u3093\u3070\u3093\u3067\u306F \u3064\u304B\u3048\u306A\u3044\u3088"] }), _jsx("p", { style: { margin: '0 0 18px', fontSize: 13, lineHeight: 1.7, color: '#54637a' }, children: "\u307B\u304B\u306E \u3068\u3053\u308D\u3092 \u305F\u3081\u3057\u3066\u307F\u3066\u306D\u3002" }), _jsx("button", { type: "button", style: btn, onClick: onBack, children: "\u3082\u3069\u308B" })] }) }));
}
/** 体験中の記録の あつかい（画面に出す文。JoinGate の設定の行も同じ文を使う） */
export const TRIAL_RECORD_NOTE = 'きろくは この たんまつに のこるよ。たいけんの あいだは 先生に おくらないよ。';
/**
 * 体験中のタブのしるし（2027-01-01〜）。ふだんは左下の小さな札「たいけんばん」だけ。押すと 記録のあつかいと「おわる」を出す。
 * - 前は 幅316pxの帯で「きろくは のこらないよ」と出していたが、記録は端末に残るので誤りだった。下のボタンにも重なっていた。
 * - 札の見た目は小さく、押せる広さは 44px を守る（外の button が 44px・中の span が見た目）。
 */
export function TrialBanner() {
    const [open, setOpen] = useState(false);
    return (_jsxs("div", { className: "lak-trial-banner", "data-lak": "trial-banner", style: {
            position: 'fixed', left: 'calc(4px + env(safe-area-inset-left, 0px))', bottom: 'env(safe-area-inset-bottom, 0px)', zIndex: 9990,
            width: 'fit-content', maxWidth: 'calc(100vw - 8px)', boxSizing: 'border-box', fontFamily: FONT, color: '#92400e',
            pointerEvents: 'none', // 札と説明のほかは、下の画面を押せるままにする
        }, children: [open && (_jsxs("div", { id: "lak-trial-note", "data-lak": "trial-note", style: {
                    width: 264, maxWidth: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 14, pointerEvents: 'auto',
                    background: '#fffbeb', border: '1px solid #fcd34d', boxShadow: '0 8px 24px -8px rgba(8,12,20,0.45)',
                }, children: [_jsx("p", { style: { margin: '0 0 10px', fontSize: 13, lineHeight: 1.6, fontWeight: 800 }, children: TRIAL_RECORD_NOTE }), _jsx("button", { type: "button", onClick: endTrial, style: {
                            border: 0, borderRadius: 999, background: '#92400e', color: '#fff', fontFamily: FONT, fontWeight: 900, fontSize: 13, padding: '4px 16px', cursor: 'pointer',
                            minHeight: 44, whiteSpace: 'nowrap',
                        }, children: "\u305F\u3044\u3051\u3093\u3092 \u304A\u308F\u308B" })] })), _jsx("button", { type: "button", onClick: () => setOpen((v) => !v), "aria-expanded": open, "aria-controls": "lak-trial-note", style: {
                    display: 'flex', alignItems: 'center', minWidth: 44, minHeight: 44, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', pointerEvents: 'auto',
                    fontFamily: FONT, color: 'inherit',
                }, children: _jsxs("span", { style: {
                        padding: '3px 10px', borderRadius: 999, background: 'rgba(255,251,235,0.94)', border: '1px solid #fcd34d', fontSize: 12, lineHeight: 1.4, fontWeight: 800, whiteSpace: 'nowrap',
                    }, children: ["\u305F\u3044\u3051\u3093\u3070\u3093 ", open ? '▾' : '▴'] }) })] }));
}
/**
 * PRISM で「体験に出さない」にしたアプリを、体験で開いたとき。
 * unavailable：設定が読めず、きょうの覚えも無いとき（通信障害。体験に出してよいか分からないので閉じる。2026-12-10）
 */
export function TrialNotListed({ unavailable = false } = {}) {
    return (_jsx("div", { role: "dialog", "aria-label": "\u3044\u307E\u306F \u305F\u3044\u3051\u3093\u3067\u304D\u306A\u3044 \u30A2\u30D7\u30EA", style: {
            position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(8,12,20,0.86)', backdropFilter: 'blur(4px)',
            display: 'grid', placeItems: 'center', padding: 16,
        }, children: _jsxs(Card, { children: [_jsx("div", { style: { fontSize: 40, lineHeight: 1 }, children: unavailable ? '📶' : '🔒' }), _jsx("p", { style: { margin: '12px 0 6px', fontSize: 19, fontWeight: 900 }, children: unavailable ? UNAVAILABLE_MESSAGE.split('。')[0] : 'この アプリは いま たいけんできないよ' }), _jsx("p", { style: { margin: '0 0 18px', fontSize: 13, lineHeight: 1.7, color: '#54637a' }, children: unavailable ? 'すこし まって、もういちど ひらいてね。' : 'たいけんの いりぐちから、ほかの アプリを えらんでね。' }), _jsx("a", { href: SOL_TRIAL_URL, style: btn, children: "\u305F\u3044\u3051\u3093\u306E \u3044\u308A\u3050\u3061\u3078" })] }) }));
}
export { isTrial };
//# sourceMappingURL=TrialGate.js.map