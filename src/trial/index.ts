/**
 * 実力の階段（STEP TO 算数MASTER・単元の中の実力チェック）の、画面に依存しない部分。
 *
 * 画面に出す名前: 層→「段」、全層突破→「頂点」、刻印→「セーブ」。
 * コードの中の名前（sealed・floor など）と、サーバの列名（刻印に数える など）はそのまま。
 * 名前を変えるたびに記録の形まで変えると、過去の記録が読めなくなるため。
 *
 * 単元の技能を「層」に並べ、やさしい層から順に登らせて、どこまで確実に
 * できるかを測る。止まった層が、その子がいま取り組むべきところになる。
 *
 *   極限 … 各層2問。2問正解で突破、同じ層で2回まちがえたら止まる。
 *          2層続けてノーミスなら1層飛ばす（最後の層は必ず解かせる）。
 *   無限 … 最初から だれでも挑める。3回まちがえるまで続く。
 *          連続正解（COMBO）でランクが上がる（RANKS）。まちがえると連続は0に戻るが、
 *          その回に上がったランクは下がらない。単元ごとの自己最高ランクは消えない。
 *          進むほど上の段から出るが、いちばん上の3段より狭くはしない（同じ問題ばかりにしない）。
 *          その子が これまでの回・この回で まちがえた問題も混ぜる（pickEndless・weakSkillsOf）。
 *
 * 「一度の成功でその子の実力と決めない」ために、到達と刻印を分ける。
 *   今の層 … いちばん新しい極限の結果。下がることもある
 *   刻印   … ソロで最後までやった極限のうち、その層以上に届いた回が通算3回あれば付く
 *            （頂点に届いた回は、その下の全部の段の回数にも入る。上下しても届いた段は数え続ける）
 *
 * 極限はセーブした段の次から始めることもできる（startClimb の from）。
 * そのときセーブ以下の段は、突破した扱いで記録する（3回届いて確かめ済みのため）。
 *
 * 結果は端末に保存し（自己ベストの表示用）、学級コードがあればサーバにも送る。
 * アプリの学習ログ（logs）には入れない——入れると熟達度や連続記録が動き、
 * 学習のきろく画面がテストの答案として表示しようとする。
 */
import { getStudent } from '../sync/student.js';
import { isTrial } from '../sync/trialMode.js';
import { pageKey, pageOwner } from '../sync/owner.js';

export type TrialMode = '極限' | '無限';

/** 層の定義。skills はその層で出す問題の記号（アプリの generate に渡す） */
export interface TrialFloorDef {
  /** 画面に出す短い説明（例「何倍かを もとめる」） */
  label: string;
  skills: readonly string[];
}

export const QUESTIONS_PER_FLOOR = 2;
export const MISSES_TO_STOP = 2;
export const ENDLESS_MISSES = 3;
/** 刻印に必要な回数（通算） */
export const SEAL_COUNT = 3;

/* ------------------------------------------------------------------ */
/* 極限                                                                 */
/* ------------------------------------------------------------------ */

export interface ClimbStep { floor: number; skillId: string; correct: boolean }

export interface ClimbState {
  floors: number;
  /** どの段から始めたか（突破済みとみなした段の数）。はじめからなら 0 */
  start: number;
  /** 挑戦中の層（0始まり） */
  at: number;
  correct: number;
  misses: number;
  /** ノーミスで突破した層が、いま何層続いているか */
  perfectRun: number;
  /** 突破した段の数（0〜floors）。floors なら頂点 */
  cleared: number;
  skipped: number[];
  done: boolean;
  history: ClimbStep[];
}

/**
 * 極限を始める。from＝セーブ地点から始めるときの、突破済みとみなす段の数。
 * 頂点までセーブしていても、最後の段は必ず解く（from は floors-1 まで）。
 */
export function startClimb(floors: number, from = 0): ClimbState {
  const start = Math.max(0, Math.min(Math.floor(from), floors - 1));
  return { floors, start, at: start, correct: 0, misses: 0, perfectRun: 0, cleared: start, skipped: [], done: false, history: [] };
}

