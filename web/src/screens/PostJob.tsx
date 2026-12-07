import { useEffect, useState } from 'react';
import { api } from '../api';
import { useNav } from '../nav';
import { MainAction } from '../components/MainAction';
import { Field, Spinner } from '../components/ui';
import { CATEGORIES, JOB_TYPES, WORK_MODES } from '../../../shared/constants';
import type { JobInput } from '../../../shared/types';
import { haptic, requestWriteAccess } from '../tg';

const EMPTY: JobInput = {
  title: '', company: '', description: '', category: '', job_type: 'freelance', work_mode: 'remote', location: '', budget: '', skills: '',
};
const DRAFT_KEY = 'wl_job_draft';

export function PostJob({ id }: { id?: number }) {
  const nav = useNav();
  const editing = id !== undefined;
  const [form, setForm] = useState<JobInput>(() => {
    if (editing) return EMPTY;
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') }; } catch { return EMPTY; }
  });
  const [loading, setLoading] = useState(editing);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    api.job(id).then((j) => {
      setForm({ title: j.title, company: j.company, description: j.description, category: j.category, job_type: j.job_type, work_mode: j.work_mode, location: j.location, budget: j.budget, skills: j.skills.split(',').join(', ') });
    }).catch((e: Error) => nav.toast(e.message, 'error')).finally(() => setLoading(false));
  }, [editing, id, nav]);

  // Autosave new-post drafts so closing the app doesn't lose work.
  useEffect(() => {
    if (editing) return;
    const t = setTimeout(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(form)), 400);
    return () => clearTimeout(t);
  }, [form, editing]);

  const set = <K extends keyof JobInput>(k: K) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value as JobInput[K] }));

  const problems = [
    form.title.trim().length < 5 && 'a title',
    form.description.trim().length < 40 && 'a description (40+ characters)',
    !form.category && 'a category',
    form.work_mode !== 'remote' && !form.location.trim() && 'a location',
  ].filter(Boolean);

  const submit = async () => {
    if (problems.length) return nav.toast(`Please add ${problems.join(', ')}.`, 'error');
    setBusy(true);
    try {
      await requestWriteAccess();
      if (editing) await api.updateJob(id, form);
      else await api.createJob(form);
      if (!editing) localStorage.removeItem(DRAFT_KEY);
      haptic.success();
      nav.toast('Submitted for review. We’ll notify you when it’s live.');
      nav.refreshMe();
      if (editing) nav.back();
      else { setForm(EMPTY); nav.switchTab('my', { name: 'my', segment: 'posted' }); }
    } catch (e) {
      haptic.error();
      nav.toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="screen"><Spinner /></div>;

  return (
    <div className="screen">
      <header className="hero">
        <h1>{editing ? 'Edit job' : 'Post a job'}</h1>
        <p className="muted">Free forever. Our team reviews every post (usually within a few hours) to keep Worklance scam-free.</p>
      </header>

      <Field label="Job title *" counter={[form.title.length, 100]}>
        <input className="input" value={form.title} onChange={set('title')} maxLength={100} placeholder="e.g. React Native developer" />
      </Field>
      <Field label="Company or your name">
        <input className="input" value={form.company} onChange={set('company')} maxLength={80} placeholder="e.g. Acme Ltd." />
      </Field>
      <Field label="Category *">
        <select className="input" value={form.category} onChange={set('category')}>
          <option value="" disabled>Choose a category</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Field>
      <div className="row gap">
        <Field label="Type *">
          <select className="input" value={form.job_type} onChange={set('job_type')}>
            {Object.entries(JOB_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Workplace *">
          <select className="input" value={form.work_mode} onChange={set('work_mode')}>
            {Object.entries(WORK_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      <Field label={`Location${form.work_mode === 'remote' ? ' (optional)' : ' *'}`}>
        <input className="input" value={form.location} onChange={set('location')} maxLength={80} placeholder={form.work_mode === 'remote' ? 'e.g. Worldwide or GMT+3' : 'e.g. Addis Ababa'} />
      </Field>
      <Field label="Budget / salary" hint="Posts with clear pay get far more applicants.">
        <input className="input" value={form.budget} onChange={set('budget')} maxLength={60} placeholder="e.g. $500 fixed, 30,000 ETB/month" />
      </Field>
      <Field label="Skills" hint="Comma separated, up to 10.">
        <input className="input" value={form.skills} onChange={set('skills')} maxLength={400} placeholder="React Native, TypeScript, Firebase" />
      </Field>
      <Field label="Description *" counter={[form.description.length, 5000]} hint="Responsibilities, requirements, deadline and how you’ll work together.">
        <textarea className="input" rows={10} value={form.description} onChange={set('description')} maxLength={5000} />
      </Field>
      <div className="notice small">
        🚫 Posts that ask applicants to pay fees, share passwords or move off Telegram to unknown sites will be rejected.
      </div>

      <MainAction text={editing ? 'Resubmit for review' : 'Submit for review'} onClick={submit} loading={busy} />
    </div>
  );
}
