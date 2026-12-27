import { useState, type FormEvent, type ReactNode } from 'react';
import { LABELS } from '../lib/model';
import { useInvitePerson, usePeople, usePersonLink, useRemovePerson, useUpdatePerson, type Person, type PersonLink } from '../lib/people';
import {
  LIMITS, NO_ACCESS, UFS, accessBots, jobDraft, newsDraft, peopleError, readJob, readNews, readSteamId, type BotMode, type PersonAccess
} from '../lib/peopleRules';
import { TutorBadge } from './Tutor';
import { Badge, Icon, Skeleton, Switch, useConfirm, useToast } from './ui';

type OwnBot = 'gamer' | 'jornalista' | 'secretario';
const BOT_CHOICES: Record<OwnBot, { label: string; options: { mode: BotMode; label: string; hint: string }[] }> = {
  gamer: {
    label: 'Gamer',
    options: [
      { mode: 'off', label: 'Sem acesso', hint: 'O Gamer não aparece para a pessoa.' },
      { mode: 'own', label: 'Gamer próprio', hint: 'Com a lista de desejos da Steam dela. A sua não aparece.' },
      { mode: 'shared', label: 'Ver o meu', hint: 'As mesmas mensagens que você, inclusive a sua lista de desejos.' }
    ]
  },
  jornalista: {
    label: 'Jornalista',
    options: [
      { mode: 'off', label: 'Sem acesso', hint: 'O Jornalista não aparece para a pessoa.' },
      { mode: 'own', label: 'Jornalista próprio', hint: 'Notícias dos assuntos dela, escolhidas pelos interesses dela.' },
      { mode: 'shared', label: 'Ver o meu', hint: 'As mesmas notícias que você recebe.' }
    ]
  },
  secretario: {
    label: 'Secretário',
    options: [
      { mode: 'off', label: 'Sem acesso', hint: 'O Secretário não aparece para a pessoa.' },
      { mode: 'own', label: 'Secretário próprio', hint: 'Vagas da área dela, com nota e textos de candidatura feitos com o perfil dela.' },
      { mode: 'shared', label: 'Ver o meu', hint: 'As suas vagas e os textos de candidatura escritos com o seu perfil.' }
    ]
  }
};

function BotChoice({ bot, mode, onPick, children }: { bot: OwnBot; mode: BotMode; onPick: (mode: BotMode) => void; children: ReactNode }) {
  const { label, options } = BOT_CHOICES[bot];
  return (
    <fieldset className="person-access">
      <legend>{label}</legend>
      {options.map((option) => (
        <label key={option.mode} className="person-option">
          <input type="radio" name={`pessoa-${bot}`} checked={mode === option.mode} onChange={() => onPick(option.mode)} />
          <span className="setting-copy"><strong>{option.label}</strong><span>{option.hint}</span></span>
        </label>
      ))}
      {mode === 'own' && <div className="person-own">{children}</div>}
    </fieldset>
  );
}

function TextField({ id, label, hint, value, rows, maxLength, placeholder, onChange }: {
  id: string; label: string; hint: string; value: string; rows: number; maxLength: number; placeholder?: string; onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="field-box"><textarea id={id} rows={rows} maxLength={maxLength} placeholder={placeholder} aria-describedby={`${id}-dica`}
        value={value} onChange={(event) => onChange(event.target.value)} /></span>
      <small id={`${id}-dica`}>{hint}</small>
    </div>
  );
}

