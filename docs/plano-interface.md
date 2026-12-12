# Plano da interface pessoal dos Alfredos

> Plano concluído. O app está no ar e o Telegram foi desligado em 12/12/2026. A seção "Situação atual" descreve o projeto antes da migração e fica como registro.

## Objetivo e decisão de arquitetura

Substituir o Telegram por uma caixa de entrada privada, agradável de usar no navegador e no Android. Os quatro bots continuam executando no GitHub Actions. No PC, a interface é a PWA hospedada em HTTPS (Cloudflare Pages) e instalada no Chrome/Edge; o celular acessa a mesma versão ou, depois, um APK. As mensagens ficam em um banco na nuvem para que cheguem ao telefone mesmo quando o PC está desligado.

**Decisão:** manter a coleta e os agendamentos atuais; trocar apenas a entrega. Construir um único frontend responsivo em React + TypeScript, publicado como PWA e servido também localmente. Usar Supabase Auth, Postgres, Row Level Security (RLS) e Edge Function para a caixa de entrada. Hospedar os arquivos estáticos da PWA em um host HTTPS, por exemplo Cloudflare Pages. O app Android (Capacitor com código nativo próprio), as notificações e os widgets estão detalhados em [plano-app.md](plano-app.md); widgets e ações nas notificações exigem o app nativo, então ele deixa de ser opcional.

**Restrição de custo:** usar apenas planos gratuitos, com meta de **R$ 0/mês** e sem cadastrar cartão nem habilitar cobrança por uso. Usar o subdomínio gratuito do host; domínio próprio é opcional e não faz parte do plano. A aplicação deve monitorar cotas e reduzir retenção/uso se necessário, nunca depender de upgrade automático. Serviços gratuitos não oferecem garantia de disponibilidade contínua.

**Portão de validação:** apresentar e testar o protótipo da interface antes de iniciar o código do produto. Aguardar o retorno do usuário sobre visual e fluxos. Antes de criar projeto, alterar configuração, conectar login ou gravar dados em Supabase ou em outra conta pessoal já autenticada, mostrar exatamente a ação e pedir confirmação do usuário. O protótipo estático (já removido do repositório) não usava conta nem dados reais.

```mermaid
flowchart LR
  B[4 bots no GitHub Actions] -->|HTTPS + assinatura| I[Edge Function ingest]
  I -->|valida e grava| D[(Postgres privado)]
  D -->|Auth + RLS| W[Interface web HTTPS / PWA]
  D -->|Auth + RLS| L[Interface localhost no PC]
  D -->|Auth + RLS| A[APK Android]
  I -->|evento sem conteúdo sensível| P[Push: web / Android]
  P --> W
  P --> A
```

`localhost` existe apenas dentro do PC. Um telefone não alcança esse endereço do computador pela internet. Publicar uma PWA em HTTPS resolve o acesso remoto sem abrir porta no roteador. Também permite instalar a interface na tela inicial do Android. O APK fica como evolução da mesma base visual, não como condição para ler as mensagens.

## Situação atual que orientou a migração (antes do app)

- `scripts/telegram.mjs` centraliza envio de texto/foto e edição/exclusão de legenda. Todos os quatro scripts importam esse módulo.
- Os workflows `.github/workflows/alfredo-*.yml` exigem tokens e chat IDs do Telegram, rodam em cron e versionam os arquivos de histórico.
- Os históricos em `.github/state/` servem para deduplicação; não são uma caixa de entrada. `daily-log.json` contém somente parte do conteúdo de Jornalista e Gamer, tem retenção de 30 dias e está no repositório público. Secretário e Sentinela contêm dados privados que não devem ser gravados ali em texto claro.
- `alfredo-gamer.mjs` usa IDs de mensagens do Telegram para marcar jogos encerrados. Essa ação precisará virar uma atualização de estado no banco.
- O hash do histórico do Secretário usa o token do bot como chave; removê-lo sem migração faz vagas já vistas reaparecerem. O Sentinela usa o token do GitHub como chave de seu histórico.

## Experiência da interface

