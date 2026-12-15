import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROFILE, cleanLinks, contributionWeeks, initials, isSteamProfile, lifeSummary, linkHandle, linkedinEmbedUrl, normalizeLink, parseLinkedInPost, parseLinkedInPosts, profileAccounts,
  projectSummary, repoTheme, repoTitle, safeHref, steamCover, updatedLabel, type ContributionDay, type ProfileData
} from './profile';
import { projectCover } from './projects';
import { toMsg, type InboxRow } from './model';

const ID = '7212345678901234567';

describe('parseLinkedInPost', () => {
  it('lê o link do feed com urn', () => {
    expect(parseLinkedInPost(`https://www.linkedin.com/feed/update/urn:li:activity:${ID}/`))
      .toEqual({ urn: `urn:li:activity:${ID}`, url: `https://www.linkedin.com/feed/update/urn:li:activity:${ID}/` });
  });

  it('lê o link "Copiar link do post"', () => {
    const post = parseLinkedInPost(`https://www.linkedin.com/posts/fulano_react-typescript-activity-${ID}-AbCd?utm_source=share&utm_medium=member_desktop`);
    expect(post?.urn).toBe(`urn:li:activity:${ID}`);
  });

  it('lê o código de incorporar, com share e ugcPost', () => {
    const embed = `<iframe src="https://www.linkedin.com/embed/feed/update/urn:li:share:${ID}" height="593" width="504" frameborder="0" allowfullscreen="" title="Publicação incorporada"></iframe>`;
    expect(parseLinkedInPost(embed)?.urn).toBe(`urn:li:share:${ID}`);
    expect(parseLinkedInPost(`https://br.linkedin.com/feed/update/urn%3Ali%3AugcPost%3A${ID}`)?.urn).toBe(`urn:li:ugcPost:${ID}`);
  });

  it('recusa o que não é post do LinkedIn', () => {
    expect(parseLinkedInPost('')).toBeNull();
    expect(parseLinkedInPost('https://www.linkedin.com/in/fulano/')).toBeNull();
    expect(parseLinkedInPost(`https://evil.example/linkedin.com/feed/update/urn:li:activity:${ID}`)).toBeNull();
    expect(parseLinkedInPost(`http://www.linkedin.com/feed/update/urn:li:activity:${ID}`)).toBeNull();
    expect(parseLinkedInPost(`<iframe src="javascript:alert(1)//urn:li:activity:${ID}">`)).toBeNull();
  });

  it('monta o endereço de incorporar só com urn válido', () => {
    expect(linkedinEmbedUrl(`urn:li:activity:${ID}`)).toBe(`https://www.linkedin.com/embed/feed/update/urn:li:activity:${ID}`);
    expect(linkedinEmbedUrl('urn:li:activity:1"><script>')).toBeNull();
  });
});

