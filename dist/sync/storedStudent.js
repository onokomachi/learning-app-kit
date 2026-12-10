/**
 * 端末に「名乗り」が残っているか（体験版を止めるために、getStudent() を通さずに生で見る）。
 *
 * getStudent() は体験中は null を返す。だから「体験にしてよいか」を決めるときに getStudent() を使うと、
 * 体験の判定と名乗りの判定が堂々めぐりになる。ここは localStorage の記録そのものだけを見る
 * （student.ts の getStudent と同じ形の検査。2026-12-10）。
 */
export const STUDENT_KEY = 'lak_student_v1';
/** この端末（この origin）に、学級コードで名乗った記録が残っているか */
export function hasStoredStudent() {
    try {
        const raw = localStorage.getItem(STUDENT_KEY);
        if (!raw)
            return false;
        const v = JSON.parse(raw);
        return typeof v?.studentId === 'string' && typeof v?.number === 'number';
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=storedStudent.js.map