**Início:** abrir no tema escuro, seguindo a identidade da logo RC enviada pelo usuário: fundo quase preto azulado, cartões em azul vivo e acentos em azul elétrico; cada bot tem ícone e cor próprios (Gamer rosa, Jornalista azul, Sentinela vermelho, Secretário verde). O arquivo original da logo deve substituir o traçado vetorial aproximado do protótipo antes da entrega do produto. Sem barra lateral: no desktop, uma barra superior com Painel, Mensagens, contador de não lidas, Salvos, Arquivadas e tema; abaixo dela, botões dos quatro bots, que também filtram a caixa de entrada; no celular, navegação inferior curta. O painel abre com o Alfredo cumprimentando e resumindo as não lidas, e mostra (1) uma mensagem visual em destaque com a imagem real quando disponível, acompanhada de notícia com foto, alerta e vaga; (2) uma faixa semanal com contagens e contexto por bot, como ofertas encerradas, melhor aderência das vagas, pautas com mídia e repositórios auditados; (3) atividade recente com miniaturas; (4) última execução bem-sucedida ou falha de cada bot. A página inteira rola naturalmente, sem rolagem interna no painel. Só o destaque de jogo disponível leva direto à loja; notícias abrem o detalhe no próprio app, com o link da fonte no rodapé; os demais itens abrem a mensagem. A caixa de entrada é uma vitrine de cartões largos na cor do bot, separada em prateleiras de novas e já lidas; clicar num cartão o expande no lugar com todas as informações e ações. Filtros por bot, categoria, prioridade, data e estado; busca por título, resumo e fonte. Ícone e texto identificam cada bot; vermelho, verde e âmbar representam estados sem competir com o azul da marca.

**Cartões tipados:**

| Bot | Cartão e ação principal |
| --- | --- |
| Jornalista | Foto da fonte quando disponível, título, fonte, categoria, resumo, “por que importa”, nota, anexos, atribuição e link da notícia. Quando faltar foto, mostrar uma composição editorial própria do Jornalista. |
| Gamer | Capa real recebida da GamerPower, nome, plataforma, prazo, status **disponível/encerrado** e botão de resgate. O cartão secundário também usa a capa; uma imagem indisponível recebe fallback com identidade Gamer. |
| Sentinela | Escudo visual próprio em cartões, atividade e estado do bot; resumo da auditoria e alertas por repositório, dependência e severidade, com links para a correção. |
| Secretário | Arte conceitual própria em PNG nos destaques e miniaturas, sem representar empresa real; vaga, empresa, modalidade, nota, motivo, link e textos de candidatura em blocos com botão **Copiar**. O destaque mostra o título e resumo da oportunidade antes da nota de aderência. |

**Comportamentos:** marcar como lida/não lida, salvar, arquivar, restaurar, abrir link original e copiar textos. A caixa de entrada deve mostrar miniaturas quando houver mídia, permitir ordenar por data e oferecer modo de seleção com seleção individual ou de todos os resultados filtrados; ações em lote de leitura, salvamento e arquivamento devem limpar a seleção após executar. Manter uma área de arquivadas com restauração, e botões com rótulos claros no detalhe. Atualização ao abrir/retomar o app e por evento em tempo real quando estiver conectado. Exibir horários em `America/Sao_Paulo`, guardando instantes em UTC. Na ausência de rede, mostrar a estrutura da interface e um aviso claro; cache local de mensagens privadas só deve entrar depois de uma decisão explícita sobre proteção e retenção no dispositivo. Não guardar perfil completo do candidato ou credenciais no cache da interface.

**Notificações:** começar com indicador de novas mensagens dentro da interface. Depois, pedir permissão para push apenas quando o usuário ativar o recurso. Push deve levar `message_id`, categoria e um título genérico; o conteúdo privado vem do banco após autenticação. Alertas de segurança podem ter prioridade alta; notícias podem ser agrupadas para evitar excesso. O usuário controla categorias e horário silencioso.

## Dados e contrato de publicação

Criar migrações SQL versionadas e um contrato JSON validado na entrada. Modelo mínimo:

