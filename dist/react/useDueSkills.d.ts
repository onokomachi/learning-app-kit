import { type DueResult } from '../sync/dueCache.js';
import type { ResolveConfig } from '../sync/student.js';
export declare function useDueSkills(config: ResolveConfig, studentId: string | null | undefined): DueResult & {
    loading: boolean;
    refresh: () => void;
};
//# sourceMappingURL=useDueSkills.d.ts.map