import { useNavigate } from 'react-router';
import { Fragment, type ReactNode } from 'react';
import {
  LABELS, RUN_LABEL, SCHEDULE_LABEL, botHealth, cardNote, dashboardData, dashboardFlags, dashboardShelves, DASH_SECTIONS, dayLabel, directLink, endsSoon, gameCta,
  isGamerOnly, latestRuns, needsAttention,
  mediaUrl, timeLabel, type BotKey, type BotRun, type Category, type DashSection, type DashShelf, type Msg
} from '../lib/model';
import { messagePath, pathFor } from '../lib/routes';
import { appLayout } from '../lib/native';
import { BotArtwork, Badge, DashEmpty, FeatureCardContent, GameCover, Icon, PriceRow, SectionHead, StoreBadge, Thumb, TileContent } from './ui';
import { Carousel } from './Carousel';
import { MessageLink } from './MessageLink';
import { ApplicationsSummary } from './Applications';
import { TutorCard } from './Tutor';

function FocusCard({ focus }: { focus?: Msg }) {
  if (!focus) {
    return (
      <div className="feature-main feature-empty bot-game">
        <span className="feature-fallback"><BotArtwork bot="game" /></span>
        <span className="feature-kicker"><Badge bot="game" size="sm" />Jogo em destaque</span>
        <span className="feature-copy">
          <strong>Nenhum jogo grátis ou em promoção agora</strong>
          <small>O Alfredo Gamer procura a cada 30 minutos. Quando achar um jogo, ele aparece aqui.</small>
        </span>
      </div>
    );
  }
  const image = mediaUrl(focus);
  const label = focus.read ? 'Oferta em destaque' : 'Oferta nova';
  const cta = focus.expired ? 'Abrir mensagem' : gameCta(focus);
  return (
    <MessageLink m={focus} className={`feature-main bot-${focus.bot}${image ? ' has-cover' : ''}`}>
      {image
        ? (
          <span className="feature-cover"><GameCover m={focus} /></span>
        )
        : <span className="feature-fallback"><BotArtwork bot={focus.bot} /></span>}
      <StoreBadge m={focus} />
      <span className="feature-kicker"><Badge bot={focus.bot} size="sm" />{label}</span>
      <span className="feature-copy">
        <strong>{focus.title}</strong>
        <PriceRow m={focus} />
        <small>{focus.summary}</small>
        <span className="feature-cta">{cta} <Icon name={directLink(focus) ? 'i-external' : 'i-chevron'} /></span>
      </span>
    </MessageLink>
  );
}

/** O que cada vitrine por assunto diz e para onde o botão dela leva. `category` também diz de qual Alfredo ela é. */
const SHELVES: Record<DashShelf, { title: string; note: string; action: string; category: Category }> = {
  free: { title: 'Jogos grátis', note: 'O que acaba primeiro vem na frente', action: 'Ver no Gamer', category: 'game' },
  deals: { title: 'Melhores promoções', note: 'Menores preços já vistos e os jogos mais bem avaliados', action: 'Ver no Gamer', category: 'game' },
  news: { title: 'Notícias da semana', note: 'As mais relevantes dos últimos 7 dias', action: 'Ver no Jornalista', category: 'news' },
  jobs: { title: 'Vagas para você', note: 'Da maior para a menor aderência, ainda sem candidatura', action: 'Ver no Secretário', category: 'job' },
  alerts: { title: 'Projetos para revisar', note: 'Alertas do Sentinela que ainda pedem atenção', action: 'Ver no Sentinela', category: 'security' },
  saved: { title: 'Para mais tarde', note: 'O que você separou para ver depois', action: 'Ver todas', category: 'saved' }
};

function ShelfSection({ shelf, messages, flag }: { shelf: DashShelf; messages: Msg[]; flag?: string }) {
  const navigate = useNavigate();
  const { title, note, action, category } = SHELVES[shelf];
  const id = `${shelf}-title`;
  return (
    <section className="dash-section shelf-section" aria-labelledby={id}>
      <SectionHead id={id} title={title} note={note} flag={flag}
        action={<button type="button" className="filter-btn" onClick={() => navigate(pathFor(category))}>{action}</button>} />
      <Carousel label={title}>
        {messages.map((m) => (
          <article key={m.id} className={`showcase still bot-${m.bot}`}>
            <MessageLink m={m} className="showcase-head"><TileContent m={m} isNew={!m.read} /></MessageLink>
          </article>
        ))}
      </Carousel>
    </section>
  );
}

