import { cachedRead, cachePut, noteFailure, noteSuccess, backoffLeftMs, rpcRead, } from '../sync/openCache.js';
const DEVICE_KEY = 'lak_opened_towns_v1';
/** サーバの town_key の 形（sanmon_town_open の check と同じ） */
const TOWN_KEY = /^[a-z0-9_-]{1,32}$/;
/** 1回に あずける 数（サーバは 20町まで） */
const MARK_MAX = 20;
const listKey = (studentId) => `opened|${studentId}`;
const markKey = (studentId) => `openmark|${studentId}`;
const clean = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && TOWN_KEY.test(x)))] : []);
let memStored = null;
function ls() {
    try {
        return globalThis.localStorage ?? null;
    }
    catch {
        return null;
    }
}
function readStored() {
    const s = ls();
    if (s) {
        try {
            const v = JSON.parse(s.getItem(DEVICE_KEY) ?? 'null');
            if (v && typeof v.studentId === 'string' && Array.isArray(v.towns))
                return { studentId: v.studentId, towns: clean(v.towns) };
        }
        catch { /* こわれた覚えは 無いものと する */ }
    }
    return memStored;
}
/** この子が いちど ひらいた 町（端末の 覚え。ほかの子の 分は 返さない。通信しない） */
export function openedTownsOnDevice(studentId) {
    if (!studentId)
        return [];
    const s = readStored();
    return s && s.studentId === studentId ? s.towns : [];
}
/**
 * 端末に 足す（減らさない）。新しく 足したら true。
 * べつの子の 覚えが 残っていたら その子の 分は すてて、この子の 分から はじめる。
 */
export function rememberOpenedTowns(studentId, keys) {
    if (!studentId)
        return false;
    const have = openedTownsOnDevice(studentId);
    const set = new Set(have);
    let added = false;
    for (const k of clean(keys))
        if (!set.has(k)) {
            set.add(k);
            added = true;
        }
    if (!added)
        return false;
    const next = { studentId, towns: [...set] };
    memStored = next;
    const s = ls();
    if (s) {
        try {
            s.setItem(DEVICE_KEY, JSON.stringify(next));
        }
        catch { /* 覚えられなくても この ページの あいだは もっている */ }
    }
    return true;
}
// ── サーバが 知っている 町（このページの あいだ） ─────────────────────────────────
const serverKnown = new Map();
/**
 * サーバの 一覧を 読めた：端末に 足し、「サーバが 知っている」に 入れる。
 * fetchSanmonStatus（opened_towns）と loadOpenedTowns・markOpenedTowns が 呼ぶ。
 */
export function noteServerOpened(studentId, keys) {
    const list = clean(keys);
    if (list.length === 0)
        return;
    rememberOpenedTowns(studentId, list);
    let set = serverKnown.get(studentId);
    if (!set) {
        set = new Set();
        serverKnown.set(studentId, set);
    }
    for (const k of list)
        set.add(k);
}
/**
 * ひらいた 町の 一覧。ok が false でも towns には 端末の 覚えが 入る（**ひらいた 町は 通信障害で 閉じない**）。
 * 空なら「ひらいた 町は まだ 無い」か「読めない・覚えも 無い」：どちらでも 呼ぶ側は 4つの 条件で 決める（閉じる側）。
 * 名乗っていない（studentId が 無い）ときは 何も 読まない。
 */
export async function loadOpenedTowns(config, studentId, opts) {
    if (!studentId)
        return { towns: [], ok: false, source: 'none', retryInMs: 0 };
    const r = await cachedRead(listKey(studentId), async () => {
        const x = await rpcRead(config, 'sanmon_town_open_list', { p_student_id: studentId });
        return x.ok && Array.isArray(x.data) ? { ok: true, data: clean(x.data) } : { ok: false };
    }, opts);
    if (r.value)
        noteServerOpened(studentId, r.value);
    const towns = [...new Set([...(r.value ?? []), ...openedTownsOnDevice(studentId)])];
    return { towns, ok: r.value !== null, source: r.source, retryInMs: r.retryInMs };
}
const chains = new Map();
/**
 * 「この町は ひらいた」を 足す（端末に すぐ・サーバへは まだ 知らない 町だけ）。サーバへ 渡せたか（または 知らせる ことが 無い）なら true。
 * 同じ 子の 呼び出しは 順番に 1つずつ（重なっても 同じ町を 二度 送らない）。失敗は 5秒 → … 最大2分 あける（そのあいだは 通信しない）。
 */
export function markOpenedTowns(config, studentId, keys) {
    if (!studentId)
        return Promise.resolve(false);
    const valid = clean(keys);
    if (valid.length === 0)
        return Promise.resolve(true);
    rememberOpenedTowns(studentId, valid);
    const run = async () => {
        const known = serverKnown.get(studentId);
        const fresh = valid.filter((k) => !known?.has(k)).slice(0, MARK_MAX);
        if (fresh.length === 0)
            return true;
        const bk = markKey(studentId);
        if (backoffLeftMs(bk) > 0)
            return false;
        const x = await rpcRead(config, 'sanmon_town_open_mark', { p_student_id: studentId, p_towns: fresh });
        if (!x.ok) {
            noteFailure(bk);
            return false;
        }
        noteSuccess(bk);
        // サーバは「いま あずかっている 町ぜんぶ」を 返す。返らなくても 送った 町は 知っている
        const all = Array.isArray(x.data) ? clean(x.data) : [];
        noteServerOpened(studentId, [...fresh, ...all]);
        // 一覧の 覚えも 新しくする（つぎに 読むとき 同じ 町を また 送らない・一覧に 出る）
        cachePut(listKey(studentId), [...new Set([...all, ...fresh, ...(serverKnown.get(studentId) ?? [])])]);
        return true;
    };
    const prev = chains.get(studentId) ?? Promise.resolve();
    const p = prev.then(run, run);
    chains.set(studentId, p.catch(() => false));
    return p;
}
/** テスト用 */
export function _resetOpenedTownsForTest() {
    memStored = null;
    serverKnown.clear();
    chains.clear();
    const s = ls();
    try {
        s?.removeItem?.(DEVICE_KEY);
    }
    catch { /* noop */ }
}
//# sourceMappingURL=openedTowns.js.map