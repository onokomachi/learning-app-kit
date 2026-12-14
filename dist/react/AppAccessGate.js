import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * 先生がまだ開いていない単元アプリを、名乗った子には使えなくする（2026-10-26）。
 *
 * 単元の開け閉めは PRISM の SOL タブで学級ごとに決める（サーバの class_app_access）。
 * SOL では 🔒 で出るが、子どもはブックマークなどでアプリを直接開くので、アプリの中でも止める。
 * JoinGate の中にあるので、各アプリは何もしなくてよい（kit を上げるだけで入る）。
 * 名乗っていない子・ほかの学級の子は止めない。
 * アプリにもどってきたとき（visibilitychange）と、名乗りが変わったときに確かめなおす。
 *
 * **読めないとき（通信障害・サーバが重い）は、きょう読めた結果を使い、無ければ閉じる**（2026-12-10 先生と決めた。sync/openCache.ts）。
 * 閉じているあいだは「つうしんが うまく いかないよ。すこし まってね」を出し、間をのばしながら 自動でやり直す
 * （つながったら 自動で ひらく。「もういちど ためす」でも読める）。
 * はじめて読むとき（覚えが無い）は、1.5秒たっても答えが来なければ「かくにんしているよ」で止める（早く読めれば 何も出さない）。
 */
