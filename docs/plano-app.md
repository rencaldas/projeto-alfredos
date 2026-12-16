# Plano do app Alfredos: web, Android, notificações e widgets

Este plano detalha a parte de produto descrita em [plano-interface.md](plano-interface.md). Lá estão o contrato de dados, a ingestão e a segurança do banco. Aqui ficam o app web, o app Android, as notificações, os widgets e a ordem de construção. A meta de custo continua **R$ 0/mês**. O portão continua valendo: antes de criar projeto ou mudar configuração em Supabase, Firebase, Cloudflare ou outra conta pessoal, mostrar a ação exata e esperar confirmação.

## Resumo da decisão

Um único código de interface (React + TypeScript, nascido do protótipo) aparece em três lugares:

| Onde | Como | Para quê |
| --- | --- | --- |
| PC | PWA instalada no Chrome/Edge a partir do Cloudflare Pages; abre como programa, sem servidor local | Ler e organizar com tela grande. |
| Navegador em qualquer lugar | PWA em HTTPS no Cloudflare Pages | Acesso quando o app não estiver à mão. |
| Celular Android | App com Capacitor (a mesma interface dentro de um app nativo) | Notificações ricas, widgets, atalhos, biometria. |

**Por que app nativo e não só PWA.** Uma PWA no Android recebe push simples. Ela não cria widgets na tela inicial, não define canais de notificação por bot e não executa ações como "Marcar como lida" sem abrir o app. Esses recursos exigem código Android (Kotlin). O Capacitor mantém a interface em React e acrescenta só a parte nativa necessária. A PWA continua para o PC e como plano B.

**Fora do escopo:** iPhone. Push e instalação estável no iOS exigem a conta paga de desenvolvedor da Apple, o que quebra a meta de R$ 0.

## Experiência no celular

### Navegação e uso diário

- **Barra inferior com quatro abas:** Início, Mensagens, Salvos e Ajustes. Arquivadas fica como filtro dentro de Mensagens.
- **Início:** a mesma ordem do protótipo (saudação do Alfredo, bots, destaque, semana), em uma coluna. Os bots viram uma faixa horizontal rolável.
- **Detalhe:** no celular, abre em tela cheia (em vez de expandir no lugar), com o mesmo layout de matéria do protótipo. O gesto de voltar do Android retorna à lista na mesma posição.
- **Gestos:**
  - Arrastar a tela para o lado troca de seção, na ordem da barra de baixo (Painel, Mensagens, Salvos, Arquivo). Dedo para a esquerda traz a próxima.
  - Toda ação mostra "Desfazer" por alguns segundos.
  - Puxar para baixo atualiza.
- **Vibração leve** ao concluir ações (lida, salva, arquivada).
- **Atalhos do ícone:** pressionar e segurar o ícone do app mostra Não lidas, Jogos grátis e Vagas.
- **Bloqueio por biometria** (digital ou rosto) ao abrir o app, opcional nos Ajustes.

### Primeira abertura

São três passos curtos, e qualquer um pode ser pulado:

1. **Entrar:** uma única vez por aparelho.
2. **Ativar avisos:** uma tela explica quais bots avisam e como, antes de o Android pedir a permissão. O Android 13 ou mais novo exige essa permissão. Se o pedido vier sem contexto, a pessoa costuma negar.
3. **Adicionar widget:** mostra os widgets disponíveis e abre o seletor do sistema para fixar um.

### Ajustes

- Avisos por bot: ligado, silencioso ou desligado.
- Horário silencioso.
- O que aparece na tela bloqueada e nos widgets.
- Tema e biometria.
- Aparelhos conectados, com opção de desconectar.
- Sair.

As opções de aviso refletem os canais de notificação do Android, então mudar em um lugar muda no outro.

## Notificações

### Como cada bot avisa

| Bot | Canal no Android | Prioridade | Formato | Ações na notificação | Tela bloqueada |
| --- | --- | --- | --- | --- | --- |
| Sentinela | "Alertas de segurança" | Alta (aparece por cima da tela) | Título do alerta e repositório | Ver alerta · Lida | "Alerta de segurança" sem repositório |
| Secretário | "Vagas" | Normal | Cargo, empresa e aderência | Abrir vaga · Salvar | "Nova vaga do Secretário" |
| Gamer | "Jogos grátis" | Normal | Capa grande, nome e prazo (grátis da Epic, Steam e GOG) ou preço em R$, desconto e avaliação (promoções boas da Steam) | Resgatar ou Ver oferta · Lida | Conteúdo completo (público) |
| Jornalista | "Notícias" | Baixa, sem som | Uma notificação por execução: "5 notícias novas", com as manchetes em lista | Ler resumos | Conteúdo completo (público) |
| Todos | "Saúde dos bots" | Baixa | Falha de execução de um bot | Ver detalhes | Genérico |

