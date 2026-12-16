import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { LABELS, plural, type BotKey, type Msg } from '../lib/model';
import {
  LINK_LABEL, MAX_LINKS, contributionWeeks, isSteamProfile, lifeSummary, linkHandle, linkedinEmbedUrl, normalizeLink, parseLinkedInPosts, profileAccounts, projectSummary,
  repoTheme, repoTitle, safeHref, shortDate, sinceLabel, steamCover, updatedLabel,
  type GithubSnapshot, type LinkKind, type LinkedinPost, type ProfileData, type ProfileLink, type ProfileRow, type RepoCard, type SteamGame, type SteamSnapshot
} from '../lib/profile';
import { useAddPosts, useProfile, useRemovePost, useSaveProfile } from '../lib/profileData';
import { APPLICATIONS_PATH, pathFor } from '../lib/routes';
import { appLayout } from '../lib/native';
import { projectCover, type ProjectCover } from '../lib/projects';
import { Avatar } from './Avatar';
import { Carousel } from './Carousel';
import { Badge, DashEmpty, Icon, SectionHead, useConfirm, useToast } from './ui';

const BRAND_ICON: Record<LinkKind, string> = {
  github: 'br-github', linkedin: 'br-linkedin', steam: 'br-steam', email: 'i-mail', instagram: 'br-instagram', youtube: 'br-youtube', x: 'br-x', whatsapp: 'br-whatsapp', site: 'i-globe'
};

