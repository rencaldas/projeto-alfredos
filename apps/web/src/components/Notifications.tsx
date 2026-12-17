import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { LABELS, bellFeed, bellSync, dayLabel, newSince, sourceOf, timeLabel, type BotKey, type Msg } from '../lib/model';
import { useViewing } from '../lib/assist';
import { isDemo, useClearBell } from '../lib/data';
import { addBellCleared, bellCleared, bellSeenAt, removeBellCleared, setBellSeenAt } from '../lib/prefs';
import { useViewOnly } from './Assist';
import { MessageLink } from './MessageLink';
import { Badge, DashEmpty, FeatureCardContent, Icon } from './ui';

/** Quantos cards o painel mostra por vez, no total ou em cada Alfredo. */
const PANEL_LIMIT = 30;

/**
 * Sino com tudo o que os Alfredos publicam. O número some ao abrir o painel; a etiqueta "Nova" fica até a
 * mensagem ser lida. Limpar esvazia só o sino: lidas ou não, elas continuam em Mensagens. O que foi limpo fica na
 * conta e some do sino em todos os aparelhos; o que já foi visto fica guardado só neste. Por isso, vendo a conta de
 * outra pessoa, o número conta todas as não lidas do sino dela. `fetchedAt` muda a cada busca.
 */
export function useNotifications(messages: Msg[], fetchedAt: number) {
  const [open, setOpen] = useState(false);
  const viewing = useViewing();
  const viewOnly = useViewOnly();
  const [seenAt, setSeenAt] = useState(() => (viewing ? 0 : bellSeenAt()));
  const [cleared, setCleared] = useState(() => (viewing ? new Set<string>() : bellCleared()));
  const feed = bellFeed(messages, cleared);
  const latest = feed[0]?.at.valueOf() ?? 0;

  // Com o painel aberto, o que chega já conta como visto.
  useEffect(() => {
    if (!open || latest <= seenAt) return;
    if (!viewing) setBellSeenAt(latest);
    setSeenAt(latest);
  }, [open, latest, seenAt, viewing]);

  // A limpa some na hora e espera neste aparelho até o banco confirmar. Se o envio falhar, a próxima busca tenta de novo.
  const sendCleared = useClearBell();
  const sending = useRef(false);
  useEffect(() => {
    if (isDemo || viewing || cleared.size === 0) return;
    const { confirmed, unsent } = bellSync(messages, cleared);
    if (confirmed.length) setCleared(removeBellCleared(confirmed));
    if (!unsent.length || sending.current) return;
    sending.current = true;
    sendCleared(unsent).catch(() => {}).finally(() => { sending.current = false; });
  }, [messages, cleared, fetchedAt, sendCleared, viewing]);

  return {
    open,
    feed,
    count: newSince(feed, seenAt).length,
    seenAt,
    cleared,
    show: () => setOpen(true),
    close: () => setOpen(false),
    /** Devolve false quando nada foi limpo. */
    clear: (ids: string[]) => {
      if (viewOnly()) return false;
      setCleared(addBellCleared(ids));
      return true;
    }
  };
}

export type Notifications = ReturnType<typeof useNotifications>;

export function BellIcon({ count }: { count: number }) {
  return (
    <span className="bell">
      <Icon name="i-bell" />
      {count > 0 && <span className="bell-count" aria-hidden="true">{count > 9 ? '9+' : count}</span>}
    </span>
  );
}

export const bellLabel = (count: number) => (count ? `Notificações: ${count} ${count === 1 ? 'mensagem nova' : 'mensagens novas'}` : 'Notificações');

/** Rodapé do card. No jogo, a loja já aparece embaixo do preço; no alerta, o projeto já é o título. */
const footText = (m: Msg) => [m.kind === 'game' || m.bot === 'security' ? '' : sourceOf(m), `${dayLabel(m.at)} · ${timeLabel(m.at)}`].filter(Boolean).join(' · ');

function PanelBody({ feed, close, clear, bots }: Pick<Notifications, 'feed' | 'close' | 'clear'> & { bots: BotKey[] }) {
  const list = useRef<HTMLDivElement>(null);
  const [bot, setBot] = useState<BotKey | null>(null);
  const [justCleared, setJustCleared] = useState(false);
  const matching = feed.filter((m) => !bot || m.bot === bot);
  const shown = matching.slice(0, PANEL_LIMIT);
  const pick = (next: BotKey | null) => { setBot(next); setJustCleared(false); list.current?.scrollTo({ top: 0 }); };
  const clearAll = () => {
    if (!clear(matching.map((m) => m.id))) return;
    setJustCleared(true);
    // Com o sino vazio o botão fica desligado; o foco vai para a lista em vez de se perder.
    list.current?.focus();
    list.current?.scrollTo({ top: 0 });
  };

  return (
    <div className="notif-box">
      <header className="notif-head">
        <h2 id="notif-title">Notificações</h2>
        <button type="button" className="notif-close" aria-label="Fechar notificações" onClick={close}><Icon name="i-close" /></button>
      </header>
      {bots.length > 1 && (
        <div className="notif-filter" role="group" aria-label="Filtrar por Alfredo">
          <button type="button" className="bot-all" aria-pressed={!bot} onClick={() => pick(null)}>Tudo</button>
          {bots.map((key) => (
            <button key={key} type="button" className={`bot-${key}`} aria-pressed={bot === key} onClick={() => pick(key)}>{LABELS[key]}</button>
          ))}
        </div>
      )}
      <div ref={list} className="notif-list" tabIndex={-1}>
        {shown.length === 0 && <DashEmpty icon="i-bell" title={justCleared ? 'Tudo limpo' : 'Nada por aqui'} text={`Quando ${bot ? `o Alfredo ${LABELS[bot]}` : 'um Alfredo'} publicar algo, aparece aqui.`} />}
        {shown.map((m) => (
          <MessageLink key={m.id} m={m} onOpen={close} className={`feature-card bot-${m.bot}${m.read ? ' seen' : ''}`}>
            <FeatureCardContent m={m} priced isNew={!m.read} foot={<><Badge bot={m.bot} size="sm" /><span>{footText(m)}</span></>} />
          </MessageLink>
        ))}
      </div>
      <footer className="notif-foot">
        <button type="button" disabled={matching.length === 0} onClick={clearAll}>
          <Icon name="i-trash" />{bot ? `Limpar notificações do ${LABELS[bot]}` : 'Limpar notificações'}
        </button>
      </footer>
    </div>
  );
}

export function NotificationsPanel({ open, feed, close, clear, bots }: Notifications & { bots: BotKey[] }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const outside = (event: ReactMouseEvent) => { if (event.target === event.currentTarget) close(); };

  return (
    <dialog ref={dialog} className="notif" aria-labelledby="notif-title" onClick={outside} onClose={close}
      onCancel={(event) => { event.preventDefault(); close(); }}>
      {open && <PanelBody feed={feed} close={close} clear={clear} bots={bots} />}
    </dialog>
  );
}
