import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { alertCount, canVote, deadlineLabel, endsLabel, gameCta, isAlertGroup, isCatalog, isHistoricalLow, isSale, isWishlist, jobSource, repoHealth, severityLabel, storeOffers, type Msg, type RepoHealth, type StateField } from '../lib/model';
import { APPLICATIONS_PATH } from '../lib/routes';
import { ApplicationPicker } from './Applications';
import { Icon, useToast } from './ui';
import { VoteTools, type VoteHandler } from './Vote';

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="fact-box">
    {rows.filter(([, value]) => value !== undefined && value !== null && value !== '').map(([label, value]) => (
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
    ))}
  </dl>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="article-section"><h3>{title}</h3>{children}</section>
);

const Cta = ({ url, text, note }: { url?: string; text?: string; note?: string }) => (
  <div className="article-cta">
    {url && text && <a className="primary-btn" href={url} target="_blank" rel="noopener noreferrer">{text}<Icon name="i-external" /></a>}
    {note && <span className="article-note">{note}</span>}
  </div>
);

function CopyBlock({ title, value }: { title: string; value: string }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast('Texto copiado');
    } catch {
      toast('Não consegui copiar; selecione o texto e copie manualmente');
    }
  };
  return (
    <div className="copy-block">
      <div className="copy-head"><strong>{title}</strong><button type="button" onClick={copy}><Icon name="i-copy" />Copiar</button></div>
      <p>{value}</p>
    </div>
  );
}

const GRADE_TEXT: Record<RepoHealth['grade'], string> = { A: 'ótima', B: 'boa', C: 'regular', D: 'ruim', F: 'crítica' };

/** Nota de saúde de cada repositório, do pior para o melhor. */
function HealthList({ repos }: { repos: RepoHealth[] }) {
  return (
    <ul className="health-list">
      {repos.map((repo) => (
        <li key={repo.name}>
          <span className={`health-grade grade-${repo.grade}`} title={`Saúde ${GRADE_TEXT[repo.grade]}: ${repo.score} de 100`}>
            {repo.grade}<span className="sr-only">, saúde {GRADE_TEXT[repo.grade]}</span>
          </span>
          <span className="health-copy">
            {repo.url ? <a href={repo.url} target="_blank" rel="noopener noreferrer">{repo.name}</a> : <strong>{repo.name}</strong>}
            {repo.reasons?.length ? <small>{repo.reasons.join(' · ')}</small> : null}
          </span>
          <span className="health-score" aria-label={`${repo.score} de 100`}>{repo.score}</span>
        </li>
      ))}
    </ul>
  );
}

const ratingText = ({ p }: Msg) => (p.rating !== undefined
  ? `${p.rating}% positivas${p.reviews ? ` (${new Intl.NumberFormat('pt-BR').format(p.reviews)} análises)` : ''}`
  : undefined);