const number = (value: number) => new Intl.NumberFormat('pt-BR').format(value);
const hours = (value: number) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)} h`;

/** Imagem que tenta os endereços em ordem e, se nenhum abrir, mostra a arte de reserva. */
function Cover({ sources, fallback, className }: { sources: (string | null | undefined)[]; fallback: ReactNode; className?: string }) {
  const list = sources.filter((src): src is string => Boolean(src && /^https:\/\//.test(src)));
  const [index, setIndex] = useState(0);
  if (index >= list.length) return <>{fallback}</>;
  return <img className={className} src={list[index]} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setIndex(index + 1)} />;
}

function ExternalLink({ href, className, children, label, style }: { href: string; className?: string; children: ReactNode; label?: string; style?: CSSProperties }) {
  const safe = safeHref(href);
  if (!safe) return <span className={className} style={style}>{children}</span>;
  return <a className={className} style={style} href={safe} target="_blank" rel="noopener noreferrer" aria-label={label}>{children}</a>;
}

const PROJECT_BOTS: { bot: BotKey; text: (value: number) => string }[] = [
  { bot: 'game', text: (value) => plural(value, 'oferta achada', 'ofertas achadas') },
  { bot: 'news', text: (value) => plural(value, 'notícia resumida', 'notícias resumidas') },
  { bot: 'security', text: (value) => plural(value, 'repositório vigiado', 'repositórios vigiados') },
  { bot: 'job', text: (value) => plural(value, 'vaga garimpada', 'vagas garimpadas') }
];

function ProjectBanner({ messages, repoUrl, onEdit }: { messages: Msg[]; repoUrl?: string; onEdit: () => void }) {
  const navigate = useNavigate();
  const summary = projectSummary(messages);
  return (
    <div className="profile-banner">
      <img className="banner-figure" src="/assets/alfredo.webp" alt="" width="569" height="560" />
      <div className="banner-copy">
        <h2>Quatro robôs trabalhando por mim, todo dia</h2>
        <p>Rodam sozinhos no GitHub Actions e publicam numa caixa de entrada própria: web, PWA e Android com push. Supabase, Firebase e Cloudflare, custo R$ 0 por mês.</p>
        <ul className="banner-bots">
          {PROJECT_BOTS.map(({ bot, text }) => (
            <li key={bot}>
              <button type="button" className={`banner-bot bot-${bot}`} onClick={() => navigate(pathFor(bot))}>
                <Badge bot={bot} size="sm" />
                <span><strong>{LABELS[bot]}</strong><small>{text(summary[bot])}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="banner-actions">
        {repoUrl && <ExternalLink className="banner-btn" href={repoUrl}><Icon name="br-github" /><span>Ver o código</span></ExternalLink>}
        <button type="button" className="banner-btn" onClick={onEdit} title="Editar nome, bio e links" aria-label="Editar nome, bio e links"><Icon name="i-edit" /></button>
      </div>
    </div>
  );
}

function Hero({ data, messages, onEdit }: { data: ProfileData; messages: Msg[]; onEdit: () => void }) {
  const github = data.github?.data;
  const name = data.profile.display_name || github?.name || github?.login || 'Seu perfil';
  const headline = data.profile.headline || github?.bio || 'Conte em uma linha o que você faz';
  const location = data.profile.location || github?.location || '';
  const contributions = github?.contributions;
  const project = [...(github?.repos ?? []), ...(github?.recent ?? [])].find((repo) => /alfredos/i.test(repo.name));
  const stats = [
    contributions ? { value: number(contributions.total), label: 'contribuições no ano' } : null,
    github ? { value: number(github.public_repos), label: 'repositórios' } : null,
    github ? { value: number(github.stars), label: 'estrelas' } : null,
    github ? { value: number(github.followers), label: 'seguidores' } : null,
    data.posts.length ? { value: number(data.posts.length), label: data.posts.length === 1 ? 'post no LinkedIn' : 'posts no LinkedIn' } : null
  ].filter((item): item is { value: string; label: string } => Boolean(item));
  return (
    <section className="profile-hero" aria-labelledby="perfil-nome">
      <ProjectBanner messages={messages} repoUrl={project?.url} onEdit={onEdit} />
      <div className="profile-hero-body">
        <Avatar src={github?.avatar} name={name} className="profile-avatar" />
        <div className="profile-id">
          <h1 id="perfil-nome">{name}</h1>
          <p className="profile-headline">{headline}</p>
          <p className="profile-meta">
            {location && <span><Icon name="i-pin" />{location}</span>}
            {github?.created_at && <span><Icon name="br-github" />No GitHub {sinceLabel(github.created_at)}</span>}
            {contributions && contributions.streak > 0 && <span className="streak"><Icon name="i-flame" />{plural(contributions.streak, 'dia seguido', 'dias seguidos')} programando</span>}
          </p>
        </div>
      </div>
      {data.profile.bio && <p className="profile-bio">{data.profile.bio}</p>}
      {stats.length > 0 && (
        <dl className="profile-stats">
          {stats.map((stat) => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}
        </dl>
      )}
    </section>
  );
}

function ProfileEditor({ profile, onClose }: { profile: ProfileRow; onClose: () => void }) {
  const save = useSaveProfile();
  const toast = useToast();
  const [draft, setDraft] = useState<ProfileRow>(profile);
  const [newLink, setNewLink] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [linkError, setLinkError] = useState('');
  const field = (key: 'display_name' | 'headline' | 'location' | 'bio') => (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value });

  const addLink = () => {
    const normal = normalizeLink(newLink);
    if (!normal) { setLinkError('Não reconheci esse link. Cole um endereço que começa com https:// ou um e-mail.'); return; }
    if (draft.links.length >= MAX_LINKS) { setLinkError(`Cabem até ${MAX_LINKS} links.`); return; }
    if (draft.links.some((link) => link.url === normal.url)) { setLinkError('Esse link já está na lista.'); return; }
    setDraft({ ...draft, links: [...draft.links, { ...normal, label: newLabel.trim().slice(0, 60) }] });
    setNewLink(''); setNewLabel(''); setLinkError('');
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ ...draft, display_name: draft.display_name.trim(), headline: draft.headline.trim(), location: draft.location.trim(), bio: draft.bio.trim() }, {
      onSuccess: () => { toast('Perfil salvo'); onClose(); },
      onError: () => toast('Não consegui salvar o perfil. Tente de novo.')
    });
  };

  return (
    <form className="profile-editor settings-card" onSubmit={submit} aria-labelledby="perfil-editar">
      <h2 id="perfil-editar">Editar nome, bio e links</h2>
      <p className="settings-hint">O topo do Perfil já vem do seu GitHub. Use isto para trocar o que aparece lá e para ligar as contas que os robôs não acham sozinhos, como LinkedIn, e-mail e portfólio.</p>
      <div className="profile-fields">
        <label>Nome<input value={draft.display_name} maxLength={80} onChange={field('display_name')} autoComplete="name" /></label>
        <label>Onde você está<input value={draft.location} maxLength={80} onChange={field('location')} placeholder="Cidade, país" /></label>
        <label className="wide">Uma linha sobre você<input value={draft.headline} maxLength={160} onChange={field('headline')} placeholder="Ex.: Desenvolvedor front-end em busca da primeira vaga" /></label>
        <label className="wide">Sobre<textarea value={draft.bio} maxLength={1500} rows={4} onChange={field('bio')} placeholder="O que você faz, o que estuda, o que procura" /></label>
      </div>
      <fieldset className="profile-links-edit">
        <legend>Contas e links</legend>
        {draft.links.length === 0 && <p className="settings-hint-flat">Nenhum link ainda. GitHub e Steam entram sozinhos quando os robôs rodam.</p>}
        <ul>
          {draft.links.map((link) => (
            <li key={link.url} className={`brand-${link.kind}`}>
              <span className="link-mark" aria-hidden="true"><Icon name={BRAND_ICON[link.kind]} /></span>
              <span><strong>{link.label || LINK_LABEL[link.kind]}</strong><small>{linkHandle(link)}</small></span>
              <button type="button" className="icon-btn" aria-label={`Tirar ${link.label || LINK_LABEL[link.kind]}`}
                onClick={() => setDraft({ ...draft, links: draft.links.filter((item) => item.url !== link.url) })}><Icon name="i-trash" /></button>
            </li>
          ))}
        </ul>
        <div className="profile-link-add">
          <label>Link ou e-mail<input value={newLink} onChange={(event) => { setNewLink(event.target.value); setLinkError(''); }} placeholder="https://www.linkedin.com/in/voce"
            inputMode="url" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addLink(); } }} aria-invalid={Boolean(linkError)} aria-describedby="perfil-link-erro" /></label>
          <label>Nome (opcional)<input value={newLabel} maxLength={60} onChange={(event) => setNewLabel(event.target.value)} placeholder="Ex.: Portfólio" /></label>
          <button type="button" className="toolbar-btn" onClick={addLink} disabled={!newLink.trim()}><Icon name="i-plus" />Adicionar</button>
        </div>
        <p id="perfil-link-erro" className="form-error" role="alert" hidden={!linkError}>{linkError}</p>
      </fieldset>
      <div className="settings-actions">
        <button type="submit" className="primary-btn" disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" className="toolbar-btn" onClick={onClose}>Cancelar</button>
      </div>
    </form>
  );
}

interface NavItem { id: string; label: string; note: string; icon: string; accent: string }

/** Botões das partes do perfil: ocupam a largura toda e acendem a parte que está na tela. */
function SectionNav({ items }: { items: NavItem[] }) {
  const [active, setActive] = useState(items[0]?.id);
  const ids = items.map((item) => item.id).join(' ');
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: '-35% 0px -60% 0px' });
    ids.split(' ').forEach((id) => { const el = document.getElementById(id); if (el) observer.observe(el); });
    return () => observer.disconnect();
  }, [ids]);
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.topbar');
    if (!bar) return;
    const measure = () => document.documentElement.style.setProperty('--topbar-h', `${bar.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);
  const jump = (id: string) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <nav className="profile-jump" aria-label="Partes do perfil">
      {items.map((item) => (
        <button key={item.id} type="button" className={`jump-btn${active === item.id ? ' active' : ''}`} style={{ '--accent': item.accent } as CSSProperties}
          aria-current={active === item.id ? 'true' : undefined} onClick={() => jump(item.id)}>
          <span className="jump-icon"><Icon name={item.icon} /></span>
          <span className="jump-copy"><strong>{item.label}</strong><small>{item.note}</small></span>
        </button>
      ))}
    </nav>
  );
}

