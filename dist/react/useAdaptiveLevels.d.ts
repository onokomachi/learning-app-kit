export interface Adaptive<L extends string> {
    level: L;
    index: number;
    total: number;
    leveledUp: boolean;
    clearLevelUp: () => void;
    onResult: (perfect: boolean) => void;
}
export declare function useAdaptiveLevels<L extends string>(levelIds: readonly L[], getMastery: (skillId: string) => number, toSkillId?: (levelId: L) => string, 
/** れんぞくノーミス（0〜1。progressStore の getMasteryStreak）。渡すと、熟達したレベルだけ飛ばす */
getStreak?: (skillId: string) => number): Adaptive<L>;
//# sourceMappingURL=useAdaptiveLevels.d.ts.map