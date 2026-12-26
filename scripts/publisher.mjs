import { MAX_STATE_BYTES, validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';
import { withRetry } from './retry.mjs';

export class PublishError extends Error {
  constructor(message, { status, details } = {}) {
    super(message);
    this.name = 'PublishError';
    this.status = status;
    this.details = details;
  }
}

/** Com `account`, tudo é gravado no nome dessa pessoa, que precisa estar em bot_accounts. */
export function createPublisher({ url, secret, account, fetchImpl = fetch, retries = 3, timeoutMs = 20000 }) {
  if (!url || !/^https:\/\//.test(url)) throw new Error('ALFREDOS_INGEST_URL precisa ser uma URL https.');
  if (!secret || secret.length < 32) throw new Error('ALFREDOS_INGEST_SECRET precisa ter ao menos 32 caracteres.');

  async function send(operation) {
    const request = account ? { ...operation, account } : operation;
    const validation = validateRequest(request);
    if (!validation.ok) {
      throw new PublishError('Mensagem fora do contrato.', { status: 422, details: validation.errors });
    }
    const body = JSON.stringify(request);
    if (Buffer.byteLength(body) > MAX_STATE_BYTES) {
      throw new PublishError(`Pedido grande demais (${Buffer.byteLength(body)} bytes).`, { status: 413 });
    }

    return withRetry(async () => {
      const headers = { 'content-type': 'application/json', ...(await signBody(secret, body)) };
      const response = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new PublishError(`ingest respondeu ${response.status}`, { status: response.status, details: data?.details });
      }
      return data;
    }, {
      retries,
      baseDelayMs: 2000,
      maxDelayMs: 15000,
      shouldRetry: (error) => !(error instanceof PublishError) || error.status === 429 || error.status >= 500,
      onRetry: ({ error, attempt, delay }) => {
        console.warn(`[publisher] tentativa ${attempt + 1} falhou (${error.status ?? error.name}); nova tentativa em ${Math.round(delay / 1000)}s.`);
      }
    });
  }

  return {
    publish: (message) => send({ op: 'publish', message }),
    expire: (bot, sourceKey) => send({ op: 'expire', bot, source_key: sourceKey }),
    recordRun: (run) => send({ op: 'run', run }),
    getState: (bot, name) => send({ op: 'state_get', bot, name }),
    putState: (bot, name, value) => send({ op: 'state_put', bot, name, value }),
    getFeedback: (bot) => send({ op: 'feedback_get', bot }),
    getAccounts: (bot) => send({ op: 'accounts_get', bot }),
    putProfile: (source, value) => send({ op: 'profile_put', source, value }),
    putGames: (list, games) => send({ op: 'games_put', list, games }),
    putCatalog: (name, games) => send({ op: 'catalog_put', name, games }),
    getLibrary: () => send({ op: 'games_get' })
  };
}
