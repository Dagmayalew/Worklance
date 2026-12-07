import { useEffect, useState } from 'react';
import { api } from '../api';
import { useMe, useNav } from '../nav';
import { MainAction } from '../components/MainAction';
import { Avatar, Chips, Field, Spinner } from '../components/ui';
import { fullName, splitSkills } from '../format';
import { haptic, requestWriteAccess } from '../tg';

const MIN = 20, MAX = 3000;

export function Apply({ id }: { id: number }) {
  const nav = useNav();
  const { user } = useMe();
  const [title, setTitle] = useState('');
  const [cover, setCover] = useState('');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.job(id).then((j) => setTitle(j.title)).catch(() => {}); }, [id]);

  const submit = async () => {
    if (cover.trim().length < MIN) return nav.toast(`Write at least ${MIN} characters about why you’re a fit.`, 'error');
    setBusy(true);
    try {
      await requestWriteAccess();
      await api.apply(id, cover.trim(), rate.trim());
      haptic.success();
      nav.toast('Application sent! The employer will be notified.');
      nav.refreshMe();
      nav.back();
    } catch (e) {
      haptic.error();
      nav.toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const profileIncomplete = !user.headline || !user.skills;
  return (
    <div className="screen">
      <h2>Apply{title ? ` — ${title}` : ''}</h2>
      {!title && <Spinner />}

      <div className="card row gap">
        <Avatar name={fullName(user)} url={user.photo_url} />
        <div className="grow">
          <div className="strong">{fullName(user)}{user.username && <span className="muted"> @{user.username}</span>}</div>
          <div className="muted small">{user.headline || 'No headline yet'}</div>
          <Chips items={splitSkills(user.skills)} max={5} />
        </div>
      </div>
      {profileIncomplete && (
        <div className="notice warn">
          Employers see your profile with your application.{' '}
          <button className="link" onClick={() => nav.switchTab('profile')}>Complete your profile</button> to stand out.
        </div>
      )}
      {!user.username && (
        <div className="notice">Tip: set a Telegram @username so employers can message you directly.</div>
      )}

      <Field label="Why are you a great fit?" counter={[cover.length, MAX]} hint="Mention relevant experience, links to past work and your availability.">
        <textarea className="input" rows={8} value={cover} onChange={(e) => setCover(e.target.value)} maxLength={MAX} placeholder="Hi! I have 3 years of experience in…" />
      </Field>
      <Field label="Your rate or expected salary (optional)">
        <input className="input" value={rate} onChange={(e) => setRate(e.target.value)} maxLength={60} placeholder="e.g. $20/hour or 25,000 ETB/month" />
      </Field>

      <MainAction text="Send application" onClick={submit} loading={busy} disabled={cover.trim().length < MIN} />
    </div>
  );
}
