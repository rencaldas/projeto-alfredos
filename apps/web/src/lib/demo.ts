import { DEMO_COMMON, DEMO_LIBRARY } from './gamesData';
import type { BotRun, InboxRow } from './model';
import type { Person } from './people';
import { NO_ACCESS } from './peopleRules';
import type { ContributionDay, ProfileData } from './profile';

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
      attention_points: ['Confirmar o nível de inglês pedido.'],
      application_deadline: inDays(6)
    }),
    row('secretario', 'job', 300, 'Estágio em Desenvolvimento Web', 'Pede JavaScript e Git, que estão no seu perfil.', {
      company: 'Nuvem Carioca', location: 'Híbrido · Rio de Janeiro', work_mode: 'Híbrido', contract_type: 'Estágio', score: 9,
      reason: 'Pede JavaScript e Git, que estão no seu perfil.', url: 'https://github.com/backend-br/vagas/issues/1'
    }, { read_at: ago(290), application_status: 'applied', applied_at: ago(288), application_status_at: ago(288) }),
    row('secretario', 'job', 200, 'Analista de Suporte Júnior', 'Combina com a sua experiência em atendimento e help desk.', {
      company: 'Atlântico Sistemas', location: 'Remoto', work_mode: 'Remoto', contract_type: 'Efetivo (CLT)', score: 7,
      reason: 'Combina com a sua experiência em atendimento e help desk.', url: 'https://portal.gupy.io/'
    }, { read_at: ago(190), application_status: 'interview', applied_at: ago(180), application_status_at: ago(30) }),
    row('secretario', 'job', 400, 'Desenvolvedor Python Júnior', 'Boa base em Python, mas pede Django.', {
      company: 'Baía Dados', location: 'Remoto', work_mode: 'Remoto', contract_type: 'PJ', score: 7,
      reason: 'Boa base em Python, mas pede Django.', url: 'https://portal.gupy.io/'
    }, { status: 'expired', read_at: ago(390), application_status: 'rejected', applied_at: ago(380), application_status_at: ago(100) }),
    row('jornalista', 'news', 3, 'Node.js anuncia melhorias para aplicações', 'Mudanças no runtime facilitam diagnóstico e manutenção de serviços em produção.', {
      source: 'Node.js Blog', category: 'Linguagens e frameworks', score: 9, url: 'https://nodejs.org/en/blog',
      why_it_matters: 'Afeta a observabilidade e o custo de manutenção de projetos Node em uso diário.',
      discussion_url: 'https://news.ycombinator.com/', comments: 120, points: 450
    }, { priority: 'low' }),
    row('gamer', 'game', 20, 'Skull and Bones Deluxe Edition', 'Grab this game for free on the Epic Games Store!', {
      store: 'Epic Games Store', platforms: 'PC, Epic Games Store', url: 'https://store.epicgames.com/',
      thumbnail: 'https://www.gamerpower.com/offers/1b/6b0857f437cbd.jpg', ends_at: inDays(4)
    }),
    row('gamer', 'game', 2, 'Hollow Knight', 'Da sua lista de desejos: R$ 23,49 (-50%) na GOG. Também em promoção: Steam (R$ 23,49) e Humble Store (R$ 43,09).', {
      offer: 'wishlist', store: 'GOG', platforms: 'PC', url: 'https://www.gog.com/en/game/hollow_knight',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/367520/header.jpg', ends_at: null,
      price: 'R$ 23,49', regular_price: 'R$ 46,99', discount: 50,
      offers: [
        { store: 'GOG', price: 'R$ 23,49', regular_price: 'R$ 46,99', discount: 50, url: 'https://www.gog.com/en/game/hollow_knight' },
        { store: 'Steam', price: 'R$ 23,49', regular_price: 'R$ 46,99', discount: 50, url: 'https://store.steampowered.com/app/367520/' },
        { store: 'Humble Store', price: 'R$ 43,09', regular_price: 'R$ 86,19', discount: 50, url: 'https://www.humblebundle.com/store/hollow-knight' }
      ]
    }),
    row('gamer', 'game', 4, 'PRAGMATA', 'Menor preço já visto. Da sua lista de desejos: R$ 154,90 (-40%) na Nuuvem. Também em promoção: Steam (R$ 170,94), Fanatical (R$ 198,14), WinGameStore (R$ 206,18) e mais 3 lojas.', {
      offer: 'wishlist', store: 'Nuuvem', platforms: 'PC', url: 'https://www.nuuvem.com/br-pt/item/pragmata',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3357650/e32e168b25ed68a0cf6264c220c07e96c2abfb56/header.jpg', ends_at: null,
      price: 'R$ 154,90', regular_price: 'R$ 259,00', discount: 40, historical_low: true,
      offers: [
        { store: 'Nuuvem', price: 'R$ 154,90', regular_price: 'R$ 259,00', discount: 40, url: 'https://www.nuuvem.com/br-pt/item/pragmata' },
        { store: 'Steam', price: 'R$ 170,94', regular_price: 'R$ 259,00', discount: 34, url: 'https://store.steampowered.com/app/3357650/' },
        { store: 'Fanatical', price: 'R$ 198,14', regular_price: 'R$ 348,00', discount: 43, url: 'https://www.fanatical.com/en/game/pragmata' }
      ]
    }),
    row('gamer', 'game', 22, 'Celeste', '96% de 98.000 análises positivas na Steam. Nota 92 no Metacritic.', {
      offer: 'discount', store: 'Steam', platforms: 'PC, Steam', url: 'https://store.steampowered.com/app/504230/',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/504230/header.jpg', ends_at: null,
      price: 'R$ 9,24', regular_price: 'R$ 36,99', discount: 75, rating: 96, reviews: 98000, metacritic: 92
    }),
    row('gamer', 'game', 28, 'Hades', '98% de 250.000 análises positivas na Steam.', {
      offer: 'discount', store: 'Steam', platforms: 'PC, Steam', url: 'https://store.steampowered.com/app/1145360/',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1145360/header.jpg', ends_at: null,
      price: 'R$ 18,49', regular_price: 'R$ 73,99', discount: 75, rating: 98, reviews: 250000, historical_low: true
    }),
    row('gamer', 'game', 30, 'Portal 2', '98% de 400.000 análises positivas na Steam.', {
      offer: 'discount', store: 'Steam', platforms: 'PC, Steam', url: 'https://store.steampowered.com/app/620/',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/header.jpg', ends_at: null,
      price: 'R$ 6,59', regular_price: 'R$ 32,99', discount: 80, rating: 98, reviews: 400000
    }),
    row('gamer', 'game', 24, 'Stardew Valley', 'De graça por tempo limitado na Steam.', {
      store: 'Steam', platforms: 'PC, Steam', url: 'https://store.steampowered.com/app/413150/',
      thumbnail: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/413150/header.jpg', ends_at: inDays(5)
    }),
    row('jornalista', 'news', 10, 'TypeScript acelera a checagem de projetos grandes', 'A nova versão reduz o tempo de compilação e de abertura no editor.', {
      source: 'TypeScript Blog', category: 'Linguagens e frameworks', score: 8, url: 'https://devblogs.microsoft.com/typescript/',
      why_it_matters: 'Seus projetos em TypeScript ganham tempo em cada build.'
    }, { priority: 'low', saved_at: ago(5) }),
    row('secretario', 'job', 30, 'Desenvolvedor React Júnior', 'Pede React e TypeScript, que aparecem nos seus projetos.', {
      company: 'Maré Tecnologia', location: 'Remoto', work_mode: 'Remoto', contract_type: 'Efetivo', score: 7,
      reason: 'Pede React e TypeScript, que aparecem nos seus projetos.', url: 'https://portal.gupy.io/'
    }),
    row('sentinela', 'security_alert', 40, 'Atualização em rencaldas/liac-club', 'Nova versão principal disponível.', {
      alert_type: 'update', repository: 'rencaldas/liac-club', repository_url: 'https://github.com/rencaldas', dependency: 'vite', ecosystem: 'npm',
      installed_version: '7.1.0', latest_version: '8.4.2', update_type: 'major', file: 'package.json'
    }),
    row('jornalista', 'news', 26, 'GitHub amplia recursos de segurança para Actions', 'Nova opção ajuda a detectar vazamentos em logs de execução dos workflows.', {
      source: 'GitHub Changelog', category: 'Segurança', score: 8, url: 'https://github.blog/changelog/',
      why_it_matters: 'Seu projeto usa GitHub Actions; vale revisar os logs e o tratamento de secrets dos bots.'
    }, { priority: 'low', read_at: ago(20) }),
    row('sentinela', 'security_report', 30, 'Relatório de segurança de hoje', '12 repositório(s) e 340 dependência(s) verificados.', {
      repositories: 12, dependencies: 340, ecosystems: ['npm', 'PyPI'], critical_projects: 0, vulnerable_projects: 1, outdated_projects: 3,
      vulnerabilities: 1, critical_vulnerabilities: 0, updates: 4, new_alerts: 1, errors: [],
      repos: [
        { name: 'rencaldas/liac-club', url: 'https://github.com/rencaldas/liac-club', grade: 'C', score: 70, vulnerabilities: 1, critical: 0, updates: 3, major_updates: 2, reasons: ['1 vulnerabilidade alta', '2 atualizações major pendentes', '1 atualização menor pendente'] },
        { name: 'rencaldas/portfolio', url: 'https://github.com/rencaldas/portfolio', grade: 'B', score: 88, updates: 1, major_updates: 1, reasons: ['1 atualização major pendente', 'Sem commit há 7 meses'] },
        { name: 'rencaldas/projeto-alfredos', url: 'https://github.com/rencaldas/projeto-alfredos', grade: 'A', score: 100, reasons: ['Dependências em dia e sem vulnerabilidades conhecidas'] }
      ]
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
    { bot: 'gamer', status: 'success', started_at: ago(1), finished_at: ago(1), published_count: 1 },
    { bot: 'sentinela', status: 'success', started_at: ago(1), finished_at: ago(1), published_count: 1 },
    { bot: 'secretario', status: 'success', started_at: ago(2), finished_at: ago(2), published_count: 1 }
  ];
}

