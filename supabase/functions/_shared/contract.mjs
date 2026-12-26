export const SCHEMA_VERSION = 1;
export const BOTS = Object.freeze(['jornalista', 'gamer', 'sentinela', 'secretario']);
export const KINDS_BY_BOT = Object.freeze({
  jornalista: ['news'],
  gamer: ['game'],
  sentinela: ['security_alert', 'security_report'],
  secretario: ['job']
});
export const PRIORITIES = Object.freeze(['high', 'normal', 'low']);
export const RUN_STATUSES = Object.freeze(['running', 'success', 'failure']);
export const PROFILE_SOURCES = Object.freeze(['github', 'steam']);
export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_STATE_BYTES = 768 * 1024;
export const HEALTH_GRADES = Object.freeze(['A', 'B', 'C', 'D', 'F']);
export const MAX_HEALTH_REPOS = 60;
export const GAME_LISTS = Object.freeze(['library', 'wishlist']);
export const MAX_GAMES = 5000;
export const CATALOGS = Object.freeze(['coop', 'dlc']);
export const MAX_CATALOG = 200;
/** Como dá para jogar junto: cada um na sua casa, na mesma tela, ou à distância com um jogo só (Remote Play Together). */
export const COOP_MODES = Object.freeze(['online', 'local', 'remote']);
/** Estilos das vitrines. O nome de cada um na tela fica no app (apps/web/src/lib/coop.ts). */
export const COOP_STYLES = Object.freeze([
  'survival', 'horror', 'shooter', 'rpg', 'building', 'party', 'puzzle', 'platform', 'roguelike', 'fighting', 'strategy', 'racing', 'adventure', 'cozy'
]);
/** Operações que mandam listas grandes: valem até MAX_STATE_BYTES, e não MAX_BODY_BYTES. */
export const LARGE_OPS = Object.freeze(['state_put', 'profile_put', 'games_put', 'catalog_put']);
const STATE_NAME = /^[a-z][a-z0-9-]{2,59}$/;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function text(max, { required = false, min = required ? 1 : 0 } = {}) {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null) {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    if (typeof value !== 'string') {
      errors.push(`${path}: deve ser texto`);
      return undefined;
    }
    const clean = value.replace(CONTROL_CHARS, '').trim();
    if (clean.length < min) errors.push(`${path}: mínimo de ${min} caractere(s)`);
    if (clean.length > max) errors.push(`${path}: máximo de ${max} caracteres`);
    return clean;
  };
  validator.required = required;
  return validator;
}

