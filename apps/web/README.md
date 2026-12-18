# App web dos Alfredos

Caixa de entrada privada dos bots. Lê do Supabase (`inbox`, `bot_runs`) com login de e-mail e senha.
O mesmo código vira PWA (publicada no Cloudflare Pages e instalada no PC) e o app Android, com notificações, widgets e entrada pela digital.

## Comandos

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências (Node 24+). |
| `npm run dev` | Modo de desenvolvimento em http://127.0.0.1:5173. |
| `npm run dev` + `/?demo` | Abre com mensagens de exemplo, sem login (só no modo dev). |
| `npm test` | Testes das regras de exibição (`src/lib/model.test.ts`). |
| `npm run build` | Confere os tipos e gera `dist/`. |
| `npm run preview` | Serve `dist/` só neste PC, em http://127.0.0.1:4173. |
| `npm run deploy` | Compila e publica no Cloudflare Pages (precisa do `wrangler login`). |

## App Android (Capacitor)

A pasta `android/` é o projeto Android que empacota esta interface (ID `dev.rencaldas.alfredos`). Precisa do JDK 21 e do Android SDK; o Android Studio é opcional.

1. `npm run android:sync`: compila a interface e copia para o projeto Android.
2. `cd android` e `gradlew.bat assembleRelease` (Windows) ou `./gradlew assembleRelease`.
3. O APK para instalar fica em `android/apks/alfredos-<versão>-build<N>.apk`, e os anteriores continuam lá.

Use o APK de debug (`assembleDebug`, com `-debug` no nome) só para testar. Ele aceita depuração por USB, e quem conectar o celular destravado a um computador consegue ler os dados do app.

### Assinatura do release

O release precisa de uma chave sua. Crie uma vez e guarde uma cópia fora do computador: sem ela não dá para atualizar o app instalado.

1. `keytool -genkeypair -keystore alfredos.jks -alias alfredos -keyalg RSA -keysize 4096 -validity 10000` (o `keytool` vem com o JDK).
2. Crie `android/keystore.properties`:

   ```properties
   storeFile=C:/caminho/alfredos.jks
   storePassword=...
   keyAlias=alfredos
   keyPassword=...
   ```

O arquivo e a chave não vão para o Git. Sem eles, o release sai sem assinatura e não instala.
Na primeira vez, desinstale o app de debug antes, porque o Android recusa atualizar com outra assinatura. Depois, entre de novo e refaça os ajustes do aparelho.

A versão do APK vem do `version` do `package.json` (suba ao lançar algo novo) e o build é o número de commits do Git, que sempre cresce, então o Android aceita instalar por cima. Ela aparece no fim dos Ajustes do app e em Informações do app no Android.

Crie `android/local.properties` com `sdk.dir=` apontando para o SDK (o arquivo não vai para o Git).
O push precisa do `android/app/google-services.json` do Firebase, que também não vai para o Git. O código nativo fica em `android/app/src/main/java/dev/rencaldas/alfredos/`: `PushService` (notificações, ações, horário silencioso), `SecureVault` (sessão no Keystore com a digital), os widgets (`BotsWidget`, `SummaryWidget`, `InboxWidget`, `GameWidget`, `GitHubWidget`), as novidades de cada Alfredo na tela de bloqueio (`BotsCard`) e o gráfico do GitHub nela (`LockScreenCard`, `LockWallpaper`). `BotNews` ajusta o resumo dos widgets quando chega um push ou uma mensagem é lida com o app fechado. Os testes nativos rodam com `gradlew.bat testDebugUnitTest`.

No app, os links `alfredos://m/{id}` abrem a mensagem, o botão voltar fecha o cartão aberto e depois volta de tela, e o backup do Android fica desligado para a sessão não sair do aparelho.

## iPhone (pela Tela de Início)

O iPhone não instala APK. A pessoa abre o site no Safari, toca em Compartilhar → **Adicionar à Tela de Início** e entra com a conta dela pelo ícone novo.
Aberto assim, o site usa o mesmo layout do app Android (`appLayout` em `src/lib/native.ts`). Avisos, widgets, digital e vibração continuam só no Android (`isNative`).

## Configuração

A URL do projeto e a chave publicável ficam em `src/config.ts`. A chave publicável pode ir para o navegador, porque o acesso aos dados depende do login e das regras RLS.
Para apontar para outro projeto, defina `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_SITE_URL` (o endereço público do app) em `apps/web/.env.local`.

Nenhum segredo entra aqui: a chave de serviço e o segredo de ingestão ficam só nos Secrets do Supabase e do GitHub.

## Entrada e senha

- **Trocar a senha:** em Ajustes → Conta. O app confere a senha atual, grava a nova e desconecta os outros aparelhos, inclusive os avisos deles. Não depende de e-mail.
- **Esqueci a senha:** o Supabase manda um link para o e-mail da conta, e o link abre a tela de senha nova no site. Vale uma vez só.
- **Link com outra conta aberta:** o app pergunta antes de trocar de conta.
- **Convite:** o link do convite do Supabase abre a mesma tela, para a pessoa criar a primeira senha.

Os links só funcionam com a Site URL do Supabase apontando para o app. Veja "Links de convite e de senha" em `supabase/README.md`.

## Estrutura

- `src/lib/model.ts`: converte as linhas da view `inbox` e concentra as regras (prateleiras, encerradas, rótulos, Início).
- `src/lib/data.ts`: consultas com React Query, a RPC `set_message_state` (com atualização otimista) e o tempo real: cada evento do Realtime só dispara uma nova busca. Sem conexão, volta a buscar a cada minuto.
- `src/lib/account.ts` e `src/lib/password.ts`: links de convite e de recuperação, troca de senha e mensagens de erro.
- `src/components/`: Início, caixa de entrada, detalhe de cada tipo de mensagem e login.
- `public/sw.js`: service worker da PWA. Guarda só a casca do app, nunca as respostas do Supabase.
- `public/_redirects`: rotas do app no Cloudflare Pages.

## Publicação (Cloudflare Pages)

Endereço: https://alfredos-caixa.pages.dev (projeto Pages `alfredos-caixa`, envio direto, sem ligação com o Git).

Para publicar a versão da `main`, com o wrangler logado (`npx wrangler login`, feito pelo dono no navegador):

```
git checkout main && git pull
npm run deploy
```

O `deploy` compila e envia `dist/` como produção. Não há variáveis secretas: a URL e a chave publicável já estão em `src/config.ts`.
Os arquivos `public/_redirects` (rotas do app) e `public/_headers` (cabeçalhos de segurança) valem só no Pages.