Comportamento comum a todos os bots:

- **Tocar abre o lugar certo.** Tocar a notificação abre o detalhe daquela mensagem; tocar o resumo do Jornalista abre a lista filtrada.
- **Agrupamento:** as notificações de um mesmo bot ficam agrupadas.
- **Horário silencioso:** o padrão sugerido é 23h–7h. Nesse período nada toca, e o que chegar vira uma notificação silenciosa. O alerta alto do Sentinela pode furar o silêncio, configurável.
- **Ações sem abrir o app:** "Lida", "Salvar" e "Resgatar" funcionam direto da notificação.
- **Sincronização entre aparelhos:** ler ou arquivar uma mensagem no PC (ou no próprio app) remove a notificação dela do celular. O app chama a função `dismiss`, que confere a sessão e manda ao celular só os ids das mensagens publicadas nos últimos 3 dias.
- **Limpeza automática:** ao fim de cada execução bem-sucedida de um bot, a `ingest` chama `cleanup_messages`. A função arquiva e marca como lidas as notícias com mais de 30 dias, os jogos encerrados há mais de 1 dia e os relatórios do Sentinela com mais de 14 dias. Nada é apagado, e mensagens salvas ficam sempre.

### Privacidade do push

O aviso que passa pelos servidores do Google (Firebase Cloud Messaging) **não carrega conteúdo**. Ele leva apenas `message_id`, bot, tipo e prioridade, em uma mensagem só de dados.

1. Ao receber, o app busca o conteúdo na função `device` do Supabase e monta a notificação localmente. A função aceita só o token do aparelho junto com a chave que `register_device` entregou a ele. O banco guarda apenas o hash dessa chave, e ela vale só para mensagens do dono do aparelho.
2. Sem rede, mostra um texto genérico ("Nova mensagem do Alfredo Secretário").
3. "Lida" e "Salvar" na notificação usam a mesma função, com a mesma chave.

Assim, textos de vagas e detalhes de repositórios nunca passam pelo Google.

## Widgets (Android)

| Widget | Tamanhos | O que mostra | Toque |
| --- | --- | --- | --- |
| **Novidades de cada Alfredo** | 4×2, também na tela de bloqueio | Uma linha por bot: número de novas no sino, hora e título da última | Uma nova abre a mensagem; várias abrem a lista filtrada |
| **Resumo dos Alfredos** | 4×1 e 4×2 | Os quatro bots com ícone, cor e número de novas; a frase curta do Alfredo no tamanho maior | Cada bot abre a lista filtrada |
| **Jogo grátis** | 2×2 e 4×2 | Capa, nome e "termina em 2 dias"; botão Resgatar. Sem jogo ativo: "Nenhum jogo grátis agora" | Resgatar abre a loja; o resto abre o detalhe |
| **Caixa de entrada** | 4×2 até 4×4, rolável | Últimas não lidas com ícone do bot e título; botão ✓ para marcar como lida | Abre o detalhe |

Regras dos widgets:

- **Visual:** seguem o tema claro ou escuro do sistema, com as cores de cada bot.
- **Privacidade:** por padrão, vagas e alertas aparecem só como "Nova vaga do Secretário" ou "Alerta do Sentinela", e isso pode ser mudado nos Ajustes. Widgets ficam visíveis para qualquer pessoa que pegar o celular desbloqueado.
- **Atualização em três momentos:**
  - quando chega um push;
  - quando o app sincroniza;
  - por uma verificação de reserva a cada 60 minutos (o Android limita atualizações mais frequentes).
- **Tecnologia:** Jetpack Glance, a biblioteca de widgets do Android em Kotlin.

## Web no PC

- A mesma interface do protótipo, com login. Pode ser instalada como app de desktop pelo Chrome ou Edge.
- Não há servidor local no logon do Windows. Um atalho na pasta Inicializar foi acusado pelo antivírus como trojan (heurística de .lnk), e a PWA instalada cobre o uso no PC. Para testar uma versão local, `npm run preview` serve `dist/` em `127.0.0.1:4173`.
- **Avisos no PC (etapa extra):** push web na PWA instalada, com as mesmas preferências por bot. Fica para depois porque o celular é o canal principal de aviso.

## Arquitetura

```mermaid
flowchart LR
  B[Bots no GitHub Actions] -->|HTTPS + HMAC| I[Edge Function ingest]
  I --> D[(Postgres + RLS)]
  D -->|gatilho| O[notification_outbox]
  O -->|webhook + nova tentativa| N[Edge Function notify]
  N -->|só dados: id, bot, prioridade| F[Firebase Cloud Messaging]
  F --> S[Serviço nativo no Android]
  S -->|busca autenticada| D
  S --> T[Notificação local + widgets]
  D -->|Auth + RLS + Realtime| W[Web / PWA]
  D -->|Auth + RLS + Realtime| A[Interface do app]
```

