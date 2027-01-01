/**
 * zustand を使っていないアプリ向けの、明示的な送信口。
 *
 * createSyncedStorage は zustand の persist に差し込む前提なので、
 * 素の useState と localStorage で書かれたアプリ（国語の読解アプリなど）では使えない。
 * そういうアプリは、自分の状態を rows に変換してこの関数を呼ぶ。
 *
 * 送信に失敗しても投げない。学習を止めないことを、届くことより優先する。
 */
import type { SyncConfig } from './types.js';
import { pageOwner, markPageHoldsData } from './owner.js';
import { getStudent, subscribeStudent } from './student.js';
import { isTrial } from './trialMode.js';
import { effectivePerfectStreak } from '../review/scheduler.js';
import { unsentRows, clearSkillSentMark } from './skillSent.js';
import { createBatcher, syncFetch, SOON_MS, type SendOptions } from './batch.js';

/** 送信する1スキルぶん。skill_id はカタログと同じ文字列にする。 */
export interface PushRow {
  skill_id: string;
  attempts: number;
  corrects: number;
  perfect_streak?: number;
  box?: number | null;
  next_due_ts?: number | null;
  last_ts?: number | null;
}

export interface PushResult {
  ok: boolean;
  /** サーバが実際に受理した件数。巻き戻し防止で弾かれた行は含まれない */
  pushed: number;
  error?: string;
}

export type PushConfig = Pick<SyncConfig, 'appId' | 'supabaseUrl' | 'supabaseKey'>;

/**
 * 学習記録を学級ポータルへ送る。
 * supabaseUrl / supabaseKey が無ければ何もしない（設定し忘れても壊れない）。
 */
export async function pushSkillState(config: PushConfig, rows: PushRow[], opts: SendOptions = {}): Promise<PushResult> {
  const { appId, supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: true, pushed: 0 };
  if (rows.length === 0) return { ok: true, pushed: 0 };

  // 壊れた行はここで落とす。1件の不正で全体を失敗させない
  const valid = rows.filter(
    (r) => r.skill_id && r.attempts >= 0 && r.corrects >= 0 && r.corrects <= r.attempts,
  );
  if (valid.length === 0) return { ok: true, pushed: 0 };
  if (isTrial()) return { ok: true, pushed: 0 };

  // 前に送れた中身と同じ行は送らない（skillSent.ts）。送れたときだけ覚える
  const { studentId, deviceKey } = pageOwner();
  const unsent = unsentRows(appId, studentId, valid);
  if (unsent.rows.length === 0) return { ok: true, pushed: 0 };

  try {
    const res = await syncFetch(`${supabaseUrl}/rest/v1/rpc/sync_skill_state`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_device_key: deviceKey,
        p_app_id: appId,
        // 学級コードを入れていなければ null。サーバ側は端末単位で記録する
        p_student_id: studentId,
        p_rows: unsent.rows.map((r) => ({
          skill_id: r.skill_id,
          attempts: r.attempts,
          corrects: r.corrects,
          // れんぞくノーミスは、正解した数を超えない（つじつまの合わない値は送らない）
          perfect_streak: effectivePerfectStreak({ attempts: r.attempts, corrects: r.corrects, perfectStreak: r.perfect_streak }),
          box: r.box ?? null,
          next_due_ts: r.next_due_ts ?? null,
          last_ts: r.last_ts ?? null,
        })),
      }),
    }, opts);
    if (!res.ok) return { ok: false, pushed: 0, error: `HTTP ${res.status}` };
    unsent.commit();
    return { ok: true, pushed: Number(await res.text()) };
  } catch (e) {
    return { ok: false, pushed: 0, error: (e as Error).message };
  }
}

/**
 * 送信をまとめる。画面の操作ごとに呼んでよい形にするためのもの。
 * wait を省くと、最初の呼び出しから約30秒で1回送る（batch.ts）。
 * wait を渡すと、最後の呼び出しから wait ミリ秒たってから1回だけ送る。
 */
export function createPusher(config: PushConfig, wait?: number) {
  let latest: PushRow[] = [];
  let lastOnDone: ((r: PushResult) => void) | undefined;
  const batcher = createBatcher((opts) => pushSkillState(config, latest, opts).then((r) => lastOnDone?.(r)));

  const schedule = (waitMs?: number) => {
    if (wait !== undefined) batcher.restart(wait);
    else batcher.request(waitMs);
  };

  /**
   * 名乗りが決まったら送り直す（createSyncedStorage と同じ理由）。
   * ハブから来た子の名乗りはネット越しに解決するので、起動直後の送信には間に合わない。
   */
  subscribeStudent((s) => {
    // ほかの子に変わった：ここにあるのは 前の子の記録なので 送りなおさない（予定の分は 前の子の名前で送られる。画面は読みなおす）
    if (pageOwner().studentId !== (s?.studentId ?? null)) return;
    // 名乗りが変わったら、前に送れた覚えは使わない（新しい名乗りには まだ届いていない）。ぜんぶ送りなおす
    clearSkillSentMark(config.appId);
    if (s && latest.length > 0) schedule(SOON_MS);
  });

  return (rows: PushRow[], onDone?: (r: PushResult) => void) => {
    markPageHoldsData();
    latest = rows;
    lastOnDone = onDone;
    schedule();
  };
}
