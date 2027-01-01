import { pageOwner, pageKey, markPageHoldsData } from './owner.js';
import { subscribeStudent } from './student.js';
import { flushEvents, clearSentMark } from './events.js';
import { isTrial } from './trialMode.js';
import { effectivePerfectStreak } from '../review/scheduler.js';
import { unsentRows, clearSkillSentMark } from './skillSent.js';
import { createBatcher, syncFetch, SOON_MS } from './batch.js';
/** 端末内だけで完結する保存。Supabase を設定していないときはこれだけが動く。 */
export const localAdapter = {
    getItem: (name) => {
        try {
            return localStorage.getItem(name);
        }
        catch {
            // プライベートブラウジング等で localStorage が使えないことがある。
            // 記録が残らないだけで学習は続けられるようにする。
            return null;
        }
    },
    setItem: (name, value) => {
        try {
            localStorage.setItem(name, value);
        }
        catch {
            /* 容量超過などは黙って無視（児童端末でクラッシュさせない） */
        }
    },
    removeItem: (name) => {
        try {
            localStorage.removeItem(name);
        }
        catch {
            /* noop */
        }
    },
};
/** persist が保存している文字列から、同期対象の部分だけ取り出す。壊れていたら null。 */
export function parseSyncable(raw) {
    if (!raw)
        return null;
    try {
        const parsed = JSON.parse(raw);
        return parsed?.state ?? null;
    }
    catch {
        return null;
    }
}
/**
 * 送信する行に変換する。skill_id はカタログと同じ文字列をそのまま使う。
 * device_key と app_id は RPC の引数で渡すので、各行には含めない。
 */
export function toRows(state) {
    return Object.entries(state.mastery ?? {}).map(([skillId, m]) => ({
        skill_id: skillId,
        attempts: m.attempts,
        corrects: m.corrects,
        // れんぞくノーミスは、その端末で正解した数を超えない（超える値は、ほかの端末の数を種にした数え方などの
        // つじつまの合わない値。サーバの perfect_streak >= 5 が「熟達」になってしまうので、送る前にそろえる）
        perfect_streak: effectivePerfectStreak(m),
        box: state.review?.[skillId]?.box ?? null,
        next_due_ts: state.review?.[skillId]?.nextDueTs ?? null,
        last_ts: state.review?.[skillId]?.lastTs ?? null,
    }));
}
/**
 * Supabase へ送る StateStorage を作る。
 * supabaseUrl / supabaseKey を渡さなければ、localAdapter と同じ挙動になる
 * ——つまり「設定し忘れたら壊れる」のではなく「今までどおり動く」。
 */
