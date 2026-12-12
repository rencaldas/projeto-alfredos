# Projeto Alfredos

Quatro bots que rodam sozinhos no GitHub Actions e publicam numa caixa de entrada própria: notícias para devs filtradas por IA, jogos grátis e promoções boas, alertas de segurança das dependências e vagas de emprego com os textos da candidatura já prontos. A caixa abre no PC (PWA), no navegador e num app Android com notificações, widgets e entrada pela digital.

O projeto nasceu em n8n self-hosted com Docker, foi migrado para GitHub Actions (sem servidor ligado 24/7) e ganhou backend no Supabase e app próprio. A meta de custo é **R$ 0 por mês**: tudo roda nos planos gratuitos do GitHub, Supabase, Firebase e Cloudflare.

[![Alfredo Jornalista](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-jornalista.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-jornalista.yml)
[![Alfredo Gamer](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-gamer.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-gamer.yml)
[![Alfredo Sentinela](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-sentinela.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-sentinela.yml)
[![Alfredo Secretario](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-secretario.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-secretario.yml)

## Os Alfredos

1. **Alfredo Jornalista**: de hora em hora, busca notícias para devs em fontes oficiais e técnicas (PHP.net, GitHub Changelog, Node.js, TypeScript, OpenAI, Google AI, AWS, Docker, Kubernetes, InfoQ, Hacker News e outras). O Google Gemini descarta o que não importa e resume o resto em português, com o motivo pelo qual importa e a imagem oficial da matéria (ver [detalhes](#alfredo-jornalista--curadoria-de-notícias)).
2. **Alfredo Gamer**: todo dia, avisa jogos grátis da Epic Games Store, da Steam e da GOG e promoções boas de jogos famosos na Steam, com preço em reais, desconto, avaliação e o selo de menor preço já visto. Quando a oferta acaba, a mensagem é encerrada (ver [detalhes](#alfredo-gamer--jogos-grátis-e-promoções)).
3. **Alfredo Sentinela**: todo dia, audita os repositórios do GitHub, encontra as dependências pelos lockfiles e manifestos, consulta vulnerabilidades públicas e avisa sobre riscos e atualizações relevantes. Os alertas do mesmo repositório chegam juntos, numa mensagem só.
4. **Alfredo Secretário**: de segunda a sexta às 08:40, busca vagas na Gupy e nos repositórios de vagas das comunidades no GitHub, usa o Gemini para dar nota a cada uma conforme o perfil do candidato e entrega as melhores com resumo profissional, áreas de interesse e o texto "sobre você" prontos para colar (ver [detalhes](#alfredo-secretário--vagas-com-candidatura-pronta)).

## Como funciona

```mermaid
flowchart LR
  B[4 bots no GitHub Actions] -->|HTTPS + HMAC| I[Edge Function ingest]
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

**Na interface:** painel com a saudação do Alfredo, destaques, o resumo da semana e a saúde dos bots (mostra "Parado" quando um bot passa do horário esperado sem rodar); caixa de entrada com as prateleiras Novas, Já lidas e Ofertas encerradas; busca, filtros, ordenação e ações em lote; Salvos e Arquivo; detalhe próprio para notícia, jogo, promoção, alerta, relatório e vaga (com botão **Copiar** nos textos da candidatura); tema claro e escuro; atualização em tempo real.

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
.github/state/           estado versionado dos bots (o que já foi publicado)
config/                  fontes e interesses do Jornalista; busca de vagas do Secretário
scripts/                 os bots, o cliente do app (publisher, *-inbox) e utilitários
supabase/migrations/     tabelas, RLS, RPCs, Realtime, aparelhos e limpeza
supabase/functions/      ingest, device e dismiss; _shared/ tem o contrato usado também pelos bots
apps/web/                app web e PWA (React) + android/ (Capacitor e Java)
tests/                   testes dos bots, do contrato, das funções e do banco (Postgres real com PGlite)
docs/                    plano da interface e plano do app
```

## Como configurar no GitHub

No repositório do GitHub, acesse **Settings > Secrets and variables > Actions**.

### Secrets

| Nome | Uso |
| --- | --- |
| `ALFREDOS_INGEST_URL` | URL da função `ingest` no Supabase. Obrigatório: o app é o único canal dos bots |
| `ALFREDOS_INGEST_SECRET` | Segredo HMAC compartilhado com a função `ingest` (ao menos 32 caracteres) |
| `ALFREDO_NEWS_GEMINI_API_KEY` | Opcional. Chave do Gemini só do Jornalista |
| `ALFREDO_SENTINELA_GITHUB_TOKEN` | Personal Access Token para ler os repositórios auditados |
| `ALFREDO_SECRETARIO_GEMINI_API_KEY` | Chave da API do Google Gemini. Também usada pelo Jornalista quando `ALFREDO_NEWS_GEMINI_API_KEY` não existe |
| `ALFREDO_SECRETARIO_PERFIL` | Perfil do candidato em texto livre (ver [O perfil do candidato](#o-perfil-do-candidato)) |
| `ALFREDO_SECRETARIO_HASH_KEY` | Chave do HMAC do histórico de vagas. Sem ela, vale `ALFREDO_SECRETARIO_BOT_TOKEN`, o token do antigo bot do Telegram, que por isso não deve ser apagado antes de criar esta com o mesmo valor |

O Telegram foi desligado em dezembro de 2026. Os outros secrets do Telegram (`ALFREDO_*_BOT_TOKEN`, `ALFREDO_*_BOT_CHAT_ID` e `TELEGRAM_*`) não são mais lidos e podem ser apagados, menos o `ALFREDO_SECRETARIO_BOT_TOKEN` enquanto `ALFREDO_SECRETARIO_HASH_KEY` não existir.

Para o Sentinela ler repositórios privados, use um Personal Access Token fine-grained com acesso aos repositórios desejados e permissão **Contents: Read**.

#### Como gerar a chave do Gemini

1. Acesse [aistudio.google.com/apikey](https://aistudio.google.com/apikey) com a conta Google desejada.
2. Clique em **Create API key** e copie o valor gerado.
3. Cole esse valor no secret `ALFREDO_SECRETARIO_GEMINI_API_KEY`.

### Variáveis opcionais

Na aba **Variables**:

| Nome | Padrão | Uso |
| --- | --- | --- |
| `NEWS_MAX_ITEMS` | `maxNoticiasPorExecucao` de `config/noticias.json` | Máximo de notícias por execução do Jornalista |
| `GAMERPOWER_URL` | GamerPower filtrando Epic, Steam e GOG | Endpoint dos jogos grátis |
| `DEALS_ENABLED` | `true` | `false` desliga as promoções do Gamer |
| `DEALS_MIN_DISCOUNT` | `50` | Desconto mínimo, em % |
| `DEALS_MIN_RATING` | `85` | Avaliação mínima na Steam, em % de análises positivas |
| `DEALS_MIN_REVIEWS` | `10000` | Número mínimo de análises na Steam |
| `DEALS_MAX_ITEMS` | `5` | Máximo de promoções novas por execução |
| `SENTINELA_TARGETS` | vazio | Alvos do Sentinela. Vazio lista os repositórios acessíveis pelo token. Aceita `org:minha-org`, `user:meu-user` ou `owner/repo`, separados por vírgula |
| `SENTINELA_MAX_REPOS` | `100` | Limite de repositórios por execução |
| `SENTINELA_MAX_ALERTS` | `25` | Limite de alertas inéditos por execução (os do mesmo repositório viram uma mensagem só) |
| `SENTINELA_MAX_DEPENDENCIES_PER_REPO` | `800` | Limite de dependências analisadas por repositório |
| `SENTINELA_INCLUDE_ARCHIVED` | `false` | Inclui repositórios arquivados na auditoria |
| `SENTINELA_UPDATE_MAJOR_GAP` | `1` | Quantos majors de diferença tornam uma atualização relevante |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Modelo do Gemini usado pelo Secretário e pelo Jornalista |

Os termos de busca, a cidade, a nota mínima e os limites do Secretário ficam em `config/vagas.json`. As fontes, os interesses e a nota mínima do Jornalista ficam em `config/noticias.json`.

Exemplo de `SENTINELA_TARGETS`:

```text
org:minha-empresa,rencaldas/projeto-alfredos,user:rencaldas
```

### Se o app falhar

O app é o único canal. Uma falha ao publicar derruba a execução, o item fica na fila para a próxima rodada e o celular recebe o aviso de "Saúde dos bots". Se um bot passar do horário sem rodar, o painel mostra "Parado" ao lado dele.

## Persistência

Os bots registram o que já foi publicado em arquivos versionados em `.github/state/`. Nas próximas execuções, itens já registrados não são publicados de novo. Os workflows fazem commit desses arquivos só quando há alteração.

| Arquivo | Conteúdo |
| --- | --- |
| `news-history.json` | Links normalizados das notícias já publicadas ou avaliadas |
| `games-app.json` | Jogos grátis publicados no app e quando foram encerrados |
| `game-deals.json` | Promoções da Steam publicadas no app, com o preço visto |
| `sentinela-history.json` | Só HMAC-SHA256 dos alertas já publicados |
| `secretario-vagas-history.json` | Só HMAC-SHA256 dos ids das vagas já avaliadas ou publicadas |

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
2. Descarta as que já foram publicadas ou avaliadas e as que têm palavras de `palavrasExcluidas` no título ou no link (promoção, cupom etc.). A mesma matéria vinda de duas fontes conta uma vez só, porque o histórico usa o link normalizado.
3. Manda as até 40 mais recentes ao Gemini numa única chamada. O Gemini dá uma nota de 0 a 10 de "o quanto um dev precisa saber disso", considerando o campo `interesses`, e escreve título, resumo e "por que importa" em português para as que passam de `notaMinima` (7).
4. Publica as melhores (até `maxNoticiasPorExecucao`, 5), da maior nota para a menor. As reprovadas entram no histórico e não são avaliadas de novo. As aprovadas que passarem do limite ficam para a próxima execução.
5. No app, cada notícia leva a imagem oficial da matéria: a do feed (`media:content`, `enclosure` ou primeira imagem) ou, se não houver, a `og:image` da página. Só URLs https são aceitas.

Para ajustar o que chega, edite `config/noticias.json`:

- `interesses`: sua stack e seus temas, em texto livre. É o que mais muda o resultado.
- `fontes`: adicione qualquer feed RSS ou Atom com `{ "nome": "...", "tipo": "rss", "url": "..." }`. Para desligar uma fonte sem apagá-la, use `"ativa": false`.
- `notaMinima`: suba para 8 se chegar notícia demais; desça para 6 se chegar pouca.

Sem chave do Gemini (`ALFREDO_NEWS_GEMINI_API_KEY` ou `ALFREDO_SECRETARIO_GEMINI_API_KEY`), o bot continua funcionando, mas sem curadoria: publica as mais recentes das fontes oficiais, sem o Hacker News, e avisa no log.

Para testar localmente sem publicar nada nem gravar histórico, use `ALFREDO_NEWS_DRY_RUN=true npm run alfredo:jornalista`.

## Alfredo Gamer — jogos grátis e promoções

### Jogos grátis

A GamerPower lista os jogos gratuitos da Epic Games Store, da Steam e da GOG. Cada jogo inédito chega com capa, loja, prazo e link de resgate. No app, o jogo fica como "Disponível" até a oferta acabar; depois ele escurece e vai para a prateleira **Ofertas encerradas**.

O jogo é encerrado quando passa do prazo ou some da lista da GamerPower. Se a GamerPower informar `end_date` como `N/A`, o jogo só é encerrado quando sumir da lista.

### Promoções boas de jogos famosos

Além dos grátis, o Gamer procura promoções que valem a pena na Steam. Nenhuma das fontes precisa de chave.

1. O [CheapShark](https://www.cheapshark.com/) lista as promoções da Steam com avaliação, em três ordenações (mais análises, melhor negócio e maior Metacritic), para pegar desde Hollow Knight até Red Dead Redemption 2.
2. Só passam jogos com **10.000 análises ou mais**, **85% ou mais positivas** e **50% ou mais de desconto** (ajustável pelas variáveis `DEALS_*`).
3. O CheapShark também informa o menor preço que o jogo já teve. Promoção no **menor preço já visto** ganha o selo e passa na frente das outras.
4. A API da loja Steam (`cc=br`) confirma o preço e o desconto em reais.
5. Até 5 novas por execução chegam ao app com selo "-50% R$ 23,49", preço normal, avaliação e Metacritic, e o botão **Ver oferta na Steam**.
6. Quando o desconto acaba ou o preço muda, a mensagem é encerrada.

Uma falha nas promoções não derruba os jogos grátis.

## Alfredo Secretário — vagas com candidatura pronta

De segunda a sexta, o Secretário procura vagas, faz uma triagem com IA e entrega as melhores já com os textos da candidatura prontos para colar. A inscrição continua manual: o bot prepara tudo, e o clique em "enviar" fica com o candidato.

1. **Busca**: para cada termo de `config/vagas.json`, faz duas buscas (no estado configurado e só remotas, porque a busca sem filtro devolve no máximo 100 vagas do Brasil inteiro) na API pública do portal da Gupy (`portal.gupy.io/api/job-search/jobs`), via `scripts/gupy.mjs`, que normaliza cada vaga. Em paralelo, `scripts/github-jobs.mjs` lê as issues abertas dos repositórios de `repositoriosGithub` (backend-br/vagas, frontendbr/vagas, datascience-br/vagas e outros) pela API oficial do GitHub. Local, modelo de trabalho, empresa e contrato saem do título ("[Rio de Janeiro - Híbrido] Dev Jr na Acme") e das etiquetas. No Actions, o `GITHUB_TOKEN` da execução sobe o limite de 60 para 1.000 consultas por hora; ele só lê repositórios públicos.
2. **Filtros sem IA** (`scripts/vagas.mjs`): vagas remotas valem de qualquer lugar; presenciais e híbridas só na cidade configurada. Também saem os tipos de `tiposExcluidos` (banco de talentos, jovem aprendiz), títulos com palavras de senioridade (`palavrasExcluidasNoTitulo`), vagas com mais de `diasMaximosDesdePublicacao` dias (`diasMaximosGithub` para o GitHub, onde a issue aberta costuma indicar vaga aberta) e as que já estão no histórico. Nas vagas do GitHub, as etiquetas de nível ("Pleno", "Sênior") contam como palavras do título, e a mesma vaga publicada em dois repositórios entra uma vez. Esses filtros rodam antes da IA para economizar cota do Gemini.
3. **Triagem (Gemini)**: uma única chamada avalia até `maxVagasParaAvaliar` vagas, escolhidas alternando entre as fontes (para a Gupy, que traz centenas de resultados, não ocupar todas as vagas da avaliação), e devolve, em JSON estruturado, uma nota de 0 a 10 e o motivo, comparando cada vaga com o perfil do candidato.
4. **Textos (Gemini)**: para as `maxVagasComTextos` melhores vagas com nota maior ou igual a `notaMinima`, uma chamada por vaga gera o resumo profissional, as áreas de interesse, a resposta para "fale sobre você" (até 1.500 caracteres, o limite usual da Gupy) e até três pontos de atenção. O modelo analisa a vaga antes de escrever e segue uma estrutura pensada para o recrutador e para a triagem automática (ATS) das empresas. O prompt proíbe inventar experiências: o que a vaga pede e o perfil não cobre vai para os pontos de atenção.
5. **Entrega**: cada vaga chega ao app com o botão **Copiar** em cada texto. As vagas boas que excedem o limite diário chegam só com nota, motivo e link.
6. **Histórico**: vagas descartadas entram no histórico logo após a triagem. As boas só entram depois de publicadas. O passo que versiona o histórico roda mesmo se o script falhar no meio.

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
- o modo `ALFREDO_SECRETARIO_DRY_RUN`, que mostra as vagas no terminal, deve ser usado só localmente.

### Limitações conhecidas

- A API da Gupy não é oficial nem documentada. Se o formato mudar, a execução falha com uma mensagem que lista as chaves recebidas, o que facilita ajustar `normalizeGupyJob`.
- As perguntas específicas de cada formulário de inscrição não aparecem na API.
- Os repositórios do GitHub têm mais vagas pleno e sênior: rendem poucas vagas de estágio e júnior por semana. Se um repositório sair do ar, os outros continuam; a execução só falha se a Gupy e o GitHub falharem juntos.
- Cada execução faz no máximo `1 + maxVagasComTextos` chamadas ao Gemini, para caber na cota gratuita.
- Trocar a chave do hash (`ALFREDO_SECRETARIO_HASH_KEY` ou, sem ela, `ALFREDO_SECRETARIO_BOT_TOKEN`) faz vagas vistas nos últimos dias reaparecerem uma vez.

## Como executar manualmente

No GitHub, acesse **Actions**, escolha o workflow e clique em **Run workflow**. Mesmo em execuções manuais, os bots só publicam itens inéditos.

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

Antes de rodar um bot localmente, exporte as variáveis dele. Exemplo para o Secretário em modo teste (não publica nada e não grava histórico):

```bash
export ALFREDO_SECRETARIO_HASH_KEY="a-chave-do-historico"
export ALFREDO_SECRETARIO_GEMINI_API_KEY="sua-chave-gemini"
export ALFREDO_SECRETARIO_PERFIL="$(cat ~/perfil-candidato.md)"
export ALFREDO_SECRETARIO_DRY_RUN=true
```

No PowerShell:

```powershell
$env:ALFREDO_SECRETARIO_HASH_KEY="a-chave-do-historico"
$env:ALFREDO_SECRETARIO_GEMINI_API_KEY="sua-chave-gemini"
$env:ALFREDO_SECRETARIO_PERFIL = Get-Content "$HOME\perfil-candidato.md" -Raw
$env:ALFREDO_SECRETARIO_DRY_RUN="true"
```

O arquivo `.env.example` lista todas as variáveis aceitas.

## Do n8n até aqui

1. **n8n self-hosted com Docker:** os primeiros bots rodavam num container ligado o tempo todo.
2. **GitHub Actions:** sem servidor, com os workflows e os históricos versionados junto do código e os tokens em GitHub Secrets.
3. **IA:** o Gemini passou a fazer a curadoria das notícias e a triagem das vagas.
4. **Caixa de entrada própria:** Supabase com RLS, função de ingestão assinada e, por um tempo, os quatro bots em modo duplo (app e Telegram).
5. **App web, PWA e Android:** uma interface só, com tempo real, digital, widgets e gestos.
6. **Notificações:** push pelo Firebase sem conteúdo privado, ações na notificação, horário silencioso e sincronia entre PC e celular.
7. **Fim do Telegram:** em dezembro de 2026, o app virou o único canal e o código do Telegram saiu do projeto.

## Segurança

- Personal Access Tokens, a chave do Gemini, o segredo de ingestão e o perfil do candidato ficam só em GitHub Secrets. A chave de serviço do Supabase e a conta de serviço do Firebase ficam só nos Secrets do Supabase.
- O app só recebe a chave publicável do Supabase. Quem protege os dados é o login com as regras RLS, testadas contra um Postgres real em `tests/db.test.mjs`.
- A função `ingest` só aceita mensagens com assinatura HMAC válida, dentro de uma janela de 5 minutos e com até 64 KB.
- O push pelo Google leva só dados públicos ou ids; vagas e alertas nunca passam por ele.
- No Android, a sessão fica num cofre do Keystore que exige a digital, e o backup do sistema fica desligado.
- Os bots não têm dependências de terceiros em produção: usam só `fetch` nativo e módulos do Node.js.

Se algum token, chave ou senha vazar, gere um novo no GitHub, no Google AI Studio ou no Supabase (conforme o caso) e atualize o secret correspondente.

## Licença

[MIT](LICENSE)
