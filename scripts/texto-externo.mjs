/**
 * Leitura de HTML, XML e Markdown vindos de fora. Tudo aqui anda pelo texto uma vez só:
 * as expressões com `[\s\S]*?` e `[^>]*` voltavam ao início a cada tentativa, e um texto
 * malformado de propósito segurava o bot por minutos.
 */
const MAX_ATTRIBUTES = 4000;

/** Lê a resposta até `maxBytes`. Passou disso, lança erro ou, com `truncate`, devolve só o começo. */
export async function readText(response, maxBytes, { truncate = false } = {}) {
  const tooBig = () => new Error(`Resposta maior que ${Math.round(maxBytes / 1024)} KB.`);
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (text.length <= maxBytes) return text;
    if (truncate) return text.slice(0, maxBytes);
    throw tooBig();
  }
  const decoder = new TextDecoder();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = maxBytes - size;
    size += value.byteLength;
    if (size > maxBytes) {
      reader.cancel().catch(() => {});
      if (!truncate) throw tooBig();
      parts.push(decoder.decode(value.subarray(0, room), { stream: true }));
      break;
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  return parts.join('') + decoder.decode();
}

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O conteúdo de cada `<tag …>…</tag>`, na ordem. */
export function* tagBlocks(text, tagName) {
  const open = new RegExp(`<${escapeRegex(tagName)}\\b`, 'gi');
  const close = new RegExp(`</${escapeRegex(tagName)}>`, 'gi');
  while (open.exec(text)) {
    const start = text.indexOf('>', open.lastIndex) + 1;
    if (!start) return;
    close.lastIndex = start;
    const end = close.exec(text);
    if (!end) return;
    yield text.slice(start, end.index);
    open.lastIndex = close.lastIndex;
  }
}

/** O nome e os atributos de cada tag de abertura com um dos nomes dados. */
export function* openTags(text, ...names) {
  const open = new RegExp(`<(${names.map(escapeRegex).join('|')})\\b`, 'gi');
  for (let match; (match = open.exec(text)); ) {
    const end = text.indexOf('>', open.lastIndex);
    if (end < 0) return;
    yield { tag: match[1].toLowerCase(), attrs: text.slice(open.lastIndex, Math.min(end, open.lastIndex + MAX_ATTRIBUTES)) };
    open.lastIndex = end + 1;
  }
}

/** Troca tudo entre `start` e `end`, com os dois. `replace` recebe o miolo. Sem o `end`, o resto fica como está. */
function replaceBetween(text, start, end, replace) {
  const parts = [];
  let position = 0;
  for (;;) {
    const from = text.indexOf(start, position);
    const to = from < 0 ? -1 : text.indexOf(end, from + start.length);
    if (to < 0) return parts.length ? parts.join('') + text.slice(position) : text;
    parts.push(text.slice(position, from), replace(text.slice(from + start.length, to)));
    position = to + end.length;
  }
}

export const unwrapCdata = (text) => replaceBetween(text, '<![CDATA[', ']]>', (inside) => inside);
export const stripComments = (text) => replaceBetween(text, '<!--', '-->', () => ' ');
export const stripTags = (text) => replaceBetween(text, '<', '>', (inside) => (inside ? ' ' : '<>'));

/** Tira o espaço das pontas de cada linha e as linhas vazias. */
export const tidyLines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean).join('\n');

/** Caractere de uma entidade numérica. Códigos que não existem, ou que o banco recusa, somem em vez de derrubar o bot. */
export function fromCode(code) {
  const valid = Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
  return valid ? String.fromCodePoint(code) : '';
}