function ContributionGraph({ github }: { github: GithubSnapshot }) {
  const scroller = useRef<HTMLDivElement>(null);
  const contributions = github.contributions!;
  const { weeks, months } = contributionWeeks(contributions.days);
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth; }, [weeks.length]);
  const cell = 11;
  const step = 14;
  const left = 28;
  const top = 18;
  const width = left + weeks.length * step;
  return (
    <figure className="contrib">
      <div className="contrib-scroll" ref={scroller} tabIndex={0} aria-label="Gráfico de contribuições, role para os lados">
        <svg viewBox={`0 0 ${width} ${top + 7 * step}`} style={{ minWidth: width }} role="img"
          aria-label={`${number(contributions.total)} contribuições no último ano`}>
          {months.map((month) => <text key={`${month.label}-${month.col}`} className="contrib-label" x={left + month.col * step} y={11}>{month.label}</text>)}
          {['seg', 'qua', 'sex'].map((day, index) => <text key={day} className="contrib-label" x={0} y={top + (1 + index * 2) * step + 9}>{day}</text>)}
          {weeks.map((week, col) => week.map((day, row) => day && (
            <rect key={day[0]} className={`lv${Math.min(4, Math.max(0, day[1]))}`} x={left + col * step} y={top + row * step} width={cell} height={cell} rx={2.5}>
              <title>{`${day[2] === 1 ? '1 contribuição' : `${number(day[2])} contribuições`} em ${shortDate(day[0])}`}</title>
            </rect>
          )))}
        </svg>
      </div>
      <figcaption>
        <span>{number(contributions.total)} contribuições no último ano</span>
        <span className="contrib-legend" aria-hidden="true">Menos{[0, 1, 2, 3, 4].map((level) => <i key={level} className={`lv${level}`} />)}Mais</span>
      </figcaption>
    </figure>
  );
}

