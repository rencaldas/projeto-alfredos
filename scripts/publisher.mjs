// Cliente dos bots para a função `ingest` do Supabase.
// Valida a mensagem localmente (falha rápido e sem gastar chamada), assina cada tentativa
// com um timestamp novo e só repete em erros temporários (rede, 429, 5xx).

import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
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

/**
 * @param {{ url: string, secret: string, fetchImpl?: typeof fetch, retries?: number, timeoutMs?: number }} options
 */
export function createPublisher({ url, secret, fetchImpl = fetch, retries = 3, timeoutMs = 20000 }) {
  if (!url || !/^https:\/\//.test(url)) throw new Error('ALFREDOS_INGEST_URL precisa ser uma URL https.');
  if (!secret || secret.length < 32) throw new Error('ALFREDOS_INGEST_SECRET precisa ter ao menos 32 caracteres.');

  async function send(request) {
    const validation = validateRequest(request);
    if (!validation.ok) {
      throw new PublishError('Mensagem fora do contrato.', { status: 422, details: validation.errors });
    }
    const body = JSON.stringify(request);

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
    /** Publica uma mensagem. Repetir a mesma source_key devolve o mesmo id com created=false. */
    publish: (message) => send({ op: 'publish', message }),
    /** Marca como encerrada (ex.: jogo cuja promoção acabou). */
    expire: (bot, sourceKey) => send({ op: 'expire', bot, source_key: sourceKey }),
    /** Registra início ou fim de uma execução do bot. */
    recordRun: (run) => send({ op: 'run', run })
  };
}
