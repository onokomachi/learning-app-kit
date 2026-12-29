/**
 * KOKUGO-CRAFT の 項目の 名前の一覧（src/kokugo/itemNames.ts）を、アプリの 実データから 作る。
 *
 *   npx tsx scripts/gen-kokugo-items.ts > src/kokugo/itemNames.ts
 *   npx tsx scripts/gen-kokugo-items.ts ../どこか/kokugo-craft > src/kokugo/itemNames.ts
 *
 * 読むのは アプリの src/learn/registry.ts（読むだけ。アプリ側で npm ci ずみであること）。
 * 名前は アプリの 項目の name から ふりがな（《》と、土台の 区切りの ｜）を 取ったもの。
 * 漢字の 読み・書きの 単元は 入れない（id が 文字の番号なので kokugoItemName が id から 作る）。
 * アプリの 項目を 足した・名前を 変えたら 作り直す。
 */
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface Unit { id: string; items: readonly { skillId: string; name: string }[] }

const app = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../kokugo-craft', import.meta.url));
const registry = (await import(pathToFileURL(resolve(app, 'src/learn/registry.ts')).href)) as {
  LEARN_UNITS: readonly Unit[];
  loadUnits: (grade: number) => Promise<void>;
};
await registry.loadUnits(6);

const KANJI_ID = /^[rw]-[0-9a-f]{4,6}$/;
const plain = (s: string): string => s.replace(/《[^》]*》/g, '').replace(/｜/g, '').trim();
const q = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const out: string[] = [];
for (const u of registry.LEARN_UNITS) {
  if (u.items.every((i) => KANJI_ID.test(i.skillId))) continue;
  const names = u.items.map((i) => plain(i.name));
  const seen = new Map<string, number>();
  out.push(`  ${q(u.id)}: {`);
  u.items.forEach((item, k) => {
    const name = names[k]!;
    if (!name || /[《》]/.test(name)) throw new Error(`${u.id}/${item.skillId}: 名前が おかしい「${name}」`);
    // 同じ単元に 同じ名前が あれば 番号で 見分ける
    let shown = name;
    if (names.filter((n) => n === name).length > 1) {
      const no = (seen.get(name) ?? 0) + 1;
      seen.set(name, no);
      shown = `${name} ${no}`;
    }
    out.push(`    ${q(item.skillId)}: ${q(shown)},`);
  });
  out.push('  },');
}

process.stdout.write(`// scripts/gen-kokugo-items.ts が KOKUGO-CRAFT の 実データから 作った。手で 直さない。

/** 項目の 名前（単元id → 項目id → 先生が 読める名前）。漢字の 読み・書きの 単元は 入っていない（kokugoItemName） */
export const KOKUGO_ITEM_NAMES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
${out.join('\n')}
};

/** 項目の 名前。漢字の 読み・書き（r-4fe1・w-4fe1）は「信」。一覧に 無いものは id の まま */
export function kokugoItemName(unit: string, skill: string): string {
  const names = Object.hasOwn(KOKUGO_ITEM_NAMES, unit) ? KOKUGO_ITEM_NAMES[unit]! : undefined;
  if (names && Object.hasOwn(names, skill)) return names[skill]!;
  const code = /^[rw]-([0-9a-f]{4,6})$/.exec(skill)?.[1];
  if (code && parseInt(code, 16) <= 0x10ffff) return \`「\${String.fromCodePoint(parseInt(code, 16))}」\`;
  return skill;
}
`);
