import { useNavigate } from 'react-router';
import {
  APPLICATION_LABEL, APPLICATION_STATUSES, FOLLOW_UP_DAYS, applicationsData, daysSince, deadlineLabel, needsFollowUp, plural,
  type ApplicationStatus, type Msg
} from '../lib/model';
import { useSetApplication } from '../lib/data';
import { APPLICATIONS_PATH, messagePath } from '../lib/routes';
import { useViewOnly } from './Assist';
import { DashEmpty, Icon, SectionHead, Thumb, useToast } from './ui';

const shortDate = (date: Date) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date);

function useChooseStatus(m: Msg) {
  const setApplication = useSetApplication();
  const toast = useToast();
  const viewOnly = useViewOnly();
  return (status: ApplicationStatus | null) => {
    if (viewOnly()) return;
    setApplication.mutate({ id: m.id, status }, { onError: () => toast('Não consegui salvar a candidatura; tente de novo') });
    toast(status ? `Candidatura: ${APPLICATION_LABEL[status].toLowerCase()}` : 'Candidatura removida');
  };
}

export function ApplicationPicker({ m }: { m: Msg }) {
  const choose = useChooseStatus(m);
  const current = m.application?.status ?? null;
  return (
    <div className="app-picker" role="group" aria-label="Situação da candidatura">
      {APPLICATION_STATUSES.map((status) => (
        <button key={status} type="button" className={`app-chip ${status}`} aria-pressed={current === status}
          onClick={() => choose(current === status ? null : status)}>
          {current === status && <Icon name="i-check" />}{APPLICATION_LABEL[status]}
        </button>
      ))}
    </div>
  );
}

function StatusSelect({ m }: { m: Msg }) {
  const choose = useChooseStatus(m);
  return (
    <label className="app-select">
      <span className="sr-only">Situação da candidatura em {m.title}</span>
      <select value={m.application?.status ?? ''} onChange={(event) => choose((event.target.value || null) as ApplicationStatus | null)}>
        <option value="">Não me candidatei</option>
        {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{APPLICATION_LABEL[status]}</option>)}
      </select>
    </label>
  );
}

function rowNote(m: Msg, now: Date): string {
  const a = m.application;
  if (!a) return [`Aderência ${m.p.score ?? '?'}/10`, deadlineLabel(m, now), `chegou há ${plural(daysSince(m.at, now), 'dia', 'dias')}`].filter(Boolean).join(' · ');
  const since = daysSince(a.statusAt, now);
  return [
    `Candidatura em ${shortDate(a.appliedAt)}`,
    a.status !== 'applied' ? `${APPLICATION_LABEL[a.status].toLowerCase()} há ${plural(since, 'dia', 'dias')}` : `há ${plural(since, 'dia', 'dias')}`
  ].join(' · ');
}

function Row({ m, now, quick = false }: { m: Msg; now: Date; quick?: boolean }) {
  const navigate = useNavigate();
  const choose = useChooseStatus(m);
  return (
    <div className={`app-row${m.expired ? ' closed' : ''}`}>
      <button type="button" className="app-row-main" onClick={() => navigate(messagePath(m.id))}>
        <Thumb m={m} bot="job" />
        <span>
          <strong>{m.title}</strong>
          <span className="app-company">{[m.p.company, m.p.location].filter(Boolean).join(' · ')}</span>
          <small>{rowNote(m, now)}</small>
          <span className="app-tags">
            {m.expired && <span className="app-tag closed">Vaga encerrada</span>}
            {needsFollowUp(m, now) && <span className="app-tag follow">Hora do follow-up</span>}
          </span>
        </span>
      </button>
      {quick
        ? <button type="button" className="toolbar-btn" onClick={() => choose('applied')}><Icon name="i-check" />Candidatei</button>
        : <StatusSelect m={m} />}
    </div>
  );
}

