import { useCallback } from 'react';
import { useViewing } from '../lib/assist';
import { Icon, useToast } from './ui';

/** Para os botões que gravam: vendo outra conta, avisa e devolve true, e quem chamou não faz nada. */
export function useViewOnly() {
  const viewing = useViewing();
  const toast = useToast();
  return useCallback(() => {
    if (viewing) toast(`Só visualização: nada muda na conta de ${viewing.name}`);
    return Boolean(viewing);
  }, [viewing, toast]);
}

/** Faixa do topo, sempre à vista, para não confundir a conta da pessoa com a sua. */
export function AssistBar() {
  const viewing = useViewing();
  if (!viewing) return null;
  return (
    <div className="assist-bar" role="region" aria-label="Vendo outra conta">
      <Icon name="i-eye" />
      <p><span>Vendo como </span><strong>{viewing.name}</strong><small>Só visualização</small></p>
      <button type="button" onClick={viewing.exit}>Sair</button>
    </div>
  );
}

/** Os ajustes são do aparelho: os daqui mudariam o seu celular, não o da pessoa. */
export function AssistSettings() {
  const viewing = useViewing();
  return (
    <div className="settings">
      <div className="inbox-head"><h1>Ajustes</h1></div>
      <section className="settings-card">
        <h2>Ficam no aparelho da pessoa</h2>
        <p className="settings-hint settings-hint-flat">Tema, avisos, widgets e senha de {viewing?.name} não aparecem aqui. Para mudar os seus, saia desta visualização.</p>
      </section>
    </div>
  );
}
