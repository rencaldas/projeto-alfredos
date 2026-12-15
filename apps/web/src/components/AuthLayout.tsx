import type { ReactNode } from 'react';
import type { BotKey } from '../lib/model';

const TILES: BotKey[] = ['game', 'news', 'job', 'security'];

/** Moldura das telas de entrada: os Alfredos de um lado, o formulário do outro. No celular, a arte vira uma faixa no topo. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth" id="main">
      <section className="auth-art">
        <div className="auth-tiles" aria-hidden="true">
          {TILES.map((bot) => <span key={bot} className={`auth-tile bot-${bot}`}><svg><use href={`#b-${bot}`} /></svg></span>)}
        </div>
        <span className="auth-brand"><svg className="brand-logo" aria-hidden="true"><use href="#logo-alfredos" /></svg>alfredos</span>
        <p className="auth-pitch">O que importa, já separado para você.</p>
        <img className="auth-figure" src="/assets/alfredo.webp" alt="" width="569" height="560" />
      </section>
      <section className="auth-panel">{children}</section>
    </main>
  );
}
