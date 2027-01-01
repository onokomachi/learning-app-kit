/**
 * 児童の識別（学級コード＋出席番号）。
 *
 * サーバに氏名は無い。児童は「この学級の12番」としか名乗らず、
 * 番号と氏名の対応表は先生の手元に残る。だからこの仕組みが丸ごと漏れても
 * 誰のことかは分からない。
 *
 * Googleログインを採らなかったのは、自治体アカウントのOAuth設定が
 * 学校の管理下にあり、担任の権限では作れない可能性があるため。
 * なりすまし（他人の番号を入れる）は防げないので、評価の根拠に使うときは
 * 先生が名簿と突き合わせること。
 */
import { pageOwner, ownerChanged, slotOf, slotDeviceKey } from './owner.js';
import { isTrial } from './trialMode.js';
import { STUDENT_KEY as KEY } from './storedStudent.js';

/**
 * 「名乗るか、名乗らずに使うか」をもう決めたか。
 *
 * これが無いと、コードを入れずに使うと決めた子に、開くたびに同じ画面が出る。
 * 学級コードを持っていない子（他の学級・家庭で使っている子）にとっては、
 * 毎回断らされる画面になる。
 */
const CHOICE_KEY = 'lak_join_choice_v1';

export type JoinChoice = 'named' | 'anonymous' | null;

/** まだ決めていなければ null。 */
export function getJoinChoice(): JoinChoice {
  try {
    const v = localStorage.getItem(CHOICE_KEY);
    return v === 'named' || v === 'anonymous' ? v : null;
  } catch {
    return null;
  }
}

function setJoinChoice(v: Exclude<JoinChoice, null>): void {
  try { localStorage.setItem(CHOICE_KEY, v); } catch { /* 覚えられなくても動く */ }
}

/**
 * コードを入れずに使う、と決める。
 * 記録は端末の中だけに残り、サーバへは匿名のまま届く（誰のものにもならない）。
 * あとから設定で名乗れば、それまでの分もその子のものになる。
 */
export function chooseAnonymous(): void {
  setJoinChoice('anonymous');
  notifyStudent(getStudent());
}

export interface StudentIdentity {
  /** サーバが発行したID。氏名は含まれない */
  studentId: string;
  /** 入力した学級コード。次に聞かないで済ませるために覚えておく */
  joinCode: string;
  /** 出席番号。画面に「12番さん」と出すためだけに使う */
  number: number;
}

type StudentListener = (s: StudentIdentity | null) => void;
const listeners = new Set<StudentListener>();

/**
 * 名乗りが決まった（または消えた）ときに呼ばれる。
 *
 * これが要るのは、ハブから来た子の「今まで端末に溜まっていた記録」を
 * 取りこぼさないため。起動直後の送信はすぐ走るのに対し、名乗りの解決は
 * ネット越しなので必ずそれより遅く終わる。購読していないと、その1回の送信は
 * student_id が null のまま届き、その子が次に1問解くまで誰のものか付かない。
 */
export function subscribeStudent(cb: StudentListener): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

function notifyStudent(s: StudentIdentity | null): void {
  // ほかの子に変わったら 画面を読みなおす（owner.ts）。購読側は いままでどおり すぐ呼ぶ
  ownerChanged();
  // 購読側が投げても他の購読者と学習そのものを巻き添えにしない
  for (const cb of [...listeners]) {
    try { cb(s); } catch { /* noop */ }
  }
}

/** 覚えている児童情報。まだ入力していなければ null。 */
export function getStudent(): StudentIdentity | null {
  // 体験中（SOL の体験の入口から開いたタブ）は、名乗っていない扱い。学級の記録・セーブにさわらない
  if (isTrial()) return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<StudentIdentity>;
    if (typeof v.studentId !== 'string' || typeof v.number !== 'number') return null;
    return { studentId: v.studentId, joinCode: String(v.joinCode ?? ''), number: v.number };
  } catch {
    return null;
  }
}

export function clearStudent(): void {
  pageOwner();   // 消す前に「このページは だれのものか」を決めておく
  try { localStorage.removeItem(KEY); } catch { /* 消せなくても動く */ }
  try { localStorage.removeItem(CHOICE_KEY); } catch { /* 同上 */ }
  notifyStudent(null);
}

export interface ResolveConfig {
  supabaseUrl?: string;
  supabaseKey?: string;
}

export type ResolveResult =
  | { ok: true; student: StudentIdentity }
  | { ok: false; message: string };

/**
 * 学級コードと出席番号から児童IDを受け取り、端末に覚えさせる。
 *
 * サーバは名簿に無い番号を拒否する（打ちまちがいで幽霊児童を作らないため）。
 * エラーはそのまま子どもに見せられる日本語で返す。
 */
