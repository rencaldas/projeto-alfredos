// Dados de exemplo para o modo demonstração (?demo, só em desenvolvimento). Seguem o contrato real.
import type { BotRun, InboxRow } from './model';

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

let seq = 0;
const row = (bot: string, kind: InboxRow['kind'], hours: number, title: string, summary: string, payload: Record<string, unknown>, extra: Partial<InboxRow> = {}): InboxRow => ({
  id: `demo-${++seq}`,
  bot,
  kind,
  source_key: `${kind}:demo-${seq}`,
  title,
  summary,
  payload,
  priority: 'normal',
  status: 'active',
  occurred_at: null,
  published_at: ago(hours),
  read_at: null,
  saved_at: null,
  archived_at: null,
  ...extra
});

export function demoRows(): InboxRow[] {
  seq = 0;
  return [
    row('sentinela', 'security_alert', 1, '3 alertas em rencaldas/portfolio-app', '2 vulnerabilidades e 1 atualização. A mais grave: exemplo-de-pacote (HIGH).', {
      alert_type: 'vulnerability', repository: 'rencaldas/portfolio-app', repository_url: 'https://github.com/rencaldas', severity: 'HIGH',
      dependency: 'exemplo-de-pacote', ecosystem: 'npm', installed_version: '2.4.1', fixed_version: '2.4.3', advisory_ids: ['GHSA-xxxx-yyyy'],
      advisory_url: 'https://osv.dev/', file: 'package-lock.json',
      recommendation: 'Atualize primeiro as dependências vulneráveis, da mais grave para a menos grave, e rode os testes do projeto.',
      alert_count: 3,
      alerts: [
        { alert_type: 'vulnerability', severity: 'HIGH', dependency: 'exemplo-de-pacote', ecosystem: 'npm', installed_version: '2.4.1', fixed_version: '2.4.3', advisory_url: 'https://osv.dev/', file: 'package-lock.json' },
        { alert_type: 'vulnerability', severity: 'MEDIUM', dependency: 'outro-pacote', ecosystem: 'npm', installed_version: '1.0.0', fixed_version: '1.0.4', file: 'package-lock.json' },
        { alert_type: 'update', dependency: 'vite', ecosystem: 'npm', installed_version: '5.4.0', latest_version: '7.1.0', update_type: 'major', file: 'package.json' }
      ]
    }, { priority: 'high' }),
    row('secretario', 'job', 2, 'Desenvolvedor Front-end Júnior', 'Boa combinação de React, JavaScript e projetos práticos com o nível pedido.', {
      company: 'Horizonte Digital', location: 'Remoto', work_mode: 'Remoto', contract_type: 'Efetivo', score: 8,
      reason: 'Boa combinação de React, JavaScript e projetos práticos com o nível pedido.', url: 'https://portal.gupy.io/',
      texts: {
        professional_summary: 'Desenvolvedor em início de carreira com experiência prática em interfaces web, JavaScript e React.',
        interest_areas: 'Desenvolvimento front-end, experiência do usuário, aplicações web',
        about_you: 'Tenho interesse em transformar problemas reais em interfaces simples de usar.\n\nNos meus projetos, trabalho com JavaScript e React e valido as decisões com testes.'
      },
      attention_points: ['Confirmar o nível de inglês pedido.']
    }),
    row('jornalista', 'news', 3, 'Node.js anuncia melhorias para aplicações', 'Mudanças no runtime facilitam diagnóstico e manutenção de serviços em produção.', {
      source: 'Node.js Blog', category: 'Linguagens e frameworks', score: 9, url: 'https://nodejs.org/en/blog',
      why_it_matters: 'Afeta a observabilidade e o custo de manutenção de projetos Node em uso diário.',
      discussion_url: 'https://news.ycombinator.com/', comments: 120, points: 450
    }, { priority: 'low' }),
    row('gamer', 'game', 20, 'Skull and Bones Deluxe Edition', 'Grab this game for free on the Epic Games Store!', {
      store: 'Epic Games Store', platforms: 'PC, Epic Games Store', url: 'https://store.epicgames.com/',
      thumbnail: 'https://www.gamerpower.com/offers/1b/6b0857f437cbd.jpg', ends_at: inDays(4)
    }),
    row('gamer', 'game', 22, 'Hollow Knight', '97% de 187.875 análises positivas na Steam. Nota 87 no Metacritic.', {
      offer: 'discount', store: 'Steam', platforms: 'PC, Steam', url: 'https://store.steampowered.com/app/367520/',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/367520/header.jpg', ends_at: null,
      price: 'R$ 23,49', regular_price: 'R$ 46,99', discount: 50, rating: 97, reviews: 187875, metacritic: 87, historical_low: true
    }),
    row('jornalista', 'news', 26, 'GitHub amplia recursos de segurança para Actions', 'Nova opção ajuda a detectar vazamentos em logs de execução dos workflows.', {
      source: 'GitHub Changelog', category: 'Segurança', score: 8, url: 'https://github.blog/changelog/',
      why_it_matters: 'Seu projeto usa GitHub Actions; vale revisar os logs e o tratamento de secrets dos bots.'
    }, { priority: 'low', read_at: ago(20) }),
    row('sentinela', 'security_report', 30, 'Relatório de segurança de hoje', '12 repositório(s) e 340 dependência(s) verificados.', {
      repositories: 12, dependencies: 340, ecosystems: ['npm', 'PyPI'], critical_projects: 0, vulnerable_projects: 1, outdated_projects: 3,
      vulnerabilities: 1, critical_vulnerabilities: 0, updates: 4, new_alerts: 1, errors: []
    }, { priority: 'low', read_at: ago(29) }),
    row('gamer', 'game', 80, 'Strange Antiquities', 'A oferta terminou.', {
      store: 'Epic Games Store', platforms: 'PC, Epic Games Store', url: 'https://store.epicgames.com/',
      thumbnail: 'https://www.gamerpower.com/offers/1b/6b119210cd1c2.jpg', ends_at: ago(10)
    }, { status: 'expired', read_at: ago(70) })
  ];
}

export function demoRuns(): BotRun[] {
  return [
    { bot: 'jornalista', status: 'success', started_at: ago(1), finished_at: ago(1), published_count: 2 },
    { bot: 'gamer', status: 'success', started_at: ago(20), finished_at: ago(20), published_count: 1 },
    { bot: 'sentinela', status: 'success', started_at: ago(1), finished_at: ago(1), published_count: 1 },
    { bot: 'secretario', status: 'success', started_at: ago(2), finished_at: ago(2), published_count: 1 }
  ];
}
