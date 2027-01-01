/** この端末の匿名ID。無ければ作って保存する。localStorage が使えない環境では毎回新規になる。 */
export declare function getDeviceKey(): string;
/** 2人目からの子の 端末の番号を しまう名前（owner.ts） */
export declare const deviceKeyName: (slot: string) => string;
/** その名前に しまってある番号。無ければ作る */
export declare function newDeviceKey(name: string): string;
//# sourceMappingURL=device.d.ts.map