export async function resolveStudent(
  config: ResolveConfig,
  joinCode: string,
  number: number,
): Promise<ResolveResult> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: false, message: '接続先が設定されていません' };
  const code = joinCode.trim();
  if (!code) return { ok: false, message: 'がっきゅうコードを入れてください' };
  if (!Number.isInteger(number) || number < 1) return { ok: false, message: 'しゅっせき番号を入れてください' };

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/resolve_student`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_join_code: code, p_number: number }),
    });
    if (!res.ok) {
      let message = 'うまくいきませんでした。もう一度ためしてください';
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) message = body.message;
      } catch { /* 本文が読めなくても既定の文言で返す */ }
      return { ok: false, message };
    }
    const studentId = String(await res.json());
    const student: StudentIdentity = { studentId, joinCode: code, number };
    pageOwner();   // 変える前に「このページは だれのものか」を決めておく
    try { localStorage.setItem(KEY, JSON.stringify(student)); } catch { /* 覚えられなくても今回は使える */ }
    setJoinChoice('named');
    notifyStudent(student);
    return { ok: true, student };
  } catch {
    return { ok: false, message: 'ネットにつながっていないようです' };
  }
}


/* ---------- 名乗りを変える前の、先生のパスワード ---------- */

/**
 * 名乗った子が「けす」「入れなおす」をするときに、先生のパスワードを確かめる（2026-10 先生と決めた）。
 *
 * すぐに変えられると、ほかの子になりすます・ぬけて戻る、のいたずらになる。子どもからの申告で
 * 先生がパスワードを入れて変える。パスワードはサーバにハッシュだけがあり、答え合わせもサーバでする
 * （プログラムの中に書くと、ブラウザで中を見られる）。学級ごとに PRISM で変えられる。10分に10回まちがえると待たされる。
 */
export async function verifyUnlock(
  config: ResolveConfig,
  joinCode: string,
  code: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: false, message: '接続先が設定されていません' };
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/verify_unlock`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_join_code: joinCode, p_code: code }),
    });
    if (!res.ok) return { ok: false, message: 'うまくいきませんでした。もう一度ためしてください' };
    const body = (await res.json()) as { ok?: boolean; message?: string };
    return body?.ok ? { ok: true } : { ok: false, message: body?.message ?? 'パスワードが ちがうよ' };
  } catch {
    return { ok: false, message: 'ネットにつながっていないようです' };
  }
}

/**
 * デモモード（学級コード 0000・番号 0。SANMON のアプリ紹介用）に入る前の、先生のパスワード（サーバの verify_demo）。
 * どれかの学級で先生が決めたパスワードと合えば通る。子どもだけでは入れないようにするため。
 */
export async function verifyDemoCode(
  config: ResolveConfig,
  code: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabaseUrl, supabaseKey } = config;
  if (!supabaseUrl || !supabaseKey) return { ok: false, message: '接続先が設定されていません' };
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/verify_demo`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: code }),
    });
    if (!res.ok) return { ok: false, message: 'うまくいきませんでした。もう一度ためしてください' };
    const body = (await res.json()) as { ok?: boolean; message?: string };
    return body?.ok ? { ok: true } : { ok: false, message: body?.message ?? 'パスワードが ちがうよ' };
  } catch {
    return { ok: false, message: 'ネットにつながっていないようです' };
  }
}

/** デモモードの合いことば（学級コード・番号） */
export const DEMO_JOIN = { code: '0000', number: 0 } as const;

/* ---------- 名乗る前に溜めた記録を、その子のものにする ---------- */

export interface ClaimResult {
  ok: boolean;
  /** その端末から拾えた件数。名乗るのが初めてなら、これまでの全部が入る */
  events: number;
  tests: number;
  skills: number;
}

/**
 * この端末がそれまで匿名で送っていた記録を、名乗った子のものにする。
 *
 * 端末に残っているログは直近200件までなので、送り直しだけでは
 * それより前の記録を拾えない。サーバ側で device_key を手がかりに付け替える。
 *
 * **すでに誰かのものになっている行は動かさない**（サーバ側でそう書いてある）。
 * 同じ端末を別の子が使っても、前の子の記録を奪うことはない。
 *
 * 失敗しても学習は止めない。次に名乗り直したときにまた拾える。
 */
export async function claimDevice(
  config: ResolveConfig,
  studentId?: string,
): Promise<ClaimResult> {
  const { supabaseUrl, supabaseKey } = config;
  const id = studentId ?? getStudent()?.studentId;
  const none: ClaimResult = { ok: false, events: 0, tests: 0, skills: 0 };
  if (!supabaseUrl || !supabaseKey || !id) return none;

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_device`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_device_key: slotDeviceKey(slotOf(id)), p_student_id: id }),
    });
    if (!res.ok) return none;
    const body = (await res.json()) as { events?: number; tests?: number; skills?: number };
    return {
      ok: true,
      events: Number(body?.events ?? 0),
      tests: Number(body?.tests ?? 0),
      skills: Number(body?.skills ?? 0),
    };
  } catch {
    return none;
  }
}

/** テスト用：画面を開きなおした（前の画面の購読が なくなった）ことにする */
export function _resetStudentListenersForTest(): void { listeners.clear(); }
