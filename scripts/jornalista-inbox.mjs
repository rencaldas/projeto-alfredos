// Alfredo Jornalista -> app: converte uma notícia já curada (e enviada ao Telegram)
// para o contrato de mensagens. Notícias têm prioridade baixa: no celular viram
// uma notificação silenciosa por rodada (docs/plano-app.md).

import { clip, sourceKeyFor } from './app-inbox.mjs';

const toIso = (value) => {
  const date = value instanceof Date ? value : value ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf()) ? date.toISOString() : undefined;
};

const count = (value) => (Number.isInteger(value) && value >= 0 ? Math.min(value, 1_000_000) : undefined);

export function buildNewsMessage(item) {
  const title = clip(item.titulo, 300) || clip(item.title, 300);
  const original = clip(item.title, 300);
  const discussion = item.discussionUrl && item.discussionUrl !== item.link ? item.discussionUrl : undefined;

  return {
    schema_version: 1,
    bot: 'jornalista',
    kind: 'news',
    source_key: sourceKeyFor('news', item.id || item.link),
    title,
    summary: clip(item.resumo, 2000) ?? clip(item.summary, 2000) ?? '',
    priority: 'low',
    occurred_at: toIso(item.publishedAt),
    payload: {
      source: clip(item.source, 120) || 'Fonte desconhecida',
      category: clip(item.categoria, 60) || 'Outros',
      score: Number.isInteger(item.nota) ? Math.max(0, Math.min(10, item.nota)) : 0,
      why_it_matters: clip(item.porQueImporta, 800),
      url: item.link,
      original_title: original && original !== title ? original : undefined,
      discussion_url: discussion,
      comments: discussion ? count(item.comments) : undefined,
      points: count(item.points),
      published_at: toIso(item.publishedAt),
      // Imagem oficial da matéria (do feed ou da própria página), quando houver.
      media: item.image ? [{ url: item.image, type: 'image', alt: title }] : undefined
    }
  };
}
