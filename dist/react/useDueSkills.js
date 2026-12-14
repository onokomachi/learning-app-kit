/**
 * わすれかけ（復習の期限が来た項目）を画面に出すフック（sync/dueCache.ts）。
 * 読むのは「開いたとき」と「タブにもどったとき（visibilitychange）」だけ。固定の setInterval は使わない。
 * 通信するかどうかは loadDueSkills が決める（30分は覚えを使う・失敗は間をのばす・同時は1本）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadDueSkills, peekDueSkills } from '../sync/dueCache.js';
const NONE = { ok: true, rows: [], due: [], at: 0 };
export function useDueSkills(config, studentId) {
    const [state, setState] = useState(() => peekDueSkills(studentId) ?? NONE);
    const [loading, setLoading] = useState(false);
    const live = useRef(true);
    const { supabaseUrl, supabaseKey } = config;
    const run = useCallback((force) => {
        if (!studentId) {
            setState(NONE);
            return;
        }
        setLoading(true);
        loadDueSkills({ supabaseUrl, supabaseKey }, studentId, { force }).then((r) => {
            if (!live.current)
                return;
            setState(r);
            setLoading(false);
        });
    }, [supabaseUrl, supabaseKey, studentId]);
    useEffect(() => {
        live.current = true;
        setState(peekDueSkills(studentId) ?? NONE);
        run(false);
        const onVisible = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible')
            run(false); };
        if (typeof document !== 'undefined')
            document.addEventListener('visibilitychange', onVisible);
        return () => {
            live.current = false;
            if (typeof document !== 'undefined')
                document.removeEventListener('visibilitychange', onVisible);
        };
    }, [run, studentId]);
    const refresh = useCallback(() => run(true), [run]);
    return { ...state, loading, refresh };
}
//# sourceMappingURL=useDueSkills.js.map