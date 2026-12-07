// One-time bot wiring after `npm run deploy`:
//   BOT_TOKEN=... WEBHOOK_SECRET=... APP_URL=https://worklance.<you>.workers.dev npm run setup:bot
const { BOT_TOKEN, WEBHOOK_SECRET, APP_URL } = process.env;
if (!BOT_TOKEN || !WEBHOOK_SECRET || !APP_URL) {
  console.error('Set BOT_TOKEN, WEBHOOK_SECRET and APP_URL (same values as the Worker secrets/vars).');
  process.exit(1);
}
const base = APP_URL.replace(/\/$/, '');
async function call(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await r.json();
  console.log(`${data.ok ? '✓' : '✗'} ${method}${data.ok ? '' : ': ' + data.description}`);
  if (!data.ok) process.exitCode = 1;
}
await call('setWebhook', {
  url: `${base}/telegram/webhook`,
  secret_token: WEBHOOK_SECRET,
  allowed_updates: ['message', 'callback_query'],
  drop_pending_updates: true,
});
await call('setMyCommands', {
  commands: [
    { command: 'start', description: 'Open the job board' },
    { command: 'post', description: 'Post a job for free' },
    { command: 'my', description: 'My jobs & applications' },
    { command: 'help', description: 'Help' },
  ],
});
await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Open Worklance', web_app: { url: `${base}/` } } });
await call('setMyDescription', { description: 'Free job board inside Telegram. Post jobs, hire freelancers, apply in seconds. Every post is reviewed to keep it scam-free.' });
await call('setMyShortDescription', { short_description: 'Free jobs & freelancers — reviewed, scam-free.' });