describe('links do perfil', () => {
  it('reconhece o tipo de cada link e força https', () => {
    expect(normalizeLink('github.com/fulano')).toEqual({ url: 'https://github.com/fulano', kind: 'github' });
    expect(normalizeLink('http://www.linkedin.com/in/fulano')).toEqual({ url: 'https://www.linkedin.com/in/fulano', kind: 'linkedin' });
    expect(normalizeLink('https://steamcommunity.com/id/fulano')?.kind).toBe('steam');
    expect(normalizeLink('youtu.be/abc')?.kind).toBe('youtube');
    expect(normalizeLink('https://x.com/fulano')?.kind).toBe('x');
    expect(normalizeLink('https://meusite.dev')?.kind).toBe('site');
    expect(normalizeLink('fulano@exemplo.com')).toEqual({ url: 'mailto:fulano@exemplo.com', kind: 'email' });
  });

  it('recusa endereços perigosos ou sem sentido', () => {
    expect(normalizeLink('javascript:alert(1)')).toBeNull();
    expect(normalizeLink('data:text/html,oi')).toBeNull();
    expect(normalizeLink('https://user:senha@exemplo.com')).toBeNull();
    expect(normalizeLink('localhost')).toBeNull();
    expect(normalizeLink('   ')).toBeNull();
  });

  it('safeHref só deixa https e mailto', () => {
    expect(safeHref('https://exemplo.com')).toBe('https://exemplo.com');
    expect(safeHref('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('http://exemplo.com')).toBeNull();
  });

  it('mostra um apelido curto para cada link', () => {
    expect(linkHandle({ kind: 'github', label: '', url: 'https://github.com/fulano' })).toBe('@fulano');
    expect(linkHandle({ kind: 'linkedin', label: '', url: 'https://www.linkedin.com/in/fulano/' })).toBe('/in/fulano');
    expect(linkHandle({ kind: 'email', label: '', url: 'mailto:a@b.co' })).toBe('a@b.co');
    expect(linkHandle({ kind: 'site', label: '', url: 'https://www.meusite.dev/' })).toBe('meusite.dev');
  });

  it('limpa links salvos no banco', () => {
    expect(cleanLinks('nada')).toEqual([]);
    expect(cleanLinks([{ url: 'javascript:alert(1)' }, { url: 'github.com/a', label: '  Meu  ' }, 3])).toEqual([{ kind: 'github', url: 'https://github.com/a', label: 'Meu' }]);
  });

  it('junta contas salvas e as dos bots sem repetir', () => {
    const data: ProfileData = {
      profile: { ...EMPTY_PROFILE, links: [{ kind: 'github', label: '', url: 'https://github.com/fulano' }] },
      github: { fetchedAt: new Date(), data: { url: 'https://github.com/fulano/', blog: 'meusite.dev' } as never },
      steam: { fetchedAt: new Date(), data: { url: 'https://steamcommunity.com/id/fulano/' } as never },
      posts: []
    };
    expect(profileAccounts(data).map((link) => link.kind)).toEqual(['github', 'steam', 'site']);
  });
});

describe('contributionWeeks', () => {
  const days = (start: string, count: number): ContributionDay[] => Array.from({ length: count }, (_, index) => {
    const date = new Date(`${start}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return [date.toISOString().slice(0, 10), 1, 1];
  });

  it('começa a primeira coluna no dia da semana certo', () => {
    const { weeks } = contributionWeeks(days('2026-01-07', 10));
    expect(weeks).toHaveLength(2);
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null]);
    expect(weeks[0][3]?.[0]).toBe('2026-01-07');
    expect(weeks[1]).toHaveLength(7);
    expect(weeks[1].filter(Boolean)).toHaveLength(6);
  });

  it('marca os meses sem colar rótulos', () => {
    const { months } = contributionWeeks(days('2025-12-29', 70));
    expect(months.map((month) => month.label)).toEqual(['jan', 'fev', 'mar']);
    expect(contributionWeeks([])).toEqual({ weeks: [], months: [] });
  });
});

describe('textos', () => {
  it('iniciais e tempo desde a atualização', () => {
    expect(initials('renato de caldas')).toBe('RD');
    expect(initials('')).toBe('?');
    const now = new Date('2026-12-13T12:00:00Z');
    expect(updatedLabel(new Date('2026-12-13T11:59:30Z'), now)).toBe('atualizado agora');
    expect(updatedLabel(new Date('2026-12-13T11:20:00Z'), now)).toBe('atualizado há 40 min');
    expect(updatedLabel(new Date('2026-12-13T09:00:00Z'), now)).toBe('atualizado há 3 h');
    expect(updatedLabel(new Date('2026-12-12T09:00:00Z'), now)).toBe('atualizado há 1 dia');
  });
});

describe('lifeSummary', () => {
  const NOW = new Date('2026-12-13T12:00:00Z');
  const row = (over: Partial<InboxRow>): InboxRow => ({
    id: 'x', bot: 'secretario', kind: 'job', source_key: 'k', title: 't', summary: '', payload: {}, priority: 'normal', status: 'active',
    occurred_at: null, published_at: '2026-12-12T12:00:00Z', read_at: null, saved_at: null, archived_at: null, ...over
  });

  it('resume carreira, código e jogos', () => {
    const messages = [
      row({ id: 'a', payload: { score: 8 }, application_status: 'interview', applied_at: '2026-12-01T12:00:00Z', application_status_at: '2026-12-05T12:00:00Z' }),
      row({ id: 'b', payload: { score: 6 } }),
      row({ id: 'c', bot: 'sentinela', kind: 'security_report', payload: { repositories: 12, dependencies: 340 } }),
      row({ id: 'd', bot: 'sentinela', kind: 'security_alert', payload: { alert_count: 3 } }),
      row({ id: 'e', bot: 'gamer', kind: 'game', payload: { offer: 'wishlist', discount: 50 } }),
      row({ id: 'f', bot: 'gamer', kind: 'game', payload: {} })
    ].map((item) => toMsg(item, NOW));
    const life = lifeSummary(messages, NOW);
    expect(life.career).toMatchObject({ applied: 1, interview: 1, offer: 0, waiting: 1, jobs: 2, bestScore: 8 });
    expect(life.code).toEqual({ repositories: 12, dependencies: 340, alerts: 3 });
    expect(life.games).toEqual({ wishlistOnSale: 1, free: 1 });
    expect(projectSummary(messages)).toEqual({ game: 2, news: 0, security: 12, job: 2 });
  });
});

describe('vários posts de uma vez', () => {
  it('lê links colados e o Shares.csv, sem repetir', () => {
    const csv = [
      'Date,ShareLink,ShareCommentary,SharedUrl,MediaUrl,Visibility',
      `2026-12-01 10:00:00,https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A${ID},"Texto, com vírgula",,,MEMBER_NETWORK`,
      '2026-11-01 10:00:00,"https://www.linkedin.com/feed/update/urn%3Ali%3AugcPost%3A7200000000000000001",oi,,,MEMBER_NETWORK'
    ].join('\n');
    expect(parseLinkedInPosts(csv).map((post) => post.urn)).toEqual([`urn:li:share:${ID}`, 'urn:li:ugcPost:7200000000000000001']);
    const pasted = `https://www.linkedin.com/posts/fulano_meu-post-activity-${ID}-AbCd?utm=1\nhttps://www.linkedin.com/feed/update/urn:li:activity:${ID}/ e https://exemplo.com`;
    expect(parseLinkedInPosts(pasted)).toEqual([{ urn: `urn:li:activity:${ID}`, url: `https://www.linkedin.com/feed/update/urn:li:activity:${ID}/` }]);
    expect(parseLinkedInPosts('nada aqui')).toEqual([]);
  });
});

describe('capas do perfil', () => {
  it('escolhe o desenho do projeto pelo nome e pela descrição', () => {
    expect(repoTheme({ name: 'projeto-alfredos', description: 'Quatro bots no GitHub Actions' })).toBe('logo-alfredos');
    expect(repoTheme({ name: 'seslock-holmes', description: 'Dashboard para eventos do Amazon SES e e-mail' })).toBe('i-mail');
    expect(repoTheme({ name: 'projeto_extensao_vi', description: 'Cifra de blocos simétrica' })).toBe('i-lock');
    expect(repoTheme({ name: 'liac-club', description: 'Hub de portfólio da Liga Acadêmica de Cosmetologia' })).toBe('i-flask');
    expect(repoTheme({ name: 'rencaldas.github.io', description: 'Personal portfolio website' })).toBe('i-user');
    expect(repoTheme({ name: 'Marketplace-Project', description: 'Laravel' })).toBe('i-cart');
    expect(repoTheme({ name: 'qualquer', description: '' })).toBe('i-code');
  });

  it('deixa o nome legível e monta a capa da Steam só com appid válido', () => {
    expect(repoTitle('projeto-alfredos')).toBe('Projeto Alfredos');
    expect(repoTitle('projeto_extensao_vi')).toBe('Projeto Extensao Vi');
    expect(steamCover('367520')).toBe('https://cdn.cloudflare.steamstatic.com/steam/apps/367520/header.jpg');
    expect(steamCover('../x')).toBeNull();
  });
});

describe('conta da Steam', () => {
  const steam = { id: '76561190000000000', url: 'https://steamcommunity.com/profiles/76561190000000000', custom_url: 'Fulano' };
  it('reconhece o perfil pelo número e pelo endereço personalizado', () => {
    expect(isSteamProfile({ kind: 'steam', label: '', url: `${steam.url}/` }, steam)).toBe(true);
    expect(isSteamProfile({ kind: 'steam', label: '', url: 'https://steamcommunity.com/id/fulano' }, steam)).toBe(true);
    expect(isSteamProfile({ kind: 'steam', label: '', url: 'https://steamcommunity.com/id/outro' }, steam)).toBe(false);
    expect(isSteamProfile({ kind: 'steam', label: '', url: 'https://store.steampowered.com/' }, { ...steam, custom_url: '' })).toBe(false);
  });
});

describe('prints dos projetos', () => {
  it('acha o print sem ligar para maiúsculas e ignora o resto', () => {
    expect(projectCover({ name: 'Marketplace-Project' })?.print).toBe('marketplace.webp');
    expect(projectCover({ name: 'liac-club' })?.title).toBe('LIAC Club');
    expect(projectCover({ name: 'constructor' })).toBeNull();
    expect(projectCover({ name: 'outro' })).toBeNull();
  });
});
