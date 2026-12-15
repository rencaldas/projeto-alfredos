import { createHash } from 'node:crypto';

import { createPublisher, PublishError } from './publisher.mjs';

const SAFE_ID = /^[A-Za-z0-9._:-]{1,180}$/;

export function sourceKeyFor(prefix, id) {
  const value = String(id ?? '').trim();
  if (SAFE_ID.test(value)) return `${prefix}:${value}`;
  return `${prefix}:h-${createHash('sha256').update(value).digest('hex').slice(0, 32)}`;
}

export function clip(value, max) {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function createInbox(bot, { env = process.env, fetchImpl = fetch, retries = 2, timeoutMs = 15000, log = console, dryRun = false, account } = {}) {
  const stats = { published: 0, created: 0, expired: 0, errors: 0 };
  if (dryRun) return disabledInbox(stats);

  const url = env.ALFREDOS_INGEST_URL?.trim();
  const secret = env.ALFREDOS_INGEST_SECRET?.trim();
  if (!url || !secret) {
    throw new Error('O app é o único canal dos bots: configure ALFREDOS_INGEST_URL e ALFREDOS_INGEST_SECRET.');
  }

  let publisher;
  try {
    publisher = createPublisher({ url, secret, account, fetchImpl, retries, timeoutMs });
  } catch (error) {
    throw new Error(`[app] configuração inválida: ${error.message}`);
  }

  const runId = `${env.GITHUB_RUN_ID || `local-${Date.now()}`}-${env.GITHUB_RUN_ATTEMPT || 1}`;
  const startedAt = new Date().toISOString();

  async function required(label, fn, { okStatuses = [] } = {}) {
    try {
      return { data: await fn() };
    } catch (error) {
      if (error instanceof PublishError && okStatuses.includes(error.status)) return { data: null, status: error.status };
      stats.errors += 1;
      throw new Error(`[app] ${label} falhou: ${describe(error)}`);
    }
  }

  async function bestEffort(label, fn) {
    try {
      await fn();
    } catch (error) {
      stats.errors += 1;
      log.log(`::warning::[app] ${label} falhou: ${describe(error)}`);
    }
  }

  return {
    enabled: true,
    stats,

    async publish(message) {
      const { data } = await required(`publicar ${message?.source_key}`, () => publisher.publish(message));
      stats.published += 1;
      if (data?.created) stats.created += 1;
      return data;
    },

    async expire(sourceKey) {
      const { data } = await required(`encerrar ${sourceKey}`, () => publisher.expire(bot, sourceKey), { okStatuses: [404] });
      if (data?.changed) stats.expired += 1;
      return true;
    },

    startRun: () => bestEffort('registrar início da execução', () =>
      publisher.recordRun({ bot, run_id: runId, started_at: startedAt, status: 'running' })),

    finishRun: (status, details = {}) => bestEffort('registrar fim da execução', () =>
      publisher.recordRun({
        bot,
        run_id: runId,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status,
        published_count: stats.created,
        details: { ...details, errors: stats.errors }
      }))
  };
}

function disabledInbox(stats) {
  return {
    enabled: false,
    stats,
    publish: async () => null,
    expire: async () => false,
    startRun: async () => {},
    finishRun: async () => {}
  };
}

function describe(error) {
  if (error instanceof PublishError) {
    const details = Array.isArray(error.details) && error.details.length ? ` (${error.details.slice(0, 3).join('; ')})` : '';
    return `${error.status ? `HTTP ${error.status}` : error.message}${details}`;
  }
  return error?.name || 'Error';
}
