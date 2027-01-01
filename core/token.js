// One phone has one voice per area and network. The phone makes a random secret that never leaves it, and sends a
// token made from the secret, the area and the network. The same phone in the same area gives the same token, so a new
// vote replaces the old one. Tokens of different areas cannot be linked to each other without the secret.

const text = new TextEncoder();

export const newSecret = () => toHex(crypto.getRandomValues(new Uint8Array(32)));

export async function makeToken(secret, area, network) {
  const key = await crypto.subtle.importKey('raw', fromHex(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, text.encode(`mobile-signal-map/1|${area}|${network}`));
  return toHex(new Uint8Array(mac, 0, 16));
}

export const isToken = (value) => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function fromHex(hex) {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('the secret must be 64 hex digits');
  return Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
}