function RepoArt({ repo }: { repo: RepoCard }) {
  const theme = repoTheme(repo);
  if (theme === 'logo-alfredos') {
    return (
      <span className="repo-art is-alfredos" aria-hidden="true">
        <span className="repo-art-bots">{(['game', 'news', 'security', 'job'] as BotKey[]).map((bot) => <Badge key={bot} bot={bot} size="sm" />)}</span>
        <img src="/assets/alfredo.webp" alt="" loading="lazy" />
      </span>
    );
  }
  return (
    <span className="repo-art" aria-hidden="true">
      <span className="repo-art-name">{repoTitle(repo.name)}</span>
      <span className="repo-art-icon"><Icon name={theme} /></span>
    </span>
  );
}

/** Print da página do projeto numa janela inclinada, com os ícones do que ele faz. */
function PrintArt({ cover }: { cover: ProjectCover }) {
  return (
    <span className="repo-art has-print" style={{ '--tone': cover.tones[0], '--deep': cover.tones[1] } as CSSProperties} aria-hidden="true">
      <span className={`print-window ${cover.frame}`}>
        <span className="print-bar"><i /><i /><i /><b>{cover.address}</b></span>
        <img src={`/assets/projetos/${cover.print}`} alt="" width="800" height="500" loading="lazy" draggable={false} />
      </span>
      <span className="repo-art-bots">{cover.icons.map(({ icon, color }) => <span key={icon} className="print-icon" style={{ background: color }}><Icon name={icon} /></span>)}</span>
    </span>
  );
}

function ProjectCard({ repo, pinned }: { repo: RepoCard; pinned: boolean }) {
  const cover = projectCover(repo);
  const title = cover?.title ?? repoTitle(repo.name);
  return (
    <ExternalLink className="repo-card" href={repo.url} style={{ '--lang': repo.color || '#3f8dec' } as CSSProperties}>
      <span className="repo-cover">
        <Cover sources={[repo.image]} fallback={cover ? <PrintArt cover={cover} /> : <RepoArt repo={repo} />} />
        {repo.language && <span className="repo-lang"><i />{repo.language}</span>}
      </span>
      <span className="repo-copy">
        <span className="mini-kicker">{pinned ? 'Fixado no GitHub' : 'Em destaque'}{repo.stars > 0 && <> · <Icon name="i-star" />{number(repo.stars)}</>}</span>
        <strong>{title}</strong>
        <small>{repo.description || 'Sem descrição no GitHub.'}</small>
        <span className="repo-foot">
          {repo.pushed_at ? <span><Icon name="i-clock" />mexido em {shortDate(repo.pushed_at.slice(0, 10))}</span> : <span />}
          <span className="repo-cta">Abrir <Icon name="i-external" /></span>
        </span>
      </span>
    </ExternalLink>
  );
}

