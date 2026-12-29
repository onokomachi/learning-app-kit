/**
 * KOKUGO-CRAFT（国語のゲーム。app_id 'kokugo-craft'。2026-12-29〜）の 子ども用の通信と、単元の名前の一覧。
 *
 * - 記録は learning_event・skill_state には 送らない（SANMON の集計を起こさない）。その端末の その日の 項目ごとの合計を
 *   kokugo_sync で 置きかえる（足し算しない。同じ値・へる値は サーバが 書かない）。
 * - セーブは kokugo_save_put／get。別の端末が新しければ conflict（書かない）。
 * - 体験中（isTrial）は どれも 通信しない。名乗っていない子は 呼ばない（studentId が無いので）。
 * - いつ送るか（間をあける・閉じるとき・やり直し）は アプリが決める。ここは 1回 送るだけ。
 * - 開け閉め（モード kc_world・kc_book）は 'learning-app-kit/sanmon' の fetchSanmonModes・modeLockMessage。
 * - 項目の 名前の一覧（itemNames.ts）は 先生の画面だけが 使う。使わない アプリの 本番の ビルドには 入らない。
 */
import type { ResolveConfig } from '../sync/student.js';
import { isTrial } from '../sync/trialMode.js';

export { KOKUGO_ITEM_NAMES, kokugoItemName } from './itemNames.js';

export const KOKUGO_APP_ID = 'kokugo-craft';
export const KOKUGO_URL = 'https://kokugo-craft.vercel.app';

export interface KokugoUnit {
  id: string;
  grade: 4 | 5 | 6;
  role: 'read' | 'write' | 'language';
  name: string;
}

/** 単元の一覧。**アプリの src/core/units.ts と同じ id・名前・学年・順**（単元を足すときは両方） */
export const KOKUGO_UNITS: readonly KokugoUnit[] = [
  { id: 'kanji-read', grade: 4, role: 'read', name: '漢字の読み' },
  { id: 'kanji-write', grade: 4, role: 'write', name: '漢字の書き' },
  { id: 'tsunagi', grade: 4, role: 'language', name: 'つなぎ言葉' },
  { id: 'tagigo', grade: 4, role: 'language', name: 'いろいろな意味をもつ言葉' },
  { id: 'romaji', grade: 4, role: 'language', name: 'ローマ字' },
  { id: 'kanyoku', grade: 4, role: 'language', name: '慣用句' },
  { id: 'jukugo', grade: 4, role: 'language', name: '熟語の意味' },
  { id: 'jiten', grade: 4, role: 'read', name: '漢字辞典' },
  { id: 'todofuken', grade: 4, role: 'read', name: '都道府県の漢字' },
  { id: 'bunrui', grade: 4, role: 'language', name: '言葉の分類' },
  { id: 'tadashii', grade: 4, role: 'write', name: '漢字を正しく使う' },
  { id: 'tsunagari', grade: 4, role: 'language', name: '文のつながり' },
  { id: 'kanji-read-5', grade: 5, role: 'read', name: '漢字の読み' },
  { id: 'kanji-write-5', grade: 5, role: 'write', name: '漢字の書き' },
  { id: 'onaji', grade: 5, role: 'write', name: '同じ読み方の漢字' },
  { id: 'naritachi', grade: 5, role: 'read', name: '漢字の成り立ち' },
  { id: 'yomikata', grade: 5, role: 'read', name: '熟語の読み方' },
  { id: 'keigo', grade: 5, role: 'language', name: '敬語' },
  { id: 'gosyu', grade: 5, role: 'language', name: '和語・漢語・外来語' },
  { id: 'fukugo', grade: 5, role: 'language', name: '複合語' },
  { id: 'hogen', grade: 5, role: 'language', name: '方言と共通語' },
  { id: 'kanji-read-6', grade: 6, role: 'read', name: '漢字の読み' },
  { id: 'kanji-write-6', grade: 6, role: 'write', name: '漢字の書き' },
  { id: 'katachi', grade: 6, role: 'read', name: '漢字の形と音・意味' },
  { id: 'kanazukai', grade: 6, role: 'write', name: '仮名づかいと送り仮名' },
  { id: 'kumitate', grade: 6, role: 'language', name: '文の組み立て' },
  { id: 'suiko', grade: 6, role: 'language', name: '文章の推こう' },
  { id: 'seiritsu', grade: 6, role: 'language', name: '熟語の成り立ち' },
  { id: 'hanashi', grade: 6, role: 'language', name: '話し言葉と書き言葉' },
];

/** 単元の名前。一覧に無い id は そのまま返す */
export function kokugoUnitName(id: string): string {
  return KOKUGO_UNITS.find((u) => u.id === id)?.name ?? id;
}

/** その端末の その日の 項目1つ分の合計。d は日本時間の 'YYYY-MM-DD'（14日前まで）・u は単元・s は項目 */
export interface KokugoDayRow {
  d: string;
  u: string;
  s: string;
  n: number;
  ok: number;
}

/** 先生の画面に出す まとめ（8KB まで） */
export interface KokugoSummary {
  v: 1;
  grade: number;
  /** ★（身についた項目） */
  star: number;
  /** 金の★（定着） */
  gold: number;
  mastered: number;
  learned: number;
  goals: number;
  days: number;
  /** 学年ごとの竜 */
  boss: Partial<Record<'4' | '5' | '6', unknown>>;
  /** 落としている項目 [単元, 項目]（最大20） */
  weak: [string, string][];
  playMin: number;
}

