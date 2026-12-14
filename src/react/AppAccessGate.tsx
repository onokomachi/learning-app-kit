/**
 * 先生がまだ開いていない単元アプリを、名乗った子には使えなくする（2026-10-26）。
 *
 * 単元の開け閉めは PRISM の SOL タブで学級ごとに決める（サーバの class_app_access）。
 * SOL では 🔒 で出るが、子どもはブックマークなどでアプリを直接開くので、アプリの中でも止める。
 * JoinGate の中にあるので、各アプリは何もしなくてよい（kit を上げるだけで入る）。
 * 名乗っていない子・ほかの学級の子は止めない。
 * アプリにもどってきたとき（visibilitychange）と、名乗りが変わったときに確かめなおす。
 *
 * **読めないとき（通信障害・サーバが重い）は、きょう読めた結果を使い、無ければ閉じる**（2026-12-10 先生と決めた。sync/openCache.ts）。
 * 閉じているあいだは「つうしんが うまく いかないよ。すこし まってね」を出し、間をのばしながら 自動でやり直す
 * （つながったら 自動で ひらく。「もういちど ためす」でも読める）。
 * はじめて読むとき（覚えが無い）は、1.5秒たっても答えが来なければ「かくにんしているよ」で止める（早く読めれば 何も出さない）。
 */
import { useEffect, useRef, useState } from 'react';
import {
  getStudent, subscribeStudent, checkAppAccess, peekAppAccess, SOL_URL, UNAVAILABLE_MESSAGE,
  type ResolveConfig, type StudentIdentity, type AppAccess,
} from '../sync/index.js';

type View = AppAccess | 'checking';

const FONT = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
/** 覚えが無いときに、これ以上待たされたら 止める */
const SLOW_MS = 1500;

function Veil({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-label={label} style={{
      position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(8,12,20,0.86)', backdropFilter: 'blur(4px)',
      display: 'grid', placeItems: 'center', padding: 16,
    }}>
      <div style={{
        width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: 24, textAlign: 'center', boxSizing: 'border-box',
        fontFamily: FONT, color: '#0f2540',
      }}>{children}</div>
    </div>
  );
}

const solLink: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14, padding: '12px 14px', background: '#1d4ed8', color: '#fff',
  fontWeight: 900, fontSize: 15, textDecoration: 'none', minHeight: 44, boxSizing: 'border-box', whiteSpace: 'nowrap',
};

export function AppAccessGate({ config }: { config: ResolveConfig }) {
  const [student, setStudent] = useState<StudentIdentity | null>(() => getStudent());
  const { supabaseUrl, supabaseKey } = config;
  const studentId = student?.studentId;
  const active = !!supabaseUrl && !!supabaseKey && !!studentId && typeof window !== 'undefined';
  const [view, setView] = useState<View>(() => {
    if (!active) return 'open';
    const p = peekAppAccess(studentId!, window.location.origin);
    return p === 'unknown' ? 'checking' : p;
  });
  const [slow, setSlow] = useState(false);
  // 「もういちど ためす」から、いまの確かめを force でやりなおす（effect の中の run を指す）
  const retryNow = useRef<(() => void) | null>(null);

  useEffect(() => subscribeStudent((s) => setStudent(s)), []);

  // config はアプリによって毎回新しいオブジェクトで渡ることがあるので、中の値で見る（読みなおしの繰り返しを防ぐ）
  useEffect(() => {
    if (!supabaseUrl || !supabaseKey || !studentId || typeof window === 'undefined') { setView('open'); return; }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cfg = { supabaseUrl, supabaseKey };
    const origin = window.location.origin;
    const peek = peekAppAccess(studentId, origin);
    setView(peek === 'unknown' ? 'checking' : peek);
    const run = (force = false) => {
      if (timer) { clearTimeout(timer); timer = undefined; }
      void checkAppAccess(cfg, studentId, origin, { force }).then((r) => {
        if (!alive) return;
        setView(r.access);
        // 読めなかった（覚えも無い）あいだは、間をのばしながら 自動でやり直す
        if (r.access === 'unknown') timer = setTimeout(() => run(), Math.max(1000, r.retryInMs));
      });
    };
    run();
    const onVis = () => { if (!document.hidden) run(); };
    document.addEventListener('visibilitychange', onVis);
    retryNow.current = () => run(true);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
      retryNow.current = null;
    };
  }, [supabaseUrl, supabaseKey, studentId]);

  useEffect(() => {
    if (view !== 'checking') { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [view]);

  if (view === 'open') return null;
  if (view === 'checking') {
    if (!slow) return null;
    return (
      <Veil label="かくにんしています">
        <p style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>かくにんしているよ…</p>
        <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.7, color: '#54637a' }}>すこし まってね。</p>
      </Veil>
    );
  }
  if (view === 'unknown') {
    return (
      <Veil label="つうしんが うまく いかない">
        <div style={{ fontSize: 40, lineHeight: 1 }}>📶</div>
        <p style={{ margin: '12px 0 6px', fontSize: 19, fontWeight: 900 }}>{UNAVAILABLE_MESSAGE.split('。')[0]}</p>
        <p style={{ margin: '0 0 18px', fontSize: 13, lineHeight: 1.7, color: '#54637a' }}>
          すこし まってね。つながったら じどうで ひらくよ。
        </p>
        <button type="button" onClick={() => retryNow.current?.()} style={{ ...solLink, width: '100%', border: 0, cursor: 'pointer', boxSizing: 'border-box' }}>
          もういちど ためす
        </button>
        <a href={SOL_URL} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 10, minHeight: 44, fontSize: 13, fontWeight: 800, color: '#54637a', whiteSpace: 'nowrap' }}>SOL に もどる</a>
        <p style={{ margin: '12px 0 0', fontSize: 12, color: '#8a97ab' }}>{student?.joinCode} ・ {student?.number}ばん</p>
      </Veil>
    );
  }
  return (
    <Veil label="まだ ひらいていない たんげん">
      <div style={{ fontSize: 40, lineHeight: 1 }}>🔒</div>
      <p style={{ margin: '12px 0 6px', fontSize: 19, fontWeight: 900 }}>この アプリは まだ ひらいていないよ</p>
      <p style={{ margin: '0 0 18px', fontSize: 13, lineHeight: 1.7, color: '#54637a' }}>
        せんせいが ひらいたら つかえるよ。<br />SOL で、いま ひらいている アプリを えらんでね。
      </p>
      <a href={SOL_URL} style={solLink}>SOL に もどる</a>
      <p style={{ margin: '12px 0 0', fontSize: 12, color: '#8a97ab' }}>{student?.joinCode} ・ {student?.number}ばん</p>
    </Veil>
  );
}
