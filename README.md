# Projeto Alfredos

Quatro bots que rodam sozinhos no GitHub Actions e publicam numa caixa de entrada própria: notícias para devs filtradas por IA, jogos grátis e promoções boas, alertas de segurança das dependências e vagas de emprego com os textos da candidatura já prontos. A caixa abre no PC (PWA), no navegador e num app Android com notificações, widgets e entrada pela digital. O Telegram continua como segundo canal até ser desligado.

O projeto nasceu em n8n self-hosted com Docker, foi migrado para GitHub Actions (sem servidor ligado 24/7) e ganhou backend no Supabase e app próprio. A meta de custo é **R$ 0 por mês**: tudo roda nos planos gratuitos do GitHub, Supabase, Firebase e Cloudflare.

[![Alfredo Jornalista](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-jornalista.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-jornalista.yml)
[![Alfredo Gamer](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-gamer.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-gamer.yml)
[![Alfredo Sentinela](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-sentinela.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-sentinela.yml)
[![Alfredo Secretario](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-secretario.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-secretario.yml)

## Os Alfredos

1. **Alfredo Jornalista**: de hora em hora, busca notícias para devs em fontes oficiais e técnicas (PHP.net, GitHub Changelog, Node.js, TypeScript, OpenAI, Google AI, AWS, Docker, Kubernetes, InfoQ, Hacker News e outras). O Google Gemini descarta o que não importa e resume o resto em português, com o motivo pelo qual importa e a imagem oficial da matéria (ver [detalhes](#alfredo-jornalista--curadoria-de-notícias)).
2. **Alfredo Gamer**: todo dia, avisa jogos grátis da Epic Games Store, da Steam e da GOG e promoções boas de jogos famosos na Steam, com preço em reais, desconto e avaliação. Quando a oferta acaba, a mensagem é encerrada (ver [detalhes](#alfredo-gamer--jogos-grátis-e-promoções)).
3. **Alfredo Sentinela**: todo dia, audita os repositórios do GitHub, encontra as dependências pelos lockfiles e manifestos, consulta vulnerabilidades públicas e avisa sobre riscos e atualizações relevantes.
4. **Alfredo Secretário**: de segunda a sexta às 08:40, busca vagas na Gupy, usa o Gemini para dar nota a cada uma conforme o perfil do candidato e entrega as melhores com resumo profissional, áreas de interesse e o texto "sobre você" prontos para colar (ver [detalhes](#alfredo-secretário--vagas-com-candidatura-pronta)).

## Como funciona

```mermaid
flowchart LR
  B[4 bots no GitHub Actions] -->|HTTPS + HMAC| I[Edge Function ingest]
  B -.->|modo duplo| T[Telegram]
  I --> D[(Postgres + RLS no Supabase)]
  I -->|só ids e dados públicos| F[Firebase Cloud Messaging]
  F --> A[App Android]
  A -->|token + chave do aparelho| V[Edge Function device]
  V --> D
  D -->|login + RLS + Realtime| W[Web e PWA no Cloudflare Pages]
  D -->|login + RLS + Realtime| A
  W -->|leu no PC| X[Edge Function dismiss]
  X -->|some a notificação| F
```

- Os bots assinam cada mensagem com HMAC-SHA256 e mandam para a função `ingest`, que valida o contrato, grava no banco de forma idempotente e dispara o push.
- O push que passa pelo Google não leva conteúdo privado. O celular busca o texto de vagas e alertas direto no Supabase, com uma chave só daquele aparelho.
- O app web e o Android usam o mesmo código React. Leu ou arquivou no PC, a notificação some do celular.
- O banco tem RLS em tudo: sem login não se lê nada, e só a `service_role` grava conteúdo.

## O app

Um único código (React + TypeScript + Vite) em três lugares:

| Onde | Como |
| --- | --- |
| PC | PWA instalada pelo Chrome ou Edge a partir do Cloudflare Pages |
| Navegador | https://alfredos-caixa.pages.dev, com login |
| Android | App com Capacitor e código nativo em Java para push, widgets e cofre da sessão |

**Na interface:** painel com a saudação do Alfredo, destaques e o resumo da semana; caixa de entrada com as prateleiras Novas, Já lidas e Ofertas encerradas; busca, filtros, ordenação e ações em lote; Salvos e Arquivo; detalhe próprio para notícia, jogo, promoção, alerta, relatório e vaga (com botão **Copiar** nos textos da candidatura); tema claro e escuro; atualização em tempo real.

**No Android:**

- **Notificações** com um canal por Alfredo e um canal de "Saúde dos bots", que avisa quando uma execução falha.
- **Ações direto na notificação:** Marcar como lida, Salvar (vagas), Resgatar ou Ver oferta (jogos).
- **Horário silencioso** (padrão 23h–7h); o alerta alto do Sentinela pode tocar mesmo assim.
- **Resumo do Jornalista:** uma notificação "5 notícias novas" por execução, sem som.
- **Tela bloqueada:** vagas e alertas aparecem só com texto genérico.
- **Gestos:** arrastar a tela troca de seção, puxar para baixo atualiza e toda ação tem "Desfazer".
- **Digital** para entrar de novo, com a sessão guardada num cofre do Android Keystore.
- **Widgets:** Resumo dos Alfredos, Caixa de entrada, Jogo grátis e Contribuições no GitHub.
- **Gráfico de contribuições do GitHub** na tela de bloqueio, como cartão fixo ou papel de parede.
- **Atalhos no ícone** (Não lidas, Jogos grátis, Vagas) e links `alfredos://m/{id}`.

**Limpeza automática:** depois de cada execução de bot, notícias com mais de 30 dias, jogos encerrados há mais de 1 dia e relatórios do Sentinela com mais de 14 dias vão para o Arquivo. Nada é apagado, e o que foi salvo fica.

Os detalhes do app estão em [apps/web/README.md](apps/web/README.md), os do backend em [supabase/README.md](supabase/README.md) e o plano completo em [docs/plano-app.md](docs/plano-app.md).

## Estrutura

```text
.github/workflows/       um workflow por Alfredo, com o agendamento
.github/state/           históricos versionados (o que já foi enviado)
config/                  fontes e interesses do Jornalista; busca de vagas do Secretário
scripts/                 os bots, o cliente do app (publisher, *-inbox) e utilitários
supabase/migrations/     tabelas, RLS, RPCs, Realtime, aparelhos e limpeza
supabase/functions/      ingest, device e dismiss; _shared/ tem o contrato usado também pelos bots
apps/web/                app web e PWA (React) + android/ (Capacitor e Java)
tests/                   testes dos bots, do contrato, das funções e do banco (Postgres real com PGlite)
docs/                    plano da interface e plano do app
prototype/               protótipo estático que deu origem ao visual do app
```

## Como configurar no GitHub

No repositório do GitHub, acesse **Settings > Secrets and variables > Actions**.

### Secrets

| Nome | Uso |
| --- | --- |
| `ALFREDOS_INGEST_URL` | URL da função `ingest` no Supabase. Sem ela, o envio ao app fica desligado |
| `ALFREDOS_INGEST_SECRET` | Segredo HMAC compartilhado com a função `ingest` (ao menos 32 caracteres) |
| `ALFREDO_NEWS_BOT_TOKEN` | Token do bot Alfredo Jornalista no Telegram |
| `ALFREDO_NEWS_BOT_CHAT_ID` | Chat do Alfredo Jornalista |
| `ALFREDO_GAMER_BOT_TOKEN` | Token do bot Alfredo Gamer |
| `ALFREDO_GAMER_BOT_CHAT_ID` | Chat do Alfredo Gamer |
| `ALFREDO_SENTINELA_BOT_TOKEN` | Token do bot Alfredo Sentinela |
| `ALFREDO_SENTINELA_BOT_CHAT_ID` | Chat do Alfredo Sentinela |
| `ALFREDO_SENTINELA_GITHUB_TOKEN` | Personal Access Token para ler os repositórios auditados |
| `ALFREDO_SECRETARIO_BOT_TOKEN` | Token do bot Alfredo Secretário |
| `ALFREDO_SECRETARIO_BOT_CHAT_ID` | Chat do Alfredo Secretário |
| `ALFREDO_SECRETARIO_GEMINI_API_KEY` | Chave da API do Google Gemini. Também usada pelo Jornalista quando `ALFREDO_NEWS_GEMINI_API_KEY` não existe |
| `ALFREDO_SECRETARIO_PERFIL` | Perfil do candidato em texto livre (ver [O perfil do candidato](#o-perfil-do-candidato)) |
| `ALFREDO_SECRETARIO_HASH_KEY` | Opcional. Chave do HMAC do histórico de vagas; sem ela, vale o token do bot |

Os secrets do Telegram só são exigidos enquanto ele estiver ligado. Os nomes `TELEGRAM_*` antigos continuam aceitos como fallback (`TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` valem para todos).

Para o Sentinela ler repositórios privados, use um Personal Access Token fine-grained com acesso aos repositórios desejados e permissão **Contents: Read**.

#### Como gerar a chave do Gemini

1. Acesse [aistudio.google.com/apikey](https://aistudio.google.com/apikey) com a conta Google desejada.
2. Clique em **Create API key** e copie o valor gerado.
3. Cole esse valor no secret `ALFREDO_SECRETARIO_GEMINI_API_KEY`.

### Variáveis opcionais

Na aba **Variables**:

| Nome | Padrão | Uso |
| --- | --- | --- |
| `TELEGRAM_ENABLED` | `true` | `false` desliga o Telegram e deixa o app como único canal (ver [Corte do Telegram](#corte-do-telegram)) |
| `NEWS_MAX_ITEMS` | `maxNoticiasPorExecucao` de `config/noticias.json` | Máximo de notícias por execução do Jornalista |
| `GAMERPOWER_URL` | GamerPower filtrando Epic, Steam e GOG | Endpoint dos jogos grátis |
| `GAMES_MAX_ITEMS` | `10` | Máximo de jogos grátis inéditos por execução |
| `DEALS_ENABLED` | `true` | `false` desliga as promoções do Gamer |
| `DEALS_MIN_DISCOUNT` | `50` | Desconto mínimo, em % |
| `DEALS_MIN_RATING` | `85` | Avaliação mínima na Steam, em % de análises positivas |
| `DEALS_MIN_REVIEWS` | `10000` | Número mínimo de análises na Steam |
| `DEALS_MAX_ITEMS` | `5` | Máximo de promoções novas por execução |
| `SENTINELA_TARGETS` | vazio | Alvos do Sentinela. Vazio lista os repositórios acessíveis pelo token. Aceita `org:minha-org`, `user:meu-user` ou `owner/repo`, separados por vírgula |
| `SENTINELA_MAX_REPOS` | `100` | Limite de repositórios por execução |
| `SENTINELA_MAX_ALERTS` | `25` | Limite de alertas inéditos detalhados por execução |
| `SENTINELA_MAX_DEPENDENCIES_PER_REPO` | `800` | Limite de dependências analisadas por repositório |
| `SENTINELA_INCLUDE_ARCHIVED` | `false` | Inclui repositórios arquivados na auditoria |
| `SENTINELA_UPDATE_MAJOR_GAP` | `1` | Quantos majors de diferença tornam uma atualização relevante |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Modelo do Gemini usado pelo Secretário e pelo Jornalista |

Os termos de busca, a cidade, a nota mínima e os limites do Secretário ficam em `config/vagas.json`. As fontes, os interesses e a nota mínima do Jornalista ficam em `config/noticias.json`.

Exemplo de `SENTINELA_TARGETS`:

```text
org:minha-empresa,rencaldas/projeto-alfredos,user:rencaldas
```

### Corte do Telegram

Hoje os bots rodam em **modo duplo**: publicam no app e mandam ao Telegram. Para deixar só o app, crie a variável `TELEGRAM_ENABLED` com o valor `false`; para voltar, apague a variável. Com o Telegram desligado, uma falha ao publicar no app derruba a execução e o item fica na fila para a próxima rodada. O passo a passo, incluindo o cuidado com a chave do histórico do Secretário, está em [docs/plano-app.md](docs/plano-app.md#como-fazer-o-corte-do-telegram-etapa-6).

## Persistência

Os bots registram o que já foi enviado em arquivos versionados em `.github/state/`. Nas próximas execuções, itens já registrados não são reenviados. Os workflows fazem commit desses arquivos só quando há alteração.

| Arquivo | Conteúdo |
| --- | --- |
| `news-history.json` | Links normalizados das notícias já enviadas ou avaliadas |
| `games-history.json` | Jogos grátis já enviados |
| `games-messages.json` | Mensagens do Telegram de cada jogo, para avisar quando a oferta acaba |
| `games-app.json` | Jogos grátis publicados no app e quando foram encerrados |
| `game-deals.json` | Promoções da Steam publicadas no app, com o preço visto |
| `sentinela-history.json` | Só HMAC-SHA256 dos alertas já enviados |
| `secretario-vagas-history.json` | Só HMAC-SHA256 dos ids das vagas já avaliadas ou enviadas |
| `daily-log.json` | Log leve do que Jornalista e Gamer enviaram nos últimos 30 dias |

- `games-messages.json` guarda o índice do destinatário, o `messageId` e o `end_date` da promoção. O chat ID real é resolvido pelos secrets na execução. Entradas já notificadas somem depois de 60 dias.
- `sentinela-history.json` usa o token do GitHub do Sentinela como chave. Trocar o token reinicia a deduplicação, e alguns alertas podem voltar.
- `secretario-vagas-history.json` nunca grava o id da vaga em texto puro (ver [Privacidade](#privacidade)).

## Agendamentos

| Workflow | Arquivo | Cron | Horário esperado |
| --- | --- | --- | --- |
| Alfredo Jornalista | `.github/workflows/alfredo-jornalista.yml` | `7 * * * *` | De hora em hora, no minuto 7 |
| Alfredo Gamer | `.github/workflows/alfredo-gamer.yml` | `0 2 * * *` | 23:00 em America/Sao_Paulo |
| Alfredo Sentinela | `.github/workflows/alfredo-sentinela.yml` | `0 9 * * *` | 06:00 em America/Sao_Paulo |
| Alfredo Secretário | `.github/workflows/alfredo-secretario.yml` | `40 11 * * 1-5` | 08:40 em America/Sao_Paulo, de segunda a sexta |

O cron do GitHub Actions usa UTC. Como Brasília está em UTC-3, some 3 horas ao horário desejado: para rodar o Secretário às 07:50, use `cron: '50 10 * * 1-5'`. Workflows agendados podem atrasar alguns minutos em horários de alta demanda; isso é normal da plataforma.

## Alfredo Jornalista — curadoria de notícias

A cada execução, o Jornalista:

1. Busca as notícias das últimas 48 horas em todas as fontes de `config/noticias.json`. Do Hacker News, só entram histórias com 150 pontos ou mais. Uma fonte fora do ar não impede as outras.
2. Descarta as que já foram enviadas ou avaliadas e as que têm palavras de `palavrasExcluidas` no título ou no link (promoção, cupom etc.). A mesma matéria vinda de duas fontes conta uma vez só, porque o histórico usa o link normalizado.
3. Manda as até 40 mais recentes ao Gemini numa única chamada. O Gemini dá uma nota de 0 a 10 de "o quanto um dev precisa saber disso", considerando o campo `interesses`, e escreve título, resumo e "por que importa" em português para as que passam de `notaMinima` (7).
4. Envia as melhores (até `maxNoticiasPorExecucao`, 5), da maior nota para a menor. As reprovadas entram no histórico e não são avaliadas de novo. As aprovadas que passarem do limite ficam para a próxima execução.
5. No app, cada notícia leva a imagem oficial da matéria: a do feed (`media:content`, `enclosure` ou primeira imagem) ou, se não houver, a `og:image` da página. Só URLs https são aceitas.

Para ajustar o que chega, edite `config/noticias.json`:

- `interesses`: sua stack e seus temas, em texto livre. É o que mais muda o resultado.
- `fontes`: adicione qualquer feed RSS ou Atom com `{ "nome": "...", "tipo": "rss", "url": "..." }`. Para desligar uma fonte sem apagá-la, use `"ativa": false`.
- `notaMinima`: suba para 8 se chegar notícia demais; desça para 6 se chegar pouca.

Sem chave do Gemini (`ALFREDO_NEWS_GEMINI_API_KEY` ou `ALFREDO_SECRETARIO_GEMINI_API_KEY`), o bot continua funcionando, mas sem curadoria: envia as mais recentes das fontes oficiais, sem o Hacker News, e avisa no log.

Para testar localmente sem enviar nada nem gravar histórico, use `ALFREDO_NEWS_DRY_RUN=true npm run alfredo:jornalista`.

## Alfredo Gamer — jogos grátis e promoções

### Jogos grátis

A GamerPower lista os jogos gratuitos da Epic Games Store, da Steam e da GOG. Cada jogo inédito chega com capa, loja, prazo e link de resgate. No app, o jogo fica como "Disponível" até a oferta acabar; depois ele escurece e vai para a prateleira **Ofertas encerradas**.

No Telegram, quando a promoção de um jogo já enviado encerra, o bot volta na mensagem original:

1. **Registro no envio:** o bot guarda em `games-messages.json` o `messageId` de cada mensagem e o `end_date` da promoção. A ordem dos chat IDs configurados deve ficar igual enquanto houver jogos pendentes.
2. **Checagem a cada execução:** antes de buscar jogos novos, procura jogos cujo `end_date` já passou e que ainda não foram notificados.
3. **Apagar ou editar:** tenta apagar a mensagem (`deleteMessage`), o que o Telegram só permite nas primeiras 48h. Depois disso, edita a legenda (`editMessageCaption`) deixando só o nome do jogo e um aviso de que a promoção encerrou.
4. **Uma vez só:** cada jogo é notificado uma vez (`expiredNotifiedAt`).

Limitações: se a GamerPower informar `end_date` como `N/A`, o jogo não é encerrado automaticamente; falhar ao editar uma mensagem (por exemplo, apagada à mão) só gera aviso no log.

### Promoções boas de jogos famosos

Além dos grátis, o Gamer procura promoções que valem a pena na Steam. Nenhuma das fontes precisa de chave.

1. O [CheapShark](https://www.cheapshark.com/) lista as promoções da Steam com avaliação.
2. Só passam jogos com **10.000 análises ou mais**, **85% ou mais positivas** e **50% ou mais de desconto** (ajustável pelas variáveis `DEALS_*`).
3. A API da loja Steam (`cc=br`) confirma o preço e o desconto em reais.
4. Até 5 novas por execução chegam ao app com selo "-50% R$ 23,49", preço normal, avaliação e Metacritic, e o botão **Ver oferta na Steam**.
5. Quando o desconto acaba ou o preço muda, a mensagem é encerrada.

As promoções vão só para o app, não para o Telegram. Uma falha nelas não derruba os jogos grátis.

## Alfredo Secretário — vagas com candidatura pronta

De segunda a sexta, o Secretário procura vagas, faz uma triagem com IA e entrega as melhores já com os textos da candidatura prontos para colar. A inscrição continua manual: o bot prepara tudo, e o clique em "enviar" fica com o candidato.

1. **Busca**: para cada termo de `config/vagas.json`, faz duas buscas (no estado configurado e só remotas, porque a busca sem filtro devolve no máximo 100 vagas do Brasil inteiro) na API pública do portal da Gupy (`portal.gupy.io/api/job-search/jobs`), via `scripts/gupy.mjs`, que normaliza cada vaga.
2. **Filtros sem IA** (`scripts/vagas.mjs`): vagas remotas valem de qualquer lugar; presenciais e híbridas só na cidade configurada. Também saem os tipos de `tiposExcluidos` (banco de talentos, jovem aprendiz), títulos com palavras de senioridade (`palavrasExcluidasNoTitulo`), vagas com mais de `diasMaximosDesdePublicacao` dias e as que já estão no histórico. Esses filtros rodam antes da IA para economizar cota do Gemini.
3. **Triagem (Gemini)**: uma única chamada avalia até `maxVagasParaAvaliar` vagas e devolve, em JSON estruturado, uma nota de 0 a 10 e o motivo, comparando cada vaga com o perfil do candidato.
4. **Textos (Gemini)**: para as `maxVagasComTextos` melhores vagas com nota maior ou igual a `notaMinima`, uma chamada por vaga gera o resumo profissional, as áreas de interesse, a resposta para "fale sobre você" (até 1.500 caracteres, o limite usual da Gupy) e até três pontos de atenção. O modelo analisa a vaga antes de escrever e segue uma estrutura pensada para o recrutador e para a triagem automática da Gupy. O prompt proíbe inventar experiências: o que a vaga pede e o perfil não cobre vai para os pontos de atenção.
5. **Envio**: no Telegram, uma mensagem de abertura e depois uma por vaga, com cada texto num bloco `<pre>` que se copia com um toque. No app, cada vaga tem o botão **Copiar** em cada texto. As vagas boas que excedem o limite diário chegam numa lista final, só com nota e link.
6. **Histórico**: vagas descartadas entram no histórico logo após a triagem. As boas só entram depois de enviadas. O passo que versiona o histórico roda mesmo se o script falhar no meio.

### O perfil do candidato

O perfil fica no secret `ALFREDO_SECRETARIO_PERFIL`, e não num arquivo, porque o repositório é público. É texto livre (Markdown funciona bem) e é a única fonte de fatos que a IA pode usar. Vale incluir:

- formação, período e turno;
- cada experiência com o que você realmente fazia e resultados com número;
- as ferramentas que você usa de verdade, com o nível;
- projetos pessoais;
- o que você **não** tem (para a IA não "cobrir" esses requisitos);
- o objetivo de carreira.

### Privacidade

Como o repositório e os logs do Actions são públicos, o Secretário não expõe a busca de emprego:

- os logs mostram só contagens, nunca títulos, empresas ou textos gerados;
- o histórico guarda um HMAC-SHA256 do id da vaga, não o id;
- no app, o push de vaga chega com texto genérico, e o texto completo é buscado no Supabase pelo próprio celular;
- o modo `ALFREDO_SECRETARIO_DRY_RUN`, que imprime as mensagens no terminal, deve ser usado só localmente.

### Limitações conhecidas

- A API da Gupy não é oficial nem documentada. Se o formato mudar, a execução falha com uma mensagem que lista as chaves recebidas, o que facilita ajustar `normalizeGupyJob`.
- As perguntas específicas de cada formulário de inscrição não aparecem na API.
- Cada execução faz no máximo `1 + maxVagasComTextos` chamadas ao Gemini, para caber na cota gratuita.
- Trocar a chave do hash (o token do bot ou `ALFREDO_SECRETARIO_HASH_KEY`) faz vagas vistas nos últimos dias reaparecerem uma vez.

## Como executar manualmente

No GitHub, acesse **Actions**, escolha o workflow e clique em **Run workflow**. Mesmo em execuções manuais, os bots só enviam itens inéditos.

## Como testar localmente

Com Node.js 24 ou superior, na raiz:

```bash
npm install
npm test                    # bots, contrato, funções e banco (Postgres real com PGlite, sem Docker)
npm run alfredo:jornalista
npm run alfredo:gamer
npm run alfredo:sentinela
npm run alfredo:secretario
```

No app:

```bash
cd apps/web
npm install
npm test                    # regras de exibição, gestos, widgets e push (Vitest)
npm run dev                 # http://127.0.0.1:5173/?demo abre com mensagens de exemplo, sem login
```

O APK do Android sai com `npm run android:sync` e `cd android && ./gradlew assembleDebug` (ver [apps/web/README.md](apps/web/README.md)).

Antes de rodar um bot localmente, exporte as variáveis dele. Exemplo para o Secretário:

```bash
export ALFREDO_SECRETARIO_BOT_TOKEN="seu-token-telegram"
export ALFREDO_SECRETARIO_BOT_CHAT_ID="seu-chat-id"
export ALFREDO_SECRETARIO_GEMINI_API_KEY="sua-chave-gemini"
export ALFREDO_SECRETARIO_PERFIL="$(cat ~/perfil-candidato.md)"
# Opcional: imprime as mensagens no terminal em vez de enviar e não grava histórico.
export ALFREDO_SECRETARIO_DRY_RUN=true
```

No PowerShell:

```powershell
$env:ALFREDO_SECRETARIO_BOT_TOKEN="seu-token-telegram"
$env:ALFREDO_SECRETARIO_BOT_CHAT_ID="seu-chat-id"
$env:ALFREDO_SECRETARIO_GEMINI_API_KEY="sua-chave-gemini"
$env:ALFREDO_SECRETARIO_PERFIL = Get-Content "$HOME\perfil-candidato.md" -Raw
$env:ALFREDO_SECRETARIO_DRY_RUN="true"
```

O arquivo `.env.example` lista todas as variáveis aceitas.

## Do n8n até aqui

1. **n8n self-hosted com Docker:** os primeiros bots rodavam num container ligado o tempo todo.
2. **GitHub Actions:** sem servidor, com os workflows e os históricos versionados junto do código e os tokens em GitHub Secrets.
3. **IA:** o Gemini passou a fazer a curadoria das notícias e a triagem das vagas.
4. **Caixa de entrada própria:** Supabase com RLS, função de ingestão assinada e os quatro bots em modo duplo (app e Telegram).
5. **App web, PWA e Android:** uma interface só, com tempo real, digital, widgets e gestos.
6. **Notificações:** push pelo Firebase sem conteúdo privado, ações na notificação, horário silencioso e sincronia entre PC e celular.
7. **Próximo passo:** desligar o Telegram com `TELEGRAM_ENABLED=false`.

## Segurança

- Tokens de bot, Personal Access Tokens, a chave do Gemini, o segredo de ingestão e o perfil do candidato ficam só em GitHub Secrets. A chave de serviço do Supabase e a conta de serviço do Firebase ficam só nos Secrets do Supabase.
- O app só recebe a chave publicável do Supabase. Quem protege os dados é o login com as regras RLS, testadas contra um Postgres real em `tests/db.test.mjs`.
- A função `ingest` só aceita mensagens com assinatura HMAC válida, dentro de uma janela de 5 minutos e com até 64 KB.
- O push pelo Google leva só dados públicos ou ids; vagas e alertas nunca passam por ele.
- No Android, a sessão fica num cofre do Keystore que exige a digital, e o backup do sistema fica desligado.
- Os bots não têm dependências de terceiros em produção: usam só `fetch` nativo e módulos do Node.js.

Se algum token, chave ou senha vazar, gere um novo no BotFather, no GitHub, no Google AI Studio ou no Supabase (conforme o caso) e atualize o secret correspondente.

## Licença

[MIT](LICENSE)
