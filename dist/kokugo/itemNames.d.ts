/** 項目の 名前（単元id → 項目id → 先生が 読める名前）。漢字の 読み・書きの 単元は 入っていない（kokugoItemName） */
export declare const KOKUGO_ITEM_NAMES: Readonly<Record<string, Readonly<Record<string, string>>>>;
/** 項目の 名前。漢字の 読み・書き（r-4fe1・w-4fe1）は「信」。一覧に 無いものは id の まま */
export declare function kokugoItemName(unit: string, skill: string): string;
//# sourceMappingURL=itemNames.d.ts.map