export function answerClimb(s: ClimbState, skillId: string, correct: boolean): ClimbState {
  if (s.done) return s;
  const history = [...s.history, { floor: s.at, skillId, correct }];
  if (!correct) {
    const misses = s.misses + 1;
    return { ...s, history, misses, perfectRun: 0, done: misses >= MISSES_TO_STOP };
  }
  const got = s.correct + 1;
  if (got < QUESTIONS_PER_FLOOR) return { ...s, history, correct: got };

  // この層を突破
  const perfect = s.misses === 0 ? s.perfectRun + 1 : 0;
  let next = s.at + 1;
  const skipped = [...s.skipped];
  let perfectRun = perfect;
  // 2層続けてノーミスなら1層飛ばす。ただし最後の層は飛ばさない（頂点は必ず解いて届く）
  if (perfect >= 2 && next + 1 <= s.floors - 1) {
    skipped.push(next);
    next += 1;
    perfectRun = 0;
  }
  if (next >= s.floors) {
    return { ...s, history, correct: 0, misses: 0, perfectRun, cleared: s.floors, skipped, done: true };
  }
  return { ...s, history, at: next, correct: 0, misses: 0, perfectRun, cleared: next, skipped };
}

/** 次に出す問題の記号。同じ層で同じ記号が続かないようにする */
export function pickClimbSkill(s: ClimbState, defs: readonly TrialFloorDef[], rand = Math.random): string {
  const pool = defs[s.at]?.skills ?? [];
  const last = s.history[s.history.length - 1];
  const choices = pool.length > 1 && last && last.floor === s.at ? pool.filter((k) => k !== last.skillId) : pool;
  const list = choices.length > 0 ? choices : pool;
  return list[Math.floor(rand() * list.length)] ?? pool[0] ?? '';
}

/* ------------------------------------------------------------------ */
/* 無限                                                                 */
/* ------------------------------------------------------------------ */

export interface EndlessState {
  score: number;
  misses: number;
  /** いまの連続正解（COMBO）。まちがえると0に戻る */
  streak: number;
  /** この回の最高連続正解。ランクはこれで決まる（下がらない） */
  bestStreak: number;
  done: boolean;
  history: ClimbStep[];
}

export function startEndless(): EndlessState {
  return { score: 0, misses: 0, streak: 0, bestStreak: 0, done: false, history: [] };
}

export function answerEndless(s: EndlessState, floor: number, skillId: string, correct: boolean): EndlessState {
  if (s.done) return s;
  const history = [...s.history, { floor, skillId, correct }];
  if (correct) {
    const streak = s.streak + 1;
    return { ...s, history, score: s.score + 1, streak, bestStreak: Math.max(s.bestStreak, streak) };
  }
  const misses = s.misses + 1;
  return { ...s, history, misses, streak: 0, done: misses >= ENDLESS_MISSES };
}

/* ------------------------------------------------------------------ */
/* 無限のランク（連続正解で上がる）                                      */
/* ------------------------------------------------------------------ */

/** ランクの世界。色は画面のネオンの色 */
export interface RankWorld { code: string; label: string; color: string }

export const RANK_WORLDS = {
  SCHOOL: { code: 'SCHOOL', label: 'がっこう', color: '#22e7ff' },
  FIGHTER: { code: 'FIGHTER', label: 'かくとう', color: '#3dff9a' },
  SAMURAI: { code: 'SAMURAI', label: 'さむらい', color: '#ffe24a' },
  MAGIC: { code: 'MAGIC', label: 'まほう', color: '#c77dff' },
  SCHOLAR: { code: 'SCHOLAR', label: 'がくしゃ', color: '#4d8dff' },
  MACHINE: { code: 'MACHINE', label: 'マシン', color: '#ff9d2e' },
  KING: { code: 'KING', label: 'おう', color: '#ff4d6d' },
  LEGEND: { code: 'LEGEND', label: 'でんせつ', color: '#fff4c2' },
} as const satisfies Record<string, RankWorld>;

export interface RankDef {
  /** このランクになる連続正解の数 */
  min: number;
  name: string;
  world: RankWorld;
  /** 1始まりの順番 */
  level: number;
}

