/** O que o Jornalista e o Secretário próprios de uma pessoa precisam saber dela. Usado pela função `members` e pelos bots. */
export const STATES = Object.freeze({
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo',
  GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba',
  PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul',
  RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins'
});

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function text(value, { min = 0, max }) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') return undefined;
  const clean = value.replace(CONTROL_CHARS, '').trim();
  return clean.length >= min && clean.length <= max ? clean : undefined;
}

function list(value, { min = 0, max, itemMax }) {
  if (value === undefined || value === null) value = [];
  if (!Array.isArray(value)) return undefined;
  const items = value.map((item) => (typeof item === 'string' ? text(item.replace(/\s+/g, ' '), { min: 2, max: itemMax }) : undefined));
  if (items.includes(undefined)) return undefined;
  const unique = [...new Map(items.map((item) => [item.toLocaleLowerCase('pt-BR'), item])).values()];
  return unique.length >= min && unique.length <= max ? unique : undefined;
}

const valid = (settings) => (Object.values(settings).includes(undefined) ? null : settings);
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** { interesses, assuntos }, ou null se não serve para rodar o Jornalista. */
export function readNewsSettings(input) {
  if (!isObject(input)) return null;
  return valid({
    interesses: text(input.interesses, { min: 10, max: 1500 }),
    assuntos: list(input.assuntos, { min: 1, max: 10, itemMax: 60 })
  });
}

/** { perfil, termos, cidade, uf, ignorar }, ou null. Sem cidade e estado, valem só as vagas remotas. */
export function readJobSettings(input) {
  if (!isObject(input)) return null;
  const settings = valid({
    perfil: text(input.perfil, { min: 30, max: 6000 }),
    termos: list(input.termos, { min: 1, max: 15, itemMax: 60 }),
    cidade: text(input.cidade, { max: 80 }),
    uf: input.uf === undefined || input.uf === null || input.uf === '' ? '' : Object.hasOwn(STATES, input.uf) ? input.uf : undefined,
    ignorar: list(input.ignorar, { max: 30, itemMax: 40 })
  });
  return settings && Boolean(settings.cidade) === Boolean(settings.uf) ? settings : null;
}