export function createSyncedStorage(config) {
    const { appId, supabaseUrl, supabaseKey, debounceMs, onSync, keysByApp } = config;
    if (!supabaseUrl || !supabaseKey)
        return localAdapter;
    /** 子どもごと・体験ごとの 場所（owner.ts）。アプリが自分で子どもごとに分けているとき（keysByApp）は 体験だけ分ける */
    const place = (name) => (keysByApp && !isTrial() ? name : pageKey(name));
    let pending = null;
    const sendState = async (state, opts) => {
        // 前に送れた中身と同じ行は送らない（skillSent.ts）。送れたときだけ覚える
        const { studentId, deviceKey } = pageOwner();
        const unsent = unsentRows(appId, studentId, toRows(state));
        const rows = unsent.rows;
        if (rows.length === 0)
            return;
        try {
            const res = await syncFetch(`${supabaseUrl}/rest/v1/rpc/sync_skill_state`, {
                method: 'POST',
                headers: {
                    apikey: supabaseKey,
                    Authorization: `Bearer ${supabaseKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    p_device_key: deviceKey,
                    p_app_id: appId,
                    // 学級コードを入れていなければ null。サーバ側は端末単位で記録する
                    p_student_id: studentId,
                    p_rows: rows,
                }),
            }, opts);
            // 関数は「実際に書き込めた件数」を返す。巻き戻し防止で弾かれた行はここに含まれない
            if (res.ok)
                unsent.commit();
            const accepted = res.ok ? Number(await res.text()) : 0;
            onSync?.(res.ok ? { ok: true, pushed: accepted } : { ok: false, pushed: 0, error: `HTTP ${res.status}` });
        }
        catch (e) {
            // 同期の失敗で学習を止めない。次の書き込みでまた送られる
            onSync?.({ ok: false, pushed: 0, error: e.message });
        }
    };
    const flush = async (opts) => {
        const raw = pending;
        pending = null;
        const state = parseSyncable(raw);
        if (!state)
            return;
        // 出来事（1問ごとの記録）は到達状況とは別に送る。片方が失敗しても、もう片方は届く。
        const events = flushEvents({ appId, supabaseUrl, supabaseKey }, state.logs, opts);
        await Promise.allSettled([events, sendState(state, opts)]);
    };
    const batcher = createBatcher(flush);
    /** 直近に端末へ書かれた中身。名乗りが後から決まったときに送り直すために持っておく */
    let lastValue = null;
    /** waitMs を省くと まとめ送り（約30秒）。debounceMs を渡したアプリは、最後の書きこみから その時間 */
    const schedule = (value, waitMs) => {
        lastValue = value;
        pending = value;
        if (debounceMs !== undefined)
            batcher.restart(debounceMs);
        else
            batcher.request(waitMs);
    };
    let sentOnStartup = false;
    /**
     * 名乗りが決まったら、すでに送った分をもう一度送る。
     *
     * ハブから来た子は「起動 → 記録を送る（誰のものか不明）→ 名乗りが解決する」の順に進む。
     * 送り直さないと、その子が次に1問解くまで記録は端末のものとして残り、
     * 一度もやらずに閉じれば先生の画面には永久に出ない。
     * 送り直しは重複ではなく上書きになる（名乗りが変わるので、前に送れた覚え＝skillSent.ts も消して ぜんぶ送る）。
     */
    subscribeStudent((s) => {
        if (!s)
            return;
        // ほかの子に変わった：ここにあるのは 前の子の記録。送りなおさない（予定の分は 前の子の名前で送られ、画面は読みなおす）
        if (pageOwner().studentId !== s.studentId)
            return;
        // 送信済みの印を消して、出来事も全部送り直す。
        // サーバは重複を弾いたうえで「誰のものか」を付け直すので、
        // 名乗る前に溜めた分も、あとから正しくその子のものになる。
        clearSentMark(appId);
        clearSkillSentMark(appId);
        if (lastValue)
            schedule(lastValue, SOON_MS);
    });
    return {
        removeItem: (name) => localAdapter.removeItem(place(name)),
        /**
         * 読み出しは端末から。そのついでに、起動時の1回だけ、
         * すでに端末に溜まっている記録を送る。
         *
         * これが無いと「アプリを入れる前から使っていた子の記録」は、
         * その子が次に1問解くまでサーバに届かない。二度と開かなければ永久に届かない。
         * 前に送れた中身と同じ行は送らない（skillSent.ts）ので、変わった行だけが送られ、端末の中身がサーバに追いつく。
         */
        getItem: (name) => {
            markPageHoldsData();
            const value = localAdapter.getItem(place(name));
            // 体験中は 送る予定を 入れない（中身は別の場所。「どこまで送れたか」の印にも さわらない）
            if (isTrial())
                return value;
            if (!sentOnStartup) {
                sentOnStartup = true;
                if (typeof value === 'string' && value)
                    schedule(value, SOON_MS);
            }
            return value;
        },
        setItem: (name, value) => {
            markPageHoldsData();
            localAdapter.setItem(place(name), value); // 先に端末へ確実に書く
            if (!isTrial())
                schedule(value);
        },
    };
}
//# sourceMappingURL=storage.js.map