function GithubSection({ github, fetchedAt }: { github: GithubSnapshot | null; fetchedAt?: Date }) {
  if (!github) {
    return (
      <section className="dash-section" id="perfil-github" aria-labelledby="perfil-github-title">
        <SectionHead id="perfil-github-title" title="GitHub" note="Contribuições, linguagens e projetos" />
        <DashEmpty icon="br-github" title="Ainda não busquei seu GitHub"
          text="O robô do Perfil roda a cada 3 horas no GitHub Actions. Na primeira execução, seu gráfico de contribuições e seus projetos aparecem aqui." />
      </section>
    );
  }
  const contributions = github.contributions;
  const totalRepos = github.languages.reduce((sum, item) => sum + item.repos, 0) || 1;
  const facts = contributions ? [
    { label: 'Sequência atual', value: plural(contributions.streak, 'dia', 'dias') },
    { label: 'Maior sequência', value: plural(contributions.longest, 'dia', 'dias') },
    { label: 'Dias com commit', value: number(contributions.active_days) },
    { label: 'Melhor dia', value: contributions.best ? `${number(contributions.best.count)} em ${shortDate(contributions.best.date)}` : '—' }
  ] : [];
  return (
    <section className="dash-section" id="perfil-github" aria-labelledby="perfil-github-title">
      <SectionHead id="perfil-github-title" title="GitHub" note={fetchedAt ? `@${github.login} · ${updatedLabel(fetchedAt)}` : `@${github.login}`}
        action={<ExternalLink className="filter-btn profile-out" href={github.url}>Abrir GitHub <Icon name="i-external" /></ExternalLink>} />
      <div className="gh-card">
        {contributions ? <ContributionGraph github={github} /> : <p className="settings-hint-flat">Não consegui ler o gráfico de contribuições desta vez.</p>}
        {facts.length > 0 && (
          <dl className="gh-facts">
            {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
          </dl>
        )}
      </div>
      {github.languages.length > 0 && (
        <div className="lang-block">
          <h3>Linguagens nos seus projetos</h3>
          <div className="lang-bar" role="img" aria-label={github.languages.map((item) => `${item.name}: ${plural(item.repos, 'projeto', 'projetos')}`).join(', ')}>
            {github.languages.map((item) => <span key={item.name} style={{ flexGrow: item.repos, background: item.color }} />)}
          </div>
          <ul className="lang-list">
            {github.languages.map((item) => (
              <li key={item.name}><i style={{ background: item.color }} />{item.name}<small>{Math.round((item.repos / totalRepos) * 100)}%</small></li>
            ))}
          </ul>
        </div>
      )}
      {github.repos.length > 0 && (
        <>
          <h3 className="profile-sub">{github.pinned ? 'Projetos fixados' : 'Projetos em destaque'}</h3>
          <div className="carousel-shelf profile-shelf">
            <Carousel label={github.pinned ? 'projetos fixados' : 'projetos em destaque'}>
              {github.repos.slice(0, 6).map((repo) => <ProjectCard key={repo.url} repo={repo} pinned={github.pinned} />)}
            </Carousel>
          </div>
        </>
      )}
    </section>
  );
}

function LinkedinEmbed({ post, onRemove }: { post: LinkedinPost; onRemove: () => void }) {
  const src = linkedinEmbedUrl(post.urn);
  return (
    <article className="li-post">
      {src
        ? <iframe src={src} title="Post do LinkedIn" loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
        : <p className="settings-hint-flat">Não consigo mostrar este post.</p>}
      <footer>
        <ExternalLink className="li-open" href={post.url}>Abrir no LinkedIn <Icon name="i-external" /></ExternalLink>
        <button type="button" className="icon-btn" aria-label="Tirar este post do Perfil" onClick={onRemove} disabled={post.id.startsWith('novo-')}><Icon name="i-trash" /></button>
      </footer>
    </article>
  );
}

function LinkedinAdd({ posts, onDone }: { posts: LinkedinPost[]; onDone: () => void }) {
  const add = useAddPosts();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const save = (text: string) => {
    const known = new Set(posts.map((post) => post.urn));
    const found = parseLinkedInPosts(text);
    const fresh = found.filter((post) => !known.has(post.urn)).slice(0, Math.max(0, 100 - posts.length));
    if (!found.length) { setError('Não achei nenhum post aí. Cole links de posts do LinkedIn ou escolha o arquivo Shares.csv.'); return; }
    if (!fresh.length) { setError(found.length === 1 ? 'Esse post já está no seu Perfil.' : 'Esses posts já estão no seu Perfil.'); return; }
    add.mutate(fresh, {
      onSuccess: () => { toast(fresh.length === 1 ? 'Post adicionado' : `${fresh.length} posts adicionados`); setValue(''); onDone(); },
      onError: () => toast('Não consegui adicionar. Tente de novo.')
    });
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('Esse arquivo é grande demais. Use o Shares.csv da exportação do LinkedIn.'); return; }
    save(await file.text());
  };

  return (
    <form className="li-add" onSubmit={(event) => { event.preventDefault(); save(value); }}>
      <label htmlFor="perfil-li-link">Cole um ou vários links de posts seus</label>
      <textarea id="perfil-li-link" value={value} rows={3} onChange={(event) => { setValue(event.target.value); setError(''); }}
        placeholder={'https://www.linkedin.com/posts/…\nhttps://www.linkedin.com/feed/update/urn:li:activity:…'} aria-invalid={Boolean(error)} aria-describedby="perfil-li-erro perfil-li-dica" />
      <div className="li-add-actions">
        <button type="submit" className="primary-btn" disabled={!value.trim() || add.isPending}><Icon name="i-plus" />Adicionar</button>
        <label className="toolbar-btn li-file"><Icon name="i-upload" />Importar Shares.csv<input type="file" accept=".csv,text/csv" onChange={readFile} /></label>
      </div>
      <p id="perfil-li-dica" className="settings-hint-flat">Para trazer todos de uma vez: LinkedIn › Configurações › Privacidade dos dados › Obter uma cópia dos seus dados › Publicações. O arquivo Shares.csv chega por e-mail.</p>
      <p id="perfil-li-erro" className="form-error" role="alert" hidden={!error}>{error}</p>
    </form>
  );
}

