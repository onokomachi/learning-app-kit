/**
 * 学級の今週の協力目標を画面に出すフック（sync/classGoal.ts）。
 * 読むのは「開いたとき」と「タブにもどったとき」だけ。固定の setInterval は使わない。
 * 名乗っていない・体験中・学級なしは null。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadClassWeekGoal, peekClassWeekGoal } from '../sync/classGoal.js';
export function useClassWeekGoal(config, studentId) {
    const [goal, setGoal] = useState(() => peekClassWeekGoal(studentId));
    const live = useRef(true);
    const { supabaseUrl, supabaseKey } = config;
    const run = useCallback(() => {
        if (!studentId) {
            setGoal(null);
            return;
        }
        loadClassWeekGoal({ supabaseUrl, supabaseKey }, studentId).then((r) => { if (live.current)
            setGoal(r); });
    }, [supabaseUrl, supabaseKey, studentId]);
    useEffect(() => {
        live.current = true;
        setGoal(peekClassWeekGoal(studentId));
        run();
        const onVisible = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible')
            run(); };
        if (typeof document !== 'undefined')
            document.addEventListener('visibilitychange', onVisible);
        return () => {
            live.current = false;
            if (typeof document !== 'undefined')
                document.removeEventListener('visibilitychange', onVisible);
        };
    }, [run, studentId]);
    return goal;
}
//# sourceMappingURL=useClassWeekGoal.js.map