### Backend (acréscimos ao plano principal)

- **Tabelas novas.** `devices`, `notification_preferences` e `notification_outbox` (já previstas) passam a ter também:
  - em `devices`: versão do app e últimas falhas de entrega;
  - em `notification_preferences`: estado por bot (ligado, silencioso ou desligado), horário silencioso, privacidade da tela bloqueada e privacidade dos widgets.
- **Funções no banco (RPC),** todas sob RLS:
  - `message_preview(id)`: o necessário para montar uma notificação;
  - `widget_snapshot()`: contagem por bot, jogo ativo e as últimas não lidas, já com as regras de privacidade aplicadas;
  - `set_message_state(id, ação)`: lida, salva ou arquivada, usada pelas ações da notificação e do widget.
- **Envio:**
  1. Um gatilho no `INSERT` de `messages` cria a linha na `notification_outbox`, na mesma transação.
  2. Um webhook do banco chama a função `notify` na hora.
  3. Uma tarefa agendada (`pg_cron`) refaz as tentativas que falharam, com espera progressiva.
  4. Tokens inválidos são desativados.
  5. O horário silencioso e as preferências são aplicados no servidor, antes de enviar.
- **Firebase Cloud Messaging:** a API HTTP v1 usa uma chave de conta de serviço. Ela fica só nos Secrets do Supabase, nunca no app nem no repositório.

### App Android

- O projeto Capacitor fica junto do app web (`apps/web/android`).
- Um plugin nativo próprio (`AlfredoNative`, em Kotlin) cuida do que roda com o app fechado:
  - registrar o token do Firebase;
  - receber o push de dados e montar a notificação;
  - criar os canais de notificação;
  - executar as ações da notificação;
  - guardar a sessão;
  - alimentar os widgets;
  - abrir a biometria.
- O plugin oficial de push do Capacitor entrega as mensagens à interface quando o app está aberto. Ele não monta notificações a partir de dados buscados no aparelho com o app fechado. Por isso essa parte fica no plugin próprio.
- **Sessão nativa:** depois do login na interface, o token de renovação da sessão do Supabase vai para um armazenamento criptografado pelo Android Keystore. Assim, notificações, ações e widgets funcionam com o app fechado. Sair do app apaga a sessão nativa, o cache e o token do aparelho no servidor.
- **Plugins oficiais do Capacitor:**
  - App (links diretos `alfredos://m/{id}` e o botão voltar);
  - Haptics;
  - Status Bar;
  - Splash Screen;
  - Preferences (somente ajustes não sensíveis).
- **Cache offline:** guarda as últimas 100 mensagens no aparelho, para abrir sem rede, e apaga tudo ao sair (ver "Decisões tomadas").
- **Distribuição:** APK pessoal, instalado manualmente. Atualizações exigem instalar o APK novo. A interface pode avisar quando houver versão nova.

### Web

- **Base:** Vite + React + TypeScript, com `supabase-js`.
- **Bibliotecas:**
  - TanStack Query para cache e sincronização;
  - React Router para rotas como `/m/:id`, que servem de link direto também no PC.
- **Estilo:** o CSS do protótipo vira a base, mantendo as variáveis de tema e as cores por bot.
- **Testes:** Vitest para lógica e Playwright para os fluxos principais (login, abrir detalhe, ações, filtros).

### Estrutura do repositório

```text
apps/web/              interface (web, PWA) + android/ (Capacitor e Kotlin)
supabase/migrations/   tabelas, RLS, RPCs, gatilhos
supabase/functions/    ingest, notify; _shared/ tem o contrato usado também pelos bots
scripts/               bots atuais + publisher.mjs
```

## Ordem de construção

O Telegram só sai quando o push do app estiver confiável. Antes disso, ele é o único aviso que você tem.

| Etapa | Entrega | Estimativa |
| --- | --- | --- |
| 0. Contas | Projetos Supabase (Free), Firebase (Spark, app Android registrado) e Cloudflare Pages. **Cada criação é confirmada antes.** | Algumas horas, com sua confirmação |
| 1. Banco e ingestão | Contrato, tabelas, RLS, RPCs e função `ingest`, com testes de acesso anônimo e de segunda conta | 1–2 dias |
| 2. App web | Protótipo vira app com login, dados reais, tempo real e rotas; PWA publicada no Cloudflare Pages | 3–5 dias |
| 3. Bots publicam no banco | Os quatro bots publicam no banco **e** no Telegram (modo duplo) | 2–4 dias |
| 4. App Android | Capacitor, navegação de celular, gestos, sessão nativa, biometria, links diretos | 3–4 dias |
| 5. Notificações | Aparelhos, preferências, fila de envio, função `notify`, canais, ações, horário silencioso | 3–4 dias |
| 6. Corte do Telegram | **Feito em 12/12/2026.** Envios, código, históricos e secrets do Telegram saíram; o app é o único canal | 1 dia |
| 7. Widgets e atalhos | Os três widgets e os atalhos do ícone | 3–5 dias |
| 8. Extras | Push no PC, sincronizar notificações lidas entre aparelhos, resumo diário opcional | Conforme uso |

