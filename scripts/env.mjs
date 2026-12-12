// Leitura das variáveis de ambiente dos bots (secrets e variáveis do GitHub Actions).

export function requireEnv(name) {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`A variável de ambiente ${name} precisa estar configurada.`);
  }
  return value.trim();
}

/** Valor da variável ou `fallback` quando ela não existe ou está vazia (variável do GitHub não criada). */
export function optionalEnv(name, fallback) {
  const value = process.env[name];
  return value && value.trim() !== '' ? value.trim() : fallback;
}

export function boolEnv(name, fallback) {
  const value = optionalEnv(name, '');
  if (!value) return fallback;
  return ['1', 'true', 'sim', 'yes', 'on'].includes(value.toLowerCase());
}

export function numberEnv(name, fallback) {
  const value = Number(optionalEnv(name, ''));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
