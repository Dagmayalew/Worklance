import { useEffect, useRef } from 'react';
import { nativeMainButton, tg } from '../tg';
import { useScreenActive } from '../nav';

interface Props {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  visible?: boolean;
}

/** Telegram's native bottom button inside the client; an in-page sticky button in a regular browser. */
export function MainAction({ text, onClick, disabled = false, loading = false, visible = true }: Props) {
  const active = useScreenActive();
  const shown = active && visible;
  const handler = useRef(onClick);
  handler.current = onClick;

  useEffect(() => {
    if (!nativeMainButton || !shown) return;
    const mb = tg!.MainButton;
    const h = () => handler.current();
    mb.onClick(h);
    mb.show();
    return () => {
      mb.offClick(h);
      mb.hideProgress();
      mb.hide();
    };
  }, [shown]);

  useEffect(() => {
    if (!nativeMainButton || !shown) return;
    const mb = tg!.MainButton;
    mb.setText(text);
    if (disabled || loading) mb.disable(); else mb.enable();
    if (loading) mb.showProgress(false); else mb.hideProgress();
  }, [shown, text, disabled, loading]);

  if (nativeMainButton || !shown) return null;
  return (
    <div className="main-action">
      <button className="btn primary block" disabled={disabled || loading} onClick={onClick}>
        {loading ? 'Please wait…' : text}
      </button>
    </div>
  );
}
