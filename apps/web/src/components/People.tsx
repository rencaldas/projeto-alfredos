import { useState, type FormEvent } from 'react';
import { LABELS } from '../lib/model';
import { useInvitePerson, usePeople, usePersonLink, useRemovePerson, useUpdatePerson, type Person, type PersonLink } from '../lib/people';
import { NO_ACCESS, accessBots, peopleError, readSteamId, type GamerMode, type PersonAccess } from '../lib/peopleRules';
import { Badge, Icon, Switch, useConfirm, useToast } from './ui';

const GAMER_OPTIONS: { mode: GamerMode; label: string; hint: string }[] = [
  { mode: 'off', label: 'Sem acesso', hint: 'O Gamer não aparece para a pessoa.' },
  { mode: 'own', label: 'Gamer próprio', hint: 'Com a lista de desejos da Steam dela. A sua não aparece.' },
  { mode: 'shared', label: 'Ver o meu', hint: 'As mesmas mensagens que você, inclusive a sua lista de desejos.' }
];
const SHARED: { key: 'jornalista' | 'secretario' | 'sentinela'; label: string; hint: string }[] = [
  { key: 'jornalista', label: 'Jornalista', hint: 'As mesmas notícias que você recebe.' },
  { key: 'secretario', label: 'Secretário', hint: 'As suas vagas e os textos de candidatura escritos com o seu perfil.' },
  { key: 'sentinela', label: 'Sentinela', hint: 'Os alertas dos seus repositórios, inclusive os privados.' }
];

function PersonForm({ person, onClose, onInvited }: { person?: Person; onClose: () => void; onInvited: (link: PersonLink) => void }) {
  const toast = useToast();
  const invite = useInvitePerson();
  const update = useUpdatePerson();
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [access, setAccess] = useState<PersonAccess>(person?.access ?? { ...NO_ACCESS, gamer: 'own' });
  const [steam, setSteam] = useState(person?.access.steam_id ?? '');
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
    const input = { name: name.trim(), email: email.trim().toLowerCase(), access: { ...access, steam_id: steamId ?? null } };
    setError('');
    try {
      if (person) {
        await update.mutateAsync({ id: person.id, ...input });
        toast('Alterações salvas');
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

      <fieldset className="person-access">
        <legend>Gamer</legend>
        {GAMER_OPTIONS.map((option) => (
          <label key={option.mode} className="person-option">
            <input type="radio" name="pessoa-gamer" checked={access.gamer === option.mode} onChange={() => change({ gamer: option.mode })} />
            <span className="setting-copy"><strong>{option.label}</strong><span>{option.hint}</span></span>
          </label>
        ))}
        {access.gamer === 'own' && (
          <div className="field">
            <label htmlFor="pessoa-steam">SteamID64</label>
            <span className="field-box"><input id="pessoa-steam" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="76561190000000000" aria-describedby="pessoa-steam-dica"
              value={steam} onChange={(event) => setSteam(event.target.value)} /></span>
            <small id="pessoa-steam-dica">O perfil e os detalhes dos jogos precisam estar públicos na Steam. Sem o número, chegam só jogos grátis e promoções gerais.</small>
          </div>
        )}
      </fieldset>

      <fieldset className="person-access">
        <legend>Outros Alfredos</legend>
        {SHARED.map(({ key, label, hint }) => (
          <Switch key={key} label={label} hint={hint} on={access[key]} onToggle={() => change({ [key]: !access[key] })} />
        ))}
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
const statusOf = (person: Person) => {
  if (person.last_sign_in_at) return `Última entrada em ${DATE.format(new Date(person.last_sign_in_at))}`;
  return person.confirmed ? 'Ainda não entrou' : 'Convite pendente';
};

export function People() {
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

      {people.isPending && <div className="empty state-box"><h3>Buscando as pessoas…</h3></div>}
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
                    {bots.length === 0 && <li className="none">Sem acesso a nenhum Alfredo</li>}
                  </ul>
                  <div className="settings-actions">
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