| Tabela | Campos essenciais | Observação |
| --- | --- | --- |
| `messages` | `id`, `owner_id`, `bot`, `kind`, `source_key`, `title`, `summary`, `payload` JSONB, `severity`, `occurred_at`, `published_at`, `status` | Única em `(owner_id, bot, source_key)`; índices por dono/data e dono/bot/data. |
| `message_state` | `user_id`, `message_id`, `read_at`, `saved_at`, `archived_at` | Estado de leitura por usuário, separado do conteúdo. |
| `devices` | `user_id`, `platform`, `push_token`, `enabled_at`, `last_seen_at` | Somente na etapa de push; token acessível apenas ao servidor. |
| `notification_preferences` | `user_id`, categorias, horário silencioso | Somente na etapa de push. |
| `notification_outbox` | `message_id`, `attempts`, `next_attempt_at`, `delivered_at` | Somente na etapa de push; permite retentar falhas sem perder avisos. |
| `bot_runs` | `bot`, `run_id`, `started_at`, `finished_at`, `status`, contagens | Alimenta a saúde real do painel, inclusive quando o bot não publica mensagem. Sem conteúdo privado nos logs. |

`payload` terá `schema_version: 1` e formato específico para `news`, `game`, `security_report`, `security_alert`, `job` e `daily_summary`. O backend rejeita bot/tipo desconhecido, campos excessivos e URLs inválidas. O frontend renderiza campos como texto; links externos são explicitamente validados. Não renderizar HTML recebido dos bots. A mensagem do Secretário deve ter seus textos separados em campos, sem depender dos blocos `<pre>` do Telegram.

**Mídia:** `news.payload.media[]` terá URL HTTPS, tipo, legenda, texto alternativo e atribuição; `news.payload.attachments[]` terá título, URL e tipo do arquivo. O Jornalista deverá coletar mídia do RSS/Atom (`media:content`, `media:thumbnail`, `enclosure` e links equivalentes); quando faltar, consultar metadados públicos da página como `og:image`, com timeout, limites de tamanho e proteção contra URLs internas. Anexos entram apenas quando a fonte os publica explicitamente. Armazenar referências externas, sem baixar arquivos para o banco, preserva a cota gratuita. Quando a fonte não fornecer imagem ou anexo, o cartão continua legível e não inventa um. O Gamer já recebe `thumbnail` da GamerPower e poderá usá-lo diretamente no cartão.

Exemplo de publicação de uma notícia (campos ilustrativos):

```json
{
  "schema_version": 1,
  "bot": "jornalista",
  "kind": "news",
  "source_key": "news:hash-do-link-normalizado",
  "title": "Título da notícia",
  "summary": "Resumo em português",
  "occurred_at": "2026-12-10T12:00:00Z",
  "payload": {
    "source": "Fonte",
    "category": "IA",
    "why_it_matters": "Impacto prático",
    "url": "https://exemplo.com/noticia",
    "score": 8
  }
}
```

A função `ingest` recebe uma operação por chamada, sempre por `POST`: `{op: "publish", message}` responde `{id, created: true|false}`; `{op: "expire", bot, source_key}` marca um jogo encerrado; `{op: "run", run}` registra início e fim de cada execução em `bot_runs`. O GitHub Actions assina `<timestamp>.<corpo>` com HMAC-SHA256 usando um segredo exclusivo de ingestão (cabeçalhos `x-alfredos-timestamp` e `x-alfredos-signature`), com tolerância de 5 minutos. A função roda com `verify_jwt = false`, verifica assinatura, prazo, tamanho (64 KB) e contrato antes de gravar, e grava só por funções do banco executáveis pelo `service_role`. A `source_key` estável faz a inserção idempotente: uma repetição retorna o mesmo `id`. Usar hash do link normalizado para notícia, ID da promoção para jogo, hash do ID da vaga para Secretário, hash do alerta para Sentinela e ID da execução para relatórios periódicos. O contrato fica em `supabase/functions/_shared/contract.mjs`, sem dependências, e os bots o importam pelo `scripts/publisher.mjs`, que valida antes de enviar. Nunca colocar chave administrativa do banco no frontend ou APK. O segredo de ingestão fica apenas nos GitHub Actions Secrets e nos Secrets da função.

O banco é a fonte da verdade. Se o push falhar, a mensagem permanece disponível. Se a publicação falhar, o bot não marca o item como enviado e tenta de novo na execução seguinte. Cada chamada tem timeout e repetição limitada com espera progressiva. Registrar nos logs apenas identificador de correlação, bot, quantidade e erro sanitizado; nunca texto de vagas, dados de repositórios privados ou segredos.

## Segurança e privacidade

