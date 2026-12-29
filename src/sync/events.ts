/**
 * 学習の出来事（1問ごとの記録）をサーバへ送る。
 *
 * skill_state は「今どこまで到達しているか」のスナップショットで、
 * いつ・どれだけ取り組んだかが残らない。努力の可視化も、伸びのグラフも、
 * 成績処理も、時刻つきの出来事そのものが無いと作れない。
 *
 * 端末側には元から `logs`（直近200件・時刻つき）が溜まっている。
 * つまり新しく記録を取り始める必要はなく、すでにあるものを送るだけでよい。
 * そのためアプリ側のコードは1行も変わらない。
 *
 * 二重送信は event_id でサーバが弾く。だから「送れたところまで」を
 * 端末が覚えておき、失敗したら次の機会に送り直せばよい（下の高水位マーク）。
 */
import type { LogLike } from './types.js';
import { getDeviceKey } from './device.js';
import { getStudent } from './student.js';
import { pairChecker } from './playMode.js';
import type { PushConfig, PushResult } from './push.js';
import { isTrial } from './trialMode.js';
import { syncFetch, type SendOptions } from './batch.js';

/** サーバへ送る1件。skill_id はカタログと同じ文字列にする。 */
export interface EventRow {
  event_id: string;
  skill_id: string;
  module_id?: string;
  label?: string;
  correct: boolean;
  /** その問題で何回まちがえたか。0なら一発正解 */
  mistakes?: number;
  /** 正解までたどりつかずに離れたか。true の行が「できなかった問題」 */
  abandoned?: boolean;
  ts: number;
  /** 本番テストのときだけ。点数と大問ごとの正誤 */
  detail?: unknown;
  /** その問題の最初のまちがいの型（cleanMissType で整えたもの）。まちがいの無い行には付けない */
  miss_type?: string;
  /** その問題の最初のまちがいの答え（cleanMissAnswer で整えたもの） */
  miss_answer?: string;
  /**
   * 1台を2人で使っていた時間の記録か（playMode.ts）。true のときだけ付ける。
   * サーバは学力の集計（正答率）からこれを外し、取り組んだ量には数える。
   */
  pair?: true;
}

/**
 * まちがいの型を送れる形にする。アプリが決める短い名前なので、制御文字を除いて40文字まで。
 * 空なら undefined（送らない）。サーバも同じ長さで切る。
 */
export function cleanMissType(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
  return s || undefined;
}

/**
 * まちがいの答えを送れる形にする。**数と記号（と「あまり」）だけ**を残し、20文字まで。
 * 子どもが打った文字をそのまま送ると、氏名などが入るおそれがあるため。全角は半角にそろえる。
 * 空なら undefined（送らない）。サーバも同じ規則で整える（sync_events）。
 */
export function cleanMissAnswer(v: unknown): string | undefined {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const s = String(v).normalize('NFKC').replace(/[−–—]/g, '-');
  const kept = (s.match(/あまり|[0-9.,/+\-×÷=()<> ]/g) ?? []).join('').trim().slice(0, 20).trim();
  return kept || undefined;
}

/** サーバ側の受け入れ上限と合わせる */
const MAX_EVENTS = 500;

const markKey = (appId: string) => `lak_sent_ts_${appId}`;

/**
 * どこまで送れたか（端末の時刻・ミリ秒）。
 * これ以降の出来事だけを送る。読めなければ0＝全部送る、で安全側に倒す。
 */
