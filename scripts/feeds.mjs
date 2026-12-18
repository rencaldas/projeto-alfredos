import { fromCode, openTags, stripTags, tagBlocks, unwrapCdata } from './texto-externo.mjs';

const attribute = (attrs, name) => {
  const match = attrs.match(new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`, 'i'));
  return match?.[1] ?? match?.[2];
};

export function parseFeed(xmlText, { summaryLimit = 700 } = {}) {
  const isAtom = /<feed\b/i.test(xmlText) && !/<rss\b/i.test(xmlText);
  return isAtom ? parseAtom(xmlText, summaryLimit) : parseRss(xmlText, summaryLimit);
}

function parseRss(xmlText, summaryLimit) {
  return collectBlocks(xmlText, 'item').map((block) => {
    const link = cleanText(readTag(block, 'link'));
    const guid = cleanText(readTag(block, 'guid'));

    return {
      id: guid || link,
      title: cleanText(readTag(block, 'title')),
      link,
      publishedAt: parseDate(readTag(block, 'pubDate') || readTag(block, 'dc:date')),
      summary: summarizeHtml(readTag(block, 'description') || readTag(block, 'content:encoded'), summaryLimit),
      categories: readTags(block, 'category').map(cleanText).filter(Boolean),
      image: readImage(block, link)
    };
  });
}

function parseAtom(xmlText, summaryLimit) {
  return collectBlocks(xmlText, 'entry').map((block) => {
    const link = readAtomLink(block);

    return {
      id: cleanText(readTag(block, 'id')) || link,
      title: cleanText(readTag(block, 'title')),
      link,
      publishedAt: parseDate(readTag(block, 'published') || readTag(block, 'updated')),
      summary: summarizeHtml(readTag(block, 'summary') || readTag(block, 'content'), summaryLimit),
      categories: Array.from(openTags(block, 'category'), ({ attrs }) => cleanText(attribute(attrs, 'term'))).filter(Boolean),
      image: readImage(block, link)
    };
  });
}

function readAtomLink(block) {
  const links = Array.from(openTags(block, 'link'), ({ attrs }) => attrs);
  const alternate = links.find((attrs) => !attribute(attrs, 'rel') || attribute(attrs, 'rel') === 'alternate');
  return cleanText(attribute(alternate ?? links[0] ?? '', 'href') ?? '');
}

function readImage(block, baseUrl) {
  const tags = Array.from(openTags(block, 'media:content', 'media:thumbnail', 'enclosure'));
  const isImage = ({ tag, attrs }) => {
    const type = attribute(attrs, 'type') || '';
    const medium = attribute(attrs, 'medium') || '';
    if (tag === 'media:thumbnail') return true;
    if (type) return type.toLowerCase().startsWith('image/');
    return medium.toLowerCase() === 'image' || /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(attribute(attrs, 'url') || '');
  };
  const fromTags = tags.filter(isImage).map(({ attrs }) => attribute(attrs, 'url'));
  const html = decodeXml(unwrapCdata(readTag(block, 'content:encoded') || readTag(block, 'content') || readTag(block, 'description') || readTag(block, 'summary')));
  const fromHtml = openTags(html, 'img').map(({ attrs }) => attribute(attrs, 'src')).find(Boolean);
  for (const candidate of [...fromTags, fromHtml]) {
    const url = safeImageUrl(candidate, baseUrl);
    if (url) return url;
  }
  return undefined;
}

export function safeImageUrl(value, baseUrl) {
  if (!value) return undefined;
  try {
    const url = new URL(decodeXml(value).trim(), baseUrl || undefined);
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    return url.toString().length <= 2000 ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function parseDate(value) {
  const text = cleanText(value || '');
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function collectBlocks(xmlText, tagName) {
  return Array.from(tagBlocks(xmlText, tagName));
}

function readTag(block, tagName) {
  return tagBlocks(block, tagName).next().value || '';
}

function readTags(block, tagName) {
  return Array.from(tagBlocks(block, tagName));
}

export function summarizeHtml(value, limit = 700) {
  const text = decodeXml(stripTags(decodeXml(unwrapCdata(value || ''))))
    .replace(/\s+/g, ' ')
    .trim();

  return text.length > limit ? `${text.slice(0, limit - 3)}...` : text;
}

function cleanText(value) {
  return decodeXml(unwrapCdata(value || ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeXml(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => fromCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => fromCode(Number.parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}
