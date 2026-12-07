import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useNav, useOnRefocus } from '../nav';
import { AppStatusBadge, Avatar, Chips, Empty, ErrorBox, Spinner } from '../components/ui';
import type { Applicant } from '../../../shared/types';
import { fullName, splitSkills, timeAgo } from '../format';
import { haptic, openExternal, openTelegramLink } from '../tg';

export function Applicants({ id }: { id: number }) {
  const nav = useNav();
  const [items, setItems] = useState<Applicant[] | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(() => {
    setError('');
    api.applicants(id).then((r) => setItems(r.items)).catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);
  useOnRefocus(load);

  const setStatus = async (a: Applicant, status: string) => {
    const prev = items;
    setItems((list) => list && list.map((x) => (x.id === a.id ? { ...x, status: status as Applicant['status'] } : x)));
    try {
      await api.setApplicationStatus(a.id, status);
      haptic.success();
      nav.toast(status === 'submitted' ? 'Moved back to new' : 'Updated — the applicant has been notified');
    } catch (e) {
      setItems(prev);
      nav.toast((e as Error).message, 'error');
    }
  };

  const contact = async (a: Applicant) => {
    if (a.applicant.username) return openTelegramLink(`https://t.me/${a.applicant.username}`);
    try {
      await api.requestContact(a.id);
      nav.toast('Sent to your chat with the bot — tap the name to message them.');
    } catch (e) {
      nav.toast((e as Error).message, 'error');
    }
  };

  if (error) return <div className="screen"><ErrorBox message={error} onRetry={load} /></div>;
  if (!items) return <div className="screen"><Spinner /></div>;

  return (
    <div className="screen">
      <h1>Applicants</h1>
      {!items.length && <Empty icon="👥" title="No applicants yet">We’ll message you the moment someone applies.</Empty>}
      <div className="list">
        {items.map((a) => {
          const p = a.applicant;
          const open = expanded === a.id;
          return (
            <div key={a.id} className="card">
              <button className="row gap plain" onClick={() => setExpanded(open ? null : a.id)}>
                <Avatar name={fullName(p)} url={p.photo_url} />
                <div className="grow left">
                  <div className="row between">
                    <span className="strong">{fullName(p)}</span>
                    <AppStatusBadge status={a.status} />
                  </div>
                  <div className="muted small">{p.headline || 'No headline'} · {timeAgo(a.created_at)}</div>
                  {a.rate && <div className="small">💰 {a.rate}</div>}
                </div>
              </button>
              {open && (
                <div className="stack">
                  <Chips items={splitSkills(p.skills)} />
                  <p className="prewrap">{a.cover_letter}</p>
                  {p.bio && <details><summary className="muted small">About {p.first_name}</summary><p className="prewrap small">{p.bio}</p></details>}
                  {p.portfolio && <button className="link left" onClick={() => openExternal(p.portfolio)}>🔗 {p.portfolio}</button>}
                </div>
              )}
              <div className="row gap wrap actions">
                <button className="btn small" onClick={() => contact(a)}>💬 Message</button>
                {a.status !== 'shortlisted' && a.status !== 'hired' && <button className="btn small" onClick={() => setStatus(a, 'shortlisted')}>⭐ Shortlist</button>}
                {a.status !== 'hired' && <button className="btn small primary" onClick={() => setStatus(a, 'hired')}>✅ Hire</button>}
                {a.status !== 'rejected' && a.status !== 'hired' && <button className="btn small danger-text" onClick={() => setStatus(a, 'rejected')}>Decline</button>}
                {a.status === 'rejected' && <button className="btn small" onClick={() => setStatus(a, 'submitted')}>Undo</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