export function getSentMark(appId: string): number {
  try {
    const v = Number(localStorage.getItem(markKey(appId)));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function setSentMark(appId: string, ts: number): void {
  try {
    localStorage.setItem(markKey(appId), String(ts));
  } catch {
    /* 覚えられなくても動く。次回は同じ分を送り直すだけで、重複はサーバが弾く */
  }
}

/**
 * マークを消す＝次回に全部送り直す。
 * 名乗りが後から決まったときに使う。すでに送った出来事にも
 * 「誰のものか」を付け直すには、もう一度通す必要があるため。
 */
export function clearSentMark(appId: string): void {
  try {
    localStorage.removeItem(markKey(appId));
  } catch {
    /* noop */
  }
}

/**
 * 端末のログを、まだ送っていない分だけ送信用に変換する。
 * 古い順に並べて返すので、途中で打ち切られても「古い方から確実に埋まる」。
 */
export function toEventRows(logs: readonly LogLike[] | undefined, sinceTs: number): EventRow[] {
  if (!logs || logs.length === 0) return [];
  const isPair = pairChecker();
  const rows: EventRow[] = [];
  for (const l of logs) {
    if (!l || typeof l.ts !== 'number' || l.ts <= sinceTs) continue;
    if (!l.skillId) continue;
    rows.push({
      // idを持たない古いアプリでも、時刻とスキルの組でほぼ一意になる
      event_id: String(l.id ?? `${l.ts}-${l.skillId}`).slice(0, 64),
      skill_id: l.skillId,
      module_id: l.moduleId,
      label: l.label,
      correct: !!l.correct,
      mistakes: Math.max(0, Number(l.mistakes ?? 0)) || 0,
      abandoned: !!l.abandoned,
      ts: l.ts,
      ...(l.detail ? { detail: l.detail } : {}),
      // まちがいの型と答え（アプリが渡したときだけ。古いアプリの記録には無い）
      ...(cleanMissType(l.missType) ? { miss_type: cleanMissType(l.missType) } : {}),
      ...(cleanMissAnswer(l.missAnswer) ? { miss_answer: cleanMissAnswer(l.missAnswer) } : {}),
      // 本番テスト（detail 付き）は実力を測る場面なので、ペアの時間でも印を付けない
      // （テストに入るときに forceSolo でソロへ切り替える前提）
      ...(!l.detail && isPair(l.ts) ? { pair: true as const } : {}),
    });
  }
  rows.sort((a, b) => a.ts - b.ts);
  return rows.slice(0, MAX_EVENTS);
}

/**
 * 出来事を送る。設定が無ければ何もしない（設定し忘れても壊れない）。
 * 送信の失敗で学習を止めないので、例外は投げない。
 */
export async function pushEvents(config: PushConfig, rows: EventRow[], opts: SendOptions = {}): Promise<PushResult> {
  const { appId, supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: true, pushed: 0 };
  if (rows.length === 0) return { ok: true, pushed: 0 };
  // 体験中は答えを送らない（回数だけ trialHit で数える）
  if (isTrial()) return { ok: true, pushed: 0 };

  try {
    const res = await syncFetch(`${supabaseUrl}/rest/v1/rpc/sync_events`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_device_key: getDeviceKey(),
        p_app_id: appId,
        p_student_id: getStudent()?.studentId ?? null,
        p_events: rows,
      }),
    }, opts);
    if (!res.ok) return { ok: false, pushed: 0, error: `HTTP ${res.status}` };
    return { ok: true, pushed: Number(await res.text()) };
  } catch (e) {
    return { ok: false, pushed: 0, error: (e as Error).message };
  }
}

/**
 * 「まだ送っていない分を送り、送れたところまでを覚える」までを1つにしたもの。
 * マークは**成功したときだけ**進める。失敗したら次の機会に同じ分をもう一度送る。
 */
export async function flushEvents(config: PushConfig, logs: readonly LogLike[] | undefined, opts: SendOptions = {}): Promise<PushResult> {
  const rows = toEventRows(logs, getSentMark(config.appId));
  if (rows.length === 0) return { ok: true, pushed: 0 };
  // 体験中の記録は「送ったこと」にして進める。あとでこの端末で名乗っても、体験の分はだれかの記録にならない
  if (isTrial()) { setSentMark(config.appId, rows[rows.length - 1]!.ts); return { ok: true, pushed: 0 }; }
  const studentId = getStudent()?.studentId ?? null;
  const r = await pushEvents(config, rows, opts);
  // 送っている間に 名乗りが変わったら 進めない（「ぜんぶ送りなおす」が 抜け落ちる）。先に終わった 新しい送信の印も 戻さない
  if (r.ok && (getStudent()?.studentId ?? null) === studentId) {
    setSentMark(config.appId, Math.max(getSentMark(config.appId), rows[rows.length - 1]!.ts));
  }
  return r;
}