const W = RANK_WORLDS;
const RANK_TABLE: [number, string, RankWorld][] = [
  [1, '算数ルーキー', W.SCHOOL], [2, '算数小学生', W.SCHOOL], [3, '算数中学生', W.SCHOOL],
  [4, '算数ハイスクール', W.SCHOOL], [5, '算数フレッシュマン', W.SCHOOL],
  [6, '算数ワッショイ', W.FIGHTER], [7, '算数格闘家', W.FIGHTER], [8, '算数空手家', W.FIGHTER],
  [9, '算数柔道家', W.FIGHTER], [10, '算数マン＆ガール', W.FIGHTER],
  [12, '算数警察官', W.SAMURAI], [14, '算数戦士', W.SAMURAI], [16, '算数剣士', W.SAMURAI],
  [18, '算数SAMURAI', W.SAMURAI], [20, '算数将軍', W.SAMURAI],
  [23, '算数マジシャン', W.MAGIC], [26, '算数魔法使い', W.MAGIC], [29, '算数白魔導士', W.MAGIC],
  [32, '算数黒魔導士', W.MAGIC], [35, '算数錬金術師', W.MAGIC],
  [39, '算数博士の弟子', W.SCHOLAR], [43, '算数名探偵', W.SCHOLAR], [47, '算数賢者', W.SCHOLAR],
  [51, '秀才数学者', W.SCHOLAR], [55, '天才数学者', W.SCHOLAR],
  [60, '電卓', W.MACHINE], [65, 'パソコン', W.MACHINE], [70, 'スマホ', W.MACHINE],
  [75, 'スーパーコンピュータ', W.MACHINE], [80, '量子コンピュータ', W.MACHINE],
  [82, '算数大臣', W.KING], [84, '超算数大臣', W.KING], [86, '超時空算数大臣', W.KING],
  [88, '算数王', W.KING], [90, '算数帝王', W.KING],
  [93, '伝説の算数王', W.LEGEND], [96, '算数魔王', W.LEGEND], [100, '算数MASTER', W.LEGEND],
];

/**
 * ランク（38段）。連続正解の数で決まる。最初の10段は1問ごと、上に行くほど間があく。
 * 100連続で いちばん上の「算数MASTER」（副題 STEP TO 算数MASTER のゴール）。
 * もとは先生が中学校で自主学習の記録に使っていた称号を、小学生向けに直したもの。
 */
export const RANKS: readonly RankDef[] = RANK_TABLE.map(([min, name, world], i) => ({ min, name, world, level: i + 1 }));

/** 連続正解 n 回で なっているランク。1回も正解していなければ null */
export function rankOf(streak: number): RankDef | null {
  let r: RankDef | null = null;
  for (const d of RANKS) if (streak >= d.min) r = d;
  return r;
}

/** 次のランクと、あと何問の連続正解が要るか（いまの連続から）。いちばん上なら null */
export function nextRankOf(bestStreak: number, streak = bestStreak): { rank: RankDef; need: number } | null {
  const next = RANKS.find((d) => d.min > bestStreak);
  return next ? { rank: next, need: next.min - streak } : null;
}

/**
 * 無限の出題。進むほど上の段に寄せる（3問正解ごとに、出る段の下限が1つ上がる）。
 *
 * ただし下限は「いちばん上の3段」より上には上げない。上げきると いちばん上の段（項目が1〜2個）だけになり、
 * 同じ問題ばかりが続いた（子どもから「同じ問題しか出なくなる」と言われた）。
 * 範囲の中では上の段ほど出やすくする（重み＝下限からの高さ＋1）。直前の2問と同じ記号は避ける。
 *
 * weak（その子の苦手: 記号 → 重み。weakSkillsOf で作る）があれば、4問目からは およそ3問に1問、
 * 苦手の問題を出す（どの段の問題でもよい）。この回で まちがえた問題も苦手に足す。
 */
export function pickEndless(
  s: EndlessState, defs: readonly TrialFloorDef[], rand = Math.random, weak: Readonly<Record<string, number>> = {},
): { floor: number; skillId: string } {
  const top = defs.length - 1;
  const low = Math.min(Math.max(0, top - 2), Math.floor(s.score / 3));
  const recent = new Set(s.history.slice(-2).map((h) => h.skillId));
  const floorOf = new Map<string, number>();
  defs.forEach((d, i) => d.skills.forEach((k) => { if (!floorOf.has(k)) floorOf.set(k, i); }));

  const weakNow: Record<string, number> = { ...weak };
  for (const h of s.history) if (!h.correct) weakNow[h.skillId] = (weakNow[h.skillId] ?? 0) + 2;
  const weakList = Object.entries(weakNow).filter(([k, w]) => w > 0 && floorOf.has(k) && !recent.has(k));
  if (weakList.length > 0 && s.history.length >= 3 && rand() < 0.35) {
    const skillId = pickWeighted(weakList, rand);
    return { floor: floorOf.get(skillId)!, skillId };
  }

  const floors = Array.from({ length: top - low + 1 }, (_, i) => low + i);
  const floor = Number(pickWeighted(floors.map((f) => [String(f), f - low + 1] as [string, number]), rand));
  const pool = defs[floor]?.skills ?? [];
  const fresh = pool.filter((k) => !recent.has(k));
  const list = fresh.length > 0 ? fresh : pool;
  return { floor, skillId: list[Math.floor(rand() * list.length)] ?? pool[0] ?? '' };
}

