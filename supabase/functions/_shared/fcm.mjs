// Envio pelo Firebase Cloud Messaging (API HTTP v1), só com Web Crypto e fetch: roda no Deno
// e no Node (testes). A chave da conta de serviço vem do secret FCM_SERVICE_ACCOUNT e nunca
// vai para log, resposta ou erro.

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

/** Lê o JSON da conta de serviço. Devolve null se faltar algo essencial. */
export function parseServiceAccount(text) {
  try {
    const data = JSON.parse(text);
    const ok = typeof data?.project_id === 'string' && typeof data?.client_email === 'string'
      && typeof data?.private_key === 'string' && data.private_key.includes('PRIVATE KEY');
    return ok ? { projectId: data.project_id, clientEmail: data.client_email, privateKey: data.private_key } : null;
  } catch {
    return null;
  }
}

const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodeJson = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));

function pemToDer(pem) {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
}

/** JWT assinado (RS256) que a Google troca por um token de acesso. */
export async function signedAssertion(account, nowSeconds = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(account.privateKey), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const unsigned = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson({
    iss: account.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600
  })}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(signature)}`;
}

/**
 * Cliente com o token de acesso guardado por 50 minutos.
 * @param {{ projectId: string, clientEmail: string, privateKey: string }} account
 */
export function createFcmClient(account, { fetchImpl = fetch, now = () => Date.now() } = {}) {
  let cached = { token: '', until: 0 };

  async function accessToken() {
    if (cached.token && now() < cached.until) return cached.token;
    const assertion = await signedAssertion(account, Math.floor(now() / 1000));
    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString()
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.access_token !== 'string') throw new Error(`oauth ${response.status}`);
    cached = { token: data.access_token, until: now() + 50 * 60_000 };
    return cached.token;
  }

  return {
    /**
     * Manda uma mensagem só de dados para um aparelho.
     * @returns {Promise<{ ok: true } | { ok: false, status: number, unregistered: boolean }>}
     */
    async send(token, data, { urgent = false } = {}) {
      const response = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.projectId)}/messages:send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${await accessToken()}` },
        body: JSON.stringify({ message: { token, data, android: { priority: urgent ? 'HIGH' : 'NORMAL', ttl: '86400s' } } })
      });
      if (response.ok) return { ok: true };
      const body = await response.json().catch(() => ({}));
      const codes = (body?.error?.details ?? []).map((detail) => detail?.errorCode).filter(Boolean);
      // Token de app desinstalado ou trocado: o aparelho sai da lista.
      const unregistered = response.status === 404 || codes.includes('UNREGISTERED');
      return { ok: false, status: response.status, unregistered };
    }
  };
}