- Criar uma conta pessoal no Supabase Auth e desabilitar cadastro público. RLS deve limitar leitura e alterações de estado a `owner_id = auth.uid()`; usuário comum não pode inserir ou editar conteúdo de mensagens. Testar explicitamente acesso anônimo e de uma segunda conta.
- A Edge Function usa credencial interna para gravar após autenticar a assinatura dos bots. Limitar tamanho do corpo, taxa de chamadas e tipos aceitos. Rotacionar o segredo sem publicar o valor no repositório.
- `messages` e backups conterão textos de candidaturas e possíveis detalhes de repositórios. Definir retenção, exportação e exclusão; considerar começar com retenção de 90 dias para conteúdo e manter apenas histórico de deduplicação pelo período necessário. A decisão final de retenção é de produto, não da UI.
- O repositório atual é público. Não usar `.github/state/daily-log.json` como feed privado nem fazer commit de novas mensagens, tokens de dispositivo ou perfil. Remover desse log qualquer novo dado sensível e revisar o que já foi publicado antes de importar dados antigos.
- Proteger sessões em dispositivos compartilhados com logout e expiração; a versão local em `127.0.0.1` também exige login. CORS restrito aos domínios da interface e localhost configurado. Usar HTTPS para o app público.

## Passos de implementação

### 1. Base e contrato — 1 a 2 dias

Criar `apps/web`, `supabase/migrations` e `supabase/functions` (com o contrato em `_shared`). Definir os tipos de cada bot, `source_key`, banco, RLS e função de ingestão. Criar usuário de teste, dados fictícios e teste de publicação repetida. Entrega: mensagem aparece por consulta autenticada, não aparece para outro usuário.

### 2. Interface web e local — 3 a 5 dias

Implementar layout responsivo, painel semanal, login, lista paginada, filtros, detalhes com mídia, estados lida/salva/arquivada, cópia e estados vazios/erro. Publicar a PWA em HTTPS. Gerar build estático e um servidor local Node que escute **somente** em `127.0.0.1:4173`, para testes (`npm run preview`). Não registrar inicialização automática no Windows: um atalho de logon foi acusado pelo antivírus como trojan, e a PWA instalada a partir do Cloudflare Pages cobre o uso no PC. A interface consulta o banco na nuvem e exige internet para dados novos.

### 3. Migrar bots sem perda — 2 a 4 dias

Criar `scripts/publisher.mjs` e adaptar, um bot por vez. Primeiro Jornalista, incluindo extração limitada de mídia e anexos; depois Gamer, Sentinela e Secretário. Publicar estruturas de dados antes de formatar texto para Telegram. Registrar também início/fim/resultado de cada execução em `bot_runs`. Durante a transição, usar modo duplo temporário e conferir contagens, sem manter envios duplos depois do aceite. Preservar a regra “marcar histórico só após publicação confirmada”. Migrar o Gamer para atualizar status pelo ID do jogo. Separar a chave HMAC do histórico do Secretário do token Telegram, iniciando com o mesmo valor secreto para preservar os hashes existentes; depois da migração, o token pode ser revogado sem mudar a chave de histórico. Atualizar validações, secrets e documentação dos quatro workflows; remover dependência do Telegram só após testes fim a fim **e** depois que o push do app Android estiver validado, já que até lá o Telegram é o único aviso.

### 4. Tempo real, app Android, notificações e widgets

Assinar eventos de mensagens com Realtime e sempre recarregar dados ao reconectar ou focar a janela, pois eventos não substituem consulta. O restante — app Capacitor, push só de dados pelo Firebase com a notificação montada no aparelho, canais por bot, ações sem abrir o app, horário silencioso, widgets e atalhos — segue a ordem e os critérios de [plano-app.md](plano-app.md). Push web no PC passa a ser etapa extra.

As estimativas são de trabalho de uma pessoa familiarizada com o repositório e não incluem espera por contas, configuração de provedores ou revisão visual. A primeira versão utilizável, com leitura no PC e no navegador do celular, termina ao concluir as etapas 1 a 3; o corte do Telegram espera o push do app.

## Critérios de aceite

