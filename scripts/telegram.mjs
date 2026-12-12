const TELEGRAM_MESSAGE_LIMIT = 4096;
const TELEGRAM_CAPTION_LIMIT = 1024;

export function requireEnv(name) {
  const value = process.env[name];

  if (!value || value.trim() === '') {
    throw new Error(`A variavel de ambiente ${name} precisa estar configurada.`);
  }

  return value.trim();
}

/**
 * Chave do corte do Telegram (etapa 6). Sem TELEGRAM_ENABLED, ou com qualquer valor que não
 * seja de desligar, os bots seguem no modo duplo. Com "false" (ou 0/off/no/nao), nada vai
 * para o Telegram e o app vira o único canal.
 */
export function telegramEnabled(env = process.env) {
  const value = String(env.TELEGRAM_ENABLED ?? '').trim().toLowerCase();
  return !['false', '0', 'off', 'no', 'nao'].includes(value);
}

export function optionalEnv(name, fallback) {
  const value = process.env[name];
  return value && value.trim() !== '' ? value.trim() : fallback;
}

export function truncateText(text, limit = TELEGRAM_CAPTION_LIMIT) {
  if (text.length <= limit) {
    return text;
  }

  return `${splitMessage(text, limit - 1)[0]}…`;
}

export function splitMessage(text, limit = TELEGRAM_MESSAGE_LIMIT) {
  if (text.length <= limit) return [text];

  const parts = [];
  const openTags = [];
  let current = '';
  let hasText = false;
  const closeTags = () => openTags.toReversed().map(({ name }) => `</${name}>`).join('');
  const reopenTags = () => openTags.map(({ opening }) => opening).join('');

  for (const [token] of text.matchAll(/<[^>]*>|&(?:#[0-9]+|#x[0-9a-f]+|[a-z]+);|[^<&]|[<&]/giu)) {
    const tag = token.match(/^<(\/)?([a-z][a-z0-9]*)\b[^>]*>$/i);
    const closing = tag?.[1] && openTags.at(-1)?.name === tag[2].toLowerCase();
    const extraClose = tag && !tag[1] && !token.endsWith('/>') ? `</${tag[2]}>` : '';
    const reserved = closeTags().length + extraClose.length;

    if (current.length + token.length + reserved > limit) {
      if (!hasText || token.length + reopenTags().length + reserved > limit) {
        return splitMessage(escapeHtml(stripHtml(text)), limit);
      }
      parts.push(current + closeTags());
      current = reopenTags();
      hasText = false;
    }

    current += token;
    if (closing) openTags.pop();
    else if (tag && !tag[1] && !token.endsWith('/>')) {
      openTags.push({ name: tag[2].toLowerCase(), opening: token });
    } else if (!tag) hasText = true;
  }

  if (current) parts.push(current);
  return parts;
}

function stripHtml(text) {
  return text.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|apos);|&#(?:\d+|x[\da-f]+);/gi, (entity) => {
    const named = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
    if (named[entity.toLowerCase()]) return named[entity.toLowerCase()];
    const hex = entity[2]?.toLowerCase() === 'x';
    const codePoint = Number.parseInt(entity.slice(hex ? 3 : 2), hex ? 16 : 10);
    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : '';
  });
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function telegramRequest(botToken, method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.ok === false) {
    const description = result.description || response.statusText;
    throw new Error(`Telegram ${method} falhou: ${description}`);
  }

  return result;
}

export async function sendTelegramMessage({ botToken, chatId, text }) {
  const messages = splitMessage(text);

  for (const message of messages) {
    await telegramRequest(botToken, 'sendMessage', {
      chat_id: chatId,
      text: message,
      parse_mode: 'HTML',
      disable_web_page_preview: false
    });
  }
}

export async function sendTelegramPhoto({ botToken, chatId, photoUrl, caption }) {
  return telegramRequest(botToken, 'sendPhoto', {
    chat_id: chatId,
    photo: photoUrl,
    caption: truncateText(caption, TELEGRAM_CAPTION_LIMIT),
    parse_mode: 'HTML'
  });
}

export async function editTelegramCaption({ botToken, chatId, messageId, caption }) {
  return telegramRequest(botToken, 'editMessageCaption', {
    chat_id: chatId,
    message_id: messageId,
    caption: truncateText(caption, TELEGRAM_CAPTION_LIMIT),
    parse_mode: 'HTML'
  });
}

export async function deleteTelegramMessage({ botToken, chatId, messageId }) {
  return telegramRequest(botToken, 'deleteMessage', {
    chat_id: chatId,
    message_id: messageId
  });
}
