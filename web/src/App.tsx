import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, hasAuth } from './api';
import { MeContext, NavContext, ScreenContext, initialStack, type Nav, type Route, type Tab } from './nav';
import { haptic, inTelegram, tg, useBackButton } from './tg';
import type { Me } from '../../shared/types';
import { ErrorBox, Spinner } from './components/ui';
import { Jobs } from './screens/Jobs';
import { JobDetail } from './screens/JobDetail';
import { Apply } from './screens/Apply';
import { PostJob } from './screens/PostJob';
import { MyHub } from './screens/MyHub';
import { Applicants } from './screens/Applicants';
import { Profile } from './screens/Profile';
import { Admin } from './screens/Admin';

const ROOTS: Record<Tab, Route> = { jobs: { name: 'jobs' }, post: { name: 'post' }, my: { name: 'my' }, profile: { name: 'profile' }, admin: { name: 'admin' } };
const ACTIVE = { active: true };
const INACTIVE = { active: false };

function renderRoute(r: Route) {
  switch (r.name) {
    case 'jobs': return <Jobs />;
    case 'job': return <JobDetail id={r.id} />;
    case 'apply': return <Apply id={r.id} />;
    case 'post': return <PostJob id={r.id} />;
    case 'my': return <MyHub segment={r.segment} />;
    case 'applicants': return <Applicants id={r.id} />;
    case 'profile': return <Profile />;
    case 'admin': return <Admin />;
  }
}

export function App() {
  const init = useMemo(() => initialStack(tg?.initDataUnsafe.start_param, location.search), []);
  const [me, setMe] = useState<Me | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>(init.tab);
  const [stack, setStack] = useState<Route[]>(init.stack);
  const [toast, setToast] = useState<{ id: number; message: string; kind: 'ok' | 'error' } | null>(null);
  const scrollPositions = useRef<number[]>([]);
  const pendingRestore = useRef<number | null>(null);
  const stackDepth = useRef(stack.length);
  stackDepth.current = stack.length;

  const loadMe = useCallback(() => {
    setLoadError('');
    api.me().then(setMe).catch((e: Error) => setLoadError(e.message));
  }, []);
  useEffect(() => { if (hasAuth()) loadMe(); }, [loadMe]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Stable navigation API: built once, only touches setters/refs.
  const nav = useMemo<Nav>(() => ({
    push(r) {
      scrollPositions.current.push(window.scrollY);
      setStack((s) => [...s, r]);
      window.scrollTo(0, 0);
    },
    replace(r) {
      setStack((s) => [...s.slice(0, -1), r]);
    },
    back() {
      if (stackDepth.current <= 1) return;
      pendingRestore.current = scrollPositions.current.pop() ?? 0;
      setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    },
    switchTab(t, root) {
      haptic.tap();
      scrollPositions.current = [];
      setTab(t);
      setStack([root ?? ROOTS[t]]);
      window.scrollTo(0, 0);
    },
    toast(message, kind = 'ok') {
      setToast({ id: Date.now(), message, kind });
    },
    refreshMe() {
      api.me().then(setMe).catch(() => {});
    },
  }), []);

  useLayoutEffect(() => {
    if (pendingRestore.current !== null) {
      window.scrollTo(0, pendingRestore.current);
      pendingRestore.current = null;
    }
  }, [stack]);

  useBackButton(stack.length > 1, nav.back);

  if (!hasAuth()) {
    return (
      <div className="screen center-screen">
        <div className="logo">W</div>
        <h1>Worklance</h1>
        <p className="muted">Free jobs & freelancers, right inside Telegram. Open this app from our Telegram bot to continue.</p>
        {import.meta.env.DEV && <p className="muted small">Local dev: append <code>?dev=1001</code> to the URL.</p>}
      </div>
    );
  }
  if (loadError) return <div className="screen"><ErrorBox message={loadError} onRetry={loadMe} /></div>;
  if (!me) return <div className="screen center-screen"><Spinner /></div>;

  const tabs: Array<[Tab, string, string]> = [
    ['jobs', '🔎', 'Jobs'],
    ['post', '➕', 'Post'],
    ['my', '📂', 'My'],
    ['profile', '👤', 'Profile'],
    ...(me.is_admin ? [['admin', '🛡', 'Admin'] as [Tab, string, string]] : []),
  ];

  return (
    <NavContext.Provider value={nav}>
      <MeContext.Provider value={me}>
        {me.user.is_banned ? <div className="notice bad banner">Your account is suspended. You can browse, but not post or apply.</div> : null}
        {!inTelegram && stack.length > 1 && <button className="web-back" onClick={nav.back}>‹ Back</button>}
        <main className="content">
          {stack.map((r, i) => {
            const top = i === stack.length - 1;
            return (
              <ScreenContext.Provider key={`${tab}:${i}:${r.name}:${'id' in r ? r.id : ''}`} value={top ? ACTIVE : INACTIVE}>
                <div hidden={!top}>{renderRoute(r)}</div>
              </ScreenContext.Provider>
            );
          })}
        </main>
        <nav className="tabbar">
          {tabs.map(([t, icon, label]) => (
            <button key={t} className={t === tab ? 'on' : ''} onClick={() => nav.switchTab(t)}>
              <span className="tab-icon">{icon}</span>
              <span>{label}</span>
              {t === 'admin' && !!me.counts.pending_review && <span className="dot">{me.counts.pending_review}</span>}
            </button>
          ))}
        </nav>
        {toast && <div key={toast.id} className={`toast ${toast.kind}`} onClick={() => setToast(null)}>{toast.message}</div>}
      </MeContext.Provider>
    </NavContext.Provider>
  );
}