function PersonForm({ person, onClose, onInvited }: { person?: Person; onClose: () => void; onInvited: (link: PersonLink) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const invite = useInvitePerson();
  const update = useUpdatePerson();
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [access, setAccess] = useState<PersonAccess>({ ...NO_ACCESS, ...(person?.access ?? { gamer: 'own' }) });
  const [steam, setSteam] = useState(person?.access.steam_id ?? '');
  const [news, setNews] = useState(() => newsDraft(person?.access.jornalista_config ?? null));
  const [job, setJob] = useState(() => jobDraft(person?.access.secretario_config ?? null));
  const [error, setError] = useState('');
  const busy = invite.isPending || update.isPending;
  const change = (next: Partial<PersonAccess>) => setAccess((current) => ({ ...current, ...next }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const steamId = readSteamId(steam);
    if (steamId === undefined && access.gamer === 'own') {
      setError('Use os 17 números do SteamID64 ou o link steamcommunity.com/profiles/…');
      return;
    }
    const newsRead = readNews(news);
    const jobRead = readJob(job);
    if (access.jornalista === 'own' && 'error' in newsRead) { setError(newsRead.error); return; }
    if (access.secretario === 'own' && 'error' in jobRead) { setError(jobRead.error); return; }
    // Com o Alfredo desligado, o que estiver pela metade é descartado; o que estiver completo fica guardado.
    const input = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      access: {
        ...access,
        steam_id: steamId ?? null,
        jornalista_config: 'value' in newsRead ? newsRead.value : null,
        secretario_config: 'value' in jobRead ? jobRead.value : null
      }
    };
    setError('');
    const newEmail = person && person.email !== input.email;
    if (newEmail && !(await confirm({
      title: 'Trocar o e-mail?',
      message: `${person.name || person.email} sai de todos os aparelhos, e a senha e os links antigos deixam de valer. Para entrar com ${input.email}, vai precisar de um link novo, criado nesta tela.`,
      confirmLabel: 'Trocar e-mail'
    }))) return;
    try {
      if (person) {
        await update.mutateAsync({ id: person.id, ...input });
        toast(newEmail ? 'E-mail trocado. Crie um link novo para a pessoa.' : 'Alterações salvas');
      } else {
        onInvited(await invite.mutateAsync(input));
      }
      onClose();
    } catch (failure) {
      setError(peopleError(failure));
    }
  };

  return (
    <form className="person-form" onSubmit={submit}>
      <div className="person-fields">
        <div className="field">
          <label htmlFor="pessoa-nome">Nome</label>
          <span className="field-box"><input id="pessoa-nome" type="text" autoComplete="off" maxLength={80} placeholder="Opcional" value={name} autoFocus onChange={(event) => setName(event.target.value)} /></span>
        </div>
        <div className="field">
          <label htmlFor="pessoa-email">E-mail</label>
          <span className="field-box"><input id="pessoa-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={254} placeholder="pessoa@exemplo.com"
            value={email} onChange={(event) => setEmail(event.target.value)} /></span>
        </div>
      </div>

      <BotChoice bot="gamer" mode={access.gamer} onPick={(gamer) => change({ gamer })}>
        <div className="field">
          <label htmlFor="pessoa-steam">SteamID64</label>
          <span className="field-box"><input id="pessoa-steam" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="76561190000000000" aria-describedby="pessoa-steam-dica"
            value={steam} onChange={(event) => setSteam(event.target.value)} /></span>
          <small id="pessoa-steam-dica">O perfil e os detalhes dos jogos precisam estar públicos na Steam. Sem o número, chegam só jogos grátis e promoções gerais.</small>
        </div>
      </BotChoice>

      <BotChoice bot="jornalista" mode={access.jornalista} onPick={(jornalista) => change({ jornalista })}>
        <TextField id="pessoa-interesses" label="O que a pessoa quer acompanhar" rows={3} maxLength={LIMITS.interesses} value={news.interesses}
          placeholder="Produz vídeos curtos para YouTube e TikTok. Quer saber de mudanças nas plataformas, ferramentas de edição e formas de monetizar."
          hint="É por este texto que o Jornalista decide o que vale a leitura." onChange={(interesses) => setNews({ ...news, interesses })} />
        <TextField id="pessoa-assuntos" label="Assuntos para buscar" rows={2} maxLength={700} value={news.assuntos}
          placeholder="criadores de conteúdo, edição de vídeo, monetização no YouTube"
          hint={`Separe com vírgula, até ${LIMITS.assuntos}. Assunto específico funciona melhor: só "YouTube" traz muita coisa fora do tema.`} onChange={(assuntos) => setNews({ ...news, assuntos })} />
      </BotChoice>

      <BotChoice bot="secretario" mode={access.secretario} onPick={(secretario) => change({ secretario })}>
        <TextField id="pessoa-perfil" label="Perfil profissional" rows={6} maxLength={LIMITS.perfil} value={job.perfil}
          placeholder="Experiência, ferramentas, formação, resultados e o tipo de vaga que procura."
          hint="As notas e os textos de candidatura usam só o que estiver aqui. O texto é enviado ao Gemini, do Google: peça para a pessoa revisar e não inclua documentos, telefone nem endereço."
          onChange={(perfil) => setJob({ ...job, perfil })} />
        <TextField id="pessoa-termos" label="Vagas para buscar" rows={3} maxLength={1000} value={job.termos}
          placeholder="produção de conteúdo, social media, editor de vídeo, videomaker, redator"
          hint={`Separe com vírgula, até ${LIMITS.termos}. Inclua cargos parecidos. A busca é na Gupy e no trampos.co.`} onChange={(termos) => setJob({ ...job, termos })} />
        <div className="person-place">
          <div className="field">
            <label htmlFor="pessoa-cidade">Cidade</label>
            <span className="field-box"><input id="pessoa-cidade" type="text" autoComplete="off" maxLength={80} placeholder="Opcional" aria-describedby="pessoa-local-dica" value={job.cidade}
              onChange={(event) => setJob({ ...job, cidade: event.target.value })} /></span>
          </div>
          <div className="field">
            <label htmlFor="pessoa-uf">Estado</label>
            <span className="field-box"><select id="pessoa-uf" aria-describedby="pessoa-local-dica" value={job.uf} onChange={(event) => setJob({ ...job, uf: event.target.value })}>
              <option value="">–</option>
              {UFS.map((uf) => <option key={uf}>{uf}</option>)}
            </select></span>
          </div>
          <small id="pessoa-local-dica">Vagas presenciais e híbridas só entram nessa cidade. Sem cidade, só as remotas.</small>
        </div>
        <TextField id="pessoa-ignorar" label="Ignorar no título" rows={2} maxLength={1300} value={job.ignorar} placeholder="gerente, coordenador, sênior"
          hint="Opcional. Vagas com uma destas palavras no título nem são avaliadas." onChange={(ignorar) => setJob({ ...job, ignorar })} />
      </BotChoice>

      <fieldset className="person-access">
        <legend>Sentinela</legend>
        <Switch label="Ver o meu" hint="Os alertas dos seus repositórios, inclusive os privados." on={access.sentinela} onToggle={() => change({ sentinela: !access.sentinela })} />
      </fieldset>

      <fieldset className="person-access">
        <legend>Tutor</legend>
        <Switch label="Liberar os jogos" hint="Puzzles, jogos rápidos e perguntas de programação. O nível e a sequência são da pessoa." on={access.tutor} onToggle={() => change({ tutor: !access.tutor })} />
      </fieldset>

      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="settings-actions">
        <button className="primary-btn" type="submit" disabled={busy}>{busy ? 'Salvando…' : person ? 'Salvar' : 'Criar convite'}</button>
        <button className="settings-btn" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
      </div>
    </form>
  );
}

function LinkCard({ link, onClose }: { link: PersonLink; onClose: () => void }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast('Link copiado');
    } catch {
      toast('Não foi possível copiar. Selecione o link e copie à mão.');
    }
  };
  return (
    <section className="settings-card person-link" aria-labelledby="pessoa-link" role="status">
      <h2 id="pessoa-link">{link.step === 'invite' ? 'Convite pronto' : 'Link de senha pronto'}</h2>
      <p className="settings-hint settings-hint-flat">Mande este link para <strong>{link.email}</strong>. Nenhum e-mail foi enviado. Ele serve para criar a senha, vale uma vez e vence em pouco tempo.</p>
      <div className="field"><span className="field-box"><input type="text" readOnly aria-label="Link" value={link.url} onFocus={(event) => event.target.select()} /></span></div>
      <p className="settings-hint settings-hint-flat">Não abra você: isso gasta o link e troca a conta deste aparelho.</p>
      <div className="settings-actions">
        <button className="primary-btn" type="button" onClick={copy}><Icon name="i-copy" />Copiar link</button>
        <button className="settings-btn" type="button" onClick={onClose}>Fechar</button>
      </div>
    </section>
  );
}