/** 重みに比例して1つ選ぶ */
function pickWeighted(items: readonly (readonly [string, number])[], rand: () => number): string {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let r = rand() * total;
  for (const [k, w] of items) { r -= w; if (r < 0) return k; }
  return items[items.length - 1]?.[0] ?? '';
}

/**
 * その子の苦手（記号 → 重み）。これまでの回（極限・無限）で まちがえた問題を数える。
 * 新しい5回ぶんの まちがいは2倍に数える（いま苦手なものを多めに）。見るのは新しい20回まで。
 */
export function weakSkillsOf(records: readonly TrialRecord[]): Record<string, number> {
  const out: Record<string, number> = {};
  [...records].sort((a, b) => b.ts - a.ts).slice(0, 20).forEach((r, i) => {
    for (const m of r.misses ?? []) out[m.skillId] = (out[m.skillId] ?? 0) + (i < 5 ? 2 : 1);
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* 記録と刻印                                                           */
/* ------------------------------------------------------------------ */

export interface TrialRecord {
  eventId: string;
  ts: number;
  mode: TrialMode;
  /** 突破した層の数（無限では floors） */
  floor: number;
  floors: number;
  /** 無限で正解した数 */
  score: number;
  /** ソロで最後までやった回か。刻印に数えるのはこの回だけ */
  soloComplete: boolean;
  /** 無限: この回の最高連続正解（ランクのもと） */
  bestStreak?: number;
  /** 極限: セーブ地点から始めた回の、突破済みとみなした段の数（はじめからなら 0） */
  start?: number;
  /**
   * その回にまちがえた問題（段と記号）。先生が「どこでつまずいたか」を見るため。
   * 極限では、止まった段（floor 番目＝突破した段の数と同じ添え字）のまちがいが、そのままつまずきの中身になる。
   */
  misses?: TrialMiss[];
  /** サーバに送れたか（端末の記録だけに使う） */
  sent?: boolean;
}

export interface TrialMiss { floor: number; skillId: string }

/** 1回ぶんの履歴から、まちがえた問題だけを取り出す（同じ記号は1つにまとめ、多すぎる分は切る） */
export function missesOf(history: readonly ClimbStep[], max = 12): TrialMiss[] {
  const seen = new Set<string>();
  const out: TrialMiss[] = [];
  for (const h of history) {
    if (h.correct) continue;
    const key = `${h.floor}:${h.skillId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ floor: h.floor, skillId: h.skillId });
  }
  return out.slice(-max);
}

export interface TrialSummary {
  /** いちばん新しい極限の結果。まだ一度もなければ null */
  current: number | null;
  /** 極限で届いたいちばん高い層 */
  best: number;
  /** 刻印のある、いちばん高い層（0なら刻印なし） */
  sealed: number;
  /**
   * いちばん近いセーブ: セーブより上で、届いた回数がいちばん多い段（同じなら高い段）と、その回数。
   * 例）第4段と頂点に1回ずつ届いた → 第1〜4段は2回・第5段〜頂点は1回 → 第4段 2/3
   */
  nextSeal: { floor: number; count: number } | null;
  /** 段ごとの、届いた回数（ソロで最後まで）。[k-1] が「第k段以上に届いた回」 */
  reachCounts: number[];
  /** 頂点に届いたことがあるか（以前は無限の解放条件。いまは無限は最初から開いている） */
  endlessUnlocked: boolean;
  endlessBest: number;
  /** 無限の最高連続正解（自己最高ランクのもと） */
  endlessBestStreak: number;
  runs: number;
}

export function summarize(records: readonly TrialRecord[], floors: number): TrialSummary {
  const climbs = records.filter((r) => r.mode === '極限').sort((a, b) => a.ts - b.ts);
  const countable = climbs.filter((r) => r.soloComplete);
  const reachedAtLeast = (k: number) => countable.filter((r) => r.floor >= k).length;
  let sealed = 0;
  for (let k = floors; k >= 1; k--) {
    if (reachedAtLeast(k) >= SEAL_COUNT) { sealed = k; break; }
  }
  const best = climbs.reduce((m, r) => Math.max(m, r.floor), 0);
  const reachCounts = Array.from({ length: floors }, (_, i) => reachedAtLeast(i + 1));
  // いちばん近いセーブ: セーブより上で回数がいちばん多い段（同じなら高い段）。
  // 「いちばん高く届いた段」を目標にすると、頂点に1回届いただけで「頂点 1/3」になり、
  // 2回届いている下の段が見えなくなる（実際に先生のテストプレイでそう見えた）
  let nextSeal: { floor: number; count: number } | null = null;
  if (sealed < floors) {
    nextSeal = { floor: sealed + 1, count: reachedAtLeast(sealed + 1) };
    for (let k = sealed + 1; k <= floors; k++) {
      const c = reachedAtLeast(k);
      if (c > 0 && c >= nextSeal.count) nextSeal = { floor: k, count: c };
    }
  }
  const endless = records.filter((r) => r.mode === '無限');
  return {
    current: climbs.length ? climbs[climbs.length - 1]!.floor : null,
    best,
    sealed,
    nextSeal,
    reachCounts,
    endlessUnlocked: best >= floors,
    endlessBest: endless.reduce((m, r) => Math.max(m, r.score), 0),
    endlessBestStreak: endless.reduce((m, r) => Math.max(m, r.bestStreak ?? 0), 0),
    runs: climbs.length,
  };
}

/* ------------------------------------------------------------------ */
/* 予想点                                                               */
/* ------------------------------------------------------------------ */

/** 本番テストの設問1つ。floor 層を突破していれば取れる、とみなす */
export interface TestItemReq { points: number; floor: number }

export function predictScore(items: readonly TestItemReq[], cleared: number): number {
  return items.reduce((s, it) => s + (cleared >= it.floor ? it.points : 0), 0);
}

/** いまより上で、点が上がる最初の層と、上がる点数 */
export function nextGain(items: readonly TestItemReq[], cleared: number, floors: number): { floor: number; gain: number } | null {
  const now = predictScore(items, cleared);
  for (let f = cleared + 1; f <= floors; f++) {
    const p = predictScore(items, f);
    if (p > now) return { floor: f, gain: p - now };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 端末への保存とサーバへの送信                                         */
/* ------------------------------------------------------------------ */

/** 子どもごと・体験ごとに 別の場所（ほかの子の記録に まざらないように。sync/owner.ts） */
const keyOf = (appId: string) => pageKey(`lak_trial_v1_${appId}`);
const MAX_KEEP = 300;

export function loadTrials(appId: string): TrialRecord[] {
  try {
    const raw = localStorage.getItem(keyOf(appId));
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((r) => r && typeof r.eventId === 'string' && typeof r.floor === 'number') : [];
  } catch {
    return [];
  }
}

function saveAll(appId: string, rows: TrialRecord[]): void {
  try {
    localStorage.setItem(keyOf(appId), JSON.stringify(rows.sort((a, b) => a.ts - b.ts).slice(-MAX_KEEP)));
  } catch { /* 保存できなくても試練は続けられる */ }
}

/** サーバの記録を足し合わせる（端末のデータが消えたときの復元）。同じ回は1つにまとめる */
export function mergeTrials(local: readonly TrialRecord[], remote: readonly TrialRecord[]): TrialRecord[] {
  const byId = new Map<string, TrialRecord>();
  for (const r of remote) byId.set(r.eventId, { ...r, sent: true });
  for (const r of local) byId.set(r.eventId, { ...byId.get(r.eventId), ...r, sent: r.sent || byId.has(r.eventId) });
  return [...byId.values()].sort((a, b) => a.ts - b.ts);
}

export interface TrialSyncConfig { appId: string; supabaseUrl?: string; supabaseKey?: string }

function headers(key: string) {
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
}

/** まだ送っていない記録をサーバへ送る。失敗しても何も壊さない（次の機会に送る） */
export async function flushTrials(config: TrialSyncConfig): Promise<number> {
  const { appId, supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return 0;
  // 体験中は送らない（実力の階段の記録は端末の中だけ）
  if (isTrial()) return 0;
  const all = loadTrials(appId);
  const unsent = all.filter((r) => !r.sent);
  if (unsent.length === 0) return 0;
  const owner = pageOwner();
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/sync_events`, {
      method: 'POST',
      headers: headers(supabaseKey),
      body: JSON.stringify({
        p_device_key: owner.deviceKey,
        p_app_id: appId,
        p_student_id: owner.studentId,
        p_events: unsent.map((r) => ({
          event_id: r.eventId,
          skill_id: r.mode === '極限' ? 'trial-kyokugen' : 'trial-mugen',
          module_id: 'trial',
          label: r.mode === '極限' ? `実力の階段・極限 ${r.floor}/${r.floors}段` : `実力の階段・無限 ${r.score}（最高連続${r.bestStreak ?? 0}）`,
          correct: r.floor >= r.floors,
          ts: r.ts,
          detail: {
            kind: 'trial', mode: r.mode, floor: r.floor, floors: r.floors,
            score: r.score, soloComplete: r.soloComplete,
            bestStreak: r.bestStreak ?? 0, start: r.start ?? 0,
            misses: r.misses ?? [],
          },
        })),
      }),
    });
    if (!res.ok) return 0;
    const sentIds = new Set(unsent.map((r) => r.eventId));
    saveAll(appId, loadTrials(appId).map((r) => (sentIds.has(r.eventId) ? { ...r, sent: true } : r)));
    return unsent.length;
  } catch {
    return 0;
  }
}

/** 1回分を保存して、送れるなら送る */
export async function saveTrial(config: TrialSyncConfig, rec: Omit<TrialRecord, 'eventId' | 'ts' | 'sent'> & { ts?: number }): Promise<TrialRecord> {
  const row: TrialRecord = {
    ...rec,
    ts: rec.ts ?? Date.now(),
    eventId: `trial-${(globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)}`.slice(0, 64),
    sent: false,
  };
  saveAll(config.appId, [...loadTrials(config.appId), row]);
  await flushTrials(config);
  return row;
}

/**
 * サーバから自分の記録を取り戻して、端末の記録と合わせる。
 * 学級コードを入れていない子（studentId が無い）は端末の記録だけを返す。
 */
export async function syncTrialsFromServer(config: TrialSyncConfig): Promise<TrialRecord[]> {
  const local = loadTrials(config.appId);
  const student = getStudent();
  const { supabaseUrl, supabaseKey } = config;
  if (!student || !supabaseUrl || !supabaseKey) return local;
  // ほかの子に変わったばかり（画面の読みなおし待ち）：前の子の場所に 新しい子の記録を 入れない
  if (pageOwner().studentId !== student.studentId) return local;
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/my_trial_results`, {
      method: 'POST',
      headers: headers(supabaseKey),
      body: JSON.stringify({ p_student_id: student.studentId, p_app_id: config.appId }),
    });
    if (!res.ok) return local;
    const rows = (await res.json()) as {
      mode: TrialMode; floor: number; floors: number; score: number; solo_complete: boolean; ts: number; event_id: string;
      best_streak?: number; start_floor?: number;
    }[];
    const remote: TrialRecord[] = rows.map((r) => ({
      eventId: r.event_id, ts: Number(r.ts), mode: r.mode, floor: r.floor, floors: r.floors,
      score: r.score, soloComplete: r.solo_complete, sent: true,
      bestStreak: Number(r.best_streak ?? 0) || 0, start: Number(r.start_floor ?? 0) || 0,
    }));
    const merged = mergeTrials(local, remote);
    saveAll(config.appId, merged);
    return merged;
  } catch {
    return local;
  }
}

/* ------------------------------------------------------------------ */
/* 本番テストから 層を組む                                              */
/* ------------------------------------------------------------------ */

/** 以前の見出し（第Ⅰ層…）。いまの画面は算用数字の「第3段」を使う（小4でも読める） */
export const NUMERALS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'] as const;

/** 画面に出す名前 */
export const TRIAL_NAME = '実力の階段';
export const TRIAL_SUBTITLE = 'STEP TO 算数MASTER';
/** 刻印（ソロで最後まで・通算3回）の画面での呼び名 */
export const SAVE_NAME = 'セーブ';

/** 突破した段の数 → 子どもの画面の名前。0 は「第1段に挑戦中」、全段なら頂点 */
export function floorName(cleared: number, floors: number): string {
  if (cleared >= floors) return '頂点';
  if (cleared <= 0) return '第1段に挑戦中';
  return `第${cleared}段`;
}

/**
 * 無限で出す段。本番テストに出ない項目（extra）も、同じモジュール（記号の前半）の段に混ぜる。
 * 同じモジュールの段が無い項目は、最後に「そのほかの項目」の段としてまとめる。
 *
 * 極限はテストの範囲のまま（テスト予想を正直に保つ）。頂点に届いた子は、無限で
 * 単元のすべての項目に挑める。
 */
export function withExtraSkills(floors: readonly TrialFloorDef[], extra: readonly string[]): TrialFloorDef[] {
  const out = floors.map((f) => ({ label: f.label, skills: [...f.skills] }));
  const rest: string[] = [];
  const prefix = (s: string) => s.split('-')[0];
  for (const sk of extra) {
    if (out.some((f) => f.skills.includes(sk))) continue;
    const at = out.findIndex((f) => f.skills.some((x) => prefix(x) === prefix(sk)));
    if (at >= 0) out[at]!.skills.push(sk);
    else rest.push(sk);
  }
  if (rest.length) out.push({ label: 'そのほかの項目', skills: rest });
  return out;
}

/** 本番テストの設問の形（各アプリの TEST_STEPS がこの形を持っている） */
export interface TestStepLike {
  skillId: string;
  points: number;
  title: string;
  section?: string;
}

export interface TrialPlan {
  floors: TrialFloorDef[];
  /** 本番テストの各設問が、何層まで突破していれば取れるか */
  reqs: TestItemReq[];
  /** 予想点の満点（点のある設問の合計） */
  max: number;
}

/** 見出しから（…）の補足を落として短くする */
const shortTitle = (t: string) => t.replace(/[（(][^）)]*[）)]\s*$/, '').trim() || t;

/**
 * アプリの本番テストの設問から、実力の階段の段を組む。
 *
 * **層の順は本番テストの設問の順**（表の大問1 → … → 裏）。本番テストは
 * 基本から応用へ並んでいるので、そのまま「やさしい層から」になる。
 * 同じモジュール（記号の前半）が続く項目は1つの層にまとめ（3つまで）、
 * それでも maxFloors を超えるときは、項目の少ない となり同士を まとめる。
 *
 * これは**仮の組み方**。実際の紙のテストに合わせて並べ直すときは、
 * アプリ側で floors と reqs を手で書けばよい（倍の見方がその形）。
 */
export function floorsFromTestSteps(
  steps: readonly TestStepLike[],
  opts: { maxFloors?: number; minFloors?: number } = {},
): TrialPlan {
  const maxFloors = opts.maxFloors ?? 8;
  const scored = steps.filter((s) => s.points > 0);
  const order: string[] = [];
  for (const s of scored) if (!order.includes(s.skillId)) order.push(s.skillId);

  let groups: string[][] = [];
  for (const sk of order) {
    const last = groups[groups.length - 1];
    const prefix = sk.split('-')[0];
    if (last && last.length < 3 && last[0]!.split('-')[0] === prefix) last.push(sk);
    else groups.push([sk]);
  }
  while (groups.length > maxFloors) {
    let at = 0;
    for (let i = 1; i < groups.length - 1; i++) {
      if (groups[i]!.length + groups[i + 1]!.length < groups[at]!.length + groups[at + 1]!.length) at = i;
    }
    groups = [...groups.slice(0, at), [...groups[at]!, ...groups[at + 1]!], ...groups.slice(at + 2)];
  }

  const titleOf = (sk: string) => shortTitle(scored.find((s) => s.skillId === sk)?.title ?? sk);
  const floors: TrialFloorDef[] = groups.map((g) => {
    const titles = [...new Set(g.map(titleOf))];
    return { label: titles.slice(0, 2).join('・') + (titles.length > 2 ? ' ほか' : ''), skills: g };
  });
  const floorOf = new Map<string, number>();
  groups.forEach((g, i) => g.forEach((sk) => floorOf.set(sk, i + 1)));
  const reqs = scored.map((s) => ({ points: s.points, floor: floorOf.get(s.skillId) ?? floors.length }));
  return { floors, reqs, max: reqs.reduce((a, r) => a + r.points, 0) };
}
