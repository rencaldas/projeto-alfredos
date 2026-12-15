import { useState, type ReactNode } from 'react';
import { initials } from '../lib/profile';

/** Foto da pessoa. Sem foto, ou se ela não abrir, mostra `fallback` ou as iniciais do nome. */
export function Avatar({ src, name, className, fallback }: { src?: string; name: string; className: string; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const safe = src && /^https:\/\//.test(src) && !failed ? src : null;
  return (
    <span className={className} aria-hidden="true">
      {safe ? <img src={safe} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : fallback ?? <span>{initials(name)}</span>}
    </span>
  );
}
