import { useState } from 'react';
import { api } from '../api';
import { useMe, useNav } from '../nav';
import { MainAction } from '../components/MainAction';
import { Avatar, Field } from '../components/ui';
import { fullName } from '../format';
import { haptic } from '../tg';

export function Profile() {
  const nav = useNav();
  const { user, counts } = useMe();
  const [form, setForm] = useState({
    headline: user.headline, bio: user.bio, skills: user.skills.split(',').filter(Boolean).join(', '), portfolio: user.portfolio,
  });
  const [busy, setBusy] = useState(false);
  const dirty = form.headline !== user.headline || form.bio !== user.bio || form.portfolio !== user.portfolio
    || form.skills.split(',').map((s) => s.trim()).filter(Boolean).join(',') !== user.skills;
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      await api.updateProfile(form);
      haptic.success();
      nav.toast('Profile saved');
      nav.refreshMe();
    } catch (e) {
      nav.toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <div className="card row gap">
        <Avatar name={fullName(user)} url={user.photo_url} size={56} />
        <div className="grow">
          <div className="strong big">{fullName(user)}</div>
          <div className="muted small">{user.username ? `@${user.username}` : 'No Telegram username'}</div>
        </div>
      </div>
      <div className="stats">
        <div><b>{counts.jobs}</b><span>Posted</span></div>
        <div><b>{counts.applications}</b><span>Applied</span></div>
        <div><b>{counts.saved}</b><span>Saved</span></div>
      </div>
      {!user.username && (
        <div className="notice warn">Set a username in Telegram Settings so employers and freelancers can message you directly.</div>
      )}

      <h3>Your work profile</h3>
      <p className="muted small">Employers see this when you apply.</p>
      <Field label="Headline" counter={[form.headline.length, 100]}>
        <input className="input" value={form.headline} onChange={set('headline')} maxLength={100} placeholder="e.g. Mobile developer · 4 years React Native" />
      </Field>
      <Field label="Skills" hint="Comma separated, up to 10.">
        <input className="input" value={form.skills} onChange={set('skills')} maxLength={400} placeholder="React Native, TypeScript, Go" />
      </Field>
      <Field label="About you" counter={[form.bio.length, 1500]}>
        <textarea className="input" rows={6} value={form.bio} onChange={set('bio')} maxLength={1500} placeholder="Experience, highlights, availability…" />
      </Field>
      <Field label="Portfolio / CV link">
        <input className="input" type="url" value={form.portfolio} onChange={set('portfolio')} maxLength={200} placeholder="https://github.com/you" />
      </Field>

      <MainAction text="Save profile" onClick={save} loading={busy} visible={dirty} />
    </div>
  );
}
