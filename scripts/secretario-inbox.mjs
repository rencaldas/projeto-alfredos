// Alfredo Secretário -> app: converte uma vaga avaliada (com ou sem textos de candidatura)
// para o contrato de mensagens. A chave usa o mesmo hash do histórico: o repositório é
// público e os logs (inclusive avisos do app) não podem revelar ids de vagas.

import { clip } from './app-inbox.mjs';
import { workplaceLabel } from './vagas.mjs';

const WORK_MODES = { remoto: 'Remoto', hibrido: 'Híbrido', presencial: 'Presencial' };

const toIso = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf()) ? date.toISOString() : undefined;
};

/**
 * @param {{ job: object, nota: number, motivo: string, texts?: object | null }} item
 * @param {string} hashedId hash do id da vaga (o mesmo do histórico)
 */
export function buildJobMessage({ job, nota, motivo, texts }, hashedId) {
  const reason = clip(motivo, 1200) || 'Sem avaliação.';
  const hasTexts = Boolean(texts && (texts.resumoProfissional || texts.areasDeInteresse || texts.sobreVoce));

  return {
    schema_version: 1,
    bot: 'secretario',
    kind: 'job',
    source_key: `job:${hashedId}`,
    title: clip(job.title, 300) || 'Vaga',
    summary: reason,
    priority: 'normal',
    occurred_at: toIso(job.publishedAt),
    payload: {
      company: clip(job.company, 160) || 'Empresa não informada',
      location: clip(workplaceLabel(job), 160),
      work_mode: WORK_MODES[job.workplace],
      contract_type: clip(job.typeLabel, 60),
      score: Number.isInteger(nota) ? Math.max(0, Math.min(10, nota)) : 0,
      reason,
      url: job.url || undefined,
      published_at: toIso(job.publishedAt),
      texts: hasTexts
        ? {
            professional_summary: clip(texts.resumoProfissional, 1500),
            interest_areas: clip(texts.areasDeInteresse, 600),
            about_you: clip(texts.sobreVoce, 2000)
          }
        : undefined,
      attention_points: texts?.pontosDeAtencao?.length
        ? texts.pontosDeAtencao.map((point) => clip(point, 400)).filter(Boolean).slice(0, 3)
        : undefined
    }
  };
}
