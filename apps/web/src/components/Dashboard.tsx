import { useNavigate } from 'react-router';
import { Fragment, type ReactNode } from 'react';
import {
  LABELS, RUN_LABEL, SCHEDULE_LABEL, alertCount, botHealth, cardKicker, cardNote, dashboardData, dashboardFlags, DASH_SECTIONS, dayLabel, directLink, gameCta,
  isAlertGroup, latestRuns, needsAttention,
  mediaUrl, timeLabel, type BotKey, type BotRun, type DashSection, type Msg
} from '../lib/model';
import { messagePath, pathFor } from '../lib/routes';
import { useSetState } from '../lib/data';
import { isNative } from '../lib/native';
import { BotArtwork, Badge, CarouselControls, CardMedia, DashEmpty, DealTag, DragScroll, Icon, SectionHead, Thumb, WishlistCardContent } from './ui';
import { ApplicationsSummary } from './Applications';

function DashLink({ m, className, children }: { m: Msg; className: string; children: ReactNode }) {
  const navigate = useNavigate();
  const setState = useSetState();
  const url = directLink(m);
  if (url) {
    return (
      <a className={className} href={url} target="_blank" rel="noopener noreferrer"
        onClick={() => { if (!m.read) setState.mutate({ ids: [m.id], field: 'read', value: true }); }}>
        {children}
      </a>
    );
  }
  return <button type="button" className={className} onClick={() => navigate(messagePath(m.id))}>{children}</button>;
}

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
    <DashLink m={focus} className={`feature-main bot-${focus.bot}${image ? ' has-cover' : ''}`}>
      {image
        ? (
          <span className="feature-cover">
            <img className="feature-cover-blur" src={image} alt="" aria-hidden="true" referrerPolicy="no-referrer" />
            <img className="feature-cover-img" src={image} alt="" referrerPolicy="no-referrer" />
          </span>
        )
        : <span className="feature-fallback"><BotArtwork bot={focus.bot} /></span>}
      <DealTag m={focus} />
      <span className="feature-kicker"><Badge bot={focus.bot} size="sm" />{label}</span>
      <span className="feature-copy">
        <strong>{focus.title}</strong>
        <small>{focus.summary}</small>
        <span className="feature-cta">{cta} <Icon name={directLink(focus) ? 'i-external' : 'i-chevron'} /></span>
      </span>
    </DashLink>
  );
}

export function Dashboard({ messages, runs, allowedBots }: { messages: Msg[]; runs: BotRun[]; allowedBots: BotKey[] }) {
  const navigate = useNavigate();
  const data = dashboardData(messages);
  const lastRuns = latestRuns(runs);
  const runText = (run?: BotRun) => (run ? `${dayLabel(new Date(run.started_at))} · ${timeLabel(new Date(run.started_at))}` : 'Ainda sem execução registrada');
  const health = allowedBots.map((bot) => ({ bot, run: lastRuns.get(bot), state: botHealth(bot, lastRuns.get(bot)) }));
  const attention = health.filter((item) => needsAttention(item.state)).length;
  const flags = dashboardFlags(messages, attention);
  const flag = (key: DashSection) => flags[key];

  const sections: Record<DashSection, ReactNode> = {
    wishlist: (
      <section className="dash-section wish-section" aria-labelledby="wish-title">
        <SectionHead id="wish-title" title="Sua lista de desejos" note="Jogos que você quer, em promoção agora" flag={flag('wishlist')}
          action={<div className="wish-section-actions">
            {data.wishlist.length > 1 && <CarouselControls scope=".wish-section" label="lista de desejos" className="wish-carousel-controls" />}
            <button type="button" className="filter-btn" onClick={() => navigate(pathFor('game'))}>Ver no Gamer</button>
          </div>} />
        {data.wishlist.length === 0
          ? <DashEmpty icon="i-game" title="Nenhum jogo da sua lista em promoção"
              text="Quando um jogo da sua lista de desejos da Steam entrar em promoção em qualquer loja, ele aparece aqui." />
          : (
            <DragScroll className="wish-grid">
              {data.wishlist.map((m) => (
                <DashLink key={m.id} m={m} className={`wish-card bot-${m.bot}`}>
                  <WishlistCardContent m={m} />
                </DashLink>
              ))}
            </DragScroll>
          )}
      </section>
    ),

    week: (
      <section className="dash-section" aria-labelledby="week-title">
        <SectionHead id="week-title" title="Nesta semana" note={`Um retrato dos ${allowedBots.length} Alfredos nos últimos 7 dias`} />
        <div className="week-rail">
          {(['game', 'news', 'job', 'security'] as BotKey[]).filter((bot) => allowedBots.includes(bot)).map((bot) => (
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
              <DashEmpty icon="i-inbox" title="Nada mais em foco" text="Notícias, alertas e vagas novas aparecem aqui ao lado do jogo." />
            )}
            {data.side.map((m) => (
              <DashLink key={m.id} m={m} className={`feature-card bot-${m.bot}${m.expired ? ' expired' : ''}${m.read ? '' : ' unread'}`}>
                <CardMedia m={m} />
                <DealTag m={m} />
                <span className="feature-card-copy">
                  <span className="mini-kicker">{cardKicker(m)}</span>
                  <strong>{m.kind !== 'security_alert' ? m.title : isAlertGroup(m) ? `${alertCount(m)} alertas num repositório` : m.p.alert_type === 'update' ? 'Atualização recomendada' : 'Dependência vulnerável'}</strong>
                  <small>{m.kind === 'news' ? m.summary : cardNote(m)}</small>
                  <span className="card-bot"><Badge bot={m.bot} size="sm" />Alfredo {LABELS[m.bot]}</span>
                </span>
              </DashLink>
            ))}
          </div>
        </div>
      </section>
    ),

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
        <aside className="bot-panel">
          <h2>{attention === 0 ? 'Os bots estão ativos' : attention === 1 ? 'Um bot precisa de atenção' : `${attention} bots precisam de atenção`}</h2>
          <p>Última execução registrada de cada um.</p>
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

  return (
    <div className={`dashboard${isNative ? ' is-native' : ''}`}>
      {DASH_SECTIONS
        .filter((key) => (key !== 'wishlist' || allowedBots.includes('game')) && (key !== 'applications' || allowedBots.includes('job')))
        .map((key) => <Fragment key={key}>{sections[key]}</Fragment>)}
    </div>
  );
}
