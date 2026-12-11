// Exemplos válidos de cada tipo de mensagem, usados pelos testes.
const base = (bot, kind, payload, extra = {}) => ({
  schema_version: 1, bot, kind, source_key: `${kind}:abc123`, title: 'Título', summary: 'Resumo', payload, ...extra
});

export const EXAMPLES = {
  news: base('jornalista', 'news', {
    source: 'Node.js Blog', category: 'Linguagens e frameworks', score: 9, why_it_matters: 'Afeta projetos Node.',
    url: 'https://nodejs.org/en/blog/x', media: [{ url: 'https://img.example/x.jpg', type: 'image', alt: 'Foto' }]
  }),
  game: base('gamer', 'game', {
    store: 'Epic Games Store', platforms: 'PC, Epic Games Store', url: 'https://www.gamerpower.com/open/x',
    thumbnail: 'https://www.gamerpower.com/offers/1/x.jpg', ends_at: '2026-12-18T23:59:00Z'
  }),
  job: base('secretario', 'job', {
    company: 'Horizonte Digital', location: 'Brasil', work_mode: 'Remoto', score: 8, reason: 'Boa combinação de React.',
    url: 'https://portal.gupy.io/job/1', texts: { professional_summary: 'Resumo', interest_areas: 'Front-end', about_you: 'Sobre' },
    attention_points: ['Confirmar disponibilidade.']
  }),
  security_alert: base('sentinela', 'security_alert', {
    alert_type: 'vulnerability', repository: 'rencaldas/portfolio-app', severity: 'HIGH', dependency: 'exemplo',
    ecosystem: 'npm', installed_version: '2.4.1', fixed_version: '2.4.3', advisory_ids: ['GHSA-xxxx']
  }, { priority: 'high' }),
  security_report: base('sentinela', 'security_report', { repositories: 12, dependencies: 340, ecosystems: ['npm'], new_alerts: 1 })
};
