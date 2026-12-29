/**
 * KOKUGO-CRAFT（国語のゲーム。app_id 'kokugo-craft'。2026-12-29〜）の 子ども用の通信と、単元の名前の一覧。
 *
 * - 記録は learning_event・skill_state には 送らない（SANMON の集計を起こさない）。その端末の その日の 項目ごとの合計を
 *   kokugo_sync で 置きかえる（足し算しない。同じ値・へる値は サーバが 書かない）。
 * - セーブは kokugo_save_put／get。別の端末が新しければ conflict（書かない）。
 * - 体験中（isTrial）は どれも 通信しない。名乗っていない子は 呼ばない（studentId が無いので）。
 * - いつ送るか（間をあける・閉じるとき・やり直し）は アプリが決める。ここは 1回 送るだけ。
 * - 開け閉め（モード kc_world・kc_book）は 'learning-app-kit/sanmon' の fetchSanmonModes・modeLockMessage。
 * - 項目の 名前の一覧（itemNames.ts）は 先生の画面だけが 使う。使わない アプリの 本番の ビルドには 入らない。
 */
import type { ResolveConfig } from '../sync/student.js';
export { KOKUGO_ITEM_NAMES, kokugoItemName } from './itemNames.js';
export declare const KOKUGO_APP_ID = "kokugo-craft";
export declare const KOKUGO_URL = "https://kokugo-craft.vercel.app";
export interface KokugoUnit {
    id: string;
    grade: 4 | 5 | 6;
    role: 'read' | 'write' | 'language';
    name: string;
}
/** 単元の一覧。**アプリの src/core/units.ts と同じ id・名前・学年・順**（単元を足すときは両方） */
export declare const KOKUGO_UNITS: readonly KokugoUnit[];
/** 単元の名前。一覧に無い id は そのまま返す */
export declare function kokugoUnitName(id: string): string;
/** その端末の その日の 項目1つ分の合計。d は日本時間の 'YYYY-MM-DD'（14日前まで）・u は単元・s は項目 */
export interface KokugoDayRow {
    d: string;
    u: string;
    s: string;
    n: number;
    ok: number;
}
/** 先生の画面に出す まとめ（8KB まで） */
export interface KokugoSummary {
    v: 1;
    grade: number;
    /** ★（身についた項目） */
    star: number;
    /** 金の★（定着） */
    gold: number;
    mastered: number;
    learned: number;
    goals: number;
    days: number;
    /** 学年ごとの竜 */
    boss: Partial<Record<'4' | '5' | '6', unknown>>;
    /** 落としている項目 [単元, 項目]（最大20） */
    weak: [string, string][];
    playMin: number;
}
/** 送れなかった。status が無いのは 通信の失敗・体験中・接続先なし */
export interface KokugoFail {
    ok: false;
    message: string;
    status?: number;
}
export interface KokugoSendOptions {
    /** 画面を閉じるときに送る（本文が 60KB 以下のときだけ効く） */
    keepalive?: boolean;
}
/**
 * 日ごとの合計と まとめを送る。days が 300行を超えるときは分けて送る（summary は最初の回）。
 * 途中で失敗したら そこで止めて返す（送り直しても 二重には数えない）。
 */
export declare function kokugoSync(config: ResolveConfig, studentId: string, input: {
    device: string;
    days?: readonly KokugoDayRow[];
    summary?: KokugoSummary | null;
}, opts?: KokugoSendOptions): Promise<{
    ok: true;
} | KokugoFail>;
export type KokugoSavePutResult = 
/** 置けた。savedAt を 次の baseSavedAt にする（サーバが直すことがある） */
{
    ok: true;
    savedAt: number;
    ver: number;
}
/** 別の端末のほうが新しい（書いていない） */
 | {
    ok: false;
    conflict: true;
    oldVer?: false;
    savedAt: number;
    ver: number;
}
/** アプリが古い（ver がサーバより小さい。書いていない） */
 | {
    ok: false;
    conflict: false;
    oldVer: true;
    savedAt: number;
    ver: number;
} | (KokugoFail & {
    conflict: false;
    oldVer?: false;
});
/**
 * セーブを置く。data は 160KB まで。baseSavedAt は この端末が最後に見たサーバの savedAt（無ければ 0）。
 * 返事がとどかず書けていた場合は、次が conflict になり savedAt が「返事の無かった回の savedAt」と同じになる（自分の書きこみ）。
 */
export declare function kokugoSavePut(config: ResolveConfig, studentId: string, input: {
    data: Record<string, unknown>;
    savedAt: number;
    baseSavedAt: number;
    ver: number;
}, opts?: KokugoSendOptions): Promise<KokugoSavePutResult>;
/** セーブを読む。savedAt 0 はサーバに無い。knownSavedAt と同じなら data は返らない */
export declare function kokugoSaveGet<T = Record<string, unknown>>(config: ResolveConfig, studentId: string, knownSavedAt?: number): Promise<{
    ok: true;
    savedAt: number;
    ver: number;
    data?: T;
} | KokugoFail>;
//# sourceMappingURL=index.d.ts.map