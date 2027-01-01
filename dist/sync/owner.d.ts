/** その子（null＝名乗らない）の場所。はじめてなら決めて覚える */
export declare function slotOf(studentId: string | null): string;
/**
 * いま名乗っている子の場所（名乗っていなければ null）。ページの持ち主ではなく「これから使う子」。
 * セーブを丸ごと入れかえるゲーム（SANMON・CAT-WARS の saveProfile）が、子どもごとの しまい場所を決めるのに使う
 */
export declare function currentStudentSlot(): string | null;
export interface PageOwner {
    studentId: string | null;
    slot: string;
    deviceKey: string;
}
/** その場所の 端末の番号（'' は いままでの番号） */
export declare function slotDeviceKey(slot: string): string;
/** このページの記録は だれのものか。名乗らずに始めて 途中で名乗ったときは その子になる（同じ場所のまま） */
export declare function pageOwner(): PageOwner;
/** 保存の名前 → このページの子の 場所の名前（体験中は 体験の場所） */
export declare function pageKey(name: string): string;
export declare const slotKey: (name: string, slot: string) => string;
/** このページは 子どもの記録を 持っている（ほかの子に変わったら 読みなおす） */
export declare function markPageHoldsData(): void;
/** 名乗りが変わったあとに呼ぶ（student.ts）。ほかの子の場所になったら 画面を読みなおす。同じ場所なら false */
export declare function ownerChanged(): boolean;
/**
 * localStorage と同じ使い方で、子どもごと・体験ごとに 分けて しまう入れ物。
 * zustand を使わないアプリ（国語の読解）が、進み具合・記録を ここに入れる。設定（音など）は ふつうの localStorage でよい。
 */
export declare const studentStorage: {
    getItem(name: string): string | null;
    setItem(name: string, value: string): void;
    removeItem(name: string): void;
};
/** テスト用：ページを開きなおしたことにする */
export declare function _resetOwnerForTest(): void;
//# sourceMappingURL=owner.d.ts.map