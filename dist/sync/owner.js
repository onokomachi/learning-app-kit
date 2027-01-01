/**
 * 1台を 何人かで使うとき、記録を 子どもごとに分ける（2027-01-01 先生と決めた）。
 *
 * 前は 端末の記録が1つだけで、番号を A → B に変えると、A の記録が ぜんぶ B の名前で送りなおされていた
 * （サーバは 出来事の持ち主を B に書きかえ、到達状況＝skill_state は 端末ごとに1行なので A の行が B のものになる）。
 *
 * いまは「だれの記録か」を 場所（slot）で分ける。**前からある記録は 動かさない・消さない。**
 *   - slot ''  … いままでの場所。この端末で はじめに名乗った子（または まだ だれも名乗っていない）の記録
 *   - slot '1','2',… … 2人目から。保存の名前の後ろに `__u1`、端末の番号も 別（サーバからは「その子の もう1台の端末」に見える）
 *   - 名乗らずに使った分は、その次に はじめて名乗った子のものになる（今までどおり）。
 *     ただし 前の子が「けす」をしたあとの 名乗らない分は 新しい場所に入る（前の子の記録と まざらない）
 *
 * **ページは 開いたときの子のもの**（pageOwner）。ストアは 開いたときの記録を 持ったままなので、
 * 途中で ほかの子に変わっても、そのページの書きこみ・送信は 前の子のまま続け、画面を読みなおして 新しい子に切りかえる。
 */
import { STUDENT_KEY } from './storedStudent.js';
import { getDeviceKey, newDeviceKey, deviceKeyName } from './device.js';
import { isTrial, trialScopedKey } from './trialMode.js';
const SLOTS_KEY = 'lak_slots_v1';
function load() {
    try {
        const v = JSON.parse(localStorage.getItem(SLOTS_KEY) ?? '');
        if (v && v.m && typeof v.m === 'object' && typeof v.n === 'number')
            return { m: v.m, anon: typeof v.anon === 'string' ? v.anon : null, n: v.n };
    }
    catch { /* はじめて・こわれている */ }
    return { m: {}, anon: '', n: 0 };
}
/** 書けたら true（書けないときは 分けられない） */
function save(s) {
    const raw = JSON.stringify(s);
    try {
        localStorage.setItem(SLOTS_KEY, raw);
        return localStorage.getItem(SLOTS_KEY) === raw;
    }
    catch {
        return false;
    }
}
function storedStudentId() {
    if (isTrial())
        return null;
    try {
        const v = JSON.parse(localStorage.getItem(STUDENT_KEY) ?? '');
        return typeof v?.studentId === 'string' && typeof v.number === 'number' ? v.studentId : null;
    }
    catch {
        return null;
    }
}
/** その子（null＝名乗らない）の場所。はじめてなら決めて覚える */
export function slotOf(studentId) {
    const s = load();
    if (studentId === null) {
        if (s.anon !== null)
            return s.anon;
        s.n += 1;
        s.anon = String(s.n);
    }
    else {
        const known = s.m[studentId];
        if (known !== undefined) {
            // 前からいる子が もどった：名乗らない分は その子のものにしない（次に名乗らずに使うときは 新しい場所）
            if (s.anon !== null) {
                s.anon = null;
                save(s);
            }
            return known;
        }
        if (s.anon !== null) {
            s.m[studentId] = s.anon;
            s.anon = null;
        }
        else {
            s.n += 1;
            s.m[studentId] = String(s.n);
        }
    }
    save(s);
    return studentId === null ? s.anon : s.m[studentId];
}
/**
 * いま名乗っている子の場所（名乗っていなければ null）。ページの持ち主ではなく「これから使う子」。
 * セーブを丸ごと入れかえるゲーム（SANMON・CAT-WARS の saveProfile）が、子どもごとの しまい場所を決めるのに使う
 */
export function currentStudentSlot() {
    const id = storedStudentId();
    return id === null ? null : slotOf(id);
}
let page = null;
let holdsData = false;
let reloadTimer;
/** その場所の 端末の番号（'' は いままでの番号） */
export function slotDeviceKey(slot) {
    return slot === '' ? getDeviceKey() : newDeviceKey(deviceKeyName(slot));
}
/** このページの記録は だれのものか。名乗らずに始めて 途中で名乗ったときは その子になる（同じ場所のまま） */
export function pageOwner() {
    if (isTrial())
        return { studentId: null, slot: '', deviceKey: getDeviceKey() };
    const now = storedStudentId();
    const slot = page && page.studentId === now ? page.slot : slotOf(now);
    if (!page)
        page = { slot, studentId: now };
    else if (page.slot === slot)
        page.studentId = now;
    return { ...page, deviceKey: slotDeviceKey(page.slot) };
}
/** 保存の名前 → このページの子の 場所の名前（体験中は 体験の場所） */
export function pageKey(name) {
    if (isTrial())
        return trialScopedKey(name);
    return slotKey(name, pageOwner().slot);
}
export const slotKey = (name, slot) => (slot === '' ? name : `${name}__u${slot}`);
/** このページは 子どもの記録を 持っている（ほかの子に変わったら 読みなおす） */
export function markPageHoldsData() {
    pageOwner();
    if (holdsData)
        return;
    holdsData = true;
    // 別のタブで 番号が変わった（このタブは 前の子のまま）ときも 読みなおす
    try {
        globalThis
            .addEventListener?.('storage', (e) => { if (e.key === STUDENT_KEY)
            ownerChanged(); });
    }
    catch { /* noop */ }
}
/** 名乗りが変わったあとに呼ぶ（student.ts）。ほかの子の場所になったら 画面を読みなおす。同じ場所なら false */
export function ownerChanged() {
    if (!page || isTrial())
        return false;
    const moved = slotOf(storedStudentId()) !== page.slot;
    if (reloadTimer !== undefined) {
        clearTimeout(reloadTimer);
        reloadTimer = undefined;
    }
    // このページは まだ だれの記録も 持っていない：読みなおさずに 新しい子のものにする
    if (moved && !holdsData) {
        page = null;
        pageOwner();
        return true;
    }
    if (moved) {
        const loc = globalThis.location;
        // 名乗りの受け取り（URL から番号を消す）が終わってから
        if (typeof loc?.reload === 'function')
            reloadTimer = setTimeout(() => { try {
                loc.reload();
            }
            catch { /* noop */ } }, 400);
    }
    return moved;
}
/**
 * localStorage と同じ使い方で、子どもごと・体験ごとに 分けて しまう入れ物。
 * zustand を使わないアプリ（国語の読解）が、進み具合・記録を ここに入れる。設定（音など）は ふつうの localStorage でよい。
 */
export const studentStorage = {
    getItem(name) {
        markPageHoldsData();
        try {
            return localStorage.getItem(pageKey(name));
        }
        catch {
            return null;
        }
    },
    setItem(name, value) {
        markPageHoldsData();
        try {
            localStorage.setItem(pageKey(name), value);
        }
        catch { /* 容量超過など。学習は止めない */ }
    },
    removeItem(name) {
        try {
            localStorage.removeItem(pageKey(name));
        }
        catch { /* noop */ }
    },
};
/** テスト用：ページを開きなおしたことにする */
export function _resetOwnerForTest() {
    page = null;
    holdsData = false;
    if (reloadTimer !== undefined) {
        clearTimeout(reloadTimer);
        reloadTimer = undefined;
    }
}
//# sourceMappingURL=owner.js.map