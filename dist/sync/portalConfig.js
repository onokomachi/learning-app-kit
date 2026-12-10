import { isTrial } from './trialMode.js';
import { SOL_URL } from './access.js';
import { cachedRead, cacheGet, rpcRead } from './openCache.js';
/** SOL の体験の入口 */
export const SOL_TRIAL_URL = `${SOL_URL}/#trial`;
const cfgKey = (o) => `cfg|${o}`;
let current = null;
let loadedOnce = false;
/** 読めず、きょうの覚えも無い（体験の項目を閉じる合図） */
let loadFailed = false;
const listeners = new Set();
function normalize(v) {
    if (!v || typeof v !== 'object')
        return null;
    const o = v;
    const feats = {};
    const raw = (o.trialFeatures ?? o.trial_features);
    if (raw && typeof raw === 'object')
        for (const [k, b] of Object.entries(raw))
            if (typeof b === 'boolean')
                feats[k] = b;
    return {
        requireJoin: (o.requireJoin ?? o.require_join) === true,
        appId: typeof (o.appId ?? o.app_id) === 'string' ? String(o.appId ?? o.app_id) : null,
        trialListed: (o.trialListed ?? o.trial_listed) !== false,
        trialFeatures: feats,
    };
}
/** いまわかっている設定（まだ読んでいなければ、きょう覚えた値。それも無ければ null） */
export function getPortalConfig() {
    if (!current && !loadedOnce) {
        const o = origin();
        const h = o ? cacheGet(cfgKey(o)) : null;
        if (h)
            current = normalize(h.value);
    }
    return current;
}
/** 読めず、きょうの覚えも無いか（体験中は、項目をぜんぶ閉じる） */
export function isPortalConfigUnavailable() {
    return loadFailed && current === null;
}
export function subscribePortalConfig(cb) {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
}
function origin() {
    const g = globalThis;
    return typeof g.location?.origin === 'string' ? g.location.origin : null;
}
let inflight = null;
/**
 * サーバから読みなおす（60秒以内に読めていれば、通信せずに その値）。
 * 読めなければ null を返す（きょう覚えた値があれば、getPortalConfig() はそれを返す）。
 */
export function loadPortalConfig(config, opts) {
    const { supabaseUrl, supabaseKey } = config;
    const o = origin();
    if (!supabaseUrl || !supabaseKey || !o)
        return Promise.resolve(null);
    if (inflight && !opts?.force)
        return inflight;
    const p = (async () => {
        try {
            const r = await cachedRead(cfgKey(o), async () => {
                const x = await rpcRead(config, 'portal_app_config', { p_origin: o });
                const c = x.ok ? normalize(x.data) : null;
                return c ? { ok: true, data: c } : { ok: false };
            }, opts);
            loadedOnce = true;
            const c = r.value ? normalize(r.value) : null;
            if (c) {
                current = c;
                loadFailed = false;
            }
            else if (!current)
                loadFailed = true;
            for (const cb of [...listeners]) {
                try {
                    cb(current);
                }
                catch { /* noop */ }
            }
            return r.source === 'network' || r.source === 'fresh' ? c : null;
        }
        finally {
            inflight = null;
        }
    })();
    inflight = p;
    return p;
}
/**
 * 体験中に、その項目を使えるか。体験中でなければ いつも true。
 * 項目の設定が無いときは使える（はじめの設定は「全部使える」）。
 * 読んでいる途中は使える（すぐ読める）。読めず、きょうの覚えも無いときは、閉じる（2026-12-10）。
 */
export function trialAllows(key, cfg = getPortalConfig()) {
    if (!key || !isTrial())
        return true;
    if (!cfg)
        return !loadFailed;
    return cfg.trialFeatures[key] !== false;
}
/** 体験を1回数える（タブごとに1回だけ。答えの中身は送らない） */
export async function trialHit(config) {
    const { supabaseUrl, supabaseKey } = config;
    const o = origin();
    if (!supabaseUrl || !supabaseKey || !o || !isTrial())
        return;
    const mark = 'lak_trial_hit_v1';
    try {
        if (sessionStorage.getItem(mark) === '1')
            return;
        sessionStorage.setItem(mark, '1');
    }
    catch { /* 覚えられなくても1回送る */ }
    try {
        await fetch(`${supabaseUrl}/rest/v1/rpc/trial_hit`, {
            method: 'POST',
            headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_origin: o }),
        });
    }
    catch { /* 数えられなくても体験は止めない */ }
}
/**
 * SOL の体験の入口に並べるアプリ（体験に出す設定のものだけ）。
 * 読めなければ、きょう読めた一覧（無ければ null＝並べない）。
 */
export async function fetchTrialApps(config, opts) {
    const { supabaseUrl, supabaseKey } = config;
    if (!supabaseUrl || !supabaseKey)
        return null;
    const r = await cachedRead('trialApps', async () => {
        const x = await rpcRead(config, 'trial_apps', {});
        return x.ok && Array.isArray(x.data) ? { ok: true, data: x.data } : { ok: false };
    }, opts);
    return r.value ? r.value.map((q) => ({ appId: q.app_id, title: q.title, subject: q.subject, grade: q.grade, url: q.url })) : null;
}
/** 体験の入口から開くリンク（アプリのアドレスの最後に #trial） */
export function buildTrialUrl(appUrl) {
    return `${appUrl.replace(/[#?].*$/, '').replace(/\/$/, '')}/#trial`;
}
/** テスト用 */
export function _setPortalConfigForTest(c) { current = c; loadedOnce = c !== null; loadFailed = false; inflight = null; }
//# sourceMappingURL=portalConfig.js.map