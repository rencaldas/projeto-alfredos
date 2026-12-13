import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { plural, type Msg } from '../lib/model';
import {
  LINK_LABEL, MAX_LINKS, contributionWeeks, initials, lifeSummary, linkHandle, linkedinEmbedUrl, normalizeLink, parseLinkedInPost, profileAccounts,
  safeHref, shortDate, sinceLabel, updatedLabel, type GithubSnapshot, type LinkKind, type LinkedinPost, type ProfileData, type ProfileLink, type ProfileRow, type SteamSnapshot
} from '../lib/profile';
import { useAddPost, useProfile, useRemovePost, useSaveProfile } from '../lib/profileData';
import { APPLICATIONS_PATH, pathFor } from '../lib/routes';
import { isNative } from '../lib/native';
import { DashEmpty, Icon, SectionHead, useConfirm, useToast } from './ui';

const MONOGRAM: Record<LinkKind, string> = {
  github: 'GH', linkedin: 'in', steam: 'St', email: '@', instagram: 'IG', youtube: 'YT', x: 'X', whatsapp: 'WA', site: 'www'
};

const SECTIONS = [
  { id: 'perfil-github', label: 'GitHub' },
  { id: 'perfil-linkedin', label: 'LinkedIn' },
  { id: 'perfil-contas', label: 'Contas' },
  { id: 'perfil-carreira', label: 'Carreira' },
  { id: 'perfil-jogos', label: 'Jogos' }
];

const number = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

function Avatar({ src, name, className }: { src?: string; name: string; className: string }) {
  const [failed, setFailed] = useState(false);
  const safe = src && /^https:\/\//.test(src) && !failed ? src : null;
  return (
    <span className={className} aria-hidden="true">
      {safe ? <img src={safe} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : <span>{initials(name)}</span>}
    </span>
  );
}

function ExternalLink({ href, className, children, label }: { href: string; className?: string; children: ReactNode; label?: string }) {
  const safe = safeHref(href);
  if (!safe) return <span className={className}>{children}</span>;
  return <a className={className} href={safe} target="_blank" rel="noopener noreferrer" aria-label={label}>{children}</a>;
}

