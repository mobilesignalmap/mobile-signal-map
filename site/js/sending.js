// The connection between this browser's reports and the server.

import { readConfig } from './files.js';
import { openOutbox } from './outbox.js';

const PATIENCE_MS = 20_000;
let quietUntil = 0;

async function send(path, body) {
  const { server } = await readConfig();
  if (!server || Date.now() < quietUntil) throw new Error('not now');
  const patience = new AbortController();
  const timer = setTimeout(() => patience.abort(), PATIENCE_MS);
  try {
    const answer = await fetch(server.replace(/\/$/, '') + path, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: patience.signal,
    });
    if (answer.status === 429) quietUntil = Date.now() + 1000 * (Number(answer.headers.get('retry-after')) || 60);
    return answer;
  } finally {
    clearTimeout(timer);
  }
}

function open() {
  try {
    localStorage.setItem('mobile-signal-map-try', '1');
    localStorage.removeItem('mobile-signal-map-try');
  } catch {
    return null;
  }
  return openOutbox({ storage: localStorage, send, changed: () => document.dispatchEvent(new Event('reports')) });
}

/** null in a browser that does not let websites keep anything. */
export const outbox = open();
