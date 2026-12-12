// Ponte entre um bot e o app (função `ingest` do Supabase).
//
// Modo duplo (padrão): o Telegram é o canal principal e o app recebe uma cópia.
// - Sem ALFREDOS_INGEST_URL/ALFREDOS_INGEST_SECRET, tudo vira no-op (rodar localmente continua igual).
// - Nenhum método lança erro: falha no app vira aviso no log do Actions e nunca derruba o envio ao Telegram.
// - Depois de 2 falhas seguidas o app é desligado até o fim da execução, para não estourar o tempo do job.
//
// Modo estrito (`strict: true`, usado com o Telegram desligado): o app é o único canal.
// - Faltar configuração é erro, para a execução falhar no Actions em vez de jogar mensagens fora.
// - `publish` e `expire` lançam erro quando falham, antes de o bot marcar o item como enviado.
// - `startRun` e `finishRun` continuam só avisando: registrar a execução não pode esconder o erro real.

import { createHash } from 'node:crypto';

import { createPublisher, PublishError } from './publisher.mjs';

const MAX_CONSECUTIVE_FAILURES = 2;
const SAFE_ID = /^[A-Za-z0-9._:-]{1,180}$/;

/** Chave estável e aceita pelo contrato: "<prefixo>:<id>" ou, se o id tiver outros caracteres (ex.: URL), um hash dele. */
export function sourceKeyFor(prefix, id) {
  const value = String(id ?? '').trim();
  if (SAFE_ID.test(value)) return `${prefix}:${value}`;
  return `${prefix}:h-${createHash('sha256').update(value).digest('hex').slice(0, 32)}`;
}

/** Corta texto no limite do contrato, com reticências. Texto vazio vira undefined. */
export function clip(value, max) {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function createInbox(bot, { env = process.env, fetchImpl = fetch, retries = 2, timeoutMs = 15000, log = console, strict = false } = {}) {
  const url = env.ALFREDOS_INGEST_URL?.trim();
  const secret = env.ALFREDOS_INGEST_SECRET?.trim();
  const stats = { published: 0, created: 0, expired: 0, errors: 0, skipped: 0 };

  if (!url || !secret) {
    if (strict) {
      throw new Error('Com o Telegram desligado, o app é o único canal: configure ALFREDOS_INGEST_URL e ALFREDOS_INGEST_SECRET.');
    }
    log.log('[app] ALFREDOS_INGEST_URL/ALFREDOS_INGEST_SECRET ausentes; envio ao app desligado nesta execução.');
    return disabledInbox(stats);
  }

  let publisher;
  try {
    publisher = createPublisher({ url, secret, fetchImpl, retries, timeoutMs });
  } catch (error) {
    if (strict) throw new Error(`[app] configuração inválida: ${error.message}`);
    log.log(`::warning::[app] configuração inválida: ${error.message}`);
    return disabledInbox(stats);
  }

  const runId = `${env.GITHUB_RUN_ID || `local-${Date.now()}`}-${env.GITHUB_RUN_ATTEMPT || 1}`;
  const startedAt = new Date().toISOString();
  let consecutiveFailures = 0;
  let tripped = false;

  async function call(label, fn, { okStatuses = [], critical = false } = {}) {
    if (tripped) {
      stats.skipped += 1;
      return { ok: false, skipped: true };
    }
    try {
      const data = await fn();
      consecutiveFailures = 0;
      return { ok: true, data };
    } catch (error) {
      if (error instanceof PublishError && okStatuses.includes(error.status)) {
        consecutiveFailures = 0;
        return { ok: true, data: null, status: error.status };
      }
      stats.errors += 1;
      consecutiveFailures += 1;
      if (strict && critical) throw new Error(`[app] ${label} falhou: ${describe(error)}`);
      log.log(`::warning::[app] ${label} falhou: ${describe(error)}`);
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        tripped = true;
        log.log('::warning::[app] falhas seguidas; envio ao app suspenso até o fim desta execução.');
      }
      return { ok: false };
    }
  }

  return {
    enabled: true,
    strict,
    stats,

    /** Publica uma mensagem. Devolve { id, created } ou null se falhou. */
    async publish(message) {
      const result = await call(`publicar ${message?.source_key}`, () => publisher.publish(message), { critical: true });
      if (!result.ok) return null;
      stats.published += 1;
      if (result.data?.created) stats.created += 1;
      return result.data;
    },

    /** Marca como encerrada. Devolve true se o app ficou em dia (inclusive quando a mensagem nem existia lá). */
    async expire(sourceKey) {
      const result = await call(`encerrar ${sourceKey}`, () => publisher.expire(bot, sourceKey), { okStatuses: [404], critical: true });
      if (result.ok && result.data?.changed) stats.expired += 1;
      return result.ok;
    },

    async startRun() {
      await call('registrar início da execução', () =>
        publisher.recordRun({ bot, run_id: runId, started_at: startedAt, status: 'running' }));
    },

    async finishRun(status, details = {}) {
      await call('registrar fim da execução', () =>
        publisher.recordRun({
          bot,
          run_id: runId,
          started_at: startedAt,
          finished_at: new Date().toISOString(),
          status,
          published_count: stats.created,
          details: { ...details, errors: stats.errors }
        }));
    }
  };
}

function disabledInbox(stats) {
  return {
    enabled: false,
    strict: false,
    stats,
    publish: async () => null,
    expire: async () => false,
    startRun: async () => {},
    finishRun: async () => {}
  };
}

// Só status e erros de contrato vão para o log; nada de corpo, URL com segredo ou cabeçalhos.
function describe(error) {
  if (error instanceof PublishError) {
    const details = Array.isArray(error.details) && error.details.length ? ` (${error.details.slice(0, 3).join('; ')})` : '';
    return `${error.status ? `HTTP ${error.status}` : error.message}${details}`;
  }
  return error?.name || 'Error';
}