export function demoProfile(): ProfileData {
  const today = new Date();
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const days: ContributionDay[] = [];
  for (let back = 370; back >= 0; back -= 1) {
    const date = new Date(today.valueOf() - back * 86_400_000).toISOString().slice(0, 10);
    const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
    const roll = random();
    const count = roll < (weekend ? 0.55 : 0.25) ? 0 : Math.round(roll * (back < 60 ? 14 : 8));
    days.push([date, count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 9 ? 3 : 4, count]);
  }
  const repo = (name: string, description: string, language: string, color: string, stars: number, hours: number) => ({
    name, description, url: `https://github.com/rencaldas/${name}`, stars, forks: 0, language, color, pushed_at: ago(hours)
  });
  const repos = [
    repo('projeto-alfredos', 'Quatro bots que leem a internet por você e entregam tudo numa caixa só.', 'JavaScript', '#f1e05a', 4, 2),
    repo('portfolio-app', 'Meu portfólio com projetos, stack e contato.', 'TypeScript', '#3178c6', 2, 70),
    repo('estudos-react', 'Exercícios e anotações de React e testes.', 'TypeScript', '#3178c6', 1, 300),
    repo('bot-discord', 'Bot de Discord para avisar promoções de jogos.', 'Python', '#3572A5', 0, 900)
  ];
  return {
    profile: {
      display_name: 'Renato Caldas',
      headline: 'Desenvolvedor front-end · React, TypeScript e automação',
      bio: 'Construo apps e bots que resolvem problemas do dia a dia. Hoje estudo testes, acessibilidade e Supabase.',
      location: 'Rio de Janeiro, Brasil',
      links: [
        { kind: 'linkedin', label: '', url: 'https://www.linkedin.com/in/exemplo/' },
        { kind: 'email', label: '', url: 'mailto:exemplo@exemplo.com' },
        { kind: 'site', label: 'Portfólio', url: 'https://exemplo.com/' }
      ]
    },
    github: {
      fetchedAt: new Date(Date.now() - 40 * 60_000),
      data: {
        login: 'rencaldas', name: 'Renato Caldas', avatar: '', bio: 'Front-end e automação', company: '', blog: '', location: 'Rio de Janeiro',
        twitter: '', url: 'https://github.com/rencaldas', followers: 18, following: 25, public_repos: 13, created_at: '2021-03-02T12:00:00Z', stars: 7,
        languages: [
          { name: 'TypeScript', repos: 5, color: '#3178c6' }, { name: 'JavaScript', repos: 4, color: '#f1e05a' },
          { name: 'Python', repos: 2, color: '#3572A5' }, { name: 'CSS', repos: 2, color: '#563d7c' }
        ],
        pinned: true,
        repos,
        recent: repos.slice(0, 3),
        contributions: (() => {
          const total = days.reduce((sum, day) => sum + day[2], 0);
          const best = days.reduce((top, day) => (day[2] > top[2] ? day : top), days[0]);
          return { total, days, streak: 6, longest: 19, best: { date: best[0], count: best[2] }, active_days: days.filter((day) => day[2] > 0).length };
        })()
      }
    },
    steam: {
      fetchedAt: new Date(Date.now() - 3 * 3_600_000),
      data: {
        id: '76561190000000000', name: 'rencaldas', avatar: '', url: 'https://steamcommunity.com/id/exemplo/', custom_url: 'exemplo',
        member_since: '12 de março de 2014', location: 'Brasil', summary: '', state: 'online', public: true, wishlist: 42,
        games: [
          { name: 'Hades II', url: 'https://store.steampowered.com/app/1145350/', appid: '1145350', image: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1145350/capsule_184x69.jpg', hours_2wk: 9.4, hours_total: 61.2 },
          { name: 'Balatro', url: 'https://store.steampowered.com/app/2379780/', appid: '2379780', image: 'https://cdn.cloudflare.steamstatic.com/steam/apps/2379780/capsule_184x69.jpg', hours_2wk: 3.1, hours_total: 120.5 },
          { name: 'Hollow Knight', url: 'https://store.steampowered.com/app/367520/', appid: '367520', image: 'https://cdn.cloudflare.steamstatic.com/steam/apps/367520/capsule_184x69.jpg', hours_2wk: 0.8, hours_total: 48 }
        ]
      }
    },
    posts: [
      { id: 'demo-post-1', urn: 'urn:li:activity:7200000000000000000', url: 'https://www.linkedin.com/feed/update/urn:li:activity:7200000000000000000/', note: '', created_at: ago(48) }
    ]
  };
}

let demoPeople: Person[] = [
  { id: 'p1', email: 'amiga@exemplo.com', name: 'Amiga da Steam', confirmed: true, last_sign_in_at: ago(20), access: { ...NO_ACCESS, gamer: 'own', steam_id: '76561190000000002' } },
  { id: 'p3', email: 'amigo@exemplo.com', name: 'Amigo dos vídeos', confirmed: true, last_sign_in_at: ago(50), access: {
    ...NO_ACCESS,
    jornalista: 'own', jornalista_config: { interesses: 'Produz vídeos curtos e quer saber de mudanças nas plataformas e de ferramentas de edição.', assuntos: ['criadores de conteúdo', 'edição de vídeo'] },
    secretario: 'own', secretario_config: { perfil: 'Editor de vídeo há dois anos, com CapCut e Premiere. Procura vaga em produção de conteúdo.', termos: ['produção de conteúdo', 'social media', 'editor de vídeo'], cidade: 'Rio de Janeiro', uf: 'RJ', ignorar: ['gerente'] },
    tutor: true
  } },
  { id: 'p2', email: 'colega.com.um.email.bem.comprido@exemplo.com', name: '', confirmed: false, last_sign_in_at: null, access: { ...NO_ACCESS, gamer: 'shared', jornalista: 'shared', secretario: 'shared' } }
];

/** Faz de conta que é a função `members`, só para ver a tela no modo demo. */
export function demoMembers(body: { op: string; id?: string }): unknown {
  const { op, id, ...input } = body;
  if (op === 'list') return { people: demoPeople };
  if (op === 'view') {
    const access = demoPeople.find((person) => person.id === id)?.access ?? NO_ACCESS;
    const bots = (['gamer', 'jornalista', 'secretario'] as const).filter((bot) => access[bot] !== 'off').map(String).concat(access.sentinela ? 'sentinela' : [], access.tutor ? 'tutor' : []);
    // Só uma parte dos jogos, para dar para ver que não é a biblioteca do dono.
    const games = bots.includes('gamer') ? { library: DEMO_LIBRARY.slice(3), common: DEMO_COMMON.slice(0, 2) } : { library: [], common: [] };
    return { ...games, bots, messages: demoRows().filter((item) => bots.includes(item.bot)), runs: demoRuns().filter((run) => bots.includes(run.bot)) };
  }
  if (op === 'remove') demoPeople = demoPeople.filter((person) => person.id !== id);
  if (op === 'update') demoPeople = demoPeople.map((person) => (person.id === id ? { ...person, ...input } : person));
  if (op === 'invite') demoPeople = [...demoPeople, { id: `p${Date.now()}`, confirmed: false, last_sign_in_at: null, ...input } as Person];
  return { id, step: op === 'invite' ? 'invite' : 'recovery', token_hash: 'demo' };
}