/** 送れなかった。status が無いのは 通信の失敗・体験中・接続先なし */
export interface KokugoFail {
  ok: false;
  message: string;
  status?: number;
}

const DAYS_PER_CALL = 300;
/** ブラウザの keepalive は 本文の合計が 64KB まで。越えるときは付けない（付けると送信そのものが失敗する） */
const KEEPALIVE_MAX_BYTES = 60_000;
const TIMEOUT_MS = 15_000;

export interface KokugoSendOptions {
  /** 画面を閉じるときに送る（本文が 60KB 以下のときだけ効く） */
  keepalive?: boolean;
}

async function call<T>(config: ResolveConfig, fn: string, args: unknown, opts: KokugoSendOptions = {}): Promise<{ ok: true; data: T } | KokugoFail> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: false, message: 'がっきゅうポータルに つながっていません' };
  if (isTrial()) return { ok: false, message: 'たいけんばんでは きろくは のこりません' };
  const body = JSON.stringify(args);
  const keepalive = !!opts.keepalive && new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
      body,
      ...(keepalive ? { keepalive: true } : {}),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (!res.ok) return { ok: false, message: `つうしんが うまく いきませんでした (${res.status})`, status: res.status };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, message: 'ネットに つながっていないようです' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 日ごとの合計と まとめを送る。days が 300行を超えるときは分けて送る（summary は最初の回）。
 * 途中で失敗したら そこで止めて返す（送り直しても 二重には数えない）。
 */
export async function kokugoSync(
  config: ResolveConfig,
  studentId: string,
  input: { device: string; days?: readonly KokugoDayRow[]; summary?: KokugoSummary | null },
  opts?: KokugoSendOptions,
): Promise<{ ok: true } | KokugoFail> {
  const days = input.days ?? [];
  const summary = input.summary ?? null;
  if (days.length === 0 && !summary) return { ok: true };
  for (let i = 0; i === 0 || i < days.length; i += DAYS_PER_CALL) {
    const part = days.slice(i, i + DAYS_PER_CALL);
    const r = await call<unknown>(config, 'kokugo_sync', {
      p_student_id: studentId,
      p_device: input.device,
      p_days: part.length ? part : null,
      p_summary: i === 0 ? summary : null,
    }, opts);
    if (!r.ok) return r;
  }
  return { ok: true };
}

interface RawSave { ok?: boolean; conflict?: boolean; old_ver?: boolean; saved_at?: number; ver?: number; data?: unknown }

export type KokugoSavePutResult =
  /** 置けた。savedAt を 次の baseSavedAt にする（サーバが直すことがある） */
  | { ok: true; savedAt: number; ver: number }
  /** 別の端末のほうが新しい（書いていない） */
  | { ok: false; conflict: true; oldVer?: false; savedAt: number; ver: number }
  /** アプリが古い（ver がサーバより小さい。書いていない） */
  | { ok: false; conflict: false; oldVer: true; savedAt: number; ver: number }
  | (KokugoFail & { conflict: false; oldVer?: false });

/**
 * セーブを置く。data は 160KB まで。baseSavedAt は この端末が最後に見たサーバの savedAt（無ければ 0）。
 * 返事がとどかず書けていた場合は、次が conflict になり savedAt が「返事の無かった回の savedAt」と同じになる（自分の書きこみ）。
 */
export async function kokugoSavePut(
  config: ResolveConfig,
  studentId: string,
  input: { data: Record<string, unknown>; savedAt: number; baseSavedAt: number; ver: number },
  opts?: KokugoSendOptions,
): Promise<KokugoSavePutResult> {
  const r = await call<RawSave>(config, 'kokugo_save_put', {
    p_student_id: studentId, p_data: input.data, p_saved_at: input.savedAt, p_base_saved_at: input.baseSavedAt, p_ver: input.ver,
  }, opts);
  if (!r.ok) return { ...r, conflict: false };
  const savedAt = Number(r.data?.saved_at ?? 0);
  const ver = Number(r.data?.ver ?? 0);
  if (r.data?.ok === true) return { ok: true, savedAt, ver };
  if (r.data?.conflict === true) return { ok: false, conflict: true, savedAt, ver };
  if (r.data?.old_ver === true) return { ok: false, conflict: false, oldVer: true, savedAt, ver };
  return { ok: false, conflict: false, message: 'セーブを おくれませんでした' };
}

/** セーブを読む。savedAt 0 はサーバに無い。knownSavedAt と同じなら data は返らない */
export async function kokugoSaveGet<T = Record<string, unknown>>(
  config: ResolveConfig,
  studentId: string,
  knownSavedAt = 0,
): Promise<{ ok: true; savedAt: number; ver: number; data?: T } | KokugoFail> {
  const r = await call<RawSave>(config, 'kokugo_save_get', { p_student_id: studentId, p_known_saved_at: knownSavedAt });
  if (!r.ok) return r;
  if (!r.data || typeof r.data.saved_at !== 'number') return { ok: false, message: 'セーブを よみこめませんでした' };
  return {
    ok: true, savedAt: r.data.saved_at, ver: Number(r.data.ver ?? 0),
    ...(r.data.data !== undefined ? { data: r.data.data as T } : {}),
  };
}