Ao fim da etapa 2 já dá para ler tudo no PC e no navegador do celular. A etapa 5 substitui o Telegram, e a etapa 7 traz os widgets.

### Como ficou o corte do Telegram (etapa 6)

1. Os bots não têm mais código do Telegram. O app é o único canal: uma falha ao publicar derruba a execução no Actions, o item fica na fila para a próxima rodada e o celular recebe o aviso de "Saúde dos bots".
2. Saíram também os arquivos que só serviam ao Telegram: `games-history.json`, `games-messages.json` e `daily-log.json`.
3. Os secrets do Telegram podem ser apagados. Exceção: o Secretário usa o token do antigo bot como chave do HMAC do histórico de vagas. Antes de apagar `ALFREDO_SECRETARIO_BOT_TOKEN`, criar `ALFREDO_SECRETARIO_HASH_KEY` com o mesmo valor; senão o histórico recomeça e vagas antigas voltam.
4. O painel mostra "Parado" ao lado de um bot que passou do horário esperado sem rodar, o que cobre o caso de o Actions nem chegar a executar.

## Critérios de aceite do app

1. O push chega com o app fechado e o celular bloqueado, em até um minuto depois da publicação do bot. O mesmo vale depois de reiniciar o celular.
2. Tocar a notificação abre o detalhe certo. "Lida" e "Salvar" funcionam sem abrir o app e aparecem no PC na próxima sincronização.
3. O conteúdo das mensagens não está no payload enviado ao Firebase. Verificar pelos registros da função `notify`.
4. O horário silencioso e os canais desligados são respeitados. O alerta alto do Sentinela segue a escolha feita nos Ajustes.
5. Os widgets se atualizam em até um minuto depois de um push e respeitam a privacidade escolhida. Tocar cada área abre o lugar certo.
6. Sair do app apaga a sessão nativa, o cache e o token do aparelho. Depois disso, nenhum push com conteúdo é montado.
7. A navegação funciona só com o polegar: barra inferior, gestos com "Desfazer", voltar do sistema e puxar para atualizar.

## Riscos e cuidados

- **Economia de bateria:** fabricantes como Xiaomi e Samsung podem atrasar mensagens. Mitigações:
  - usar prioridade alta só para alertas;
  - mostrar no app como tirar a restrição de bateria;
  - medir o atraso real nos testes.
- **Supabase Free pausa projetos inativos.** A publicação diária dos bots mantém o projeto ativo. Mesmo assim, exportar os dados periodicamente.
- **Chave de serviço do Firebase:** é o segredo mais sensível desta etapa. Fica só nos Secrets do Supabase e tem plano de rotação.
- **APK fora da loja:** as atualizações são manuais e a instalação exige permitir "fontes desconhecidas" para o arquivo.
- **Widgets:** o Android limita a frequência de atualização. O push e a sincronização do app cobrem o dia a dia, e a verificação horária é só reserva.

## Decisões tomadas

As seis decisões que estavam pendentes seguiram a recomendação, sem objeção do dono (11/12/2026).

1. **Plataforma:** somente Android, pelo custo do iPhone.
2. **Tela bloqueada:** esconde o conteúdo de vagas e alertas; jogos e notícias aparecem completos.
3. **Notícias:** uma notificação silenciosa por execução, com as manchetes agrupadas.
4. **Login:** e-mail e senha, com biometria nas aberturas seguintes no celular. O link mágico obrigaria a abrir o e-mail no celular.
5. **Cache offline no celular:** guarda as últimas 100 mensagens e apaga tudo ao sair.
6. **Horário silencioso padrão:** 23h–7h; o alerta alto do Sentinela fura o silêncio.

## Referências

- [Android: permissão de notificações (Android 13+)](https://developer.android.com/develop/ui/views/notifications/notification-permission)
- [Android: canais de notificação](https://developer.android.com/develop/ui/views/notifications/channels)
- [Android: Jetpack Glance para widgets](https://developer.android.com/develop/ui/compose/glance)
- [Firebase: mensagens só de dados e prioridade no Android](https://firebase.google.com/docs/cloud-messaging/android/receive)
- [Firebase: API HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- [Capacitor: criar plugins nativos para Android](https://capacitorjs.com/docs/plugins/creating-plugins)
- [Supabase: webhooks do banco](https://supabase.com/docs/guides/database/webhooks)
- [Supabase: pg_cron](https://supabase.com/docs/guides/database/extensions/pg_cron)
