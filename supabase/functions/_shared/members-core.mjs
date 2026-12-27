import { readJobSettings, readNewsSettings } from './bot-settings.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const STEAM_ID = /^[0-9]{17}$/;
/** Cada Alfredo pode ser próprio da pessoa ou o mesmo do dono. O Sentinela e o Tutor só ligam e desligam. */
const MODES = new Set(['off', 'own', 'shared']);
const OWN_BOTS = ['gamer', 'jornalista', 'secretario'];
const SETTINGS = {
  jornalista: { read: readNewsSettings, error: 'invalid_news_settings' },
  secretario: { read: readJobSettings, error: 'invalid_job_settings' }
};

export const MAX_MEMBERS_BODY = 32 * 1024;
const MAX_NAME = 80;
const MAX_EMAIL = 254;

/** Senha que ninguém conhece, dentro do limite de 72 bytes do bcrypt. */
const randomPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const json = (status, body) => ({ status, body });

function readId(value) {
  const id = typeof value === 'string' ? value.toLowerCase() : '';
  return UUID.test(id) ? id : null;
}

function readPerson(input) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!email || email.length > MAX_EMAIL || !EMAIL.test(email)) return { error: 'invalid_email' };
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length > MAX_NAME) return { error: 'invalid_name' };

  const access = input.access;
  if (!access || typeof access !== 'object' || typeof access.sentinela !== 'boolean' || !OWN_BOTS.every((bot) => MODES.has(access[bot]))) {
    return { error: 'invalid_access' };
  }
  // Um app antigo pode não mandar o Tutor.
  const tutor = access.tutor ?? false;
  if (typeof tutor !== 'boolean') return { error: 'invalid_access' };
  const steamId = access.steam_id ?? null;
  if (steamId !== null && (typeof steamId !== 'string' || !STEAM_ID.test(steamId))) return { error: 'invalid_steam_id' };

  // As configurações ficam guardadas mesmo com o Alfredo desligado, para voltar como estavam ao religar.
  const accounts = [{ bot: 'gamer', active: access.gamer === 'own', steam_id: steamId, settings: null }];
  for (const [bot, { read, error }] of Object.entries(SETTINGS)) {
    const input = access[`${bot}_config`] ?? null;
    const settings = read(input);
    const active = access[bot] === 'own';
    if (!settings && (active || input !== null)) return { error };
    accounts.push({ bot, active, steam_id: null, settings });
  }

  return {
    value: {
      email,
      name,
      access: {
        shared: [...OWN_BOTS.filter((bot) => access[bot] === 'shared'), ...(access.sentinela ? ['sentinela'] : []), ...(tutor ? ['tutor'] : [])],
        accounts
      }
    }
  };
}

async function listPeople(deps) {
  const [users, grants, accounts] = await Promise.all([deps.users(), deps.grants(deps.ownerId), deps.accounts()]);
  return users.filter((user) => user.id !== deps.ownerId).map((user) => {
    const shared = new Set(grants.filter((grant) => grant.member_id === user.id).map((grant) => grant.bot));
    const account = (bot) => accounts.find((item) => item.user_id === user.id && item.bot === bot);
    return {
      ...user,
      access: {
        ...Object.fromEntries(OWN_BOTS.map((bot) => [bot, account(bot)?.active ? 'own' : shared.has(bot) ? 'shared' : 'off'])),
        sentinela: shared.has('sentinela'),
        tutor: shared.has('tutor'),
        steam_id: account('gamer')?.steam_id ?? null,
        ...Object.fromEntries(Object.keys(SETTINGS).map((bot) => [`${bot}_config`, account(bot)?.settings ?? null]))
      }
    };
  });
}

async function invite(person, deps) {
  if ((await deps.users()).some((user) => user.email === person.email)) return json(409, { error: 'email_exists' });
  const link = await deps.createLink('invite', person.email);
  try {
    if (person.name) await deps.updateUser(link.id, { name: person.name });
    await deps.saveAccess(deps.ownerId, link.id, person.access);
  } catch (error) {
    // Sem os acessos gravados o convite não serve: desfaz, para dar para tentar de novo com o mesmo e-mail.
    await deps.deleteUser(link.id);
    throw error;
  }
  return json(200, { id: link.id, step: 'invite', token_hash: link.token_hash });
}

/** Só o dono passa daqui. Esconder o botão no app é conforto; a proteção é esta conferência. */
export async function handleMembers(request, deps) {
  const log = deps.log ?? (() => {});
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!request.userId) return json(401, { error: 'unauthorized' });
  if (!deps.ownerId || request.userId !== deps.ownerId) {
    log({ event: 'members_rejected', reason: 'not_owner' });
    return json(403, { error: 'forbidden' });
  }
  if (new TextEncoder().encode(request.bodyText).length > MAX_MEMBERS_BODY) return json(413, { error: 'payload_too_large' });

  let input;
  try {
    input = JSON.parse(request.bodyText);
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const op = input?.op;
  if (!['list', 'view', 'invite', 'update', 'link', 'remove'].includes(op)) return json(422, { error: 'invalid_op' });

  // Os logs levam só a operação: nada de e-mail, nome ou id.
  try {
    if (op === 'list') return json(200, { people: await listPeople(deps) });

    let person;
    if (op === 'invite' || op === 'update') {
      const read = readPerson(input);
      if (read.error) return json(422, { error: read.error });
      person = read.value;
    }
    if (op === 'invite') {
      const result = await invite(person, deps);
      log({ event: 'members', op, status: result.status });
      return result;
    }

    const id = readId(input.id);
    if (!id) return json(422, { error: 'invalid_id' });
    if (id === deps.ownerId) return json(403, { error: 'owner_account' });
    const users = await deps.users();
    const target = users.find((user) => user.id === id);
    if (!target) return json(404, { error: 'not_found' });

    if (op === 'view') {
      const view = await deps.view(id);
      log({ event: 'members', op, status: 200 });
      return json(200, view);
    }
    if (op === 'update') {
      if (users.some((user) => user.id !== id && user.email === person.email)) return json(409, { error: 'email_exists' });
      // E-mail novo pode ser outra pessoa: quem usava a conta sai de todos os aparelhos e a senha antiga deixa de valer.
      // Sai primeiro, para uma falha aqui ainda deixar o e-mail antigo e a troca poder ser refeita.
      const newEmail = person.email !== target.email;
      if (newEmail) await deps.signOutUser(id);
      const changes = {
        ...(newEmail && { email: person.email, password: randomPassword() }),
        ...(person.name !== target.name && { name: person.name })
      };
      if (Object.keys(changes).length) await deps.updateUser(id, changes);
      await deps.saveAccess(deps.ownerId, id, person.access);
      log({ event: 'members', op, status: 200 });
      return json(200, { id, signed_out: newEmail });
    }
    if (op === 'link') {
      const step = target.confirmed ? 'recovery' : 'invite';
      const link = await deps.createLink(step, target.email);
      log({ event: 'members', op, status: 200 });
      return json(200, { id, step, token_hash: link.token_hash });
    }
    await deps.deleteUser(id);
    log({ event: 'members', op, status: 200 });
    return json(200, { id });
  } catch (error) {
    if (error?.code === 'email_exists') return json(409, { error: 'email_exists' });
    log({ event: 'members_error', op, name: error?.name ?? 'Error', code: error?.code });
    return json(500, { error: 'internal_error' });
  }
}