import { useEffect, useRef, useState } from 'react';
import { getStudent, subscribeStudent, checkAppAccess, peekAppAccess, SOL_URL, UNAVAILABLE_MESSAGE, } from '../sync/index.js';
const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
/** 覚えが無いときに、これ以上待たされたら 止める */
const SLOW_MS = 1500;
function Veil({ label, children }) {
    return (_jsx("div", { role: "dialog", "aria-label": label, style: {
            position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(8,12,20,0.86)', backdropFilter: 'blur(4px)',
            display: 'grid', placeItems: 'center', padding: 16,
        }, children: _jsx("div", { style: {
                width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: 24, textAlign: 'center', boxSizing: 'border-box',
                fontFamily: FONT, color: '#0f2540',
            }, children: children }) }));
}
const solLink = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14, padding: '12px 14px', background: '#1d4ed8', color: '#fff',
    fontWeight: 900, fontSize: 15, textDecoration: 'none', minHeight: 44, boxSizing: 'border-box', whiteSpace: 'nowrap',
};
export function AppAccessGate({ config }) {
    const [student, setStudent] = useState(() => getStudent());
    const { supabaseUrl, supabaseKey } = config;
    const studentId = student?.studentId;
    const active = !!supabaseUrl && !!supabaseKey && !!studentId && typeof window !== 'undefined';
    const [view, setView] = useState(() => {
        if (!active)
            return 'open';
        const p = peekAppAccess(studentId, window.location.origin);
        return p === 'unknown' ? 'checking' : p;
    });
    const [slow, setSlow] = useState(false);
    // 「もういちど ためす」から、いまの確かめを force でやりなおす（effect の中の run を指す）
    const retryNow = useRef(null);
    useEffect(() => subscribeStudent((s) => setStudent(s)), []);
    // config はアプリによって毎回新しいオブジェクトで渡ることがあるので、中の値で見る（読みなおしの繰り返しを防ぐ）
    useEffect(() => {
        if (!supabaseUrl || !supabaseKey || !studentId || typeof window === 'undefined') {
            setView('open');
            return;
        }
        let alive = true;
        let timer;
        const cfg = { supabaseUrl, supabaseKey };
        const origin = window.location.origin;
        const peek = peekAppAccess(studentId, origin);
        setView(peek === 'unknown' ? 'checking' : peek);
        const run = (force = false) => {
            if (timer) {
                clearTimeout(timer);
                timer = undefined;
            }
            void checkAppAccess(cfg, studentId, origin, { force }).then((r) => {
                if (!alive)
                    return;
                setView(r.access);
                // 読めなかった（覚えも無い）あいだは、間をのばしながら 自動でやり直す
                if (r.access === 'unknown')
                    timer = setTimeout(() => run(), Math.max(1000, r.retryInMs));
            });
        };
        run();
        const onVis = () => { if (!document.hidden)
            run(); };
        document.addEventListener('visibilitychange', onVis);
        retryNow.current = () => run(true);
        return () => {
            alive = false;
            if (timer)
                clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVis);
            retryNow.current = null;
        };
    }, [supabaseUrl, supabaseKey, studentId]);
    useEffect(() => {
        if (view !== 'checking') {
            setSlow(false);
            return;
        }
        const t = setTimeout(() => setSlow(true), SLOW_MS);
        return () => clearTimeout(t);
    }, [view]);
    if (view === 'open')
        return null;
    if (view === 'checking') {
        if (!slow)
            return null;
        return (_jsxs(Veil, { label: "\u304B\u304F\u306B\u3093\u3057\u3066\u3044\u307E\u3059", children: [_jsx("p", { style: { margin: 0, fontSize: 17, fontWeight: 900 }, children: "\u304B\u304F\u306B\u3093\u3057\u3066\u3044\u308B\u3088\u2026" }), _jsx("p", { style: { margin: '8px 0 0', fontSize: 13, lineHeight: 1.7, color: '#54637a' }, children: "\u3059\u3053\u3057 \u307E\u3063\u3066\u306D\u3002" })] }));
    }
    if (view === 'unknown') {
        return (_jsxs(Veil, { label: "\u3064\u3046\u3057\u3093\u304C \u3046\u307E\u304F \u3044\u304B\u306A\u3044", children: [_jsx("div", { style: { fontSize: 40, lineHeight: 1 }, children: "\uD83D\uDCF6" }), _jsx("p", { style: { margin: '12px 0 6px', fontSize: 19, fontWeight: 900 }, children: UNAVAILABLE_MESSAGE.split('。')[0] }), _jsx("p", { style: { margin: '0 0 18px', fontSize: 13, lineHeight: 1.7, color: '#54637a' }, children: "\u3059\u3053\u3057 \u307E\u3063\u3066\u306D\u3002\u3064\u306A\u304C\u3063\u305F\u3089 \u3058\u3069\u3046\u3067 \u3072\u3089\u304F\u3088\u3002" }), _jsx("button", { type: "button", onClick: () => retryNow.current?.(), style: { ...solLink, width: '100%', border: 0, cursor: 'pointer', boxSizing: 'border-box' }, children: "\u3082\u3046\u3044\u3061\u3069 \u305F\u3081\u3059" }), _jsx("a", { href: SOL_URL, style: { display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 10, minHeight: 44, fontSize: 13, fontWeight: 800, color: '#54637a', whiteSpace: 'nowrap' }, children: "SOL \u306B \u3082\u3069\u308B" }), _jsxs("p", { style: { margin: '12px 0 0', fontSize: 12, color: '#8a97ab' }, children: [student?.joinCode, " \u30FB ", student?.number, "\u3070\u3093"] })] }));
    }
    return (_jsxs(Veil, { label: "\u307E\u3060 \u3072\u3089\u3044\u3066\u3044\u306A\u3044 \u305F\u3093\u3052\u3093", children: [_jsx("div", { style: { fontSize: 40, lineHeight: 1 }, children: "\uD83D\uDD12" }), _jsx("p", { style: { margin: '12px 0 6px', fontSize: 19, fontWeight: 900 }, children: "\u3053\u306E \u30A2\u30D7\u30EA\u306F \u307E\u3060 \u3072\u3089\u3044\u3066\u3044\u306A\u3044\u3088" }), _jsxs("p", { style: { margin: '0 0 18px', fontSize: 13, lineHeight: 1.7, color: '#54637a' }, children: ["\u305B\u3093\u305B\u3044\u304C \u3072\u3089\u3044\u305F\u3089 \u3064\u304B\u3048\u308B\u3088\u3002", _jsx("br", {}), "SOL \u3067\u3001\u3044\u307E \u3072\u3089\u3044\u3066\u3044\u308B \u30A2\u30D7\u30EA\u3092 \u3048\u3089\u3093\u3067\u306D\u3002"] }), _jsx("a", { href: SOL_URL, style: solLink, children: "SOL \u306B \u3082\u3069\u308B" }), _jsxs("p", { style: { margin: '12px 0 0', fontSize: 12, color: '#8a97ab' }, children: [student?.joinCode, " \u30FB ", student?.number, "\u3070\u3093"] })] }));
}
//# sourceMappingURL=AppAccessGate.js.map