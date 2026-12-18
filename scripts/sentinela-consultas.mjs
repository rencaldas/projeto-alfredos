const MAX_SPLITS = 60;

/**
 * Consulta as vulnerabilidades em lotes. Se a OSV recusa um lote (4xx), ele é dividido até sobrar só
 * o item com problema: uma dependência com nome estranho não pode esconder os alertas das outras.
 * `failed` traz o que ficou sem resposta.
 */
export async function queryInBatches(items, query, { batchSize = 1000, maxSplits = MAX_SPLITS } = {}) {
  const matches = [];
  const failed = [];
  let splits = 0;

  async function run(batch) {
    try {
      const results = await query(batch);
      results.forEach((vulnerabilities, index) => {
        if (batch[index] && vulnerabilities?.length) matches.push({ dependency: batch[index], vulnerabilities });
      });
    } catch (error) {
      const refused = error?.status >= 400 && error.status < 500 && error.status !== 429;
      if (!refused || batch.length === 1 || splits >= maxSplits) {
        failed.push(...batch);
        return;
      }
      splits += 1;
      const half = Math.ceil(batch.length / 2);
      await run(batch.slice(0, half));
      await run(batch.slice(half));
    }
  }

  for (let index = 0; index < items.length; index += batchSize) await run(items.slice(index, index + batchSize));
  return { matches, failed };
}

function within(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Tempo esgotado.')), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/**
 * Procura a última versão de cada item, algumas por vez e com prazo total. O que não couber no prazo fica
 * para a próxima execução: registros lentos não podem tomar o tempo dos alertas de segurança.
 */
export async function lookupAll(items, lookup, { concurrency = 6, budgetMs = 8 * 60_000, itemMs = 15_000, now = Date.now } = {}) {
  const found = new Map();
  const deadline = now() + budgetMs;
  let next = 0;
  let failed = 0;

  async function worker() {
    while (next < items.length) {
      const left = deadline - now();
      if (left <= 0) return;
      const item = items[next];
      next += 1;
      try {
        const value = await within(lookup(item), Math.min(itemMs, left));
        if (value) found.set(item, value);
      } catch {
        failed += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return { found, failed, skipped: items.length - next };
}
