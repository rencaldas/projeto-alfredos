/**
 * Roda o bot para o dono e depois para cada conta de bot_accounts. Uma conta que falha não impede as outras,
 * mas a execução termina em erro para aparecer no GitHub Actions. O log é público: nada de id nem perfil aqui.
 */
export async function runForAccounts({ owner, others, run, log = console }) {
  const failures = [];
  const attempt = async (label, account) => {
    try {
      await run(account);
    } catch (error) {
      failures.push(error);
      log.error(`[${label}] falhou: ${error.message}`);
    }
  };

  await attempt('conta do dono', owner);
  for (const [index, account] of (await others()).entries()) {
    const label = `conta ${index + 2}`;
    log.log(`--- ${label} ---`);
    await attempt(label, account);
  }

  if (failures.length) throw failures[0];
}
