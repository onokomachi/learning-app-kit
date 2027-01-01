/**
 * 体験版（2026-11-07 先生と決めた）。
 *
 * SOL の体験の入口（https://class-portal-kids.vercel.app/#trial）から開いたアプリは、URL の最後に #trial が付いてくる。
 * それを受け取ったタブは「体験中」になる：
 *   - 名乗っていない扱い（getStudent() が null）。名乗った端末でも、体験中は学級の記録・セーブにさわらない
 *   - 答えはサーバに送らない（回数だけ trial_hit で数える）
 *   - 使える画面は PRISM の「体験」設定（アプリごと・項目ごと）で決まる（portalConfig.ts の trialAllows）
 *
 * 覚えるのはタブの中だけ（sessionStorage）。タブを閉じる・「体験を おわる」で、ふつうにもどる。
 * #trial は受け取ったら URL から消す（ブックマーク・共有に残さない）。
 *
 * **学級コードで名乗った端末（この origin の localStorage に名乗りがある）では、体験にしない**（2026-12-10 先生と決めた）。
 * 体験の URL を起点に ログインをやり直す子がいて、閉じた単元・ゲームの鍵や記録の送信を回避できてしまうため。
 * 名乗りのある端末で #trial を受け取ったら、体験にせず（ふつうの名乗りのまま）、#trial は URL から消す。
 * 受け取った側が「止めた」ことを画面に出したいとき（SOL の体験の入口）は trialBlockedByStudent() で分かる。
 * 先生の端末・説明会など、名乗っていない端末は今までどおり体験できる。
 */
import { hasStoredStudent } from './storedStudent.js';

const FLAG = 'lak_trial_v1';

let memo: boolean | null = null;
/** このページを開いたとき #trial（か体験のタブの覚え）があったが、名乗りのある端末なので体験にしなかった */
let blockedMemo = false;

interface Env {
  hash: string;
  session: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } | null;
  replaceHash: (next: string) => void;
}

function env(): Env | null {
  const g = globalThis as {
    location?: { hash?: string; pathname?: string; search?: string };
    history?: { replaceState?: (a: unknown, b: string, c: string) => void };
    sessionStorage?: Env['session'];
  };
  const loc = g.location;
  if (!loc || typeof loc.hash !== 'string') return null;
  let session: Env['session'] = null;
  try { session = g.sessionStorage ?? null; } catch { session = null; }
  return {
    hash: loc.hash,
    session,
    replaceHash: (next) => {
      try { g.history?.replaceState?.(null, '', `${loc.pathname ?? ''}${loc.search ?? ''}${next}`); } catch { /* 消せなくても動く */ }
    },
  };
}

/** URL のハッシュに trial が入っているか（#trial ／ #trial=1 ／ #c=..&trial） */
export function hashHasTrial(hash: string): boolean {
  const p = hash.replace(/^#/, '');
  if (!p) return false;
  return p.split('&').some((kv) => kv === 'trial' || kv.startsWith('trial='));
}

/** このタブは体験中か。はじめて呼ばれたときに URL の #trial を受け取る（名乗りのある端末では受け取らない） */
export function isTrial(): boolean {
  if (memo !== null) return memo;
  const e = env();
  if (!e) return (memo = false);
  let flagged = false;
  try { flagged = e.session?.getItem(FLAG) === '1'; } catch { flagged = false; }
  const hashed = hashHasTrial(e.hash);
  if (!flagged && !hashed) return (memo = false);
  const dropHash = () => {
    const rest = e.hash.replace(/^#/, '').split('&').filter((kv) => kv && kv !== 'trial' && !kv.startsWith('trial='));
    e.replaceHash(rest.length ? `#${rest.join('&')}` : '');
  };
  // 学級コードで名乗った端末では体験にしない（体験の URL からログインをやり直して、鍵や記録を回避させない）
  if (hasStoredStudent()) {
    blockedMemo = true;
    try { e.session?.removeItem(FLAG); } catch { /* noop */ }
    if (hashed) dropHash();
    return (memo = false);
  }
  if (!flagged) {
    try { e.session?.setItem(FLAG, '1'); } catch { /* 覚えられなくても、このページの間は体験 */ }
    dropHash();
  }
  return (memo = true);
}

/**
 * 体験中の記録を しまう場所の名前（体験中でなければ そのまま）。
 *
 * 同じ場所に書くと、あとで この端末で名乗ったとき、体験の記録が その子の記録として送られてしまう
 * （名乗りが決まると 端末の記録を ぜんぶ送りなおすため。集計した数は 体験の分だけ取りのぞけない）。
 * だから はじめから 別の場所に しまう（2027-01-01 先生と決めた）。送信する側は ふつうの場所だけを読む。
 */
export function trialScopedKey(name: string): string {
  return isTrial() ? `${name}__taiken` : name;
}

/**
 * 体験の入口（#trial）を開いたが、この端末に名乗りがあるので体験にしなかったか。
 * SOL の体験の入口が「この たんまつでは たいけんは つかえないよ」を出すために使う。
 * 単元アプリは 見なくてよい（ふつうの名乗りのまま動く）。
 */
export function trialBlockedByStudent(): boolean {
  isTrial();
  return blockedMemo;
}

/** 体験を おわる（このタブを ふつうにもどして、読みなおす） */
export function endTrial(): void {
  const e = env();
  try { e?.session?.removeItem(FLAG); } catch { /* noop */ }
  const g = globalThis as { location?: { reload?: () => void } };
  // 読みなおすまでは 体験中のまま（先に ふつうにもどすと、画面を閉じるときの書きこみが ふつうの場所に入る）
  if (typeof g.location?.reload === 'function') {
    try { g.location.reload(); return; } catch { /* 読みなおせないときは 下で もどす */ }
  }
  memo = false;
  blockedMemo = false;
}

/** テスト用：覚えている状態を消す */
export function _resetTrialForTest(): void { memo = null; blockedMemo = false; }