function LinkedinSection({ posts, profileUrl }: { posts: LinkedinPost[]; profileUrl?: string }) {
  const remove = useRemovePost();
  const toast = useToast();
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);

  const removePost = async (post: LinkedinPost) => {
    const ok = await confirm({ title: 'Tirar este post do Perfil?', message: 'O post continua no LinkedIn. Só sai daqui.', confirmLabel: 'Tirar' });
    if (ok) remove.mutate(post.id, { onError: () => toast('Não consegui tirar o post. Tente de novo.') });
  };

  return (
    <section className="dash-section" id="perfil-linkedin" aria-labelledby="perfil-linkedin-title">
      <SectionHead id="perfil-linkedin-title" title="LinkedIn" note="Seus posts, do jeito que aparecem lá"
        action={(
          <span className="section-actions">
            <button type="button" className="filter-btn" aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon name={adding ? 'i-close' : 'i-plus'} />{adding ? 'Fechar' : 'Adicionar posts'}</button>
            {profileUrl && <ExternalLink className="filter-btn profile-out" href={profileUrl}>Abrir LinkedIn <Icon name="i-external" /></ExternalLink>}
          </span>
        )} />
      {(adding || posts.length === 0) && <LinkedinAdd posts={posts} onDone={() => setAdding(false)} />}
      {posts.length === 0
        ? <DashEmpty icon="br-linkedin" title="Nenhum post por aqui ainda"
            text="O LinkedIn bloqueia qualquer robô que tente ler seus posts e não libera essa leitura para apps pessoais. Por isso eles entram por aqui: cole os links ou importe o Shares.csv uma vez só." />
        : (
          <div className="carousel-shelf profile-shelf">
            <Carousel label="posts do LinkedIn">
              {posts.map((post) => <LinkedinEmbed key={post.id} post={post} onRemove={() => removePost(post)} />)}
            </Carousel>
          </div>
        )}
    </section>
  );
}

function AccountsSection({ accounts, steam, onEdit }: { accounts: ProfileLink[]; steam?: SteamSnapshot; onEdit: () => void }) {
  return (
    <section className="dash-section" id="perfil-contas" aria-labelledby="perfil-contas-title">
      <SectionHead id="perfil-contas-title" title="Contas e links" note="Onde mais você está"
        action={<button type="button" className="filter-btn" onClick={onEdit}><Icon name="i-plus" />Adicionar conta</button>} />
      {accounts.length === 0
        ? <DashEmpty icon="i-link" title="Nenhuma conta ligada" text="Toque em Adicionar conta e cole seus links: LinkedIn, portfólio, e-mail, Instagram, YouTube." />
        : (
          <div className="profile-rail accounts">
            {accounts.map((link) => {
              const player = steam && isSteamProfile(link, steam) ? steam : null;
              return (
              <ExternalLink key={link.url} className={`week-item brand-card brand-${link.kind}`} href={link.url}>
                <span className="week-art" aria-hidden="true"><Icon name={BRAND_ICON[link.kind]} /></span>
                <span className="week-label">
                  <span className="brand-mark" aria-hidden="true"><Icon name={BRAND_ICON[link.kind]} /></span>
                  <span><span className="who">{link.kind === 'site' ? 'Site' : link.kind === 'email' ? 'Contato' : 'Conta'}</span><strong>{link.label || LINK_LABEL[link.kind]}</strong></span>
                </span>
                {player
                  ? <span className="brand-player"><Avatar src={player.avatar} name={player.name} className="brand-avatar" /><span className="brand-handle">{player.name}</span></span>
                  : <span className="brand-handle">{linkHandle(link)}</span>}
                <span className="week-note">{link.kind === 'email' ? 'Escrever' : 'Abrir'} <Icon name="i-external" /></span>
              </ExternalLink>
              );
            })}
          </div>
        )}
    </section>
  );
}

interface RailCard { bot: BotKey; who: string; value: string; title: string; note: string; to: string; warn?: boolean }

function BotRail({ cards }: { cards: RailCard[] }) {
  const navigate = useNavigate();
  return (
    <div className="profile-rail">
      {cards.map((card) => (
        <button key={card.title} type="button" className={`week-item bot-${card.bot}${card.warn ? ' warn' : ''}`} onClick={() => navigate(card.to)}>
          <span className="week-art" aria-hidden="true"><svg><use href={`#b-${card.bot}`} /></svg></span>
          <span className="week-label"><Badge bot={card.bot} /><span><span className="who">{card.who}</span><strong>{LABELS[card.bot]}</strong></span></span>
          <strong className="week-value">{card.value}</strong>
          <span className="week-title">{card.title}</span>
          <span className="week-note">{card.note}</span>
        </button>
      ))}
    </div>
  );
}

