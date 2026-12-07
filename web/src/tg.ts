import { useEffect, useRef } from 'react';

export const tg: TgWebApp | undefined = window.Telegram?.WebApp;
/** True only when actually running inside a Telegram client. */
export const inTelegram = !!tg?.initData;
const atLeast = (v: string) => inTelegram && !!tg?.isVersionAtLeast(v);

export function initTelegram() {
  if (!inTelegram || !tg) return;
  tg.ready();
  tg.expand();
  if (atLeast('7.7')) tg.disableVerticalSwipes?.();
}

export const haptic = {
  success: () => atLeast('6.1') && tg!.HapticFeedback.notificationOccurred('success'),
  error: () => atLeast('6.1') && tg!.HapticFeedback.notificationOccurred('error'),
  tap: () => atLeast('6.1') && tg!.HapticFeedback.selectionChanged(),
};

export function confirmDialog(message: string): Promise<boolean> {
  if (atLeast('6.2')) return new Promise((resolve) => tg!.showConfirm(message, resolve));
  return Promise.resolve(window.confirm(message));
}

export function openTelegramLink(url: string) {
  if (inTelegram) tg!.openTelegramLink(url);
  else window.open(url, '_blank');
}

export function openExternal(url: string) {
  if (inTelegram) tg!.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

/** Ask once for permission so the bot can send status notifications (needed when opened via a direct link). */
export function requestWriteAccess(): Promise<void> {
  if (!atLeast('6.9') || localStorage.getItem('wl_write_access')) return Promise.resolve();
  return new Promise((resolve) => tg!.requestWriteAccess((granted) => {
    if (granted) localStorage.setItem('wl_write_access', '1');
    resolve();
  }));
}

/** Drives Telegram's BackButton; the handler ref avoids re-binding on every render. */
export function useBackButton(visible: boolean, onBack: () => void) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!atLeast('6.1')) return;
    const handler = () => ref.current();
    tg!.BackButton.onClick(handler);
    return () => tg!.BackButton.offClick(handler);
  }, []);
  useEffect(() => {
    if (!atLeast('6.1')) return;
    if (visible) tg!.BackButton.show();
    else tg!.BackButton.hide();
  }, [visible]);
}

export const nativeMainButton = inTelegram;
