import { useSetVote } from '../lib/data';
import { VOTE_REASONS, VOTE_REASON_LABEL, type Msg, type Vote, type VoteReason } from '../lib/model';
import { useViewOnly } from './Assist';
import { Icon, useToast } from './ui';

export type VoteHandler = (vote: Vote | null, reason?: VoteReason | null) => void;

function voteText(m: Msg, vote: Vote | null): string {
  if (!vote) return 'Opinião removida';
  if (m.kind === 'game') return vote === 1 ? 'Anotado: você gostou deste jogo' : 'Anotado: o Gamer não traz mais este jogo';
  const what = m.kind === 'job' ? 'vagas' : 'notícias';
  return vote === 1 ? `Anotado: mais ${what} assim` : `Anotado: menos ${what} assim`;
}

/** Grava a opinião, avisa na tela e oferece desfazer. */
export function useVote() {
  const setVote = useSetVote();
  const toast = useToast();
  const viewOnly = useViewOnly();
  return (m: Msg, vote: Vote | null, reason: VoteReason | null = null) => {
    if (viewOnly()) return;
    const send = (next: Vote | null, why: VoteReason | null) => setVote.mutateAsync({ id: m.id, vote: next, reason: why })
      .catch(() => toast('Não consegui salvar sua opinião. Tente de novo.'));
    void send(vote, reason);
    toast(voteText(m, vote), { label: 'Desfazer', run: () => void send(m.vote, m.voteReason) });
  };
}

const OPTIONS = [[1, 'Gostei', 'i-like'], [-1, 'Não gostei', 'i-dislike']] as const;

/** Pílula 👍/👎 do rodapé do card. Tocar de novo na opção marcada desfaz. */
export const VotePill = ({ m, onVote }: { m: Msg; onVote: VoteHandler }) => (
  <div className="vote-pill" role="group" aria-label={`Sua opinião sobre ${m.title}`}>
    {OPTIONS.map(([value, label, icon]) => (
      <button key={value} type="button" className={value === 1 ? 'like' : 'dislike'} title={label} aria-label={label} aria-pressed={m.vote === value}
        onClick={() => onVote(m.vote === value ? null : value)}>
        <Icon name={icon} />
      </button>
    ))}
  </div>
);

const ReasonChips = ({ m, onVote }: { m: Msg; onVote: VoteHandler }) => (
  <span className="vote-chips">
    {VOTE_REASONS.map((reason) => (
      <button key={reason} type="button" aria-pressed={m.voteReason === reason} onClick={() => onVote(-1, m.voteReason === reason ? null : reason)}>
        {VOTE_REASON_LABEL[reason]}
      </button>
    ))}
  </span>
);

/** Cobre o texto do card da vaga logo depois do 👎, sem mudar o tamanho dele. */
export const VoteReasonPanel = ({ m, onVote, onClose }: { m: Msg; onVote: VoteHandler; onClose: () => void }) => (
  <div className="vote-reason" role="group" aria-label="O que não combinou nesta vaga?">
    <strong>O que não combinou?<button type="button" aria-label="Pular" title="Pular" onClick={onClose}><Icon name="i-close" /></button></strong>
    <ReasonChips m={m} onVote={(vote, reason) => { onVote(vote, reason); onClose(); }} />
  </div>
);

/** Versão com texto, no rodapé do card aberto. */
export const VoteTools = ({ m, onVote }: { m: Msg; onVote: VoteHandler }) => (
  <div className="vote-tools">
    <span className="vote-question">{m.kind === 'job' ? 'Esta vaga combina com você?' : m.kind === 'game' ? 'Gostou deste jogo?' : 'Esta notícia foi útil?'}</span>
    {OPTIONS.map(([value, label, icon]) => (
      <button key={value} type="button" className={`article-tool ${value === 1 ? 'like' : 'dislike'}`} aria-label={label} aria-pressed={m.vote === value} onClick={() => onVote(m.vote === value ? null : value)}>
        <Icon name={icon} /><span>{label}</span>
      </button>
    ))}
    {m.kind === 'job' && m.vote === -1 && <ReasonChips m={m} onVote={onVote} />}
  </div>
);