function body(m: Msg): { content: ReactNode; cta: ReactNode } {
  const p = m.p;
  switch (m.kind) {
    case 'news':
      return {
        content: (
          <>
            {p.why_it_matters && <Section title="Por que importa"><blockquote className="pull-quote">{p.why_it_matters}</blockquote></Section>}
            {(p.discussion_url || p.attachments?.length) && (
              <Section title="Para ir além">
                <ul className="read-more">
                  {p.discussion_url && <li><a href={p.discussion_url} target="_blank" rel="noopener noreferrer"><Icon name="i-external" />Discussão{p.comments ? ` (${p.comments} comentários)` : ''}</a></li>}
                  {(p.attachments ?? []).map((a: { title: string; url: string }) => (
                    <li key={a.url}><a href={a.url} target="_blank" rel="noopener noreferrer"><Icon name="i-attachment" />{a.title}</a></li>
                  ))}
                </ul>
              </Section>
            )}
            {p.original_title && <Facts rows={[['Título original', p.original_title], ['Relevância', p.score !== undefined ? `${p.score}/10` : undefined]]} />}
          </>
        ),
        cta: <Cta url={p.url} text="Ler a matéria completa" note={p.source ? `Fonte: ${p.source}` : undefined} />
      };
    case 'game':
      if (isWishlist(m) || isCatalog(m)) {
        const offers = storeOffers(m);
        return {
          content: (
            <>
              <Facts rows={[
                ['Melhor preço', p.price ? `${p.price}${p.store ? ` na ${p.store}` : ''}` : undefined],
                ['Preço normal', p.regular_price],
                ['Desconto', p.discount ? `${p.discount}%` : undefined],
                ['Histórico de preço', isHistoricalLow(m) ? 'Menor preço já visto' : undefined],
                ['DLC do jogo', p.base_game],
                ['Como jogar', p.modes],
                ['Avaliação na Steam', isCatalog(m) ? ratingText(m) : undefined],
                ['Situação', m.expired ? 'Promoção encerrada' : 'Em promoção']
              ]} />
              {offers.length > 0 && (
                <Section title={offers.length > 1 ? 'Lojas com promoção agora' : 'Loja com promoção agora'}>
                  <ul className="store-offers">
                    {offers.map((offer, index) => (
                      <li key={`${offer.store}-${offer.url}`} className={index === 0 ? 'best' : undefined}>
                        <span className="store-name">{offer.store}{index === 0 && offers.length > 1 && <em>mais barato</em>}</span>
                        <span className="store-price">
                          <strong>{offer.price}</strong>
                          {offer.discount ? <b>-{offer.discount}%</b> : null}
                          {offer.regular_price && <s>{offer.regular_price}</s>}
                        </span>
                        {!m.expired && <a href={offer.url} target="_blank" rel="noopener noreferrer" aria-label={`Ver a oferta na ${offer.store}`}>Ver<Icon name="i-external" /></a>}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          ),
          cta: m.expired
            ? <Cta note="A promoção terminou; o jogo continua na sua lista de desejos e volta aqui na próxima promoção." />
            : <Cta url={p.url} text={gameCta(m)} note={`${isCatalog(m) ? '' : 'Jogo da sua lista de desejos da Steam. '}Preços via IsThereAnyDeal e Steam; podem mudar a qualquer momento.`} />
        };
      }
      if (isSale(m)) {
        return {
          content: <Facts rows={[
            ['Preço', p.price],
            ['Preço normal', p.regular_price],
            ['Desconto', p.discount ? `${p.discount}%` : undefined],
            ['Histórico de preço', isHistoricalLow(m) ? 'Menor preço já visto' : undefined],
            ['Avaliação na Steam', ratingText(m)],
            ['Metacritic', p.metacritic ? String(p.metacritic) : undefined],
            ['Loja', p.store],
            ['Situação', m.expired ? 'Promoção encerrada' : 'Em promoção']
          ]} />,
          cta: m.expired
            ? <Cta note="A promoção terminou; o jogo fica aqui como histórico." />
            : <Cta url={p.url} text={gameCta(m)} note="Preço de promoção: pode acabar a qualquer momento. Dados do CheapShark e da Steam." />
        };
      }
      return {
        content: <Facts rows={[['Plataforma', p.platforms], ['Loja', p.store], ['Prazo', endsLabel(m)], ['Situação', m.expired ? 'Encerrado' : 'Disponível']]} />,
        cta: m.expired
          ? <Cta note="A oferta terminou; o jogo fica aqui como histórico." />
          : <Cta url={p.url} text={gameCta(m)} note="Grátis por tempo limitado" />
      };
    case 'security_alert': {
      if (isAlertGroup(m)) {
        return {
          content: (
            <>
              <Facts rows={[['Repositório', p.repository], ['Total', `${alertCount(m)} alertas`]]} />
              <Section title="Alertas deste repositório">
                <ul className="alert-list">
                  {(p.alerts ?? []).map((item: Record<string, string>, index: number) => {
                    const vuln = item.alert_type !== 'update';
                    const versions = vuln
                      ? `${item.installed_version ?? '?'} → ${item.fixed_version || 'ver o alerta'}`
                      : `${item.installed_version ?? '?'} → ${item.latest_version ?? '?'}`;
                    return (
                      <li key={`${item.dependency}-${index}`}>
                        <span className={`alert-kind ${vuln ? 'vuln' : 'update'}`}>{vuln ? severityLabel(item.severity) : `Atualização ${item.update_type ?? ''}`.trim()}</span>
                        <strong>{item.dependency}</strong>
                        <span className="alert-meta">{[item.ecosystem, versions, item.file].filter(Boolean).join(' · ')}</span>
                        {item.advisory_url && <a href={item.advisory_url} target="_blank" rel="noreferrer">Ver o alerta</a>}
                      </li>
                    );
                  })}
                </ul>
              </Section>
              {p.recommendation && <Section title="O que fazer"><p>{p.recommendation}</p></Section>}
            </>
          ),
          cta: <Cta url={p.repository_url || p.advisory_url} text={p.repository_url ? 'Abrir o repositório' : 'Ver o alerta mais grave'} />
        };
      }
      const vulnerability = p.alert_type !== 'update';
      return {
        content: (
          <>
            <Facts rows={[
              ['Repositório', p.repository],
              ['Dependência', p.ecosystem ? `${p.dependency} (${p.ecosystem})` : p.dependency],
              ['Versão instalada', p.installed_version],
              [vulnerability ? 'Versão que corrige' : 'Última versão', vulnerability ? p.fixed_version || 'Ver o alerta' : p.latest_version],
              [vulnerability ? 'Severidade' : 'Tipo', vulnerability ? severityLabel(p.severity) : p.update_type],
              ['Arquivo', p.file]
            ]} />
            {p.recommendation && <Section title="O que fazer"><p>{p.recommendation}</p></Section>}
            {p.advisory_ids?.length > 0 && <Section title="Identificadores"><p>{p.advisory_ids.join(', ')}</p></Section>}
          </>
        ),
        cta: <Cta url={p.advisory_url || p.repository_url} text={p.advisory_url ? 'Ver o alerta de segurança' : 'Abrir o repositório'} />
      };
    }
    case 'security_report':
      return {
        content: (
          <>
            <Facts rows={[
              ['Repositórios', p.repositories], ['Dependências', p.dependencies],
              ['Vulnerabilidades', `${p.vulnerabilities ?? 0} (${p.critical_vulnerabilities ?? 0} críticas)`],
              ['Atualizações relevantes', p.updates], ['Alertas novos', p.new_alerts],
              ['Ecossistemas', p.ecosystems?.join(', ')]
            ]} />
            {repoHealth(m).length > 0 && (
              <Section title="Saúde dos repositórios">
                <p className="health-note">Nota de A a F: vulnerabilidades pesam mais, depois atualizações major pendentes e tempo sem commit. Com uma vulnerabilidade crítica, a nota não passa de D.</p>
                <HealthList repos={repoHealth(m)} />
              </Section>
            )}
            {p.errors?.length > 0 && (
              <Section title="Repositórios com erro de auditoria"><ul className="read-more">{p.errors.map((e: string) => <li key={e}>{e}</li>)}</ul></Section>
            )}
          </>
        ),
        cta: <Cta note="Os alertas novos desta auditoria chegam em mensagens próprias, uma por repositório." />
      };
    default:
      return {
        content: (
          <>
            <Facts rows={[
              ['Empresa', p.company], ['Modelo', p.work_mode], ['Local', p.location], ['Contrato', p.contract_type],
              ['Aderência', p.score !== undefined ? `${p.score}/10` : undefined], ['Anunciada em', jobSource(m)],
              ['Inscrições', deadlineLabel(m)?.replace(/^Inscrições até/, 'Até').replace(/^Inscrições encerradas/, 'Encerradas')], ['Situação', m.expired ? 'Vaga encerrada' : undefined]
            ]} />
            <Section title="Sua candidatura">
              <ApplicationPicker m={m} />
              <p className="app-picker-note">
                {m.application ? 'Toque de novo na situação marcada para desfazer.' : 'Marque quando se candidatar para acompanhar esta vaga.'}{' '}
                <Link to={APPLICATIONS_PATH}>Ver todas as candidaturas</Link>
              </p>
            </Section>
            {p.reason && <Section title="Por que combina com você"><p>{p.reason}</p></Section>}
            {p.attention_points?.length > 0 && (
              <Section title="Antes de enviar"><ul className="read-more">{p.attention_points.map((item: string) => <li key={item}>{item}</li>)}</ul></Section>
            )}
            {p.texts && (
              <Section title="Textos para a candidatura">
                {p.texts.professional_summary && <CopyBlock title="Resumo profissional" value={p.texts.professional_summary} />}
                {p.texts.interest_areas && <CopyBlock title="Áreas de interesse" value={p.texts.interest_areas} />}
                {p.texts.about_you && <CopyBlock title={`Sobre você (${p.texts.about_you.length} caracteres)`} value={p.texts.about_you} />}
              </Section>
            )}
          </>
        ),
        cta: m.expired
          ? <Cta url={p.url} text="Ver o anúncio" note="O Secretário conferiu e a vaga não aceita mais inscrições." />
          : <Cta url={p.url} text="Abrir a vaga" />
      };
  }
}

/** As lojas de um jogo das vitrines: o mesmo detalhe da lista de desejos, sem o que só vale para mensagem. */
export function OfferDetail({ m }: { m: Msg }) {
  const { content, cta } = body(m);
  return (
    <article className="showcase-content">
      <div className="article">{content}<footer className="article-foot">{cta}</footer></div>
    </article>
  );
}

export function Detail({ m, onAction, onVote }: { m: Msg; onAction: (field: StateField, value: boolean) => void; onVote: VoteHandler }) {
  const { content, cta } = body(m);
  const Tool = ({ field, icon, label, pressed }: { field: StateField; icon: string; label: string; pressed?: boolean }) => (
    <button className="article-tool" type="button" title={label} aria-pressed={pressed} onClick={() => onAction(field, !m[field])}>
      <Icon name={icon} /><span>{label}</span>
    </button>
  );
  return (
    <article className="showcase-content">
      <div className="article">
        {m.summary && <p className="article-lede">{m.summary}</p>}
        {content}
        {canVote(m) && <VoteTools m={m} onVote={onVote} />}
        <footer className="article-foot">
          {cta}
          <span className="article-tools">
            <Tool field="saved" icon="saved" label={m.saved ? 'Em Mais tarde' : 'Salvar para mais tarde'} pressed={m.saved} />
            <Tool field="read" icon="i-check" label={m.read ? 'Marcar não lida' : 'Marcar lida'} />
          </span>
        </footer>
      </div>
    </article>
  );
}
