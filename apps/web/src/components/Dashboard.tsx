import { useNavigate } from 'react-router';
import type { ReactNode } from 'react';
import {
  BOT_KEYS, LABELS, RUN_LABEL, SCHEDULE_LABEL, alertCount, botHealth, cardKicker, cardNote, dashboardData, dayLabel, directLink, gameCta, greeting,
  isAlertGroup, joinPt, latestRuns, needsAttention, storeOffers,
  mediaUrl, phrase, plural, timeLabel, type BotKey, type BotRun, type Msg
} from '../lib/model';
import { messagePath, pathFor } from '../lib/routes';
import { useSetState } from '../lib/data';
import { isNative } from '../lib/native';
import { BotArtwork, Badge, CardMedia, DealTag, Icon, SentinelArt, Thumb } from './ui';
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

export function Host({ messages }: { messages: Msg[] }) {
  const navigate = useNavigate();
  const { unread } = dashboardData(messages);
  return (
    <section className="host" aria-labelledby="host-title">
      <div className="host-copy">
        <span className="eyebrow">Alfredo · seu mordomo digital</span>
        <h2 id="host-title">{greeting()} Eu sou o Alfredo.</h2>
        <p className="host-bubble">
          {unread.length ? (
            <>Separei <strong>{plural(unread.length, 'novidade', 'novidades')}</strong> para você: {joinPt([...new Set(unread.map(phrase))].slice(0, 3))}{new Set(unread.map(phrase)).size > 3 ? ', entre outras' : ''}.</>
          ) : 'Está tudo em dia. Assim que os bots encontrarem algo novo, eu aviso por aqui.'}
        </p>
        <div className="host-actions">
          {unread.length > 0 && (
            <button type="button" className="primary" onClick={() => navigate(pathFor('all', 'unread'))}>
              <Icon name="all" />Ver {unread.length === 1 ? 'a não lida' : `as ${unread.length} não lidas`}
            </button>
          )}
          <button type="button" onClick={() => navigate(pathFor('all'))}>Abrir caixa de entrada</button>
        </div>
      </div>
      <img className="host-figure" src="/assets/alfredo.webp" alt="Alfredo, o mordomo que coordena os bots" width="569" height="560" />
    </section>
  );
}

function FocusCard({ focus }: { focus?: Msg }) {
  if (!focus) return <div className="empty"><h3>Nenhuma mensagem no momento</h3><p>Assim que um Alfredo publicar algo, aparece aqui.</p></div>;
  const image = focus.bot === 'security' ? null : mediaUrl(focus);
  const label = focus.kind === 'game' ? 'Oferta em destaque' : focus.kind === 'news' ? 'Reportagem' : 'Mensagem em destaque';
  const cta = focus.kind === 'game' && !focus.expired ? gameCta(focus) : focus.kind === 'news' ? 'Ler resumo do Alfredo' : 'Abrir mensagem';
  const media = focus.bot === 'security'
    ? <span className="card-art" aria-hidden="true"><SentinelArt /></span>
    : image ? <img src={image} alt="" referrerPolicy="no-referrer" /> : <span className="feature-fallback"><BotArtwork bot={focus.bot} /></span>;
  return (
    <DashLink m={focus} className={`feature-main bot-${focus.bot}${image ? ' has-cover' : ''}`}>
      {media}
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

export function Dashboard({ messages, runs }: { messages: Msg[]; runs: BotRun[] }) {
  const navigate = useNavigate();
  const data = dashboardData(messages);
  const lastRuns = latestRuns(runs);
  const runText = (run?: BotRun) => (run ? `${dayLabel(new Date(run.started_at))} · ${timeLabel(new Date(run.started_at))}` : 'Ainda sem execução registrada');
  const health = BOT_KEYS.map((bot) => ({ bot, run: lastRuns.get(bot), state: botHealth(bot, lastRuns.get(bot)) }));
  const attention = health.filter((item) => needsAttention(item.state)).length;

  const week = (
    <section className="dash-section" aria-labelledby="week-title">
      <div className="section-head"><h2 id="week-title">Nesta semana</h2><p>Um retrato dos quatro Alfredos nos últimos 7 dias</p></div>
      <div className="week-rail">
        {(['game', 'news', 'job', 'security'] as BotKey[]).map((bot) => (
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
  );

  const wishlist = data.wishlist.length > 0 && (
    <section className="dash-section wish-section" aria-labelledby="wish-title">
      <div className="section-head">
        <div><h2 id="wish-title">Sua lista de desejos</h2><p>Jogos que você quer, em promoção agora</p></div>
        <button type="button" className="filter-btn" onClick={() => navigate(pathFor('game'))}>Ver no Gamer</button>
      </div>
      <div className="wish-grid">
        {data.wishlist.map((m) => (
          <DashLink key={m.id} m={m} className={`wish-card bot-${m.bot}`}>
            <span className="wish-cover"><CardMedia m={m} /></span>
            <span className="wish-copy">
              <span className="mini-kicker">{m.p.historical_low ? 'Menor preço já visto' : `${m.p.discount ?? ''}% de desconto`}</span>
              <strong>{m.title}</strong>
              <span className="price-row"><b>{m.p.price}</b>{m.p.discount ? <em className="wish">-{m.p.discount}%</em> : null}{m.p.regular_price && <s>{m.p.regular_price}</s>}</span>
              <small>{[m.p.store ? `na ${m.p.store}` : '', storeOffers(m).length > 1 ? `${storeOffers(m).length} lojas em promoção` : ''].filter(Boolean).join(' · ')}</small>
              <span className="wish-cta">{storeOffers(m).length > 1 ? 'Comparar lojas' : gameCta(m)}<Icon name={directLink(m) ? 'i-external' : 'i-chevron'} /></span>
            </span>
          </DashLink>
        ))}
      </div>
    </section>
  );

  return (
    <div className="dashboard">
      {wishlist}
      {!isNative && week}
      <section className="dash-section" aria-labelledby="focus-title">
        <div className="section-head"><h2 id="focus-title">Em foco</h2><p>O que vale abrir primeiro</p></div>
        <div className="feature-grid">
          <FocusCard focus={data.focus} />
          <div className="feature-stack">
            {data.side.map((m) => (
              <DashLink key={m.id} m={m} className={`feature-card bot-${m.bot}${m.expired ? ' expired' : ''}`}>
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

      {isNative && week}

      <ApplicationsSummary messages={messages} />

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
          {data.shown.length === 0 && <p className="section-empty">Nada na caixa por enquanto.</p>}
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
    </div>
  );
}
