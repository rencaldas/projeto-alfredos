import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useSetState } from '../lib/data';
import { directLink, type Msg } from '../lib/model';
import { messagePath } from '../lib/routes';

/** Card clicável: jogo com uma oferta só vai direto à loja e conta como lido; o resto abre a mensagem. */
export function MessageLink({ m, className, children, onOpen }: { m: Msg; className: string; children: ReactNode; onOpen?: () => void }) {
  const navigate = useNavigate();
  const setState = useSetState();
  const url = directLink(m);
  if (url) {
    return (
      <a className={className} href={url} target="_blank" rel="noopener noreferrer"
        onClick={() => { if (!m.read) setState.mutate({ ids: [m.id], field: 'read', value: true }); onOpen?.(); }}>
        {children}
      </a>
    );
  }
  return <button type="button" className={className} onClick={() => { onOpen?.(); navigate(messagePath(m.id)); }}>{children}</button>;
}
