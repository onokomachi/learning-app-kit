/**
 * 学級ポータル全体の設定を、単元アプリが読む（2026-11-07）。
 *
 * - requireJoin：普通のリンクでは 学級コード＋番号を必須にする（PRISM の管理タブのスイッチ。はじめは切）
 * - trialListed / trialFeatures：体験版で このアプリを出すか、どの項目を使えるか（PRISM の管理タブ）
 *
 * サーバの portal_app_config（apps.url の origin と location.origin で、どのアプリかを見分ける）。
 * 読めたら端末に覚えておく（openCache.ts。60秒は使い回し、日本時間で日付が変わるまで有効）。通信が切れたときは、きょう読めた値を使う。
 * きょうの覚えも無く読めなかったとき（2026-12-10 先生と決めた）：
 *   - 体験中は、体験の項目を すべて閉じる・「体験に出さない」扱いにする（閉じたものを通信障害で開けない）
 *   - 名乗っていない子の「ログイン必須」は今までどおり（読めなければ必須にしない。そもそも通信できないので）
 */
import type { ResolveConfig } from './student.js';
import { isTrial } from './trialMode.js';
import { SOL_URL } from './access.js';
import { cachedRead, cacheGet, rpcRead, type ReadOptions } from './openCache.js';

export interface PortalAppConfig {
  requireJoin: boolean;
  appId: string | null;
  trialListed: boolean;
  /** 閉じた項目だけ false。キーが無い項目は使える */
  trialFeatures: Record<string, boolean>;
}

/** SOL の体験の入口 */
export const SOL_TRIAL_URL = `${SOL_URL}/#trial`;

const cfgKey = (o: string) => `cfg|${o}`;

let current: PortalAppConfig | null = null;
let loadedOnce = false;
/** 読めず、きょうの覚えも無い（体験の項目を閉じる合図） */
let loadFailed = false;
const listeners = new Set<(c: PortalAppConfig | null) => void>();

function normalize(v: unknown): PortalAppConfig | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const feats: Record<string, boolean> = {};
  const raw = (o.trialFeatures ?? o.trial_features) as Record<string, unknown> | undefined;
  if (raw && typeof raw === 'object') for (const [k, b] of Object.entries(raw)) if (typeof b === 'boolean') feats[k] = b;
  return {
    requireJoin: (o.requireJoin ?? o.require_join) === true,
    appId: typeof (o.appId ?? o.app_id) === 'string' ? String(o.appId ?? o.app_id) : null,
    trialListed: (o.trialListed ?? o.trial_listed) !== false,
    trialFeatures: feats,
  };
}

/** いまわかっている設定（まだ読んでいなければ、きょう覚えた値。それも無ければ null） */
export function getPortalConfig(): PortalAppConfig | null {
  if (!current && !loadedOnce) {
    const o = origin();
    const h = o ? cacheGet<unknown>(cfgKey(o)) : null;
    if (h) current = normalize(h.value);
  }
  return current;
}

/** 読めず、きょうの覚えも無いか（体験中は、項目をぜんぶ閉じる） */
export function isPortalConfigUnavailable(): boolean {
  return loadFailed && current === null;
}

export function subscribePortalConfig(cb: (c: PortalAppConfig | null) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

function origin(): string | null {
  const g = globalThis as { location?: { origin?: string } };
  return typeof g.location?.origin === 'string' ? g.location.origin : null;
}

let inflight: Promise<PortalAppConfig | null> | null = null;

/**
 * サーバから読みなおす（60秒以内に読めていれば、通信せずに その値）。
 * 読めなければ null を返す（きょう覚えた値があれば、getPortalConfig() はそれを返す）。
 */
export function loadPortalConfig(config: ResolveConfig, opts?: ReadOptions): Promise<PortalAppConfig | null> {
  const { supabaseUrl, supabaseKey } = config;
  const o = origin();
  if (!supabaseUrl || !supabaseKey || !o) return Promise.resolve(null);
  if (inflight && !opts?.force) return inflight;
  const p: Promise<PortalAppConfig | null> = (async () => {
    try {
      const r = await cachedRead<PortalAppConfig>(cfgKey(o), async () => {
        const x = await rpcRead<unknown>(config, 'portal_app_config', { p_origin: o });
        const c = x.ok ? normalize(x.data) : null;
        return c ? { ok: true, data: c } : { ok: false };
      }, opts);
      loadedOnce = true;
      const c = r.value ? normalize(r.value) : null;
      if (c) { current = c; loadFailed = false; } else if (!current) loadFailed = true;
      for (const cb of [...listeners]) { try { cb(current); } catch { /* noop */ } }
      return r.source === 'network' || r.source === 'fresh' ? c : null;
    } finally {
      inflight = null;
    }
  })();
  inflight = p;
  return p;
}

/**
 * 体験中に、その項目を使えるか。体験中でなければ いつも true。
 * 項目の設定が無いときは使える（はじめの設定は「全部使える」）。
 * 読んでいる途中は使える（すぐ読める）。読めず、きょうの覚えも無いときは、閉じる（2026-12-10）。
 */
export function trialAllows(key: string | null | undefined, cfg: PortalAppConfig | null = getPortalConfig()): boolean {
  if (!key || !isTrial()) return true;
  if (!cfg) return !loadFailed;
  return cfg.trialFeatures[key] !== false;
}

/** 体験を1回数える（タブごとに1回だけ。答えの中身は送らない） */
export async function trialHit(config: ResolveConfig): Promise<void> {
  const { supabaseUrl, supabaseKey } = config;
  const o = origin();
  if (!supabaseUrl || !supabaseKey || !o || !isTrial()) return;
  const mark = 'lak_trial_hit_v1';
  try { if (sessionStorage.getItem(mark) === '1') return; sessionStorage.setItem(mark, '1'); } catch { /* 覚えられなくても1回送る */ }
  try {
    await fetch(`${supabaseUrl}/rest/v1/rpc/trial_hit`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_origin: o }),
    });
  } catch { /* 数えられなくても体験は止めない */ }
}

export interface TrialAppEntry { appId: string; title: string; subject: string | null; grade: number | null; url: string }

/**
 * SOL の体験の入口に並べるアプリ（体験に出す設定のものだけ）。
 * 読めなければ、きょう読めた一覧（無ければ null＝並べない）。
 */
export async function fetchTrialApps(config: ResolveConfig, opts?: ReadOptions): Promise<TrialAppEntry[] | null> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return null;
  type Row = { app_id: string; title: string; subject: string | null; grade: number | null; url: string };
  const r = await cachedRead<Row[]>('trialApps', async () => {
    const x = await rpcRead<unknown>(config, 'trial_apps', {});
    return x.ok && Array.isArray(x.data) ? { ok: true, data: x.data as Row[] } : { ok: false };
  }, opts);
  return r.value ? r.value.map((q) => ({ appId: q.app_id, title: q.title, subject: q.subject, grade: q.grade, url: q.url })) : null;
}

/** 体験の入口から開くリンク（アプリのアドレスの最後に #trial） */
export function buildTrialUrl(appUrl: string): string {
  return `${appUrl.replace(/[#?].*$/, '').replace(/\/$/, '')}/#trial`;
}

/** テスト用 */
export function _setPortalConfigForTest(c: PortalAppConfig | null): void { current = c; loadedOnce = c !== null; loadFailed = false; inflight = null; }
