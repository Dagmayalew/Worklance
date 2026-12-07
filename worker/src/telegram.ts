import type { Env } from './env';

type Markup = { inline_keyboard: Array<Array<Record<string, unknown>>> };

export async function tg<T = unknown>(env: Env, method: string, payload: Record<string, unknown>): Promise<T | null> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await r.json()) as { ok: boolean; result: T; description?: string };
    if (!data.ok) {
      console.warn(`telegram ${method} failed: ${data.description}`);
      return null;
    }
    return data.result;
  } catch (e) {
    console.warn(`telegram ${method} error`, e);
    return null;
  }
}

export function sendMessage(env: Env, chatId: number | string, text: string, reply_markup?: Markup) {
  return tg<{ message_id: number; chat: { id: number } }>(env, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(reply_markup ? { reply_markup } : {}),
  });
}

export function editMessage(env: Env, chatId: number | string, messageId: number, text: string, reply_markup?: Markup) {
  return tg(env, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: reply_markup ?? { inline_keyboard: [] },
  });
}

/** Inline button that opens the Mini App (only valid in private chats). */
export const webAppButton = (text: string, url: string) => ({ text, web_app: { url } });
export const urlButton = (text: string, url: string) => ({ text, url });
export const cbButton = (text: string, data: string) => ({ text, callback_data: data });
