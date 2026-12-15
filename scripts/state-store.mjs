import { readFile } from 'node:fs/promises';

import { createPublisher, PublishError } from './publisher.mjs';

export function createStateStore(bot, { env = process.env, fetchImpl = fetch, dryRun = false, log = console, publisher, account } = {}) {
  const url = env.ALFREDOS_INGEST_URL?.trim();
  const secret = env.ALFREDOS_INGEST_SECRET?.trim();
  const remote = publisher ?? (url && secret ? createPublisher({ url, secret, account, fetchImpl, retries: 2, timeoutMs: 30000 }) : null);

  return {
    remote: Boolean(remote),

    async load(name, legacyPath) {
      if (remote) {
        let data;
        try {
          data = await remote.getState(bot, name);
        } catch (error) {
          throw new Error(`[estado] não consegui ler "${name}": ${describe(error)}`);
        }
        if (data?.value) return data.value;
      }
      return legacyPath ? readLegacy(legacyPath, log) : null;
    },

    /** Opiniões do dono sobre as mensagens deste bot, da mais nova à mais antiga. Sem elas o bot segue normalmente. */
    async opinions() {
      if (!remote) return [];
      try {
        const data = await remote.getFeedback(bot);
        return Array.isArray(data?.opinions) ? data.opinions : [];
      } catch (error) {
        log.warn(`[opiniões] não consegui ler: ${describe(error)}. Seguindo sem elas.`);
        return [];
      }
    },

    /** Outras contas que têm este bot. Uma falha aqui não pode parar a do dono. */
    async accounts() {
      if (!remote) return [];
      try {
        const data = await remote.getAccounts(bot);
        return Array.isArray(data?.accounts) ? data.accounts : [];
      } catch (error) {
        log.warn(`[contas] não consegui ler: ${describe(error)}. Seguindo só com a conta do dono.`);
        return [];
      }
    },

    async save(name, value) {
      if (dryRun || !remote) return false;
      try {
        await remote.putState(bot, name, value);
      } catch (error) {
        throw new Error(`[estado] não consegui gravar "${name}": ${describe(error)}`);
      }
      return true;
    }
  };
}

export function memoryStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    remote: true,
    data,
    load: async (name) => (data.has(name) ? structuredClone(data.get(name)) : null),
    opinions: async () => [],
    save: async (name, value) => { data.set(name, structuredClone(value)); return true; }
  };
}

async function readLegacy(filePath, log) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return raw.trim() === '' ? null : JSON.parse(raw);
  } catch (error) {
    if (error.code !== 'ENOENT') log.warn(`[estado] arquivo antigo inválido em ${filePath}; começando do zero.`);
    return null;
  }
}

function describe(error) {
  if (error instanceof PublishError) return error.status ? `HTTP ${error.status}` : error.message;
  return error?.message || error?.name || 'erro';
}
