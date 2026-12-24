/**
 * カタログの登録簿と引き当て。
 *
 * 新しい単元アプリを足すときの作業はここだけ:
 *   1. scripts/gen-catalog.ts でそのアプリの catalog を生成する
 *   2. src/catalog/<app_id>.ts として置く
 *   3. 下の CATALOGS に1行足す
 * バックエンドのテーブルは一切変わらない。
 */
import type { AppCatalog, ModuleEntry, ResolvedSkill, MisconceptionEntry } from './types.js';
import { hitotsunohana } from './hitotsunohana.js';
import { yujo } from './yujo.js';
import { gongitsune } from './gongitsune.js';
import { tsunagi } from './tsunagi.js';
import { upandloose } from './upandloose.js';
import { shiroiboushi } from './shiroiboushi.js';
import { suihei } from './suihei.js';
import { bai } from './bai.js';
import { gaisu } from './gaisu.js';
import { ookiikazu } from './ookiikazu.js';
import { oresen } from './oresen.js';
import { kakudo } from './kakudo.js';
import { seitakakkei } from './seitakakkei.js';
import { zukeikaku } from './zukeikaku.js';
import { tanni } from './tanni.js';
import { hirei5 } from './hirei5.js';
import { narabekata } from './narabekata.js';
import { wariai } from './wariai.js';
import { ennomenseki } from './ennomenseki.js';
import { obigraph } from './obigraph.js';
import { kakutaiseki } from './kakutaiseki.js';
import { kakuchu } from './kakuchu.js';
import { mojishiki } from './mojishiki.js';
import { goudou } from './goudou.js';
import { taisyou } from './taisyou.js';
import { hissan } from './hissan.js';
import { kakudaizu } from './kakudaizu.js';
import { karakuri } from './karakuri.js';
import { kawari } from './kawari.js';
import { suusei } from './suusei.js';
import { syousu } from './syousu.js';
import { hirei } from './hirei.js';
import { data } from './data.js';
import { oyoso } from './oyoso.js';
import { bunsuuSeisuu } from './bunsuu-seisuu.js';
import { bunsuuTasizanHikizan } from './bunsuu-tasizan-hikizan.js';
import { bunsuuKakewari } from './bunsuu-kakewari.js';
import { hitosono } from './hitosono.js';
import { menseki } from './menseki.js';
import { heikin } from './heikin.js';
import { eigo4 } from './eigo4.js';
import { bunsuu4 } from './bunsuu4.js';
import { menseki4 } from './menseki4.js';
import { taiseki } from './taiseki.js';
import { rippoutai } from './rippoutai.js';
import { sanmon } from './sanmon.js';
import { syousu5 } from './syousu5.js';
import { kougeihin } from './kougeihin.js';
import { catwars } from './catwars.js';
import { timss4 } from './timss4.js';
import { COMMON_EXTRA_MODULES, APP_EXTRA_MODULES } from './extras.js';

export type { AppCatalog, ResolvedSkill, MisconceptionEntry } from './types.js';
export type { ModuleEntry, SkillEntry } from './types.js';

/**
 * レベル表に無い記号（本番テスト・ボス戦・エラーハンターなど）を足す。
 *
 * module_id が同じものは1つにまとめる。まとめないと、教師の画面に
 * 「エラーハンター」が2つ並ぶ。skill_id が重なったときは先に来たほうを残す。
 */
function withExtras(c: AppCatalog): AppCatalog {
  const merged = new Map<string, ModuleEntry>();
  for (const m of [...COMMON_EXTRA_MODULES, ...(APP_EXTRA_MODULES[c.app_id] ?? [])]) {
    const cur = merged.get(m.module_id);
    if (!cur) { merged.set(m.module_id, { ...m, skills: [...m.skills] }); continue; }
    const seen = new Set(cur.skills.map((s) => s.skill_id));
    for (const s of m.skills) if (!seen.has(s.skill_id)) cur.skills.push(s);
  }
  // skill_count はレベル表のぶんだけ。ここでは触らない
  return { ...c, extra_modules: [...merged.values()] };
}

/** app_id → カタログ。新しいアプリはここに足す。 */
export const CATALOGS: Record<string, AppCatalog> = Object.fromEntries(
  [hitotsunohana, gongitsune, upandloose, shiroiboushi, tsunagi, suihei, bai, gaisu, hissan, kakudaizu, karakuri, kawari, suusei, syousu, hirei, data, oyoso, bunsuuSeisuu, bunsuuTasizanHikizan, bunsuuKakewari, hitosono, menseki, heikin, eigo4, bunsuu4, menseki4, rippoutai, taiseki, sanmon, syousu5, kougeihin, catwars, yujo, ookiikazu, oresen, kakudo, seitakakkei, zukeikaku, tanni, hirei5, narabekata, wariai, ennomenseki, obigraph, kakutaiseki, kakuchu, mojishiki, goudou, taisyou, timss4]
    .map(withExtras)
    .map((c) => [c.app_id, c]),
);

/** 登録済みのアプリ一覧（ダッシュボードの単元セレクタなどに使う） */
export function listApps(): AppCatalog[] {
  return Object.values(CATALOGS).sort(
    (a, b) => a.grade - b.grade || a.subject.localeCompare(b.subject) || a.app_id.localeCompare(b.app_id),
  );
}

/**
 * 記号（app_id + skill_id）を、人が読めるものに戻す。
 * 未登録のアプリや未知の skillId では null を返す
 * ——「知らない記号が来たら黙って捨てる」のではなく、呼び出し側に判断させる。
 */
export function lookupSkill(appId: string, skillId: string): ResolvedSkill | null {
  const app = CATALOGS[appId];
  if (!app) return null;
  const find = (mods: readonly ModuleEntry[], isExtra: boolean): ResolvedSkill | null => {
    for (const mod of mods) {
      const skill = mod.skills.find((s) => s.skill_id === skillId);
      if (!skill) continue;
      return {
        app_id: app.app_id,
        app_title: app.title,
        subject: app.subject,
        grade: app.grade,
        module_id: mod.module_id,
        module_title: mod.title,
        skill_id: skill.skill_id,
        label: skill.label,
        desc: skill.desc,
        answer_kind: skill.answer_kind,
        misconceptions: app.misconceptions.filter((m) => m.skills.includes(skillId)),
        is_extra: isExtra,
      };
    }
    return null;
  };
  // レベル表を先に見る。同じ記号があれば単元の項目として扱う
  return find(app.modules, false) ?? find(app.extra_modules ?? [], true);
}

/** 表示用の短い名前。カタログに無い記号は skillId をそのまま返す（画面が空にならないように）。 */
export function skillLabel(appId: string, skillId: string): string {
  return lookupSkill(appId, skillId)?.label ?? skillId;
}

/** その誤概念を扱っている skillId の一覧を引く。誤概念別の集計に使う。 */
export function skillsForMisconception(appId: string, code: string): string[] {
  return CATALOGS[appId]?.misconceptions.find((m) => m.code === code)?.skills ?? [];
}

/** 教科の一覧（重複なし・登録順）。ダッシュボードの絞り込みに使う。 */
export function listSubjects(): string[] {
  return [...new Set(listApps().map((a) => a.subject))];
}

/** 学年の一覧（昇順）。 */
export function listGrades(): number[] {
  return [...new Set(listApps().map((a) => a.grade))].sort((a, b) => a - b);
}