export function Dashboard({ messages, runs, allowedBots, tutor = false }: { messages: Msg[]; runs: BotRun[]; allowedBots: BotKey[]; tutor?: boolean }) {
  const navigate = useNavigate();
  const gamerOnly = isGamerOnly(allowedBots);
  const data = dashboardData(messages, undefined, gamerOnly);
  const shelves = dashboardShelves(messages, data);
  const lastRuns = latestRuns(runs);
  const runText = (run?: BotRun) => (run ? `${dayLabel(new Date(run.started_at))} · ${timeLabel(new Date(run.started_at))}` : 'Ainda sem execução registrada');
  const health = allowedBots.map((bot) => ({ bot, run: lastRuns.get(bot), state: botHealth(bot, lastRuns.get(bot)) }));
  const attention = health.filter((item) => needsAttention(item.state)).length;
  const flags = dashboardFlags(messages, attention);
  const flag = (key: DashSection) => flags[key];
  const freeEnding = shelves.free.some((m) => !m.read && endsSoon(m)) ? 'Grátis por pouco tempo' : undefined;
  // Diferente das outras, a vitrine por assunto some quando não tem nada além do que já está no Em foco.
  const shelf = (key: DashShelf, note?: string) => shelves[key].length > 0 && <ShelfSection shelf={key} messages={shelves[key]} flag={note} />;

  const sections: Record<DashSection, ReactNode> = {
    wishlist: (
      <section className="dash-section shelf-section" aria-labelledby="wish-title">
        <SectionHead id="wish-title" title="Sua lista de desejos" note="Jogos que você quer, em promoção agora" flag={flag('wishlist')}
          action={<button type="button" className="filter-btn" onClick={() => navigate(pathFor('game'))}>Ver no Gamer</button>} />
        {data.wishlist.length === 0
          ? <DashEmpty icon="i-game" title="Nenhum jogo da sua lista em promoção"
              text="Quando um jogo da sua lista de desejos da Steam entrar em promoção em qualquer loja, ele aparece aqui." />
          : (
            <Carousel label="lista de desejos">
              {data.wishlist.map((m) => (
                <article key={m.id} className={`showcase wish still bot-${m.bot}`}>
                  <MessageLink m={m} className="showcase-head">
                    <TileContent m={m} />
                  </MessageLink>
                </article>
              ))}
            </Carousel>
          )}
      </section>
    ),

    week: (
      <section className="dash-section" aria-labelledby="week-title">
        <SectionHead id="week-title" title={gamerOnly ? 'Agora no Gamer' : 'Nesta semana'} note={gamerOnly ? 'O que está valendo, por tipo de oferta' : allowedBots.length === 1 ? `Um retrato do Alfredo ${LABELS[allowedBots[0]]} nos últimos 7 dias` : `Um retrato dos ${allowedBots.length} Alfredos nos últimos 7 dias`} />
        <div className={`week-rail${gamerOnly ? ' by-offer' : ''}`}>
          {gamerOnly && data.offers.map((offer) => (
            <button key={offer.key} type="button" className="week-item bot-game" onClick={() => navigate(pathFor('game'))}>
              <span className="week-art" aria-hidden="true"><svg><use href="#b-game" /></svg></span>
              <span className="week-label"><Badge bot="game" /><span><span className="who">Gamer</span><strong>{offer.label}</strong></span></span>
              <strong className="week-value">{offer.value}</strong>
              <span className="week-title">{offer.title}</span>
              <span className="week-note">{offer.note}</span>
            </button>
          ))}
          {!gamerOnly && (['game', 'news', 'job', 'security'] as BotKey[]).filter((bot) => allowedBots.includes(bot)).map((bot) => (
            <button key={bot} type="button" className={`week-item bot-${bot}`} onClick={() => navigate(pathFor(bot))}>
              <span className="week-art" aria-hidden="true"><svg><use href={`#b-${bot}`} /></svg></span>
              <span className="week-label"><Badge bot={bot} /><span><span className="who">Alfredo</span><strong>{LABELS[bot]}</strong></span></span>
              <strong className="week-value">{data.week[bot].value}</strong>
              <span className="week-title">{data.week[bot].title}</span>
              <span className="week-note">{data.week[bot].note}</span>
            </button>
          ))}
        </div>
      </section>
    ),

    focus: (
      <section className="dash-section" aria-labelledby="focus-title">
        <SectionHead id="focus-title" title="Em foco" note="O que vale abrir primeiro" flag={flag('focus')} />
        <div className="feature-grid">
          <FocusCard focus={data.focus} />
          <div className="feature-stack">
            {data.side.length === 0 && (
              <DashEmpty icon="i-inbox" title="Nada mais em foco" text={gamerOnly ? 'Outra promoção ou jogo grátis aparece aqui ao lado.' : 'Notícias, alertas e vagas novas aparecem aqui ao lado do jogo.'} />
            )}
            {data.side.map((m) => (
              <MessageLink key={m.id} m={m} className={`feature-card bot-${m.bot}${m.expired ? ' expired' : ''}`}>
                <FeatureCardContent m={m} />
              </MessageLink>
            ))}
          </div>
        </div>
      </section>
    ),

    free: shelf('free', freeEnding),
    deals: shelf('deals'),
    news: shelf('news'),
    jobs: shelf('jobs'),
    alerts: shelf('alerts'),
    saved: shelf('saved'),

    applications: <ApplicationsSummary messages={messages} flag={flag('applications')} />,

    activity: (
      <section className="dash-section dashboard-columns" aria-label="Atividade e funcionamento dos bots">
        <div className="dash-panel">
          <div className="section-head"><h2>Na sua caixa</h2><button type="button" className="filter-btn" onClick={() => navigate(pathFor('all'))}>Ver todas</button></div>
          {data.shown.slice(0, 6).map((m) => (
            <button key={m.id} type="button" className="stream-row" onClick={() => navigate(messagePath(m.id))}>
              <Thumb m={m} bot={m.bot} />
              <span>
                <span className={`stream-bot bot-${m.bot}`}><Badge bot={m.bot} size="sm" />{LABELS[m.bot]}</span>
                <strong>{m.title}</strong>
                <small>{dayLabel(m.at).toLowerCase()} · {m.summary || cardNote(m)}</small>
              </span>
              <time dateTime={m.at.toISOString()}>{timeLabel(m.at)}</time>
            </button>
          ))}
          {data.shown.length === 0 && <DashEmpty icon="i-inbox" title="Nada na caixa por enquanto" text="Assim que um Alfredo publicar algo, aparece aqui." />}
        </div>
        <aside className={`bot-panel${health.length === 1 ? ' single' : ''}`}>
          <h2>{health.length === 1 ? (attention ? 'O bot precisa de atenção' : 'O bot está ativo') : attention === 0 ? 'Os bots estão ativos' : attention === 1 ? 'Um bot precisa de atenção' : `${attention} bots precisam de atenção`}</h2>
          <p>{health.length === 1 ? 'Última execução registrada.' : 'Última execução registrada de cada um.'}</p>
          {health.map(({ bot, run, state }) => (
            <div key={bot} className="agent-status">
              <Badge bot={bot} />
              <span>
                <span className="bot-name">Alfredo {LABELS[bot]}</span>
                <span className="bot-last">{runText(run)}{state === 'stale' && ` · ${SCHEDULE_LABEL[bot]}`}</span>
              </span>
              <span className={`run-state ${state}`}>{RUN_LABEL[state]}</span>
            </div>
          ))}
        </aside>
      </section>
    )
  };

  // Quem só tem o Tutor não tem mensagens nem bots para mostrar.
  if (tutor && allowedBots.length === 0) return <div className={`dashboard${appLayout ? ' is-native' : ''}`}><TutorCard /></div>;

  return (
    <div className={`dashboard${appLayout ? ' is-native' : ''}`}>
      {DASH_SECTIONS
        .filter((key) => (key !== 'wishlist' || allowedBots.includes('game')) && (key !== 'applications' || allowedBots.includes('job')))
        .map((key) => <Fragment key={key}>{sections[key]}{tutor && key === 'focus' && <TutorCard />}</Fragment>)}
    </div>
  );
}
