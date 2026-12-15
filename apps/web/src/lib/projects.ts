import type { RepoCard } from './profile';

/** Capa de um projeto: o print da página principal, as cores do fundo e os ícones do que ele faz. */
export interface ProjectCover {
  title: string;
  /** Arquivo em public/assets/projetos. */
  print: string;
  frame: 'browser' | 'terminal';
  /** O que aparece na barra de endereço ou no título do terminal. */
  address: string;
  tones: [strong: string, deep: string];
  icons: { icon: string; color: string }[];
}

const COVERS: Record<string, ProjectCover> = {
  'seslock-holmes': {
    title: 'Seslock Holmes', print: 'seslock-holmes.webp', frame: 'browser', address: 'seslock-holmes.vercel.app', tones: ['#6d8bff', '#131a4a'],
    icons: [{ icon: 'i-search', color: '#5f7dff' }, { icon: 'i-mail', color: '#f59e0b' }, { icon: 'i-chart', color: '#22b07d' }]
  },
  'liac-club': {
    title: 'LIAC Club', print: 'liac-club.webp', frame: 'browser', address: 'liac-club.vercel.app', tones: ['#ff5c8a', '#5c0f31'],
    icons: [{ icon: 'i-flask', color: '#d81e5b' }, { icon: 'i-news', color: '#f0743e' }, { icon: 'i-user', color: '#a33bb8' }]
  },
  projeto_extensao_vi: {
    title: 'Cifra de Blocos', print: 'cifra.webp', frame: 'terminal', address: 'avalanche_demo.py', tones: ['#ffd43b', '#173a5c'],
    icons: [{ icon: 'i-lock', color: '#3776ab' }, { icon: 'i-code', color: '#c99700' }, { icon: 'i-chart', color: '#1f9d6b' }]
  },
  'rencaldas.github.io': {
    title: 'Portfólio', print: 'portfolio.webp', frame: 'browser', address: 'rencaldas.github.io', tones: ['#5b9dff', '#10182b'],
    icons: [{ icon: 'i-user', color: '#3f7dea' }, { icon: 'i-code', color: '#e5532d' }, { icon: 'i-job', color: '#1f9d6b' }]
  },
  'marketplace-project': {
    title: 'Ideal Marketplace', print: 'marketplace.webp', frame: 'browser', address: 'Ideal Marketplace', tones: ['#ffd23f', '#0c5b50'],
    icons: [{ icon: 'i-cart', color: '#1f9c88' }, { icon: 'i-star', color: '#e0a100' }, { icon: 'i-lock', color: '#e5532d' }]
  }
};
COVERS['ideal-marketplace-project'] = COVERS['marketplace-project'];

/** Capa pronta do repositório, se ele já tiver um print. */
export const projectCover = (repo: Pick<RepoCard, 'name'>): ProjectCover | null => {
  const key = repo.name.toLowerCase();
  return Object.hasOwn(COVERS, key) ? COVERS[key] : null;
};
