const PREFIX = 'lak_open_v1|';
/** 読めた結果を そのまま使い回す時間 */
export const OPEN_FRESH_MS = 60_000;
/** 1回の読み取りを待つ長さ（これを過ぎたら「読めなかった」。待ちっぱなしで 閉じた単元が開いたままにならない） */
export const RPC_TIMEOUT_MS = 8_000;
/** やり直しの間: はじめ 5秒、倍々で、最大 2分 */
export const RETRY_BASE_MS = 5_000;
export const RETRY_MAX_MS = 120_000;
/** 端末の時計が戻されたとき（覚えが未来になっている）に「新しい」と信じすぎない幅 */
const FUTURE_SKEW_MS = 5 * 60_000;
let nowFn = () => Date.now();
let randomFn = () => Math.random();
/** いまの時刻（ミリ秒）。テストで時計を差しかえられるように、ここを通す */
export function nowMs() { return nowFn(); }
/** 日本時間の日付 'YYYY-MM-DD'（覚えの有効期限は、この日付が変わるまで） */
export function jstDay(ms) {
    return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}
const mem = new Map();
let pruned = false;
function store() {
    try {
        return globalThis.localStorage ?? null;
    }
    catch {
        return null;
    }
}
function parseEntry(raw) {
    if (!raw)
        return null;
    try {
        const e = JSON.parse(raw);
        return typeof e.at === 'number' && typeof e.day === 'string' && 'v' in e ? e : null;
    }
    catch {
        return null;
    }
}
/** きのう以前の覚えを消す（localStorage が育ちすぎないように。1ページに1回） */
function prune(today) {
    if (pruned)
        return;
    pruned = true;
    const s = store();
    if (!s || typeof s.key !== 'function' || typeof s.length !== 'number')
        return;
    try {
        const dead = [];
        for (let i = 0; i < s.length; i++) {
            const k = s.key(i);
            if (!k || !k.startsWith(PREFIX))
                continue;
            const e = parseEntry(s.getItem(k));
            if (!e || e.day !== today)
                dead.push(k);
        }
        for (const k of dead)
            s.removeItem(k);
    }
    catch { /* 消せなくても動く */ }
}
/** 覚えを取り出す。日本時間で日付が変わっていたら（きのうの覚えは）無いものとして null */
export function cacheGet(key, freshMs = OPEN_FRESH_MS, now = nowFn()) {
    let e = mem.get(key) ?? null;
    if (!e) {
        const s = store();
        if (s) {
            try {
                e = parseEntry(s.getItem(PREFIX + key));
            }
            catch {
                e = null;
            }
        }
        if (e)
            mem.set(key, e);
    }
    if (!e)
        return null;
    if (e.day !== jstDay(now)) {
        mem.delete(key);
        try {
            store()?.removeItem(PREFIX + key);
        }
        catch { /* noop */ }
        return null;
    }
    const age = now - e.at;
    return { value: e.v, at: e.at, fresh: age > -FUTURE_SKEW_MS && age < freshMs };
}
export function cachePut(key, value, now = nowFn()) {
    const e = { v: value, at: now, day: jstDay(now) };
    mem.set(key, e);
    const s = store();
    if (!s)
        return;
    prune(e.day);
    try {
        s.setItem(PREFIX + key, JSON.stringify(e));
    }
    catch { /* 覚えられなくても、このページの間は持っている */ }
}
/** やり直しまでの間（失敗が n 回目）。5秒・10秒・20秒…最大2分、±3割のばらつき */
export function retryDelayMs(failures, random = randomFn) {
    const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
    return Math.round(base * (0.7 + random() * 0.6));
}
const fails = new Map();
/** 読めなかったことを覚える。次に読んでよいまでの ミリ秒を返す */
export function noteFailure(key, now = nowFn()) {
    const n = (fails.get(key)?.n ?? 0) + 1;
    const delay = retryDelayMs(n);
    fails.set(key, { n, until: now + delay });
    return delay;
}
export function noteSuccess(key) { fails.delete(key); }
/** 次に読んでよいまで あと何ミリ秒か（0 ならいま読める） */
export function backoffLeftMs(key, now = nowFn()) {
    const f = fails.get(key);
    return f ? Math.max(0, f.until - now) : 0;
}
/** サーバの関数を1回呼ぶ。8秒で打ち切る。失敗（通信・HTTP エラー・時間切れ）は ok:false */
export async function rpcRead(config, fn, body, timeoutMs = RPC_TIMEOUT_MS) {
    const { supabaseUrl, supabaseKey } = config;
    if (!supabaseUrl || !supabaseKey)
        return { ok: false };
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
        const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
            method: 'POST',
            headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            ...(ctl ? { signal: ctl.signal } : {}),
        });
        if (!res.ok)
            return { ok: false };
        return { ok: true, data: (await res.json()) };
    }
    catch {
        return { ok: false };
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
const inflight = new Map();
/**
 * 覚え付きの読み取り。fetcher は ok:true で値を返す（形が合わなければ ok:false にする）。
 * 同じ key の読み取りが 走っているあいだは、その結果を共有する（同じ画面で何度呼んでも通信は1回）。
 */
export function cachedRead(key, fetcher, opts = {}) {
    const freshMs = opts.freshMs ?? OPEN_FRESH_MS;
    const now = nowFn();
    const hit = cacheGet(key, freshMs, now);
    if (!opts.force && hit?.fresh)
        return Promise.resolve({ value: hit.value, source: 'fresh', retryInMs: 0 });
    const running = inflight.get(key);
    if (running)
        return running;
    if (!opts.force) {
        const left = backoffLeftMs(key, now);
        if (left > 0)
            return Promise.resolve(hit ? { value: hit.value, source: 'cache', retryInMs: left } : { value: null, source: 'none', retryInMs: left });
    }
    const p = (async () => {
        let r;
        try {
            r = await fetcher();
        }
        catch {
            r = { ok: false };
        }
        if (r.ok) {
            noteSuccess(key);
            cachePut(key, r.data);
            return { value: r.data, source: 'network', retryInMs: 0 };
        }
        const delay = noteFailure(key);
        const again = cacheGet(key, freshMs);
        return again ? { value: again.value, source: 'cache', retryInMs: delay } : { value: null, source: 'none', retryInMs: delay };
    })().finally(() => { inflight.delete(key); });
    inflight.set(key, p);
    return p;
}
/** テスト用 */
export function _setClockForTest(now, random) {
    nowFn = now ?? (() => Date.now());
    if (random !== undefined)
        randomFn = random ?? (() => Math.random());
}
export function _resetOpenCacheForTest() {
    mem.clear();
    fails.clear();
    inflight.clear();
    pruned = false;
    nowFn = () => Date.now();
    randomFn = () => Math.random();
}
//# sourceMappingURL=openCache.js.map