1. Cada bot publica ao menos um exemplo real; repetir a execução não duplica a mensagem.
2. Vaga mostra todos os textos copiáveis; alerta do Sentinela mostra severidade e repositório; jogo encerrado muda de estado no cartão.
3. Jogo mostra a imagem da GamerPower; notícia com mídia/anexo publicado pela fonte exibe essa mídia com atribuição, e notícia sem mídia mantém layout correto.
4. Painel mostra prioridades, resumo semanal e última execução real de cada bot; tocar um destaque abre a mensagem correspondente.
5. A PWA abre no Android pela rede móvel quando o PC está desligado; `localhost` abre após login no Windows.
6. Ao ler ou salvar no celular, o estado aparece no PC após sincronização.
7. Uma sessão anônima e uma segunda conta não conseguem ler mensagens privadas; secrets não aparecem no bundle, no APK nem nos logs.
8. Falhas de rede e push não perdem mensagens; um envio repetido não causa duplicação.
9. Depois do corte, nenhum workflow exige token/chat ID do Telegram e nenhum bot envia a ele.
10. Selecionar todas alcança somente os resultados visíveis após busca e filtros; ações em lote atualizam as mensagens selecionadas, e itens arquivados podem ser restaurados.

## Operação e decisões pendentes

Monitorar falhas dos workflows e da função de ingestão, contagem de mensagens por bot e última publicação bem-sucedida. Configurar alerta de execução falha por um canal independente da própria caixa de entrada. Fazer backup/exportação periódica do Postgres e testar restauração. Acompanhar limites e custos dos serviços escolhidos antes de ativar push ou ampliar retenção. Uma importação inicial pode trazer notícias e jogos não sensíveis de `daily-log.json`; mensagens antigas do Secretário e Sentinela não podem ser reconstruídas dos históricos atuais.

Decisões de produto que podem ser ajustadas sem trocar a arquitetura: retenção das mensagens, quais categorias geram push, se o Sentinela deve mostrar um relatório único ou um cartão por alerta.

### Ferramentas e limites gratuitos verificados em dezembro de 2026

| Ferramenta | Função | Condição para R$ 0 |
| --- | --- | --- |
| GitHub Actions | Executar os bots agendados | Repositório público com runner padrão: uso gratuito. |
| React, TypeScript, Node.js e Capacitor | Interface, servidor local e APK | Ferramentas sem cobrança por execução; desenvolvimento e geração local do APK. |
| Cloudflare Pages | Hospedar a PWA em HTTPS | Site estático no plano Free; 500 builds/mês. Usar o subdomínio fornecido e não adicionar Pages Functions. |
| Supabase Free | Login, banco, API e funções de ingestão | Até 500 MB de banco, 5 GB de saída/mês, 500 mil invocações de Edge Functions/mês e 2 milhões de eventos Realtime/mês. Pode pausar após cerca de uma semana de pouca atividade; exportar dados periodicamente. |
| Firebase Cloud Messaging | Push web/Android | FCM é gratuito; manter o projeto no plano Spark, sem habilitar produtos pagos. |
| Gemini API, já usada pelos bots | Curadoria e textos | Usar somente a cota gratuita do modelo configurado; quando a cota acabar, aceitar a pausa/falha do bot em vez de ativar faturamento. |

Os volumes esperados de uma pessoa e quatro bots são pequenos, mas isso precisa ser confirmado no painel de uso após a implantação. A publicação gratuita da PWA não exige APK nem conta de desenvolvedor em loja. O APK pessoal pode ser instalado manualmente; publicar em uma loja não está incluído no orçamento de R$ 0.

## Referências técnicas

- [Supabase: autenticação de Edge Functions](https://supabase.com/docs/guides/functions/auth)
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase: mudanças em tempo real](https://supabase.com/docs/guides/realtime/postgres-changes)
- [MDN: instalação de PWAs](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
- [Firebase: mensagens push na web](https://firebase.google.com/docs/cloud-messaging/web/get-started)
- [Capacitor: push no Android](https://capacitorjs.com/docs/v8/apis/push-notifications)
- [Supabase: plano Free e limites](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Supabase: pausa por inatividade](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Cloudflare Pages: preços de arquivos estáticos](https://developers.cloudflare.com/pages/functions/pricing/)
- [Cloudflare Pages: limites de builds](https://developers.cloudflare.com/pages/platform/limits/)
- [GitHub Actions: uso gratuito em repositórios públicos](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- [Firebase: preço do Cloud Messaging](https://firebase.google.com/pricing)
- [Gemini API: cota gratuita por modelo](https://ai.google.dev/gemini-api/docs/pricing)