const DATE = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayKey = (date: Date) => date.toDateString();

/** O mais recente entre a última renovação de sessão e o último login com senha. */
const lastAccess = (person: Person) => {
  const times = [person.last_seen_at, person.last_sign_in_at].filter(Boolean).map((value) => new Date(value as string).getTime());
  return times.length ? new Date(Math.max(...times)) : null;
};

const statusOf = (person: Person) => {
  const seen = lastAccess(person);
  if (!seen) return person.confirmed ? 'Ainda não entrou' : 'Convite pendente';
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const day = dayKey(seen) === dayKey(today) ? 'hoje' : dayKey(seen) === dayKey(yesterday) ? 'ontem' : `em ${DATE.format(seen)}`;
  return `Último acesso ${day} às ${TIME.format(seen)}`;
};

export function People({ onView }: { onView: (person: Person) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const people = usePeople();
  const createLink = usePersonLink();
  const remove = useRemovePerson();
  const [editing, setEditing] = useState<string | null>(null);
  const [link, setLink] = useState<PersonLink | null>(null);
  const busy = createLink.isPending || remove.isPending;
  const open = (id: string) => { setLink(null); setEditing(id); };
  const showLink = (next: PersonLink) => { setLink(next); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const askLink = async (person: Person) => {
    try { showLink(await createLink.mutateAsync(person)); } catch (error) { toast(peopleError(error)); }
  };
  const askRemove = async (person: Person) => {
    const yes = await confirm({
      title: `Remover ${person.name || person.email}?`,
      message: 'A conta é apagada com as mensagens, os salvos e as candidaturas dela. Não dá para desfazer. Para só tirar o acesso, edite e desligue os Alfredos.',
      confirmLabel: 'Remover'
    });
    if (!yes) return;
    try {
      await remove.mutateAsync(person.id);
      setLink(null);
      toast('Pessoa removida');
    } catch (error) { toast(peopleError(error)); }
  };

  return (
    <div className="settings people">
      <div className="inbox-head people-head">
        <h1>Pessoas</h1>
        {editing !== 'new' && <button className="primary-btn" type="button" onClick={() => open('new')}><Icon name="i-plus" />Convidar</button>}
      </div>

      {link && <LinkCard link={link} onClose={() => setLink(null)} />}
      {editing === 'new' && (
        <section className="settings-card" aria-labelledby="pessoa-nova">
          <h2 id="pessoa-nova">Convidar pessoa</h2>
          <PersonForm onClose={() => setEditing(null)} onInvited={showLink} />
        </section>
      )}

      {people.isPending && <Skeleton kind="list" label="Buscando as pessoas…" />}
      {people.isError && (
        <div className="empty state-box" role="alert">
          <Icon name="i-close" /><h3>Não consegui carregar as pessoas</h3><p>{peopleError(people.error)}</p>
          <button className="primary-btn" type="button" onClick={() => people.refetch()}>Tentar de novo</button>
        </div>
      )}
      {people.data?.length === 0 && editing !== 'new' && (
        <div className="empty state-box"><Icon name="i-users" /><h3>Só você por aqui</h3><p>Convide alguém e escolha quais Alfredos a pessoa vê.</p></div>
      )}

      {people.data?.map((person) => {
        const bots = accessBots(person.access);
        return (
          <section key={person.id} className="settings-card" aria-labelledby={`pessoa-${person.id}`}>
            <div className="person-head">
              <h2 id={`pessoa-${person.id}`}>{person.name || person.email}</h2>
              <p>{person.name && <span>{person.email}</span>}<span>{statusOf(person)}</span></p>
            </div>
            {editing === person.id
              ? <PersonForm person={person} onClose={() => setEditing(null)} onInvited={showLink} />
              : (
                <>
                  <ul className="person-bots" aria-label="Acessos">
                    {bots.map(({ bot, own }) => <li key={bot}><Badge bot={bot} size="sm" />{LABELS[bot]}{own && ' próprio'}</li>)}
                    {person.access.tutor && <li><TutorBadge size="sm" />Tutor</li>}
                    {bots.length === 0 && !person.access.tutor && <li className="none">Sem acesso a nenhum Alfredo</li>}
                  </ul>
                  <div className="settings-actions">
                    <button className="settings-btn person-view" type="button" onClick={() => onView(person)}><Icon name="i-eye" />Ver como a pessoa</button>
                    <button className="settings-btn" type="button" onClick={() => open(person.id)}>Editar</button>
                    <button className="settings-btn" type="button" disabled={busy} onClick={() => askLink(person)}>{person.confirmed ? 'Link para nova senha' : 'Novo link de convite'}</button>
                    <button className="settings-btn person-remove" type="button" disabled={busy} onClick={() => askRemove(person)}>Remover</button>
                  </div>
                </>
              )}
          </section>
        );
      })}
    </div>
  );
}
