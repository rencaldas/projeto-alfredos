// Assinatura das chamadas bots -> ingest: HMAC-SHA256 sobre "<timestamp>.<corpo>".
// Usa só Web Crypto, disponível no Node (>= 20) e no Deno.

export const SIGNATURE_HEADER = 'x-alfredos-signature';
export const TIMESTAMP_HEADER = 'x-alfredos-timestamp';
export const MAX_CLOCK_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

async function hmacKey(secret, usages) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('O segredo de ingestão precisa ter ao menos 32 caracteres.');
  }
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usages);
}

const toHex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');

function fromHex(hex) {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let index = 0; index < 32; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

/** Gera os cabeçalhos de assinatura para um corpo já serializado. */
export async function signBody(secret, body, timestamp = Math.floor(Date.now() / 1000)) {
  const key = await hmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${body}`));
  return { [TIMESTAMP_HEADER]: String(timestamp), [SIGNATURE_HEADER]: `v1=${toHex(signature)}` };
}

/**
 * Confere assinatura e prazo. A comparação é feita por crypto.subtle.verify,
 * que não vaza por tempo de resposta quantos bytes coincidiram.
 */
export async function verifyBody(secret, body, headers, nowSeconds = Math.floor(Date.now() / 1000)) {
  const timestamp = Number(headers[TIMESTAMP_HEADER]);
  if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > MAX_CLOCK_SKEW_SECONDS) return false;

  const match = /^v1=([0-9a-f]{64})$/.exec(String(headers[SIGNATURE_HEADER] ?? ''));
  const signature = match && fromHex(match[1]);
  if (!signature) return false;

  const key = await hmacKey(secret, ['verify']);
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(`${timestamp}.${body}`));
}
