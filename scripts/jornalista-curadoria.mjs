const RECENT_DAYS = 7;
const RECENT_MAX = 60;
const MAX_OTHER_SOURCES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

export const newsKey = (index) => `n${index + 1}`;
export const publishedKey = (index) => `P${index + 1}`;

export function applyCuration(items, scores, { notaMinima }) {
  const entries = items.map((item, index) => ({ key: newsKey(index), item: { ...item, ...(scores.get(newsKey(index)) ?? { nota: 0 }) } }));
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const ref = (entry) => String(entry.item.mesmoFatoQue ?? '').trim();
  const mainOf = (entry) => {
    const target = byKey.get(ref(entry));
    return target && target !== entry && !byKey.has(ref(target)) && !/^P\d+$/.test(ref(target)) ? target : null;
  };

  const discarded = [];
  const others = new Map();
  for (const entry of entries) {
    if (/^P\d+$/.test(ref(entry))) {
      discarded.push(entry.item);
      continue;
    }
    const main = mainOf(entry);
    if (!main) continue;
    discarded.push(entry.item);
    if (!others.has(main.key)) others.set(main.key, []);
    others.get(main.key).push(entry.item);
  }

  const skip = new Set(discarded);
  const good = [];
  for (const entry of entries) {
    if (skip.has(entry.item)) continue;
    if (entry.item.nota >= notaMinima) {
      good.push({ ...entry.item, outrasFontes: (others.get(entry.key) ?? []).slice(0, MAX_OTHER_SOURCES) });
    } else {
      discarded.push(entry.item);
    }
  }

  good.sort((a, b) => b.nota - a.nota || b.publishedAt - a.publishedAt);
  return { good, discarded };
}

export function recentPublished(value, now = new Date()) {
  const list = Array.isArray(value?.itens) ? value.itens : [];
  const cutoff = now.valueOf() - RECENT_DAYS * DAY_MS;
  return list
    .filter((entry) => entry && typeof entry.titulo === 'string' && Date.parse(entry.em) >= cutoff)
    .slice(-RECENT_MAX);
}

export function rememberPublished(list, message, now = new Date()) {
  list.push({ titulo: message.title, fonte: message.payload.source, em: now.toISOString() });
  while (list.length > RECENT_MAX) list.shift();
}

export function listPublished(list) {
  const fmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
  return [...list].reverse().map((entry, index) => `${publishedKey(index)}: ${entry.titulo} — ${entry.fonte ?? 'fonte'} (${fmt.format(new Date(entry.em))})`).join('\n');
}