function Hero({ data, onEdit }: { data: ProfileData; onEdit: () => void }) {
  const github = data.github?.data;
  const name = data.profile.display_name || github?.name || github?.login || 'Seu perfil';
  const headline = data.profile.headline || github?.bio || 'Conte em uma linha o que você faz';
  const location = data.profile.location || github?.location || '';
  const contributions = github?.contributions;
  const stats = [
    contributions ? { value: number(contributions.total), label: 'contribuições no ano' } : null,
    github ? { value: number(github.public_repos), label: 'repositórios' } : null,
    github ? { value: number(github.stars), label: 'estrelas' } : null,
    github ? { value: number(github.followers), label: 'seguidores' } : null,
    data.posts.length ? { value: number(data.posts.length), label: data.posts.length === 1 ? 'post no LinkedIn' : 'posts no LinkedIn' } : null
  ].filter((item): item is { value: string; label: string } => Boolean(item));
  return (
    <section className="profile-hero" aria-labelledby="perfil-nome">
      <div className="profile-banner" aria-hidden="true"><span /><span /><span /></div>
      <div className="profile-hero-body">
        <Avatar src={github?.avatar} name={name} className="profile-avatar" />
        <div className="profile-id">
          <h1 id="perfil-nome">{name}</h1>
          <p className="profile-headline">{headline}</p>
          <p className="profile-meta">
            {location && <span><Icon name="i-pin" />{location}</span>}
            {github?.created_at && <span><Icon name="i-dashboard" />No GitHub {sinceLabel(github.created_at)}</span>}
            {contributions && contributions.streak > 0 && <span className="streak"><Icon name="i-flame" />{plural(contributions.streak, 'dia seguido', 'dias seguidos')} programando</span>}
          </p>
        </div>
        <button type="button" className="toolbar-btn profile-edit" onClick={onEdit}><Icon name="i-edit" />Editar perfil</button>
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
      <h2 id="perfil-editar">Editar perfil</h2>
      <p className="settings-hint">O que você preencher aqui aparece no topo do Perfil. Em branco, uso o que está no seu GitHub.</p>
      <div className="profile-fields">
        <label>Nome<input value={draft.display_name} maxLength={80} onChange={field('display_name')} autoComplete="name" /></label>
        <label>Onde você está<input value={draft.location} maxLength={80} onChange={field('location')} placeholder="Cidade, país" /></label>
        <label className="wide">Uma linha sobre você<input value={draft.headline} maxLength={160} onChange={field('headline')} placeholder="Ex.: Desenvolvedor front-end em busca da primeira vaga" /></label>
        <label className="wide">Sobre<textarea value={draft.bio} maxLength={1500} rows={4} onChange={field('bio')} placeholder="O que você faz, o que estuda, o que procura" /></label>
      </div>
      <fieldset className="profile-links-edit">
        <legend>Contas e links</legend>
        {draft.links.length === 0 && <p className="settings-hint-flat">Nenhum link ainda. GitHub e Steam entram sozinhos quando os bots rodam.</p>}
        <ul>
          {draft.links.map((link) => (
            <li key={link.url}>
              <span className={`link-mark link-${link.kind}`} aria-hidden="true">{MONOGRAM[link.kind]}</span>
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
        <button type="submit" className="primary-btn" disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Salvar perfil'}</button>
        <button type="button" className="toolbar-btn" onClick={onClose}>Cancelar</button>
      </div>
    </form>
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

function GithubSection({ github, fetchedAt }: { github: GithubSnapshot | null; fetchedAt?: Date }) {
  if (!github) {
    return (
      <section className="dash-section" id="perfil-github" aria-labelledby="perfil-github-title">
        <SectionHead id="perfil-github-title" title="GitHub" note="Contribuições, linguagens e projetos" />
        <DashEmpty icon="i-dashboard" title="Ainda não busquei seu GitHub"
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
          <div className="repo-grid">
            {github.repos.slice(0, 6).map((repo) => (
              <ExternalLink key={repo.url} className="repo-card" href={repo.url}>
                <strong>{repo.name}</strong>
                <small>{repo.description || 'Sem descrição'}</small>
                <span className="repo-meta">
                  {repo.language && <span><i style={{ background: repo.color || 'var(--muted)' }} />{repo.language}</span>}
                  {repo.stars > 0 && <span><Icon name="i-star" />{number(repo.stars)}</span>}
                  {repo.pushed_at && <span>mexido {shortDate(repo.pushed_at.slice(0, 10))}</span>}
                </span>
              </ExternalLink>
            ))}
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

function LinkedinSection({ posts, profileUrl }: { posts: LinkedinPost[]; profileUrl?: string }) {
  const add = useAddPost();
  const remove = useRemovePost();
  const toast = useToast();
  const confirm = useConfirm();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const post = parseLinkedInPost(value);
    if (!post) { setError('Não achei um post nesse link. Abra o post no LinkedIn, toque em “…” › Copiar link do post e cole aqui.'); return; }
    if (posts.some((item) => item.urn === post.urn)) { setError('Esse post já está no seu Perfil.'); return; }
    add.mutate(post, {
      onSuccess: () => { toast('Post adicionado'); setValue(''); },
      onError: () => toast('Não consegui adicionar o post. Tente de novo.')
    });
  };

  const removePost = async (post: LinkedinPost) => {
    const ok = await confirm({ title: 'Tirar este post do Perfil?', message: 'O post continua no LinkedIn. Só sai daqui.', confirmLabel: 'Tirar' });
    if (ok) remove.mutate(post.id, { onError: () => toast('Não consegui tirar o post. Tente de novo.') });
  };

  const shown = all ? posts : posts.slice(0, 4);
  return (
    <section className="dash-section" id="perfil-linkedin" aria-labelledby="perfil-linkedin-title">
      <SectionHead id="perfil-linkedin-title" title="LinkedIn" note="Seus posts, do jeito que aparecem lá"
        action={profileUrl ? <ExternalLink className="filter-btn profile-out" href={profileUrl}>Abrir LinkedIn <Icon name="i-external" /></ExternalLink> : undefined} />
      <form className="li-add" onSubmit={submit}>
        <label htmlFor="perfil-li-link">Cole o link de um post seu</label>
        <div>
          <input id="perfil-li-link" value={value} onChange={(event) => { setValue(event.target.value); setError(''); }} inputMode="url"
            placeholder="https://www.linkedin.com/posts/…" aria-invalid={Boolean(error)} aria-describedby="perfil-li-erro" />
          <button type="submit" className="primary-btn" disabled={!value.trim() || add.isPending}><Icon name="i-plus" />Adicionar</button>
        </div>
        <p id="perfil-li-erro" className="form-error" role="alert" hidden={!error}>{error}</p>
      </form>
      {posts.length === 0
        ? <DashEmpty icon="i-link" title="Nenhum post por aqui ainda"
            text="O LinkedIn não deixa apps lerem seus posts sozinhos. Cole o link de cada post que você quer mostrar e ele aparece aqui, com imagem e reações." />
        : (
          <>
            <div className="li-grid">
              {shown.map((post) => <LinkedinEmbed key={post.id} post={post} onRemove={() => removePost(post)} />)}
            </div>
            {posts.length > 4 && (
              <button type="button" className="filter-btn li-more" onClick={() => setAll(!all)}>
                {all ? 'Mostrar menos' : `Ver todos os ${posts.length} posts`}
              </button>
            )}
          </>
        )}
    </section>
  );
}

function AccountsSection({ accounts, onEdit }: { accounts: ProfileLink[]; onEdit: () => void }) {
  return (
    <section className="dash-section" id="perfil-contas" aria-labelledby="perfil-contas-title">
      <SectionHead id="perfil-contas-title" title="Contas e links" note="Onde mais você está"
        action={<button type="button" className="filter-btn" onClick={onEdit}>Editar</button>} />
      {accounts.length === 0
        ? <DashEmpty icon="i-link" title="Nenhuma conta ligada" text="Toque em Editar e cole seus links: LinkedIn, portfólio, e-mail, Instagram, YouTube." />
        : (
          <div className="account-grid">
            {accounts.map((link) => (
              <ExternalLink key={link.url} className={`account-card link-${link.kind}`} href={link.url}>
                <span className={`link-mark link-${link.kind}`} aria-hidden="true">{MONOGRAM[link.kind]}</span>
                <span><strong>{link.label || LINK_LABEL[link.kind]}</strong><small>{linkHandle(link)}</small></span>
                <Icon name="i-external" />
              </ExternalLink>
            ))}
          </div>
        )}
    </section>
  );
}

function CareerSection({ messages }: { messages: Msg[] }) {
  const navigate = useNavigate();
  const life = lifeSummary(messages);
  const tiles = [
    { label: 'Candidaturas enviadas', value: life.career.applied, bot: 'job' },
    { label: 'Entrevistas', value: life.career.interview, bot: 'job' },
    { label: 'Propostas', value: life.career.offer, bot: 'job' },
    { label: 'Vagas esperando você', value: life.career.waiting, bot: 'job' }
  ];
  return (
    <section className="dash-section" id="perfil-carreira" aria-labelledby="perfil-carreira-title">
      <SectionHead id="perfil-carreira-title" title="Carreira" note="Vagas, candidaturas e o código que o Sentinela vigia"
        action={<button type="button" className="filter-btn" onClick={() => navigate(APPLICATIONS_PATH)}>Ver candidaturas</button>} />
      <div className="life-grid">
        {tiles.map((tile) => (
          <div key={tile.label} className={`life-tile bot-${tile.bot}`}><strong>{number(tile.value)}</strong><span>{tile.label}</span></div>
        ))}
        <div className="life-tile bot-security"><strong>{number(life.code.repositories)}</strong><span>Repositórios vigiados</span></div>
        <div className="life-tile bot-security"><strong>{number(life.code.dependencies)}</strong><span>Dependências conferidas</span></div>
        <div className={`life-tile bot-security${life.code.alerts ? ' warn' : ''}`}><strong>{number(life.code.alerts)}</strong><span>{life.code.alerts === 1 ? 'Alerta aberto' : 'Alertas abertos'}</span></div>
        <div className="life-tile bot-job"><strong>{life.career.bestScore ? `${life.career.bestScore}/10` : "—"}</strong><span>Melhor aderência de vaga</span></div>
      </div>
      {life.career.followUp > 0 && (
        <p className="life-note bot-job"><Icon name="i-job" />{plural(life.career.followUp, 'candidatura pede', 'candidaturas pedem')} follow-up.</p>
      )}
    </section>
  );
}

function SteamCard({ steam, fetchedAt }: { steam: SteamSnapshot; fetchedAt: Date }) {
  const recent = steam.games.filter((game) => game.hours_2wk > 0 || game.hours_total > 0).slice(0, 4);
  return (
    <div className="steam-card">
      <div className="steam-head">
        <Avatar src={steam.avatar} name={steam.name} className="steam-avatar" />
        <span>
          <strong>{steam.name}</strong>
          <small>{[steam.member_since ? `Na Steam desde ${steam.member_since}` : '', updatedLabel(fetchedAt)].filter(Boolean).join(' · ')}</small>
        </span>
        <ExternalLink className="filter-btn profile-out" href={steam.url}>Abrir Steam <Icon name="i-external" /></ExternalLink>
      </div>
      {!steam.public && <p className="settings-hint-flat">Seu perfil da Steam está privado. Deixe os detalhes de jogos públicos para eu ver suas horas.</p>}
      {recent.length > 0 && (
        <ul className="steam-games">
          {recent.map((game) => (
            <li key={game.appid || game.name}>
              <ExternalLink href={game.url} className="steam-game">
                {game.image && /^https:\/\//.test(game.image) ? <img src={game.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="steam-game-art" />}
                <span><strong>{game.name}</strong><small>{game.hours_2wk ? `${number(game.hours_2wk)} h nas últimas 2 semanas · ` : ''}{number(game.hours_total)} h no total</small></span>
              </ExternalLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GamesSection({ steam, fetchedAt, messages }: { steam: SteamSnapshot | null; fetchedAt?: Date; messages: Msg[] }) {
  const navigate = useNavigate();
  const life = lifeSummary(messages);
  const tiles = [
    { label: 'Jogos na lista de desejos', value: steam?.wishlist ?? null },
    { label: 'Da lista em promoção agora', value: life.games.wishlistOnSale },
    { label: 'Jogos grátis para pegar', value: life.games.free }
  ];
  return (
    <section className="dash-section" id="perfil-jogos" aria-labelledby="perfil-jogos-title">
      <SectionHead id="perfil-jogos-title" title="Jogos" note="Sua Steam e o que o Gamer achou para você"
        action={<button type="button" className="filter-btn" onClick={() => navigate(pathFor('game'))}>Ver no Gamer</button>} />
      <div className="life-grid games">
        {tiles.map((tile) => (
          <div key={tile.label} className="life-tile bot-game"><strong>{tile.value === null ? '—' : number(tile.value)}</strong><span>{tile.label}</span></div>
        ))}
      </div>
      {steam && fetchedAt
        ? <SteamCard steam={steam} fetchedAt={fetchedAt} />
        : <DashEmpty icon="i-game" title="Steam ainda não ligada" text="Coloque seu perfil da Steam na variável STEAM_PERFIL do repositório e o robô do Perfil traz seus jogos mais jogados." />}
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
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className={`profile${isNative ? ' is-native' : ''}`}>
      <Hero data={data} onEdit={openEditor} />
      <div ref={editor}>{editing && <ProfileEditor profile={data.profile} onClose={() => setEditing(false)} />}</div>
      <nav className="profile-jump" aria-label="Partes do perfil">
        {SECTIONS.map((section) => <button key={section.id} type="button" className="filter-btn" onClick={() => jump(section.id)}>{section.label}</button>)}
      </nav>
      <GithubSection github={data.github?.data ?? null} fetchedAt={data.github?.fetchedAt} />
      <LinkedinSection posts={data.posts} profileUrl={linkedin} />
      <AccountsSection accounts={accounts} onEdit={openEditor} />
      <CareerSection messages={messages} />
      <GamesSection steam={data.steam?.data ?? null} fetchedAt={data.steam?.fetchedAt} messages={messages} />
    </div>
  );
}