function Group({ title, hint, list, now, quick }: { title: string; hint?: string; list: Msg[]; now: Date; quick?: boolean }) {
  if (list.length === 0) return null;
  return (
    <section className="app-section">
      <div className="shelf-head"><h2>{title}</h2><span className="shelf-count">{list.length}</span></div>
      {hint && <p className="app-hint">{hint}</p>}
      <div className="app-list">{list.map((m) => <Row key={m.id} m={m} now={now} quick={quick} />)}</div>
    </section>
  );
}

export function Applications({ messages }: { messages: Msg[] }) {
  const now = new Date();
  const data = applicationsData(messages, now);
  const follow = new Set(data.followUp.map((m) => m.id));
  const stats: [string, number, string][] = [
    ['Candidaturas', data.funnel.applied, 'enviadas no total'],
    ['Entrevistas', data.funnel.interview, 'chegaram à entrevista'],
    ['Propostas', data.funnel.offer, 'viraram proposta'],
    ['Encerradas', data.funnel.closed, 'recusadas ou desistências']
  ];
  const empty = data.funnel.applied === 0 && data.pending.length === 0;

  return (
    <section className="applications bot-job">
      <div className="inbox-head">
        <h1>Candidaturas</h1>
        <span className="inbox-count">As vagas do Alfredo Secretário e em que pé está cada uma</span>
      </div>

      <div className="funnel" role="list">
        {stats.map(([label, value, note]) => (
          <div key={label} className="funnel-item" role="listitem">
            <strong>{value}</strong><span>{label}</span><small>{note}</small>
          </div>
        ))}
      </div>

      {empty && (
        <div className="empty">
          <Icon name="i-job" />
          <h3>Nenhuma vaga por aqui ainda</h3>
          <p>Quando o Secretário entregar vagas, marque em cada uma se você se candidatou e acompanhe tudo nesta tela.</p>
        </div>
      )}

      <Group title="Hora do follow-up" list={data.followUp} now={now}
        hint={`Sem resposta há ${FOLLOW_UP_DAYS} dias ou mais. Uma mensagem curta ao recrutador, perguntando sobre o andamento, costuma ajudar.`} />
      <Group title="Em andamento" list={data.active.filter((m) => !follow.has(m.id))} now={now} />
      <Group title="Esperando a sua decisão" list={data.pending.slice(0, 10)} now={now} quick
        hint="Vagas abertas das últimas duas semanas em que você ainda não marcou candidatura. As melhores aderências primeiro." />
      <Group title="Finalizadas" list={data.finished} now={now} />
    </section>
  );
}

export function ApplicationsSummary({ messages, flag }: { messages: Msg[]; flag?: string }) {
  const navigate = useNavigate();
  const head = <SectionHead id="apps-title" title="Candidaturas" note="O que o Secretário encontrou e o que você já enviou" flag={flag} />;
  if (!messages.some((m) => m.kind === 'job' && !m.archived)) {
    return (
      <section className="dash-section" aria-labelledby="apps-title">
        {head}
        <DashEmpty icon="i-job" title="Nenhuma vaga por enquanto"
          text="O Alfredo Secretário procura a cada 30 minutos. Quando entregar uma vaga, você acompanha a candidatura por aqui." />
      </section>
    );
  }
  const data = applicationsData(messages);
  const parts = [
    plural(data.active.length, 'candidatura em andamento', 'candidaturas em andamento'),
    data.funnel.interview ? plural(data.funnel.interview, 'entrevista', 'entrevistas') : '',
    data.pending.length ? plural(data.pending.length, 'vaga esperando você', 'vagas esperando você') : ''
  ].filter(Boolean);
  return (
    <section className="dash-section" aria-labelledby="apps-title">
      {head}
      <button type="button" className="apps-summary bot-job" onClick={() => navigate(APPLICATIONS_PATH)}>
        <Icon name="i-job" />
        <span>
          <strong>{parts.join(' · ')}</strong>
          <small>{data.followUp.length ? `${plural(data.followUp.length, 'vaga pede', 'vagas pedem')} follow-up` : 'Abra o painel para marcar e acompanhar cada vaga'}</small>
        </span>
        <Icon name="i-chevron" />
      </button>
    </section>
  );
}
