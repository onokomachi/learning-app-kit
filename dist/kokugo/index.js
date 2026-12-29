import { isTrial } from '../sync/trialMode.js';
export { KOKUGO_ITEM_NAMES, kokugoItemName } from './itemNames.js';
export const KOKUGO_APP_ID = 'kokugo-craft';
export const KOKUGO_URL = 'https://kokugo-craft.vercel.app';
/** 単元の一覧。**アプリの src/core/units.ts と同じ id・名前・学年・順**（単元を足すときは両方） */
export const KOKUGO_UNITS = [
    { id: 'kanji-read', grade: 4, role: 'read', name: '漢字の読み' },
    { id: 'kanji-write', grade: 4, role: 'write', name: '漢字の書き' },
    { id: 'tsunagi', grade: 4, role: 'language', name: 'つなぎ言葉' },
    { id: 'tagigo', grade: 4, role: 'language', name: 'いろいろな意味をもつ言葉' },
    { id: 'romaji', grade: 4, role: 'language', name: 'ローマ字' },
    { id: 'kanyoku', grade: 4, role: 'language', name: '慣用句' },
    { id: 'jukugo', grade: 4, role: 'language', name: '熟語の意味' },
    { id: 'jiten', grade: 4, role: 'read', name: '漢字辞典' },
    { id: 'todofuken', grade: 4, role: 'read', name: '都道府県の漢字' },
    { id: 'bunrui', grade: 4, role: 'language', name: '言葉の分類' },
    { id: 'tadashii', grade: 4, role: 'write', name: '漢字を正しく使う' },
    { id: 'tsunagari', grade: 4, role: 'language', name: '文のつながり' },
    { id: 'kanji-read-5', grade: 5, role: 'read', name: '漢字の読み' },
    { id: 'kanji-write-5', grade: 5, role: 'write', name: '漢字の書き' },
    { id: 'onaji', grade: 5, role: 'write', name: '同じ読み方の漢字' },
    { id: 'naritachi', grade: 5, role: 'read', name: '漢字の成り立ち' },
    { id: 'yomikata', grade: 5, role: 'read', name: '熟語の読み方' },
    { id: 'keigo', grade: 5, role: 'language', name: '敬語' },
    { id: 'gosyu', grade: 5, role: 'language', name: '和語・漢語・外来語' },
    { id: 'fukugo', grade: 5, role: 'language', name: '複合語' },
    { id: 'hogen', grade: 5, role: 'language', name: '方言と共通語' },
    { id: 'kanji-read-6', grade: 6, role: 'read', name: '漢字の読み' },
    { id: 'kanji-write-6', grade: 6, role: 'write', name: '漢字の書き' },
    { id: 'katachi', grade: 6, role: 'read', name: '漢字の形と音・意味' },
    { id: 'kanazukai', grade: 6, role: 'write', name: '仮名づかいと送り仮名' },
    { id: 'kumitate', grade: 6, role: 'language', name: '文の組み立て' },
    { id: 'suiko', grade: 6, role: 'language', name: '文章の推こう' },
    { id: 'seiritsu', grade: 6, role: 'language', name: '熟語の成り立ち' },
    { id: 'hanashi', grade: 6, role: 'language', name: '話し言葉と書き言葉' },
];
/** 単元の名前。一覧に無い id は そのまま返す */
export function kokugoUnitName(id) {
    return KOKUGO_UNITS.find((u) => u.id === id)?.name ?? id;
}
const DAYS_PER_CALL = 300;
/** ブラウザの keepalive は 本文の合計が 64KB まで。越えるときは付けない（付けると送信そのものが失敗する） */
const KEEPALIVE_MAX_BYTES = 60_000;
const TIMEOUT_MS = 15_000;
async function call(config, fn, args, opts = {}) {
    const { supabaseUrl, supabaseKey } = config;
    if (!supabaseUrl || !supabaseKey)
        return { ok: false, message: 'がっきゅうポータルに つながっていません' };
    if (isTrial())
        return { ok: false, message: 'たいけんばんでは きろくは のこりません' };
    const body = JSON.stringify(args);
    const keepalive = !!opts.keepalive && new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    try {
        const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
            method: 'POST',
            headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
            body,
            ...(keepalive ? { keepalive: true } : {}),
            ...(ctl ? { signal: ctl.signal } : {}),
        });
        if (!res.ok)
            return { ok: false, message: `つうしんが うまく いきませんでした (${res.status})`, status: res.status };
        return { ok: true, data: (await res.json()) };
    }
    catch {
        return { ok: false, message: 'ネットに つながっていないようです' };
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
/**
 * 日ごとの合計と まとめを送る。days が 300行を超えるときは分けて送る（summary は最初の回）。
 * 途中で失敗したら そこで止めて返す（送り直しても 二重には数えない）。
 */
export async function kokugoSync(config, studentId, input, opts) {
    const days = input.days ?? [];
    const summary = input.summary ?? null;
    if (days.length === 0 && !summary)
        return { ok: true };
    for (let i = 0; i === 0 || i < days.length; i += DAYS_PER_CALL) {
        const part = days.slice(i, i + DAYS_PER_CALL);
        const r = await call(config, 'kokugo_sync', {
            p_student_id: studentId,
            p_device: input.device,
            p_days: part.length ? part : null,
            p_summary: i === 0 ? summary : null,
        }, opts);
        if (!r.ok)
            return r;
    }
    return { ok: true };
}
/**
 * セーブを置く。data は 160KB まで。baseSavedAt は この端末が最後に見たサーバの savedAt（無ければ 0）。
 * 返事がとどかず書けていた場合は、次が conflict になり savedAt が「返事の無かった回の savedAt」と同じになる（自分の書きこみ）。
 */
export async function kokugoSavePut(config, studentId, input, opts) {
    const r = await call(config, 'kokugo_save_put', {
        p_student_id: studentId, p_data: input.data, p_saved_at: input.savedAt, p_base_saved_at: input.baseSavedAt, p_ver: input.ver,
    }, opts);
    if (!r.ok)
        return { ...r, conflict: false };
    const savedAt = Number(r.data?.saved_at ?? 0);
    const ver = Number(r.data?.ver ?? 0);
    if (r.data?.ok === true)
        return { ok: true, savedAt, ver };
    if (r.data?.conflict === true)
        return { ok: false, conflict: true, savedAt, ver };
    if (r.data?.old_ver === true)
        return { ok: false, conflict: false, oldVer: true, savedAt, ver };
    return { ok: false, conflict: false, message: 'セーブを おくれませんでした' };
}
/** セーブを読む。savedAt 0 はサーバに無い。knownSavedAt と同じなら data は返らない */
export async function kokugoSaveGet(config, studentId, knownSavedAt = 0) {
    const r = await call(config, 'kokugo_save_get', { p_student_id: studentId, p_known_saved_at: knownSavedAt });
    if (!r.ok)
        return r;
    if (!r.data || typeof r.data.saved_at !== 'number')
        return { ok: false, message: 'セーブを よみこめませんでした' };
    return {
        ok: true, savedAt: r.data.saved_at, ver: Number(r.data.ver ?? 0),
        ...(r.data.data !== undefined ? { data: r.data.data } : {}),
    };
}
//# sourceMappingURL=index.js.map