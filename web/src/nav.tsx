import { createContext, useContext, useEffect, useRef } from 'react';
import type { Me } from '../../shared/types';

export type Tab = 'jobs' | 'post' | 'my' | 'profile' | 'admin';
export type Route =
  | { name: 'jobs' }
  | { name: 'job'; id: number }
  | { name: 'apply'; id: number }
  | { name: 'post'; id?: number }
  | { name: 'my'; segment?: MySegment }
  | { name: 'applicants'; id: number }
  | { name: 'profile' }
  | { name: 'admin' };
export type MySegment = 'posted' | 'applied' | 'saved';

export interface Nav {
  push(r: Route): void;
  replace(r: Route): void;
  back(): void;
  switchTab(t: Tab, root?: Route): void;
  toast(message: string, kind?: 'ok' | 'error'): void;
  refreshMe(): void;
}

export const NavContext = createContext<Nav | null>(null);
/** Stable for the app's lifetime — safe to use in effect/callback deps. */
export function useNav(): Nav {
  const n = useContext(NavContext);
  if (!n) throw new Error('useNav outside provider');
  return n;
}

export const MeContext = createContext<Me | null>(null);
export function useMe(): Me {
  const m = useContext(MeContext);
  if (!m) throw new Error('useMe outside provider');
  return m;
}

/** Translate start params / query strings from bot buttons and channel posts into an initial stack. */
export function initialStack(startParam: string | undefined, search: string): { tab: Tab; stack: Route[] } {
  const q = new URLSearchParams(search);
  const fromStart = /^job_(\d+)$/.exec(startParam ?? '');
  const jobId = Number(fromStart?.[1] ?? q.get('job')) || 0;
  const view = q.get('view');
  if (view === 'applicants' && jobId) return { tab: 'my', stack: [{ name: 'my' }, { name: 'applicants', id: jobId }] };
  if (view === 'edit' && jobId) return { tab: 'my', stack: [{ name: 'my' }, { name: 'post', id: jobId }] };
  if (view === 'applications') return { tab: 'my', stack: [{ name: 'my', segment: 'applied' }] };
  if (view === 'my') return { tab: 'my', stack: [{ name: 'my' }] };
  if (view === 'post') return { tab: 'post', stack: [{ name: 'post' }] };
  if (view === 'admin') return { tab: 'admin', stack: [{ name: 'admin' }] };
  if (jobId) return { tab: 'jobs', stack: [{ name: 'jobs' }, { name: 'job', id: jobId }] };
  return { tab: 'jobs', stack: [{ name: 'jobs' }] };
}

/* Each screen in a stack stays mounted (preserving scroll/state); only the top one is "active". */
export const ScreenContext = createContext<{ active: boolean }>({ active: true });
export const useScreenActive = () => useContext(ScreenContext).active;

/** Runs `fn` whenever the screen comes back to the top of the stack (e.g. after applying or editing). */
export function useOnRefocus(fn: () => void) {
  const active = useScreenActive();
  const ref = useRef(fn);
  ref.current = fn;
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) ref.current();
    wasActive.current = active;
  }, [active]);
}