function CareerSection({ messages }: { messages: Msg[] }) {
  const navigate = useNavigate();
  const life = lifeSummary(messages);
  const { career, code } = life;
  const cards: RailCard[] = [
    { bot: 'job', who: 'Candidaturas', value: number(career.applied), title: career.applied === 1 ? 'candidatura enviada' : 'candidaturas enviadas',
      note: `${plural(career.interview, 'entrevista', 'entrevistas')} · ${plural(career.offer, 'proposta', 'propostas')}`, to: APPLICATIONS_PATH },
    { bot: 'job', who: 'Vagas', value: number(career.waiting), title: career.waiting === 1 ? 'vaga esperando você' : 'vagas esperando você',
      note: career.bestScore ? `Melhor aderência: ${career.bestScore}/10` : 'Nenhuma vaga avaliada ainda', to: pathFor('job') },
    { bot: 'security', who: 'Código', value: number(code.repositories), title: code.repositories === 1 ? 'repositório vigiado' : 'repositórios vigiados',
      note: plural(code.dependencies, 'dependência conferida', 'dependências conferidas'), to: pathFor('security') },
    { bot: 'security', who: 'Alertas', value: number(code.alerts), title: code.alerts === 1 ? 'alerta aberto' : 'alertas abertos',
      note: code.alerts ? 'Vale dar uma olhada' : 'Tudo em dia', to: pathFor('security'), warn: code.alerts > 0 }
  ];
  return (
    <section className="dash-section" id="perfil-carreira" aria-labelledby="perfil-carreira-title">
      <SectionHead id="perfil-carreira-title" title="Carreira" note="Vagas, candidaturas e o código que o Sentinela vigia"
        action={<button type="button" className="filter-btn" onClick={() => navigate(APPLICATIONS_PATH)}>Ver candidaturas</button>} />
      <BotRail cards={cards} />
      {career.followUp > 0 && (
        <p className="life-note bot-job"><Icon name="i-job" />{plural(career.followUp, 'candidatura pede', 'candidaturas pedem')} follow-up.</p>
      )}
    </section>
  );
}

function SteamGameCard({ game, max, rank }: { game: SteamGame; max: number; rank: number }) {
  const art = <span className="steam-cover-art" aria-hidden="true"><Icon name="br-steam" /></span>;
  return (
    <ExternalLink className="steam-card-game" href={game.url}>
      <span className="steam-cover">
        <Cover sources={[steamCover(game.appid), game.image]} fallback={art} />
        {game.hours_2wk > 0 && <span className="steam-recent"><Icon name="i-clock" />{hours(game.hours_2wk)} em 2 semanas</span>}
      </span>
      <span className="steam-copy">
        <span className="mini-kicker">{rank === 0 ? 'Mais jogado agora' : `${rank + 1}º mais jogado`}</span>
        <strong>{game.name}</strong>
        <span className="steam-hours"><b>{hours(game.hours_total)}</b> no total</span>
        <span className="steam-bar" aria-hidden="true"><i style={{ width: `${Math.max(4, Math.round((game.hours_total / (max || 1)) * 100))}%` }} /></span>
      </span>
    </ExternalLink>
  );
}

function SteamPanel({ steam, fetchedAt }: { steam: SteamSnapshot; fetchedAt: Date }) {
  const games = steam.games.filter((game) => game.hours_2wk > 0 || game.hours_total > 0);
  const max = Math.max(0, ...games.map((game) => game.hours_total));
  return (
    <div className="steam-panel">
      <div className="steam-head">
        <Avatar src={steam.avatar} name={steam.name} className="steam-avatar" />
        <span>
          <strong>{steam.name}</strong>
          <small>{[steam.member_since ? `Na Steam desde ${steam.member_since}` : '', updatedLabel(fetchedAt)].filter(Boolean).join(' · ')}</small>
        </span>
        <ExternalLink className="filter-btn profile-out" href={steam.url}><Icon name="br-steam" />Abrir Steam</ExternalLink>
      </div>
      {!steam.public && <p className="settings-hint-flat">Seu perfil da Steam está privado. Deixe os detalhes de jogos públicos para eu ver suas horas.</p>}
      {games.length > 0 && (
        <div className="carousel-shelf profile-shelf">
          <Carousel label="jogos da Steam">
            {games.map((game, index) => <SteamGameCard key={game.appid || game.name} game={game} max={max} rank={index} />)}
          </Carousel>
        </div>
      )}
    </div>
  );
}

