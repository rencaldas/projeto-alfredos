import { optionalEnv } from './env.mjs';
import { createPublisher } from './publisher.mjs';
import { GITHUB_USER, parseContributions, parseSteamProfile, summarizeGithub } from './perfil.mjs';
import { resolveSteamId } from './wishlist.mjs';

const USER_AGENT = 'Projeto Alfredos GitHub Actions Perfil';
const GITHUB_API = 'https://api.github.com';
const MAX_HTML_BYTES = 3 * 1024 * 1024;

const githubUser = optionalEnv('PERFIL_GITHUB', optionalEnv('GITHUB_REPOSITORY_OWNER', ''));
const githubToken = optionalEnv('GITHUB_TOKEN', '');
const steamProfile = optionalEnv('STEAM_PERFIL', '');
const dryRun = process.argv.includes('--dry-run');

const publisher = dryRun ? null : createPublisher({
  url: optionalEnv('ALFREDOS_INGEST_URL', ''),
  secret: optionalEnv('ALFREDOS_INGEST_SECRET', ''),
  retries: 2,
  timeoutMs: 30000
});

async function request(url, { json = true, token = '', method = 'GET', body } = {}) {
  const headers = { 'user-agent': USER_AGENT, accept: json ? 'application/json' : 'text/html' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} respondeu ${response.status}`);
  if (json) return response.json();
  const text = await response.text();
  if (text.length > MAX_HTML_BYTES) throw new Error(`${new URL(url).hostname} mandou uma resposta grande demais`);
  return text;
}

async function pinnedRepos(login) {
  if (!githubToken) return [];
  const query = `query($login: String!) { user(login: $login) { pinnedItems(first: 6, types: REPOSITORY) { nodes { ... on Repository {
    name description url stargazerCount forkCount pushedAt openGraphImageUrl usesCustomOpenGraphImage primaryLanguage { name color } } } } } }`;
  try {
    const data = await request(`${GITHUB_API}/graphql`, { method: 'POST', token: githubToken, body: { query, variables: { login } } });
    return (data?.data?.user?.pinnedItems?.nodes ?? []).filter((repo) => repo?.name);
  } catch (error) {
    console.warn(`[github] sem os repositórios fixados (${error.message}); uso os mais estrelados.`);
    return [];
  }
}

async function github() {
  if (!GITHUB_USER.test(githubUser)) throw new Error('Configure PERFIL_GITHUB com o seu usuário do GitHub.');
  const user = await request(`${GITHUB_API}/users/${githubUser}`, { token: githubToken });
  const repos = await request(`${GITHUB_API}/users/${githubUser}/repos?per_page=100&type=owner&sort=pushed`, { token: githubToken });
  const pinned = await pinnedRepos(githubUser);
  let contributions = null;
  try {
    contributions = parseContributions(await request(`https://github.com/users/${githubUser}/contributions`, { json: false }));
    if (!contributions.days.length) throw new Error('gráfico vazio');
  } catch (error) {
    console.warn(`[github] sem o gráfico de contribuições: ${error.message}`);
    contributions = null;
  }
  return summarizeGithub({ user, repos: Array.isArray(repos) ? repos : [], pinned, contributions });
}

async function steam() {
  const id = await resolveSteamId(steamProfile, (url) => request(url, { json: false }));
  let wishlist = null;
  try {
    const data = await request(`https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${id}`);
    wishlist = Array.isArray(data?.response?.items) ? data.response.items.length : null;
  } catch (error) {
    console.warn(`[steam] sem a contagem da lista de desejos: ${error.message}`);
  }
  return parseSteamProfile(await request(`https://steamcommunity.com/profiles/${id}/?xml=1`, { json: false }), { wishlist });
}

async function publish(source, value) {
  const bytes = Buffer.byteLength(JSON.stringify(value));
  if (dryRun) {
    console.log(`[${source}] ${bytes} bytes (teste, nada enviado)`);
    console.log(JSON.stringify(value, null, 2).slice(0, 2000));
    return;
  }
  await publisher.putProfile(source, value);
  console.log(`[${source}] perfil atualizado no app (${bytes} bytes).`);
}

let failures = 0;
try {
  const data = await github();
  console.log(`[github] @${data.login}: ${data.public_repos} repositório(s), ${data.contributions?.total ?? '?'} contribuição(ões) no último ano.`);
  await publish('github', data);
} catch (error) {
  failures += 1;
  console.error(`[github] falhou: ${error.message}`);
}

if (steamProfile) {
  try {
    const data = await steam();
    console.log(`[steam] ${data.name}: perfil ${data.public ? 'público' : 'privado'}, ${data.games.length} jogo(s) recentes.`);
    await publish('steam', data);
  } catch (error) {
    failures += 1;
    console.error(`[steam] falhou: ${error.message}`);
  }
}

if (failures) process.exitCode = 1;
