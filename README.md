# Projeto Alfredos

Quatro bots que rodam sozinhos no GitHub Actions e publicam numa caixa de entrada própria: notícias para devs filtradas por IA, jogos grátis e promoções boas, alertas de segurança das dependências e vagas de emprego com os textos da candidatura já prontos. A caixa abre no PC (PWA), no navegador e num app Android com notificações, widgets e entrada pela digital.

O projeto nasceu em n8n self-hosted com Docker, foi migrado para GitHub Actions (sem servidor ligado 24/7) e ganhou backend no Supabase e app próprio. A meta de custo é **R$ 0 por mês**: tudo roda nos planos gratuitos do GitHub, Supabase, Firebase e Cloudflare.
 
[![Alfredo Jornalista](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-jornalista.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-jornalista.yml)
[![Alfredo Gamer](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-gamer.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-gamer.yml)
[![Alfredo Sentinela](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-sentinela.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-sentinela.yml)
[![Alfredo Secretario](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-secretario.yml/badge.svg)](https://github.com/rencaldas/projeto-alfredos/actions/workflows/alfredo-secretario.yml)

## Os Alfredos

1. **Alfredo Jornalista**: a cada 2 horas, busca notícias para devs em fontes oficiais e técnicas (PHP.net, GitHub Changelog, Node.js, TypeScript, OpenAI, Google AI, AWS, Docker, Kubernetes, InfoQ, Hacker News e outras). O Google Gemini descarta o que não importa, junta numa mensagem só a mesma notícia vinda de fontes diferentes e resume o resto em português, com o motivo pelo qual importa e a imagem oficial da matéria (ver [detalhes](#alfredo-jornalista--curadoria-de-notícias)).
2. **Alfredo Gamer**: a cada 30 minutos, avisa jogos grátis da Epic Games Store, da Steam e da GOG e promoções boas de jogos famosos na Steam e promoções dos jogos da sua **lista de desejos da Steam em qualquer loja** (Nuuvem, GOG, Epic e outras), com preço em reais, desconto, avaliação e o selo de menor preço já visto. Quando a oferta acaba, a mensagem é encerrada (ver [detalhes](#alfredo-gamer--jogos-grátis-e-promoções)).
3. **Alfredo Sentinela**: todo dia, audita os repositórios do GitHub, encontra as dependências pelos lockfiles e manifestos, consulta vulnerabilidades públicas e avisa sobre riscos e atualizações relevantes. Os alertas do mesmo repositório chegam juntos, numa mensagem só, e o relatório dá uma **nota de saúde de A a F** a cada repositório (ver [Saúde dos repositórios](#saúde-dos-repositórios)).
4. **Alfredo Secretário**: a cada 30 minutos, busca vagas na Gupy e nos repositórios de vagas das comunidades no GitHub, usa o Gemini para dar nota a cada uma conforme o perfil do candidato e entrega as melhores com resumo profissional, áreas de interesse e o texto "sobre você" prontos para colar. Confere se cada vaga entregue continua aberta e tem um painel para acompanhar as candidaturas (ver [detalhes](#alfredo-secretário--vagas-com-candidatura-pronta)).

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
- O app web e o Android usam o mesmo código React. Leu no PC, a notificação some do celular.
- O banco tem RLS em tudo: sem login não se lê nada, e só a `service_role` grava conteúdo.
- O estado dos bots (o que já foi publicado ou avaliado) também fica no Supabase, numa tabela que o app não lê. Os bots não fazem mais commits no repositório.

## O app

Um único código (React + TypeScript + Vite) em três lugares:

| Onde | Como |
| --- | --- |
| PC | PWA instalada pelo Chrome ou Edge a partir do Cloudflare Pages |
| Navegador | https://alfredos-caixa.pages.dev, com login |
| Android | App com Capacitor e código nativo em Java para push, widgets e cofre da sessão |

**Na interface:** a tela **Início** com as vitrines sempre na mesma ordem: a lista de desejos, Em foco (um jogo sempre no destaque grande, com o não lido antes do lido), o resumo da semana, as vitrines por assunto (Jogos grátis, Melhores promoções, Notícias da semana, Vagas para você, Projetos para revisar e Para mais tarde, que não repetem o que já está no Em foco e só aparecem quando têm algo), as candidaturas e a caixa com a saúde dos bots (mostra "Parado" quando um bot passa do horário esperado sem rodar). O que pede atenção (jogo grátis acabando, alerta alto, vaga com follow-up, bot com problema) ganha um aviso no título da vitrine, e a vitrine vazia das outras seções continua na tela avisando que não há nada; no Gamer, a lista de desejos mantém o mesmo padrão de cards do Início, seguida de jogos grátis, carrosséis de Mais populares e Menor preço histórico, Promoções novas por preço (faixas até R$ 10, R$ 20, R$ 50 e R$ 100, cada jogo só na faixa do preço dele e do mais barato ao mais caro, mais ofertas sem preço informado) e Promoções já lidas; busca, filtros, ordenação e ações em lote; **Salvar para mais tarde** (o filtro **Mais tarde** e a vitrine do Início mostram o que você separou); sino com os cards novos de todos os Alfredos, com filtro por Alfredo e botão **Limpar**, que esvazia o sino em todos os aparelhos da conta (as mensagens continuam em Mensagens, lidas ou não); 👍/👎 nos cards de notícia, vaga e jogo, que os bots usam para ajustar a curadoria; detalhe próprio para notícia, jogo, promoção, alerta, relatório e vaga (com botão **Copiar** nos textos da candidatura e a situação da candidatura); painel de **Candidaturas** com o funil, as vagas em andamento, as que pedem follow-up e as que esperam uma decisão; tela **Perfil** com tudo sobre você (ver [Perfil](#perfil)); tema claro e escuro; atualização em tempo real.

**No Android:**

- **Notificações** com um canal por Alfredo e um canal de "Saúde dos bots", que avisa quando uma execução falha.
- **Ações direto na notificação:** Marcar como lida, Salvar (vagas), Resgatar ou Ver oferta (jogos).
- **Horário silencioso** (padrão 23h–7h); o alerta alto do Sentinela pode tocar mesmo assim.
- **Resumo do Jornalista:** uma notificação "5 notícias novas" por execução, sem som.
- **Tela bloqueada:** vagas e alertas aparecem só com texto genérico.
- **Gestos:** arrastar a tela troca de seção, puxar para baixo atualiza e toda ação tem "Desfazer".
- **Digital** para entrar de novo, com a sessão guardada num cofre do Android Keystore.
- **Widgets:** Novidades de cada Alfredo, Resumo dos Alfredos, Caixa de entrada, Jogo grátis e Contribuições no GitHub.
- **Novidades de cada Alfredo na tela de bloqueio:** um cartão fixo e sem som, ou o próprio widget nos Androids que aceitam. Conta só as novas do sino, não tudo o que está sem ler, e zera quando você abre o sino. Atualiza com o app fechado.
- **Gráfico de contribuições do GitHub** na tela de bloqueio, como cartão fixo ou papel de parede.
- **Sem internet:** o app abre com a última cópia das mensagens guardada no aparelho e avisa até quando ela vai. A cópia é da conta que entrou e é apagada ao sair.
- **Atalhos no ícone** (Não lidas, Jogos grátis, Vagas) e links `alfredos://m/{id}`.

**Limpeza automática:** depois de cada execução de bot, notícias com mais de 30 dias, jogos encerrados há mais de 1 dia e relatórios do Sentinela com mais de 14 dias saem da caixa. Nada é apagado do banco, e o que foi salvo para mais tarde continua em Mais tarde.

Os detalhes do app estão em [apps/web/README.md](apps/web/README.md), os do backend em [supabase/README.md](supabase/README.md) o plano completo em [docs/plano-app.md](docs/plano-app.md) e o que ficou para depois (Alfredo Agenda, lista de desejos do Gamer e outros) em [docs/backlog.md](docs/backlog.md).

## Estrutura

```text
.github/workflows/       um workflow por Alfredo, os testes (ci.yml) e o que mantém os agendamentos ativos
.github/actions/         passos comuns aos bots (Node.js e conferência da configuração)
.github/state/           estado antigo dos bots, lido só uma vez para migrar ao Supabase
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
| `STEAM_API_KEY` | Opcional. Chave da Steam Web API: com ela, o Gamer lê a biblioteca da Steam de cada conta e não avisa jogo que a pessoa já tem (ver [Minha biblioteca](#minha-biblioteca)) |
| `ITAD_API_KEY` | Opcional. Chave gratuita do IsThereAnyDeal: com ela, a lista de desejos do Gamer olha todas as lojas; sem ela, só a Steam (ver [Lista de desejos da Steam](#lista-de-desejos-da-steam-em-todas-as-lojas)) |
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
| `STEAM_PERFIL` | vazio | Link do seu perfil da Steam (ou o SteamID64). Liga a vitrine da lista de desejos e a parte de Jogos do Perfil; a lista precisa estar pública |
| `PERFIL_GITHUB` | dono do repositório | Usuário do GitHub mostrado no Perfil |
| `SENTINELA_TARGETS` | vazio | Alvos do Sentinela. Vazio lista os repositórios acessíveis pelo token. Aceita `org:minha-org`, `user:meu-user` ou `owner/repo`, separados por vírgula |
| `SENTINELA_MAX_REPOS` | `100` | Limite de repositórios por execução |
| `SENTINELA_MAX_ALERTS` | `25` | Limite de alertas inéditos por execução (os do mesmo repositório viram uma mensagem só) |
| `SENTINELA_MAX_DEPENDENCIES_PER_REPO` | `800` | Limite de dependências analisadas por repositório |
| `SENTINELA_INCLUDE_ARCHIVED` | `false` | Inclui repositórios arquivados na auditoria |
| `SENTINELA_UPDATE_MAJOR_GAP` | `1` | Quantos majors de diferença tornam uma atualização relevante |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Modelo do Gemini usado pelo Secretário e pelo Jornalista |

Os termos de busca, a cidade, a nota mínima e os limites do Secretário ficam em `config/vagas.json`. As fontes, os interesses e a nota mínima do Jornalista ficam em `config/noticias.json`. Esses arquivos valem para o dono. As outras pessoas são configuradas na tela **Pessoas** do app: o Jornalista delas busca por assunto nas notícias do Bing, e o Secretário busca na Gupy e no trampos.co (comunicação, criação e marketing). `outrasContas`, em `config/vagas.json`, tem os limites de cada uma, menores para caber na cota gratuita do Gemini.

Exemplo de `SENTINELA_TARGETS`:

```text
org:minha-empresa,rencaldas/projeto-alfredos,user:rencaldas
```

### Se o app falhar

O app é o único canal. Uma falha ao publicar derruba a execução, o item fica na fila para a próxima rodada e o celular recebe o aviso de "Saúde dos bots". Se um bot passar do horário sem rodar, o Início mostra "Parado" ao lado dele.

## Persistência

Os bots guardam o que já publicaram ou avaliaram no Supabase, na tabela `bot_state`, pela mesma função `ingest` que recebe as mensagens e com a mesma assinatura HMAC. Nas próximas execuções, itens já registrados não são publicados de novo. Antes, esse estado ficava em arquivos versionados em `.github/state/`, e os commits dos bots eram 85% do histórico do repositório.

| Bot | Documento | Conteúdo |
| --- | --- | --- |
| Jornalista | `noticias-avaliadas` | Links normalizados das notícias já publicadas ou avaliadas |
| Jornalista | `noticias-publicadas` | Títulos dos últimos 7 dias, para reconhecer a mesma notícia em outra fonte |
| Gamer | `jogos-gratis` | Jogos grátis publicados no app e quando foram encerrados |
| Gamer | `promocoes` | Promoções da Steam publicadas no app, com o preço visto |
| Gamer | `lista-de-desejos` | Jogos da lista de desejos com aviso aberto (loja e preço) e o nome e a capa de cada jogo |
| Sentinela | `alertas-enviados` | Só HMAC-SHA256 dos alertas já publicados |
| Secretário | `vagas-vistas` | Só HMAC-SHA256 dos ids das vagas já avaliadas ou publicadas |
| Secretário | `vagas-publicadas` | Vagas entregues nos últimos 60 dias, para conferir se seguem abertas |
| Secretário | `uso-gemini` | Quantos textos de candidatura foram gerados no dia |

- Na primeira execução, quando o documento ainda não existe no Supabase, o bot lê o arquivo antigo de `.github/state/`. Depois disso, os arquivos não são mais lidos nem atualizados.
- Se o Supabase não responder, a execução falha em vez de recomeçar do zero, para não repetir mensagens.
- Os alertas do Sentinela usam o token do GitHub do Sentinela como chave do HMAC. Trocar o token reinicia a deduplicação, e alguns alertas podem voltar.
- O histórico do Secretário nunca grava o id da vaga em texto puro (ver [Privacidade](#privacidade)).
- Em repositório público, o GitHub desliga os agendamentos depois de 60 dias sem atividade. Como os bots não fazem mais commits, o workflow `manter-agendamentos.yml` faz um commit vazio no dia 1 de cada mês, só se não houve nenhum commit nos últimos 30 dias.

## Agendamentos

| Workflow | Arquivo | Cron | Horário esperado |
| --- | --- | --- | --- |
| Alfredo Jornalista | `.github/workflows/alfredo-jornalista.yml` | `7 */2 * * *` | A cada 2 horas, no minuto 7 |
| Alfredo Gamer | `.github/workflows/alfredo-gamer.yml` | `25,55 * * * *` | A cada 30 minutos, nos minutos 25 e 55 |
| Alfredo Sentinela | `.github/workflows/alfredo-sentinela.yml` | `0 9 * * *` | 06:00 em America/Sao_Paulo |
| Alfredo Secretário | `.github/workflows/alfredo-secretario.yml` | `10,40 * * * *` | A cada 30 minutos, nos minutos 10 e 40 |
| Perfil | `.github/workflows/alfredos-perfil.yml` | `17 */3 * * *` | A cada 3 horas, no minuto 17 |
| Testes | `.github/workflows/ci.yml` | a cada PR e push na `main` | Bots, contrato, funções, banco e o app (testes e build) |
| Manter agendamentos | `.github/workflows/manter-agendamentos.yml` | `0 12 1 * *` | Dia 1 de cada mês |

O cron do GitHub Actions usa UTC. Como Brasília está em UTC-3, some 3 horas ao horário desejado: para rodar o Sentinela às 07:00, use `cron: '0 10 * * *'`. Workflows agendados podem atrasar alguns minutos em horários de alta demanda; isso é normal da plataforma.

## Alfredo Jornalista — curadoria de notícias

A cada execução, o Jornalista:

1. Busca as notícias das últimas 48 horas em todas as fontes de `config/noticias.json`. Do Hacker News, só entram histórias com 150 pontos ou mais. Uma fonte fora do ar não impede as outras.
2. Descarta as que já foram publicadas ou avaliadas e as que têm palavras de `palavrasExcluidas` no título ou no link (promoção, cupom etc.). O mesmo link vindo de duas fontes conta uma vez só, porque o histórico usa o link normalizado.
3. Manda as até 40 mais recentes ao Gemini numa única chamada. O Gemini dá uma nota de 0 a 10 de "o quanto um dev precisa saber disso", considerando o campo `interesses`, e escreve título, resumo e "por que importa" em português para as que passam de `notaMinima` (7).
4. **Mesma notícia em outra fonte:** o prompt leva também os títulos publicados nos últimos 7 dias. Quando o Gemini reconhece o mesmo fato em mais de uma notícia, só a mais completa ou oficial é publicada, e as outras viram links extras ("Para ir além") na mesma mensagem. Notícia de um fato que já saiu nos últimos dias é descartada, a não ser que traga um desdobramento novo.
5. Publica as melhores (até `maxNoticiasPorExecucao`, 5), da maior nota para a menor. As reprovadas entram no histórico e não são avaliadas de novo. As aprovadas que passarem do limite ficam para a próxima execução.
6. No app, cada notícia leva a imagem oficial da matéria: a do feed (`media:content`, `enclosure` ou primeira imagem) ou, se não houver, a `og:image` da página. Só URLs https são aceitas.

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

### Lista de desejos da Steam, em todas as lojas

Com a variável `STEAM_PERFIL` preenchida, o Gamer lê a sua lista de desejos da Steam a cada execução (a cada 30 minutos; um jogo que você acabou de adicionar entra na próxima) e avisa quando um jogo dela entra em promoção em qualquer loja que vende para o Brasil.

1. O link do perfil vira SteamID64 pelo XML público do perfil, e a API `IWishlistService/GetWishlist` devolve os jogos da lista. A lista de desejos precisa estar **pública** nas configurações de privacidade da Steam.
2. O [IsThereAnyDeal](https://isthereanydeal.com/) traduz cada jogo da Steam para o seu catálogo e devolve as promoções em reais de cerca de 36 lojas (Steam, Nuuvem, GOG, Epic, Fanatical, Green Man Gaming, Humble e outras), com o menor preço histórico. Essa consulta precisa do secret `ITAD_API_KEY` (chave gratuita, ver abaixo). Sem a chave, o Gamer usa só o preço da Steam.
3. Cada jogo em promoção vira **uma** mensagem na vitrine **Sua lista de desejos**, que aparece no topo do Início, da caixa de entrada e do Alfredo Gamer sempre que houver jogo da lista em promoção: o selo mostra o menor preço, e o detalhe lista todas as lojas com promoção, cada uma com o seu botão.
4. Quando o preço muda, a loja mais barata muda ou a promoção acaba, a mensagem antiga é encerrada e, se ainda houver promoção, sai uma nova com o preço atual. Até 10 novas por execução.
5. Os jogos da lista de desejos não aparecem de novo nas promoções gerais.

### Para jogar com amigos

Vitrines de jogos cooperativos em promoção, para achar o que jogar com a turma. Elas não são mensagens: não contam como não lidas, não entram no sino e não mandam notificação.

1. A busca da loja Steam traz os jogos com cooperativo online e com cooperativo na mesma tela que estão em promoção ou entre os mais vendidos. É a página de busca da loja, não uma API oficial: se ela mudar, a vitrine guardada continua e o log avisa.
2. A Steam (`IStoreBrowseService/GetItems`, sem chave) diz a avaliação, o modo de jogar e as marcas de cada jogo. Só passam jogos com **1.000 análises ou mais** e **80% ou mais positivas**.
3. Com o `ITAD_API_KEY`, o IsThereAnyDeal traz as promoções de todas as lojas, a partir de 20% de desconto. Sem a chave, ou se ele falhar, vale o preço da Steam.
4. Até 150 jogos vão para a tabela `game_catalog`, trocada inteira a cada execução. A lista é a mesma para todas as contas, e o app marca os jogos que você já tem.

Na tela do Gamer ficam as vitrines **Para jogar com amigos** e **No mesmo sofá**. O botão **Jogar com amigos** abre a tela completa, com busca, preço máximo, ordem, filtros e uma vitrine por estilo (terror, sobrevivência, RPG e outros). **Só um precisa comprar** reúne os jogos de mesma tela com Remote Play Together, em que o dono do jogo convida os amigos pela internet. `DEALS_ENABLED=false` desliga também estas vitrines.

### DLCs em promoção

Mais uma vitrine do mesmo catálogo, só com DLCs. Também não gera mensagem, sino nem notificação.

1. A busca da loja Steam traz DLCs em promoção e as mais vendidas (até 400 de cada busca). Ficam as com **50 análises ou mais** e **70% ou mais positivas**: DLC recebe bem menos avaliações que jogo. Trilha sonora, livro de arte e papel de parede ficam de fora.
2. Os preços seguem a regra acima: todas as lojas com o `ITAD_API_KEY`, ou só a Steam sem ele.
3. Até 200 DLCs vão para `game_catalog`, no máximo 10 de cada jogo, para simuladores com dezenas de DLCs não tomarem a vitrine.

Na tela do Gamer, **DLCs em promoção** mostra primeiro as dos jogos da sua biblioteca. O botão **DLCs** abre a lista toda, com busca por DLC ou jogo, preço máximo e ordem. A Steam não informa quais DLCs você já comprou, então o app só diz que você tem o jogo.

### Minha biblioteca

O Gamer não avisa jogo grátis nem promoção de jogo que você já tem.

- **Jogos da Steam:** com o secret `STEAM_API_KEY`, o Gamer lê a sua biblioteca da Steam a cada execução (`IPlayerService/GetOwnedGames`, com as horas jogadas). O perfil precisa estar com **Detalhes dos jogos** público. Se a Steam mandar a lista vazia (perfil privado ou fora do ar), a biblioteca guardada não é apagada.
- **Jogos resgatados:** nos cards de jogo grátis, o botão **Resgatei** põe o jogo na biblioteca (de qualquer loja: Epic, GOG, Steam) e marca a mensagem como lida. Tocar de novo tira.
- O botão de biblioteca no topo (ao lado de Pessoas, e o atalho **Minha biblioteca** na tela do Gamer) abre a tela **Minha biblioteca**: os números da coleção, o seu mais jogado em destaque, **Jogar junto** e a estante com as capas, com busca, filtros (já jogados, nunca jogados, resgatados) e ordem. Os resgatados podem ser tirados de lá.
- **Capas:** jogos lançados de 2024 em diante só têm a arte da Steam num endereço com código. O Gamer pergunta esse endereço à Steam (`IStoreBrowseService/GetItems`, sem chave, até 200 jogos por pergunta) e grava só o final dele junto com o jogo; os outros jogos usam o endereço antigo.
- O jogo da biblioteca conta como recusado: não chega de novo como grátis nem nas promoções. A comparação é pelo appid da Steam e pelo nome do jogo.

Para criar a chave da Steam: entre em [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey) com a sua conta, registre um domínio qualquer (por exemplo `alfredos-caixa.pages.dev`) e copie a chave para o secret `STEAM_API_KEY` do repositório. A mesma chave serve para a biblioteca de todas as contas. Ela vai só na chamada à API da Steam e nunca aparece no log.

### Lista de desejos em comum

Antes de rodar cada conta, o Gamer busca a lista de desejos de todas, para saber o que mais de uma pessoa quer.

- O aviso de promoção da lista de desejos diz quando o jogo está na lista de mais alguém da conta ("dá para jogar junto").
- Na tela **Minha biblioteca**, a seção **Jogar junto** mostra os jogos da sua lista que outra pessoa também quer ou já tem, com o nome dela e o preço quando o jogo está em promoção.
- A comparação é com todo mundo da conta (o dono e quem ele cadastrou em Pessoas). Só aparecem o nome da pessoa e o jogo em comum: nada de horas jogadas, e-mail ou o resto da lista dela.

Outras pessoas podem ter um Gamer, um Jornalista e um Secretário próprios: cada bot roda uma vez para cada conta cadastrada, com a lista de desejos, os assuntos ou o perfil dela. O dono convida e escolhe os acessos no botão **Pessoas** do app (ver [Gerenciar pessoas pelo app](supabase/README.md#gerenciar-pessoas-pelo-app)).

Para criar a chave do IsThereAnyDeal: entre em [isthereanydeal.com/apps/my](https://isthereanydeal.com/apps/my/), registre um app (uso pessoal) e copie a **API key** para o secret `ITAD_API_KEY` do repositório. Os preços vêm do IsThereAnyDeal, e os links das lojas são os que ele fornece, sem alteração.

## Saúde dos repositórios

O relatório diário do Sentinela traz uma nota de A a F para cada repositório auditado, do pior para o melhor, com os motivos que mais pesaram. A pontuação começa em 100 e perde:

| O quê | Quanto |
| --- | --- |
| Vulnerabilidade crítica ou explorada | 30 cada |
| Vulnerabilidade alta | 15 cada |
| Vulnerabilidade média | 6 cada |
| Vulnerabilidade baixa ou sem classificação | 2 cada |
| Atualização major pendente | 4 cada, até 20 |
| Atualização minor ou patch pendente | 1 cada, até 10 |
| Sem commit há mais de 6 meses / mais de 1 ano | 8 / 15 |
| A auditoria não leu todos os arquivos | 5 |

Nota: A de 90 a 100, B de 75 a 89, C de 60 a 74, D de 40 a 59 e F abaixo de 40. Com uma vulnerabilidade crítica ou explorada, a nota não passa de D. O resumo do relatório conta as notas ("Saúde dos repositórios: 3 A, 1 C e 1 F") e o card mostra a pior.

## Alfredo Secretário — vagas com candidatura pronta

A cada 30 minutos, o Secretário procura vagas, faz uma triagem com IA e entrega as melhores já com os textos da candidatura prontos para colar. A inscrição continua manual: o bot prepara tudo, e o clique em "enviar" fica com o candidato.

1. **Busca**: para cada termo de `config/vagas.json`, faz duas buscas (no estado configurado e só remotas, porque a busca sem filtro devolve no máximo 100 vagas do Brasil inteiro) na API pública do portal da Gupy (`portal.gupy.io/api/job-search/jobs`), via `scripts/gupy.mjs`, que normaliza cada vaga. Em paralelo, `scripts/github-jobs.mjs` lê as issues abertas dos repositórios de `repositoriosGithub` (backend-br/vagas, frontendbr/vagas, datascience-br/vagas e outros) pela API oficial do GitHub. Local, modelo de trabalho, empresa e contrato saem do título ("[Rio de Janeiro - Híbrido] Dev Jr na Acme") e das etiquetas. No Actions, o `GITHUB_TOKEN` da execução sobe o limite de 60 para 1.000 consultas por hora; ele só lê repositórios públicos.
2. **Filtros sem IA** (`scripts/vagas.mjs`): vagas remotas valem de qualquer lugar; presenciais e híbridas só na cidade configurada. Também saem as vagas com prazo de inscrição vencido (`applicationDeadline` da Gupy), os tipos de `tiposExcluidos` (banco de talentos, jovem aprendiz), títulos com palavras de senioridade (`palavrasExcluidasNoTitulo`), vagas com mais de `diasMaximosDesdePublicacao` dias (`diasMaximosGithub` para o GitHub, onde a issue aberta costuma indicar vaga aberta) e as que já estão no histórico. Nas vagas do GitHub, as etiquetas de nível ("Pleno", "Sênior") contam como palavras do título, e a mesma vaga publicada em dois repositórios entra uma vez. Esses filtros rodam antes da IA para economizar cota do Gemini.
3. **Triagem (Gemini)**: uma única chamada avalia até `maxVagasParaAvaliar` vagas, escolhidas alternando entre as fontes (para a Gupy, que traz centenas de resultados, não ocupar todas as vagas da avaliação), e devolve, em JSON estruturado, uma nota de 0 a 10 e o motivo, comparando cada vaga com o perfil do candidato.
4. **Vaga ainda aberta?** Antes de gastar Gemini com os textos, o bot confere cada vaga aprovada: no GitHub, se a issue continua aberta; na Gupy, se a página da vaga ainda mostra a vaga publicada (e não redireciona para o login ou dá 404). Vaga encerrada sai da lista.
5. **Textos (Gemini)**: para as `maxVagasComTextos` melhores vagas com nota maior ou igual a `notaMinima`, até `maxTextosPorDia` por dia (padrão 20, para caber na cota gratuita), uma chamada por vaga gera o resumo profissional, as áreas de interesse, a resposta para "fale sobre você" (até 1.500 caracteres, o limite usual da Gupy) e até três pontos de atenção. O modelo analisa a vaga antes de escrever e segue uma estrutura pensada para o recrutador e para a triagem automática (ATS) das empresas. O prompt proíbe inventar experiências: o que a vaga pede e o perfil não cobre vai para os pontos de atenção.
6. **Entrega**: cada vaga chega ao app com o botão **Copiar** em cada texto e o prazo de inscrição, quando a Gupy informa. As vagas boas que excedem o limite chegam só com nota, motivo e link.
7. **Histórico**: vagas descartadas entram no histórico logo após a triagem. As boas só entram depois de publicadas. O histórico é gravado no Supabase mesmo se o script falhar no meio.
8. **Vagas que fecham depois**: a cada execução, o bot confere até 25 vagas entregues nos últimos 60 dias (cada uma no máximo a cada 6 horas). A que fechou fica marcada como **Vaga encerrada** no app e vai para a prateleira "Vagas encerradas" do Secretário.

### Painel de candidaturas

No detalhe de cada vaga, a seção **Sua candidatura** marca a situação: Candidatei, Entrevista, Proposta, Recusada ou Desisti. Tocar de novo na situação marcada desfaz. A tela **Candidaturas** (link no Painel e na lista do Secretário) mostra:

- o funil: candidaturas enviadas, entrevistas, propostas e encerradas;
- **Hora do follow-up**: candidaturas sem resposta há 10 dias ou mais, em vagas ainda abertas;
- **Em andamento**, com a situação de cada uma e há quantos dias mudou;
- **Esperando a sua decisão**: vagas abertas das últimas duas semanas em que você ainda não marcou nada, com um botão "Candidatei";
- **Finalizadas**.

A situação fica na tabela `job_applications`, só sua (RLS), e sincroniza entre PC e celular em tempo real.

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
- Cada execução faz no máximo `1 + maxVagasComTextos` chamadas ao Gemini, e os textos param em `maxTextosPorDia` por dia, para caber na cota gratuita. Execuções sem vaga nova não chamam o Gemini.
- A conferência de vaga aberta na Gupy lê a página pública da vaga, que não é uma API documentada. Quando a página muda de formato, o bot não encerra nada (trata como "não sei").
- Trocar a chave do hash (`ALFREDO_SECRETARIO_HASH_KEY` ou, sem ela, `ALFREDO_SECRETARIO_BOT_TOKEN`) faz vagas vistas nos últimos dias reaparecerem uma vez.

## Perfil

A aba **Perfil** (`/perfil`, na sua foto no canto direito da barra) junta num lugar só o que os Alfredos sabem de você:

- **Topo:** um banner com o resumo do projeto e os números de cada Alfredo, foto e nome do GitHub (ou os que você preencher em **Editar perfil**), uma linha sobre você, cidade, texto "Sobre" e os números do ano: contribuições, repositórios, estrelas, seguidores e posts.
- **GitHub:** o gráfico de contribuições do último ano (igual ao do GitHub, nas cores do tema), sequência atual, maior sequência, dias com commit, melhor dia, as linguagens dos seus projetos e os projetos fixados (ou os mais recentes, sem token com GraphQL), num carrossel com o print de cada projeto. Os prints ficam em `apps/web/public/assets/projetos/` e são ligados ao repositório em `apps/web/src/lib/projects.ts`; sem print, o card usa uma arte com as cores da linguagem.
- **LinkedIn:** o LinkedIn não tem API para ler os seus posts. Cole o link de cada post (o de **Copiar link do post**, o do feed ou o código **Incorporar**) e ele aparece incorporado, com imagem e reações. Dá para colar vários de uma vez ou importar o `Shares.csv` da cópia dos seus dados do LinkedIn. Até 100 posts.
- **Contas e links:** LinkedIn, e-mail, portfólio, Instagram, YouTube, X, WhatsApp ou qualquer site, mais o GitHub e a Steam (com o seu nome e a sua foto de lá), que entram sozinhos. Só endereços `https://` e e-mails viram link.
- **Carreira:** o funil das candidaturas, as vagas esperando você, a melhor aderência de vaga e o que o Sentinela vigia (repositórios, dependências e alertas abertos).
- **Jogos:** tamanho da lista de desejos da Steam, jogos da lista em promoção, jogos grátis para pegar e os mais jogados nas últimas duas semanas.

O workflow **Alfredos Perfil** (`npm run alfredos:perfil`) roda a cada 3 horas, lê a API pública do GitHub, o gráfico de contribuições e o perfil público da Steam, e grava um resumo em `profile_snapshots` pela função `ingest` (operação `profile_put`). O que você edita no app fica em `profiles` e `linkedin_posts`, só seu (RLS). Para testar sem publicar: `npm run alfredos:perfil -- --dry-run`.

## Como executar manualmente

No GitHub, acesse **Actions**, escolha o workflow e clique em **Run workflow**. Mesmo em execuções manuais, os bots só publicam itens inéditos.

## Como testar localmente

Com Node.js 24 ou superior, na raiz:

```bash
npm install
npm test                    # bots, contrato, funções e banco (Postgres real com PGlite, sem Docker); também roda em cada PR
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

O APK do Android sai com `npm run android:sync` e `cd android && ./gradlew assembleRelease`, com a sua chave de assinatura (ver [apps/web/README.md](apps/web/README.md)).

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
8. **Estado no Supabase:** os bots deixaram de fazer commits de histórico, os testes passaram a rodar em cada PR e o Secretário ganhou o painel de candidaturas.

## Segurança

- Personal Access Tokens, a chave do Gemini, o segredo de ingestão e o perfil do candidato ficam só em GitHub Secrets. A chave de serviço do Supabase e a conta de serviço do Firebase ficam só nos Secrets do Supabase.
- O app só recebe a chave publicável do Supabase. Quem protege os dados é o login com as regras RLS, testadas contra um Postgres real em `tests/db.test.mjs`.
- A função `ingest` só aceita mensagens com assinatura HMAC válida, dentro de uma janela de 5 minutos e com até 64 KB.
- O push pelo Google leva só dados públicos ou ids; vagas e alertas nunca passam por ele.
- No Android, a senha guardada para a entrada com a digital fica num cofre do Keystore, e o backup do sistema fica desligado.
- O texto completo de vagas e alertas só aparece nas notificações com "Mostrar detalhes" ligado nos Ajustes.
- Trocar a senha desliga os outros aparelhos, e sair da conta tira os avisos e os dados dos widgets.
- Os bots não têm dependências de terceiros em produção: usam só `fetch` nativo e módulos do Node.js.

Se algum token, chave ou senha vazar, gere um novo no GitHub, no Google AI Studio ou no Supabase (conforme o caso) e atualize o secret correspondente.

## Licença

[MIT](LICENSE)