function GamesSection({ steam, fetchedAt, messages }: { steam: SteamSnapshot | null; fetchedAt?: Date; messages: Msg[] }) {
  const navigate = useNavigate();
  const life = lifeSummary(messages);
  const cards: RailCard[] = [
    { bot: 'game', who: 'Desejos', value: steam?.wishlist == null ? '—' : number(steam.wishlist), title: 'jogos na lista de desejos', note: 'Na sua Steam', to: pathFor('game') },
    { bot: 'game', who: 'Promoção', value: number(life.games.wishlistOnSale), title: life.games.wishlistOnSale === 1 ? 'jogo da lista em promoção' : 'jogos da lista em promoção', note: 'Agora, em qualquer loja', to: pathFor('game') },
    { bot: 'game', who: 'Grátis', value: number(life.games.free), title: life.games.free === 1 ? 'jogo grátis para pegar' : 'jogos grátis para pegar', note: 'Epic, Steam, GOG e mais', to: pathFor('game') }
  ];
  return (
    <section className="dash-section" id="perfil-jogos" aria-labelledby="perfil-jogos-title">
      <SectionHead id="perfil-jogos-title" title="Jogos" note="Sua Steam e o que o Gamer achou para você"
        action={<button type="button" className="filter-btn" onClick={() => navigate(pathFor('game'))}>Ver no Gamer</button>} />
      <BotRail cards={cards} />
      {steam && fetchedAt
        ? <SteamPanel steam={steam} fetchedAt={fetchedAt} />
        : <DashEmpty icon="br-steam" title="Steam ainda não ligada" text="Coloque seu perfil da Steam na variável STEAM_PERFIL do repositório e o robô do Perfil traz seus jogos mais jogados." />}
    </section>
  );
}

export function Profile({ messages }: { messages: Msg[] }) {
  const query = useProfile();
  const [editing, setEditing] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const openEditor = () => {
    setEditing(true);
    requestAnimationFrame(() => editor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  if (query.isPending) return <div className="empty state-box"><h3>Montando seu perfil…</h3></div>;
  if (query.isError) {
    return (
      <div className="empty state-box">
        <Icon name="i-close" /><h3>Não consegui carregar o perfil</h3>
        <p>Confira a conexão e tente de novo.</p>
        <button className="primary-btn" type="button" onClick={() => query.refetch()}>Tentar de novo</button>
      </div>
    );
  }

  const data = query.data;
  const accounts = profileAccounts(data);
  const linkedin = accounts.find((link) => link.kind === 'linkedin')?.url;
  const github = data.github?.data;
  const life = lifeSummary(messages);
  const nav: NavItem[] = [
    { id: 'perfil-github', label: 'GitHub', icon: 'br-github', accent: '#40c463',
      note: github?.contributions ? `${number(github.contributions.total)} contribuições` : github ? `@${github.login}` : 'Projetos e código' },
    { id: 'perfil-linkedin', label: 'LinkedIn', icon: 'br-linkedin', accent: '#0a66c2', note: data.posts.length ? plural(data.posts.length, 'post', 'posts') : 'Seus posts' },
    { id: 'perfil-contas', label: 'Contas', icon: 'i-link', accent: '#f59e0b', note: accounts.length ? plural(accounts.length, 'conta', 'contas') : 'Seus links' },
    { id: 'perfil-carreira', label: 'Carreira', icon: 'i-job', accent: '#20c27b', note: plural(life.career.applied, 'candidatura', 'candidaturas') },
    { id: 'perfil-jogos', label: 'Jogos', icon: 'i-game', accent: '#ff4fa8', note: data.steam ? plural(data.steam.data.games.length, 'jogo recente', 'jogos recentes') : 'Steam e ofertas' }
  ];
  return (
    <div className={`profile${appLayout ? ' is-native' : ''}`}>
      <Hero data={data} messages={messages} onEdit={openEditor} />
      <div ref={editor} className="profile-editor-slot">{editing && <ProfileEditor profile={data.profile} onClose={() => setEditing(false)} />}</div>
      <SectionNav items={nav} />
      <GithubSection github={github ?? null} fetchedAt={data.github?.fetchedAt} />
      <LinkedinSection posts={data.posts} profileUrl={linkedin} />
      <AccountsSection accounts={accounts} steam={data.steam?.data} onEdit={openEditor} />
      <CareerSection messages={messages} />
      <GamesSection steam={data.steam?.data ?? null} fetchedAt={data.steam?.fetchedAt} messages={messages} />
    </div>
  );
}