function integer(min, max, { required = false } = {}) {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null) {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${path}: deve ser inteiro entre ${min} e ${max}`);
      return undefined;
    }
    return value;
  };
  validator.required = required;
  return validator;
}

function bool() {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'boolean') {
      errors.push(`${path}: deve ser true ou false`);
      return undefined;
    }
    return value;
  };
  validator.required = false;
  return validator;
}

function oneOf(values, { required = false } = {}) {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null) {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    if (!values.includes(value)) {
      errors.push(`${path}: deve ser um de ${values.join(', ')}`);
      return undefined;
    }
    return value;
  };
  validator.required = required;
  return validator;
}

function url({ required = false } = {}) {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null || value === '') {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    if (typeof value !== 'string' || value.length > 2000) {
      errors.push(`${path}: URL inválida`);
      return undefined;
    }
    let parsed;
    try {
      parsed = new URL(value.trim());
    } catch {
      errors.push(`${path}: URL inválida`);
      return undefined;
    }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      errors.push(`${path}: só são aceitas URLs http(s) sem credenciais`);
      return undefined;
    }
    return parsed.href;
  };
  validator.required = required;
  return validator;
}

function isoDate({ required = false, nullable = false } = {}) {
  const validator = (value, path, errors) => {
    if (value === null && nullable) return null;
    if (value === undefined || value === null || value === '') {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    const date = typeof value === 'string' ? new Date(value) : null;
    if (!date || Number.isNaN(date.valueOf())) {
      errors.push(`${path}: data inválida (use ISO 8601)`);
      return undefined;
    }
    return date.toISOString();
  };
  validator.required = required;
  return validator;
}

function list(item, max, { required = false } = {}) {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null) {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    if (!Array.isArray(value)) {
      errors.push(`${path}: deve ser uma lista`);
      return undefined;
    }
    if (value.length > max) errors.push(`${path}: máximo de ${max} itens`);
    return value.slice(0, max).map((entry, index) => item(entry, `${path}[${index}]`, errors));
  };
  validator.required = required;
  return validator;
}

function object(fields, { required = false } = {}) {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null) {
      if (required) errors.push(`${path}: obrigatório`);
      return undefined;
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
      errors.push(`${path}: deve ser um objeto`);
      return undefined;
    }
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(fields, key)) errors.push(`${path}.${key}: campo desconhecido`);
    }
    const result = {};
    for (const [key, field] of Object.entries(fields)) {
      const normalized = field(value[key], `${path}.${key}`, errors);
      if (normalized !== undefined && normalized !== '') result[key] = normalized;
    }
    return result;
  };
  validator.required = required;
  return validator;
}

const count = () => integer(0, 1_000_000);

export const PAYLOADS = Object.freeze({
  news: object({
    source: text(120, { required: true }),
    category: text(60, { required: true }),
    score: integer(0, 10, { required: true }),
    why_it_matters: text(800),
    url: url({ required: true }),
    original_title: text(300),
    discussion_url: url(),
    comments: count(),
    points: count(),
    published_at: isoDate(),
    media: list(object({
      url: url({ required: true }),
      type: oneOf(['image', 'video']),
      caption: text(300),
      alt: text(300),
      attribution: text(200)
    }), 4),
    attachments: list(object({
      title: text(200, { required: true }),
      url: url({ required: true }),
      type: text(40)
    }), 6)
  }, { required: true }),

  game: object({
    offer: oneOf(['free', 'discount', 'wishlist']),
    store: text(60),
    platforms: text(200),
    url: url({ required: true }),
    thumbnail: url(),
    ends_at: isoDate({ nullable: true }),
    price: text(40),
    regular_price: text(40),
    discount: integer(1, 100),
    rating: integer(0, 100),
    reviews: count(),
    metacritic: integer(0, 100),
    historical_low: bool(),
    appid: integer(1, 2_147_483_647),
    shared: integer(1, 50),
    offers: list(object({
      store: text(60, { required: true }),
      price: text(40),
      regular_price: text(40),
      discount: integer(1, 100),
      url: url({ required: true })
    }), 8)
  }, { required: true }),

  job: object({
    company: text(160, { required: true }),
    location: text(160),
    work_mode: text(60),
    contract_type: text(60),
    score: integer(0, 10, { required: true }),
    reason: text(1200, { required: true }),
    url: url(),
    published_at: isoDate(),
    application_deadline: isoDate(),
    texts: object({
      professional_summary: text(1500),
      interest_areas: text(600),
      about_you: text(2000)
    }),
    attention_points: list(text(400, { required: true }), 3)
  }, { required: true }),

  security_alert: object({
    alert_type: oneOf(['vulnerability', 'update'], { required: true }),
    repository: text(200, { required: true }),
    repository_url: url(),
    severity: oneOf(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']),
    dependency: text(200, { required: true }),
    ecosystem: text(60, { required: true }),
    installed_version: text(100, { required: true }),
    fixed_version: text(100),
    latest_version: text(100),
    update_type: text(20),
    advisory_ids: list(text(80, { required: true }), 10),
    advisory_url: url(),
    file: text(300),
    recommendation: text(600),
    alert_count: integer(1, 1000),
    alerts: list(object({
      alert_type: oneOf(['vulnerability', 'update'], { required: true }),
      severity: oneOf(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']),
      dependency: text(200, { required: true }),
      ecosystem: text(60),
      installed_version: text(100),
      fixed_version: text(100),
      latest_version: text(100),
      update_type: text(20),
      advisory_url: url(),
      file: text(300)
    }), 25)
  }, { required: true }),

  security_report: object({
    repositories: count(),
    dependencies: count(),
    ecosystems: list(text(40, { required: true }), 20),
    critical_projects: count(),
    vulnerable_projects: count(),
    outdated_projects: count(),
    vulnerabilities: count(),
    critical_vulnerabilities: count(),
    updates: count(),
    new_alerts: count(),
    errors: list(text(300, { required: true }), 10),
    repos: list(object({
      name: text(200, { required: true }),
      url: url(),
      grade: oneOf(HEALTH_GRADES, { required: true }),
      score: integer(0, 100, { required: true }),
      vulnerabilities: count(),
      critical: count(),
      updates: count(),
      major_updates: count(),
      pushed_at: isoDate(),
      reasons: list(text(200, { required: true }), 4)
    }), MAX_HEALTH_REPOS)
  }, { required: true })
});

const SOURCE_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,199}$/;

function sourceKey(value, path, errors) {
  if (typeof value !== 'string' || !SOURCE_KEY.test(value)) {
    errors.push(`${path}: use 3 a 200 caracteres entre letras, números, ".", "_", ":" e "-"`);
    return undefined;
  }
  return value;
}

export function validateMessage(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['message: deve ser um objeto'] };
  }

  const allowed = ['schema_version', 'bot', 'kind', 'source_key', 'title', 'summary', 'priority', 'occurred_at', 'payload'];
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) errors.push(`message.${key}: campo desconhecido`);
  }

  if (input.schema_version !== SCHEMA_VERSION) errors.push(`message.schema_version: deve ser ${SCHEMA_VERSION}`);
  const bot = oneOf(BOTS, { required: true })(input.bot, 'message.bot', errors);
  const kind = typeof input.kind === 'string' ? input.kind : undefined;
  if (bot && !KINDS_BY_BOT[bot].includes(kind)) {
    errors.push(`message.kind: ${bot} publica apenas ${KINDS_BY_BOT[bot].join(', ')}`);
  }

  const value = {
    schema_version: SCHEMA_VERSION,
    bot,
    kind,
    source_key: sourceKey(input.source_key, 'message.source_key', errors),
    title: text(300, { required: true })(input.title, 'message.title', errors),
    summary: text(2000)(input.summary, 'message.summary', errors) ?? '',
    priority: oneOf(PRIORITIES)(input.priority, 'message.priority', errors) ?? 'normal',
    occurred_at: isoDate()(input.occurred_at, 'message.occurred_at', errors) ?? null,
    payload: PAYLOADS[kind] ? PAYLOADS[kind](input.payload, 'message.payload', errors) : undefined
  };

  return errors.length ? { ok: false, errors } : { ok: true, value };
}

const runSchema = object({
  bot: oneOf(BOTS, { required: true }),
  run_id: text(100, { required: true }),
  started_at: isoDate({ required: true }),
  finished_at: isoDate(),
  status: oneOf(RUN_STATUSES, { required: true }),
  published_count: count(),
  details: object({
    evaluated: count(),
    published: count(),
    skipped: count(),
    errors: count()
  })
}, { required: true });

const ACCOUNT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ACCOUNT_OPS = ['publish', 'expire', 'run', 'state_get', 'state_put', 'feedback_get', 'games_put', 'games_get'];

/** Final do endereço da arte na Steam ("<código>/header.jpg"), sem domínio: o app monta o resto. */
export const STEAM_ART = /^([0-9a-f]{40}\/)?[A-Za-z0-9_]{1,60}\.(jpg|jpeg|png|webp)$/;

function steamArt() {
  const validator = (value, path, errors) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'string' || !STEAM_ART.test(value)) {
      errors.push(`${path}: arte da Steam inválida`);
      return undefined;
    }
    return value;
  };
  validator.required = false;
  return validator;
}

const steamGame = object({
  appid: integer(1, 2_147_483_647, { required: true }),
  title: text(200),
  minutes: count(),
  last_played_at: isoDate(),
  cover: steamArt(),
  poster: steamArt()
}, { required: true });

const catalogGame = object({
  appid: integer(1, 2_147_483_647, { required: true }),
  title: text(200, { required: true }),
  cover: steamArt(),
  modes: list(oneOf(COOP_MODES, { required: true }), COOP_MODES.length, { required: true }),
  styles: list(oneOf(COOP_STYLES, { required: true }), COOP_STYLES.length, { required: true }),
  rating: integer(0, 100, { required: true }),
  reviews: integer(0, 100_000_000, { required: true }),
  /** Só nas DLCs: o jogo de que ela faz parte. */
  parent: object({ appid: integer(1, 2_147_483_647, { required: true }), title: text(200, { required: true }) }),
  price_cents: integer(0, 100_000_000, { required: true }),
  regular_price: text(40),
  historical_low: bool(),
  ends_at: isoDate(),
  offers: list(object({
    store: text(60, { required: true }),
    price: text(40, { required: true }),
    discount: integer(1, 100, { required: true }),
    url: url({ required: true })
  }, { required: true }), 8, { required: true })
}, { required: true });

/** `account` diz em nome de quem o bot está rodando. Sem ele, vale a conta do dono. */
export function validateRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['corpo: deve ser um objeto JSON'] };
  }
  if (input.account === undefined || !ACCOUNT_OPS.includes(input.op)) return validateOperation(input);

  const { account, ...request } = input;
  const result = validateOperation(request);
  const errors = [...(result.errors ?? [])];
  if (typeof account !== 'string' || !ACCOUNT_ID.test(account)) errors.push('account: deve ser o id de um usuário');
  return errors.length ? { ok: false, errors } : { ok: true, value: { ...result.value, account } };
}

function validateOperation(input) {

  const { op } = input;
  const extra = (allowed) => Object.keys(input).filter((key) => !allowed.includes(key)).map((key) => `${key}: campo desconhecido`);

  if (op === 'publish') {
    const errors = extra(['op', 'message']);
    const result = validateMessage(input.message);
    const all = [...errors, ...(result.errors ?? [])];
    return all.length ? { ok: false, errors: all } : { ok: true, value: { op, message: result.value } };
  }

  if (op === 'expire') {
    const errors = extra(['op', 'bot', 'source_key']);
    const bot = oneOf(BOTS, { required: true })(input.bot, 'bot', errors);
    const key = sourceKey(input.source_key, 'source_key', errors);
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, bot, source_key: key } };
  }

  if (op === 'run') {
    const errors = extra(['op', 'run']);
    const run = runSchema(input.run, 'run', errors);
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, run } };
  }

  if (op === 'state_get' || op === 'state_put') {
    const errors = extra(op === 'state_get' ? ['op', 'bot', 'name'] : ['op', 'bot', 'name', 'value']);
    const bot = oneOf(BOTS, { required: true })(input.bot, 'bot', errors);
    const name = typeof input.name === 'string' && STATE_NAME.test(input.name) ? input.name : undefined;
    if (!name) errors.push('name: use 3 a 60 caracteres entre letras minúsculas, números e "-"');
    const value = input.value;
    if (op === 'state_put' && (!value || typeof value !== 'object' || Array.isArray(value))) errors.push('value: deve ser um objeto');
    if (errors.length) return { ok: false, errors };
    return { ok: true, value: op === 'state_get' ? { op, bot, name } : { op, bot, name, value } };
  }

  if (op === 'feedback_get' || op === 'accounts_get') {
    const errors = extra(['op', 'bot']);
    const bot = oneOf(BOTS, { required: true })(input.bot, 'bot', errors);
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, bot } };
  }

  if (op === 'profile_put') {
    const errors = extra(['op', 'source', 'value']);
    const source = oneOf(PROFILE_SOURCES, { required: true })(input.source, 'source', errors);
    const value = input.value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) errors.push('value: deve ser um objeto');
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, source, value } };
  }

  // Biblioteca e lista de desejos são só do Gamer, então o bot fica fixo.
  if (op === 'games_put') {
    const errors = extra(['op', 'list', 'games']);
    const name = oneOf(GAME_LISTS, { required: true })(input.list, 'list', errors);
    const games = list(steamGame, MAX_GAMES, { required: true })(input.games, 'games', errors);
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, bot: 'gamer', list: name, games } };
  }

  // As vitrines são as mesmas para todo mundo: não há conta.
  if (op === 'catalog_put') {
    const errors = extra(['op', 'name', 'games']);
    const name = oneOf(CATALOGS, { required: true })(input.name, 'name', errors);
    const games = list(catalogGame, MAX_CATALOG, { required: true })(input.games, 'games', errors);
    if (games?.some((game) => !game?.offers?.length)) errors.push('games: todo jogo precisa de ao menos uma oferta');
    if (name && games?.some((game) => Boolean(game?.parent) !== (name === 'dlc'))) errors.push('games: toda DLC, e só ela, diz de que jogo é');
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, bot: 'gamer', name, games } };
  }

  if (op === 'games_get') {
    const errors = extra(['op']);
    return errors.length ? { ok: false, errors } : { ok: true, value: { op, bot: 'gamer' } };
  }

  return { ok: false, errors: ['op: deve ser publish, expire, run, state_get, state_put, feedback_get, accounts_get, profile_put, games_put, games_get ou catalog_put'] };
}
