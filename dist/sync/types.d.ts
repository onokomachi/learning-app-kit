/**
 * 同期する状態の形。
 *
 * 全単元アプリの progressStore が共通して持っている部分だけを扱う。
 * アプリ固有のフィールド（bestTestOmote / masteredModules など）には触れない
 * ——触ると、アプリを1つ足すたびにこのファイルを直すことになるため。
 */
import type { MasteryLike, ReviewState } from '../review/index.js';
export type { MasteryLike };
export type ReviewLike = ReviewState;
export interface LogLike {
    /**
     * アプリが1件ごとに振っている一意ID。サーバはこれで重複を弾くので、
     * 同じ出来事を何度送っても増えない。
     * 古いアプリで入っていない場合は ts と skillId から作る。
     */
    id?: string;
    ts: number;
    skillId: string;
    moduleId: string;
    correct: boolean;
    /** 画面に出ていた見出し（例「72 ÷ 3」）。何をやったかを人が読むためだけに使う */
    label?: string;
    /** その問題で何回まちがえたか。0なら一発正解 */
    mistakes?: number;
    /** 正解までたどりつかずに離れたか */
    abandoned?: boolean;
    /**
     * その問題の**最初の**まちがいの型（アプリが決める短い名前。例「切り捨て」「ひく」）。
     * PRISM が項目ごとに「多いまちがい」として数える。送るときに整える（40文字まで）
     */
    missType?: string;
    /** その問題の最初のまちがいの答え。送るときに数と記号だけにする（20文字まで。氏名などが入らないように） */
    missAnswer?: string;
    /** 本番テストのときだけ入る答案（点数と大問ごとの正誤） */
    detail?: unknown;
}
/** zustand persist が保存している中身のうち、同期対象の部分。 */
export interface SyncableState {
    mastery?: Record<string, MasteryLike>;
    review?: Record<string, ReviewLike>;
    logs?: LogLike[];
}
export interface SyncConfig {
    /** カタログの app_id と一致させる。例: 'suihei' */
    appId: string;
    /**
     * アプリが 自分で 子どもごとに 保存の場所を 分けているとき true（SANMON・CAT-WARS）。
     * 保存の名前を 変えない（送り先・端末の番号は いつも 子どもごと。owner.ts）。ふつうは省く
     */
    keysByApp?: boolean;
    /** Supabase の URL。未設定なら同期は行わない（＝今までどおり端末内だけで動く） */
    supabaseUrl?: string;
    /** Supabase の publishable key（公開して良いキー。secret key は絶対に置かない） */
    supabaseKey?: string;
    /**
     * ふつうは省く：最初の未送信の書きこみから約30秒（±20%）でまとめて送る（起動時・名乗りの直後は3秒。batch.ts）。
     * 渡すと、最後の書きこみから この時間(ms)たって送る。どちらも画面を隠すときは すぐ送る。
     */
    debounceMs?: number;
    /** 同期の成否を受け取る（デバッグ用。既定は何もしない） */
    onSync?: (result: {
        ok: boolean;
        pushed: number;
        error?: string;
    }) => void;
}
//# sourceMappingURL=types.d.ts.map