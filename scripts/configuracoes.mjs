import { STATES, readJobSettings, readNewsSettings } from '../supabase/functions/_shared/bot-settings.mjs';

const CATEGORIAS = ['Novidades', 'Ferramentas', 'Tendências', 'Mercado e negócios', 'Carreira', 'Cultura', 'Tecnologia', 'Outros'];

/**
 * Configuração do Jornalista para outra pessoa: busca por assunto em vez dos sites de programação do dono.
 * O nome da fonte aparece no log do GitHub Actions, que é público, então não leva o assunto.
 */
export function newsConfigFor(base, input) {
  const settings = readNewsSettings(input);
  if (!settings) return null;
  return {
    ...base,
    publico: 'pessoa',
    interesses: settings.interesses,
    categorias: CATEGORIAS,
    fontes: settings.assuntos.map((assunto, index) => ({ nome: `Assunto ${index + 1}`, tipo: 'assunto', assunto }))
  };
}

/** Configuração do Secretário para outra pessoa, com o perfil dela. Os limites menores protegem a cota gratuita do Gemini. */
export function jobConfigFor(base, input) {
  const settings = readJobSettings(input);
  if (!settings) return null;
  return {
    perfil: settings.perfil,
    config: {
      ...base,
      ...base.outrasContas,
      termosDeBusca: settings.termos,
      repositoriosGithub: [],
      trampos: true,
      recrutador: 'recrutador experiente na área do candidato',
      local: settings.uf ? { cidade: settings.cidade, estado: STATES[settings.uf], siglaEstado: settings.uf } : null,
      palavrasExcluidasNoTitulo: settings.ignorar
    }
  };
}

/** Contas com este bot próprio. Uma configuração que não serve é pulada, sem derrubar a execução. */
export async function accountsWith(store, build, { log = console } = {}) {
  const accounts = [];
  for (const item of await store.accounts()) {
    const settings = build(item.settings);
    if (settings) accounts.push({ account: item.account, ...settings });
    else log.warn('[contas] uma conta está sem configuração válida e foi pulada. Confira na tela Pessoas.');
  }
  return accounts;
}
