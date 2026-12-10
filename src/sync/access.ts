/**
 * 学級ごとの単元の開け閉め（2026-10-26 先生と決めた）。
 *
 * 先生が PRISM の SOL タブで、学級ごとに「どの単元アプリを開くか」を決める（サーバの class_app_access）。
 * - SOL（子ども用ハブ）は fetchClosedApps で閉じた単元を読み、🔒 で出す。
 * - 単元アプリは JoinGate の中の AppAccessGate が checkAppOpen で確かめ、閉じていれば画面を止める
 *   （子どもは SOL を通らず、ブックマークなどで直接開くため）。
 * 止めるのは学級コードで名乗った子だけ。名乗っていない子・ほかの学級の子は今までどおり使える。
 *
 * **読めないとき（通信障害・サーバが重い）は、きょう読めた結果を使い、無ければ閉じる**（2026-12-10 先生と決めた。openCache.ts）。
 * 以前は「読めないときは開く」だったので、通信が不安定になると 閉じた単元が開いてしまった。
 * 読めた結果は60秒使い回す（同じ画面で何度呼んでも通信は1回）。読めなかったら 間をのばしてやり直す。
 */
import type { ResolveConfig } from './student.js';
import { cachedRead, cacheGet, rpcRead, type ReadOptions, type ReadSource } from './openCache.js';

/** 子ども用ハブ（SOL）。閉じた単元アプリの「SOL に もどる」に使う */
export const SOL_URL = 'https://class-portal-kids.vercel.app';

/** 読めなくて 開け閉めが分からないときに、子どもに出す文 */
export const UNAVAILABLE_MESSAGE = 'つうしんが うまく いかないよ。すこし まってね';

/** open＝開いている／closed＝先生が閉じている／unknown＝読めなくて、きょうの覚えも無い（呼ぶ側は閉じる） */
export type AppAccess = 'open' | 'closed' | 'unknown';

export interface AppAccessDetail {
  access: AppAccess;
  source: ReadSource;
  /** 読めなかったとき、次に読んでよいまで（ミリ秒。自動でやり直すタイマーに使う） */
  retryInMs: number;
}

const closedKey = (studentId: string) => `closed|${studentId}`;
const appKey = (studentId: string, origin: string) => `app|${studentId}|${origin}`;

function toSet(v: unknown): Set<string> | null {
  return Array.isArray(v) ? new Set(v.filter((x): x is string => typeof x === 'string')) : null;
}

/** 覚えているだけを見る（通信しない）。きょうの覚えが無ければ null */
export function peekClosedApps(studentId: string): Set<string> | null {
  const h = cacheGet<string[]>(closedKey(studentId));
  return h ? toSet(h.value) : null;
}

/**
 * 自分の学級で閉じている単元の app_id と、どこから分かったか。
 * closed が null＝読めなくて覚えも無い（**分からない。呼ぶ側は閉じる側に倒す**）。
 */
export async function fetchClosedAppsDetail(config: ResolveConfig, studentId: string, opts?: ReadOptions): Promise<{ closed: Set<string> | null; source: ReadSource; retryInMs: number }> {
  const r = await cachedRead<string[]>(closedKey(studentId), async () => {
    const x = await rpcRead<unknown>(config, 'my_closed_apps', { p_student_id: studentId });
    return x.ok && Array.isArray(x.data) ? { ok: true, data: x.data as string[] } : { ok: false };
  }, opts);
  return { closed: r.value ? toSet(r.value) : null, source: r.source, retryInMs: r.retryInMs };
}

/** 自分の学級で閉じている単元の app_id。読めなくて きょうの覚えも無ければ null（＝分からない。閉じる側に倒す） */
export async function fetchClosedApps(config: ResolveConfig, studentId: string): Promise<Set<string> | null> {
  return (await fetchClosedAppsDetail(config, studentId)).closed;
}

/** 覚えているだけを見る（通信しない） */
export function peekAppAccess(studentId: string, origin: string): AppAccess {
  const h = cacheGet<boolean>(appKey(studentId, origin));
  return h ? (h.value === false ? 'closed' : 'open') : 'unknown';
}

/** このアプリ（origin）が、その子の学級で開いているか。読めなくて覚えも無ければ unknown */
export async function checkAppAccess(config: ResolveConfig, studentId: string, origin: string, opts?: ReadOptions): Promise<AppAccessDetail> {
  // 接続先の無いアプリ（ポータルにつないでいない）は、そもそも鍵の対象ではない
  if (!config.supabaseUrl || !config.supabaseKey) return { access: 'open', source: 'none', retryInMs: 0 };
  const r = await cachedRead<boolean>(appKey(studentId, origin), async () => {
    const x = await rpcRead<unknown>(config, 'app_open_for', { p_student_id: studentId, p_origin: origin });
    return x.ok && typeof x.data === 'boolean' ? { ok: true, data: x.data } : { ok: false };
  }, opts);
  const access: AppAccess = r.value === null ? 'unknown' : r.value ? 'open' : 'closed';
  return { access, source: r.source, retryInMs: r.retryInMs };
}

/**
 * このアプリ（location.origin）が、その子の学級で開いているか。
 * 先生が閉じていれば false。**読めなくて きょうの覚えも無いときも false**（閉じる側に倒す。2026-12-10）。
 * 接続先の無いアプリは true。
 */
export async function checkAppOpen(config: ResolveConfig, studentId: string, origin: string): Promise<boolean> {
  return (await checkAppAccess(config, studentId, origin)).access === 'open';
}
