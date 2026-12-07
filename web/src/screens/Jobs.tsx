import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type JobFilters } from '../api';
import { useNav } from '../nav';
import { JobCard } from '../components/JobCard';
import { Empty, ErrorBox, Spinner } from '../components/ui';
import { CATEGORIES, JOB_TYPES, WORK_MODES } from '../../../shared/constants';
import type { JobSummary } from '../../../shared/types';
import { haptic } from '../tg';

export function Jobs() {
  const nav = useNav();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<JobFilters>({});
  const [items, setItems] = useState<JobSummary[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  // Debounce typing into the filter object.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === query.trim() ? f : { ...f, q: query.trim() })), 350);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async (f: JobFilters, offset: number) => {
    const id = ++reqId.current;
    setLoading(true);
    setError('');
    try {
      const page = await api.jobs(f, offset);
      if (id !== reqId.current) return; // a newer search superseded this one
      setItems((prev) => (offset ? [...prev, ...page.items] : page.items));
      setNext(page.next_offset);
    } catch (e) {
      if (id === reqId.current) setError((e as Error).message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { load(filters, 0); }, [filters, load]);

  const open = useCallback((id: number) => nav.push({ name: 'job', id }), [nav]);
  const setFilter = (k: keyof JobFilters, v: string) => {
    haptic.tap();
    setFilters((f) => ({ ...f, [k]: f[k] === v ? undefined : v || undefined }));
  };
  const hasFilters = !!(filters.q || filters.category || filters.type || filters.mode);

  return (
    <div className="screen">
      <header className="hero">
        <h1>Find work</h1>
        <p className="muted">Verified jobs, free to apply. Every post is reviewed by our team.</p>
      </header>
      <input className="input search" type="search" placeholder="Search title, skill or company" value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" />
      <div className="scroll-x chips-row">
        {CATEGORIES.map((c) => (
          <button key={c} className={`pill ${filters.category === c ? 'on' : ''}`} onClick={() => setFilter('category', c)}>{c}</button>
        ))}
      </div>
      <div className="row gap">
        <select className="input" value={filters.type ?? ''} onChange={(e) => setFilter('type', e.target.value)}>
          <option value="">Any type</option>
          {Object.entries(JOB_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={filters.mode ?? ''} onChange={(e) => setFilter('mode', e.target.value)}>
          <option value="">Anywhere</option>
          {Object.entries(WORK_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {error && !items.length ? (
        <ErrorBox message={error} onRetry={() => load(filters, 0)} />
      ) : !loading && !items.length ? (
        <Empty icon="🔍" title={hasFilters ? 'No matching jobs' : 'No jobs yet'}>
          {hasFilters ? 'Try different keywords or filters.' : 'Be the first to post one — it’s free.'}
        </Empty>
      ) : (
        <div className="list">
          {items.map((j) => <JobCard key={j.id} job={j} onOpen={open} />)}
        </div>
      )}
      {loading && <Spinner />}
      {!loading && next !== null && <button className="btn block" onClick={() => load(filters, next)}>Load more</button>}
    </div>
  );
}
