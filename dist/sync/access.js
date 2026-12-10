import { cachedRead, cacheGet, rpcRead } from './openCache.js';
/** 子ども用ハブ（SOL）。閉じた単元アプリの「SOL に もどる」に使う */
export const SOL_URL = 'https://class-portal-kids.vercel.app';
/** 読めなくて 開け閉めが分からないときに、子どもに出す文 */
export const UNAVAILABLE_MESSAGE = 'つうしんが うまく いかないよ。すこし まってね';
const closedKey = (studentId) => `closed|${studentId}`;
const appKey = (studentId, origin) => `app|${studentId}|${origin}`;
function toSet(v) {
    return Array.isArray(v) ? new Set(v.filter((x) => typeof x === 'string')) : null;
}
/** 覚えているだけを見る（通信しない）。きょうの覚えが無ければ null */
export function peekClosedApps(studentId) {
    const h = cacheGet(closedKey(studentId));
    return h ? toSet(h.value) : null;
}
/**
 * 自分の学級で閉じている単元の app_id と、どこから分かったか。
 * closed が null＝読めなくて覚えも無い（**分からない。呼ぶ側は閉じる側に倒す**）。
 */
export async function fetchClosedAppsDetail(config, studentId, opts) {
    const r = await cachedRead(closedKey(studentId), async () => {
        const x = await rpcRead(config, 'my_closed_apps', { p_student_id: studentId });
        return x.ok && Array.isArray(x.data) ? { ok: true, data: x.data } : { ok: false };
    }, opts);
    return { closed: r.value ? toSet(r.value) : null, source: r.source, retryInMs: r.retryInMs };
}
/** 自分の学級で閉じている単元の app_id。読めなくて きょうの覚えも無ければ null（＝分からない。閉じる側に倒す） */
export async function fetchClosedApps(config, studentId) {
    return (await fetchClosedAppsDetail(config, studentId)).closed;
}
/** 覚えているだけを見る（通信しない） */
export function peekAppAccess(studentId, origin) {
    const h = cacheGet(appKey(studentId, origin));
    return h ? (h.value === false ? 'closed' : 'open') : 'unknown';
}
/** このアプリ（origin）が、その子の学級で開いているか。読めなくて覚えも無ければ unknown */
export async function checkAppAccess(config, studentId, origin, opts) {
    // 接続先の無いアプリ（ポータルにつないでいない）は、そもそも鍵の対象ではない
    if (!config.supabaseUrl || !config.supabaseKey)
        return { access: 'open', source: 'none', retryInMs: 0 };
    const r = await cachedRead(appKey(studentId, origin), async () => {
        const x = await rpcRead(config, 'app_open_for', { p_student_id: studentId, p_origin: origin });
        return x.ok && typeof x.data === 'boolean' ? { ok: true, data: x.data } : { ok: false };
    }, opts);
    const access = r.value === null ? 'unknown' : r.value ? 'open' : 'closed';
    return { access, source: r.source, retryInMs: r.retryInMs };
}
/**
 * このアプリ（location.origin）が、その子の学級で開いているか。
 * 先生が閉じていれば false。**読めなくて きょうの覚えも無いときも false**（閉じる側に倒す。2026-12-10）。
 * 接続先の無いアプリは true。
 */
export async function checkAppOpen(config, studentId, origin) {
    return (await checkAppAccess(config, studentId, origin)).access === 'open';
}
//# sourceMappingURL=access.js.map