# Supabase dos Alfredos

Backend da caixa de entrada: banco com RLS, a função `ingest`, que recebe as mensagens assinadas dos bots e dispara o push, e as funções `device`, `dismiss` e `members`, usadas pelo app. O plano completo está em [docs/plano-interface.md](../docs/plano-interface.md) e [docs/plano-app.md](../docs/plano-app.md).

| Caminho | Conteúdo |
| --- | --- |
| `migrations/20261211015446_inbox_base.sql` | Tabelas `messages`, `message_state` e `bot_runs`; RLS; visão `inbox`; `set_message_state` (app) e `ingest_message`, `expire_message`, `record_bot_run` (só `service_role`). |
| `migrations/20261211221721_inbox_realtime.sql` | As três tabelas na publicação `supabase_realtime`, para o app atualizar na hora. |
| `migrations/20261212170000_push_devices.sql` | Tabela `devices` (sem acesso direto) e `register_device` / `unregister_device`, com no máximo 10 aparelhos por conta. |
| `migrations/20261212190000_device_actions.sql` | Chave por aparelho (o banco guarda só o hash) e `set_message_state_for`, só para `service_role`. |
| `migrations/20261212210000_cleanup_messages.sql` | `cleanup_messages`: arquiva notícias com mais de 30 dias, jogos encerrados há mais de 1 dia e relatórios do Sentinela com mais de 14 dias. Nada é apagado e o que foi salvo fica. |
| `migrations/20261213120000_estado_e_candidaturas.sql` | Tabela `bot_state` com o estado dos bots (o que já foi publicado ou avaliado), sem acesso pelo app; tabela `job_applications` com a situação de cada candidatura (RLS por dono, só em mensagens do tipo vaga) e `set_job_application`; a visão `inbox` ganha `application_status`, `applied_at` e `application_status_at`; `job_applications` entra no tempo real. |
| `migrations/20261214130000_bot_access.sql` | Compartilhamento por Alfredo, com RLS para mensagens e execuções, estado e candidaturas próprios por usuário, além de `my_bot_access()` para a interface. |
| `migrations/20261215120000_opinioes.sql` | Opinião (👍/👎 e motivo, nas vagas) em `message_state`; `set_message_vote` para o app, só em notícias, vagas e jogos; `bot_feedback`, só para `service_role`, com as opiniões do dono; a visão `inbox` ganha `vote` e `vote_reason`. |
| `migrations/20261215180000_bot_accounts.sql` | Contas com um Gamer próprio (`bot_accounts`: usuário, SteamID64 e se está ativa), sem acesso pelo app; `my_bot_access()` deixa de tratar essas contas como dono. |
| `migrations/20261216120000_pessoas.sql` | `set_member_access`, só para `service_role`, grava de uma vez os acessos de uma pessoa; com o Gamer próprio desligado, as mensagens antigas dele somem para ela sem serem apagadas. |
| `migrations/20261216200000_limpar_sino.sql` | `bell_cleared_at` em `message_state` e `clear_bell`, para o Limpar do sino valer em todos os aparelhos da conta; a visão `inbox` ganha `bell_cleared_at`. |
| `migrations/20261216210000_bots_por_pessoa.sql` | `bot_accounts` passa a aceitar Jornalista e Secretário próprios, com `settings` (interesses, perfil e buscas da pessoa, sem acesso pelo app); `set_member_bots`, só para `service_role`, substitui `set_member_access`. |
| `migrations/20261216220000_ver_como_pessoa.sql` | `member_view`, só para `service_role`: devolve os Alfredos, as mensagens e as execuções como a pessoa vê, sem gravar nada. |
| `migrations/20261217120000_biblioteca_e_lista_comum.sql` | Tabela `game_lists` com a biblioteca e a lista de desejos da Steam de cada conta e os jogos resgatados no app (RLS por dono: a pessoa lê os dela e só cria e apaga os resgatados). `replace_steam_games` e `bot_library`, só para `service_role`; `claim_game`, `my_library` e `games_in_common` para o app. `games_in_common` devolve só o nome de quem também quer ou já tem cada jogo da sua lista. |
| `migrations/20261218120000_seguranca.sql` | Correções da auditoria de dezembro de 2026: só a `service_role` grava em `bot_access`; `revoke_other_devices`, que o app chama ao trocar a senha; `sign_out_member`, só para `service_role`, usada ao trocar o e-mail de alguém; e o limite de posts do LinkedIn com trava. |
| `migrations/20261219120000_capas_dos_jogos.sql` | Colunas `cover` e `poster` em `game_lists`: o final do endereço da arte da Steam com código (jogos de 2024 em diante). `replace_steam_games` grava sem apagar a capa que já estava; `my_library` e `games_in_common` devolvem as capas. |
| `migrations/20261226190000_vitrines_coop.sql` | Tabela `game_catalog` com as vitrines de jogos cooperativos, iguais para todas as contas: quem tem login lê, só a `service_role` grava. |
| `migrations/20261226210000_vitrine_dlcs.sql` | Permite o catálogo `dlc` em `game_catalog`: a vitrine de DLCs em promoção. |
| `migrations/20261226220000_ver_biblioteca_da_pessoa.sql` | `member_view` devolve também a biblioteca (com as horas jogadas) e os jogos em comum da pessoa. |
| `functions/_shared/` | Contrato das mensagens, assinatura HMAC, núcleo da ingestão, push pelo FCM v1 e núcleos de `device` e `dismiss`. Não dependem de Deno e são testados no Node. |
| `functions/ingest/` | Recebe `publish`, `expire`, `run`, `state_get`, `state_put`, `feedback_get`, `accounts_get`, `games_put`, `games_get` e `catalog_put` dos bots, com `account` opcional para gravar na conta de quem está em `bot_accounts` (o estado pode ter até 768 KB; as mensagens, até 64 KB), grava pelo `supabase-js`, manda o push das mensagens novas, avisa falhas no canal "Saúde dos bots" e chama a limpeza ao fim de cada execução bem-sucedida. |
| `functions/device/` | Chamada pelo Android direto da notificação, com o token e a chave do aparelho: `preview` devolve o texto completo e `state` marca como lida ou salva. |
| `functions/dismiss/` | Chamada pelo app depois de ler ou arquivar: confere a sessão e manda ao celular só os ids, para a notificação sumir. |
| `functions/members/` | Tela Pessoas do app: lista, convida, edita e remove usuários, escolhe os Alfredos de cada um e mostra o app como a pessoa vê. Só responde à sessão de `ALFREDOS_OWNER_ID`. |

Todas usam `verify_jwt = false` (ver `config.toml`): a `ingest` confere a assinatura HMAC, a `device` confere a chave do aparelho, e a `dismiss` e a `members` conferem a sessão com `auth.getUser`. A chave do aparelho deixa de valer depois de 30 dias sem abrir o app, e volta quando ele é aberto.

### Push

O push usa a API HTTP v1 do Firebase Cloud Messaging com a conta de serviço no secret `FCM_SERVICE_ACCOUNT`. Sem ele, as mensagens continuam sendo gravadas e só não avisam. O aviso leva só dados: Jornalista e Gamer mandam título, resumo e imagem, que são públicos; Secretário e Sentinela mandam texto genérico, e o celular busca o resto na função `device`. Tokens que o Google diz não existirem mais são apagados.

## Testes locais

```bash
npm test
```

`tests/db.test.mjs` aplica as migrações num Postgres real (PGlite, sem Docker) e confere: anônimo não lê nada, cada dono só vê o que é dele, usuário logado não cria nem edita conteúdo, idempotência por `source_key`, estado por usuário e compartilhamento seletivo sem acesso ao Sentinela. `tests/ingest.test.mjs` cobre assinatura, prazo, tamanho, contrato e o cliente `scripts/publisher.mjs`. `tests/push.test.mjs`, `tests/device.test.mjs` e `tests/dismiss.test.mjs` cobrem o push, as ações da notificação e a sincronia entre aparelhos.

## Estado dos bots

Os bots guardam em `bot_state`, pela função `ingest`, o que já publicaram ou avaliaram. Cada bot tem seus documentos JSON:

| Bot | Nome | Conteúdo |
| --- | --- | --- |
| jornalista | `noticias-avaliadas` | Links normalizados das notícias já publicadas ou avaliadas |
| jornalista | `noticias-publicadas` | Títulos publicados nos últimos 7 dias, para o Gemini reconhecer a mesma notícia vinda de outra fonte |
| gamer | `jogos-gratis` | Jogos grátis publicados e quando foram encerrados |
| gamer | `promocoes` | Promoções da Steam publicadas, com o preço visto |
| sentinela | `alertas-enviados` | Só HMAC-SHA256 dos alertas já publicados |
| secretario | `vagas-vistas` | Só HMAC-SHA256 dos ids das vagas já avaliadas ou publicadas |
| secretario | `vagas-publicadas` | Vagas entregues nos últimos 60 dias, para conferir se ainda estão abertas |
| secretario | `uso-gemini` | Quantos textos de candidatura foram gerados hoje |

Na primeira execução depois da mudança, quando o documento ainda não existe, o bot lê o arquivo antigo de `.github/state/` e passa a gravar só no Supabase. Esses arquivos não são mais atualizados e podem ser apagados depois que cada bot rodar uma vez.

## Para ligar no projeto remoto (cada passo com confirmação)

1. Aplicar a migração no projeto `alfredos`.
2. Criar o usuário principal no Auth e desativar novos cadastros públicos. Usuários adicionais devem ser convidados individualmente no Auth.
3. Gerar o segredo de ingestão (ao menos 32 caracteres) e gravar os secrets da função: `ALFREDOS_INGEST_SECRET` e `ALFREDOS_OWNER_ID` (id do usuário). `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` já existem nas funções. Os dois valores ficam em `.env.local` (ignorado pelo git) e sobem sem aparecer na tela com `npx supabase secrets set --env-file .env.local --remote=<ref>`, depois de `npx supabase login`.
4. Publicar as funções `ingest`, `device` e `dismiss` com `verify_jwt = false` (ver `config.toml`) e gravar o secret `FCM_SERVICE_ACCOUNT` para o push.
5. No GitHub, criar os secrets `ALFREDOS_INGEST_URL` e `ALFREDOS_INGEST_SECRET` para os workflows.

O segredo de ingestão nunca vai para o repositório nem para o app.

### Ordem para publicar o Perfil

1. Aplicar `20261214120000_perfil.sql` (tabelas `profiles`, `linkedin_posts` e `profile_snapshots`).
2. Publicar de novo a função `ingest`, que passa a aceitar `profile_put`.
3. Só então fazer o merge do app e do workflow `alfredos-perfil.yml`. Ao contrário, o app mostra erro na aba Perfil e o robô do Perfil falha com 422.

### Ordem para publicar a mudança do estado e das candidaturas

1. Aplicar `20261213120000_estado_e_candidaturas.sql`.
2. Publicar de novo a função `ingest`, que passa a aceitar `state_get`, `state_put` e o campo `application_deadline` das vagas.
3. Só então fazer o merge dos bots e dos workflows. Ao contrário, os bots falham ao ler o estado (422) e o app falha ao ler a visão `inbox` sem as colunas novas.

### Ordem para publicar as correções de segurança

1. Conferir, no SQL Editor, se o dono das funções pode encerrar sessões. As duas colunas precisam dar `true`; se não derem, trocar o e-mail de alguém em Pessoas vai falhar.

   ```sql
   select has_table_privilege('postgres', 'auth.sessions', 'DELETE') as sessoes,
          has_table_privilege('postgres', 'auth.one_time_tokens', 'DELETE') as links;
   ```

2. Aplicar `20261218120000_seguranca.sql`.
3. Publicar de novo `ingest`, `device`, `dismiss` e `members`.
4. Publicar o site e instalar o APK novo.
5. Em Authentication → Providers → Email, ligar **Secure password change**. Com ela, o Supabase só aceita senha nova de quem entrou há menos de 24 horas. O app já entra de novo antes da troca, então nada muda na tela.

### Gerenciar pessoas pelo app

O dono vê o botão **Pessoas** à esquerda da engrenagem, no site e no Android. Lá ele convida, edita, remove e escolhe os Alfredos de cada pessoa. O Gamer, o Jornalista e o Secretário podem ser próprios da pessoa ou os mesmos do dono; o Sentinela é sempre o do dono. O Tutor só liga e desliga: os jogos rodam no app, e o nível e a sequência ficam no aparelho de quem joga.

- **Jornalista próprio:** o que a pessoa quer acompanhar e até 10 assuntos, buscados nas notícias do Bing.
- **Secretário próprio:** perfil profissional, até 15 buscas de vaga, cidade (sem ela, só vagas remotas) e palavras para ignorar no título. A busca é na Gupy e no trampos.co.

Essas configurações ficam em `bot_accounts.settings`. Os bots as leem pela `ingest` e mandam o perfil e os interesses ao Gemini. Nada disso aparece no log do GitHub Actions, que é público.

Trocar o e-mail de alguém encerra os aparelhos, as sessões, os links e a senha dessa pessoa. Depois, crie um link novo para ela, ou peça que use "Esqueci a senha" com o e-mail novo.

O convite não manda e-mail: o app mostra um link para copiar, que vale uma vez e vence no prazo de Authentication → Providers → Email → Email OTP Expiration.

Para publicar, nesta ordem:

1. Aplicar `20261216120000_pessoas.sql` e `20261216210000_bots_por_pessoa.sql`.
2. Publicar as funções `ingest` e `members` com `verify_jwt = false`. Elas usam os secrets que já existem.
3. Publicar o site logo em seguida: a tela Pessoas antiga não conversa com a função nova. Ele também precisa sair antes do primeiro convite, porque é ele que abre o link.
4. Fazer o merge dos bots. Se eles subirem antes, rodam só para o dono.
5. Gerar o APK novo. Até lá, gerencie as pessoas pelo site.

Para o Tutor por pessoa, nesta ordem: aplicar `20261227010000_tutor_por_pessoa.sql`, publicar a função `members` com `verify_jwt = false` e só então o site.

#### Ver como a pessoa

Em **Pessoas**, o botão **Ver como a pessoa** abre o app com as vitrines, os cards, o sino, o Mais tarde, as candidaturas e a biblioteca (com as horas jogadas) da conta dela. Uma faixa no topo mostra de quem é a conta; **Sair** volta para a tela Pessoas.

- A sessão continua sendo a do dono. Nenhum login é feito na conta da pessoa, e a última entrada dela não muda.
- É só visualização: abrir, salvar, opinar, marcar candidatura e limpar o sino não gravam nada em nenhuma das duas contas.
- Tema, avisos, widgets e o que já foi visto no sino ficam no aparelho da pessoa e não aparecem. Por isso, o número do sino conta todas as não lidas.

`member_view` repete as regras de leitura de `messages` e `bot_runs`. Ao mudar o RLS delas, mude a função também: `tests/db.test.mjs` compara os dois resultados.

Para publicar, nesta ordem: aplicar `20261216220000_ver_como_pessoa.sql`, publicar a função `members` com `verify_jwt = false` e só então o site. Para a biblioteca nesse modo, aplicar `20261226220000_ver_biblioteca_da_pessoa.sql` antes de publicar o site; a `members` não muda.

As seções abaixo, com SQL, continuam valendo para fazer o mesmo à mão.

### Ordem para publicar a biblioteca e a lista em comum

Os passos 1 e 2 vêm **antes do merge**: os bots rodam o código da `main`, e a `ingest` antiga recusa os campos novos (`appid` e `shared` na lista de desejos, `repos` no relatório do Sentinela).

1. Aplicar `20261217120000_biblioteca_e_lista_comum.sql`.
2. Publicar a função `ingest` (operações `games_put` e `games_get` e os campos novos do contrato).
3. Fazer o merge, publicar o site e gerar o APK.
4. Opcional: criar o secret `STEAM_API_KEY` no GitHub para o Gamer trazer a biblioteca da Steam.

Sem a migração, o Gamer segue avisando tudo: ler a biblioteca falha só com um aviso no log, e gravar a lista de desejos derruba só a parte da lista de desejos daquela execução.

### Ordem para publicar as capas dos jogos

Igual à da biblioteca: os passos 1 e 2 vêm **antes do merge**, porque a `ingest` antiga recusa os campos `cover` e `poster` e a lista não seria gravada.

1. Aplicar `20261219120000_capas_dos_jogos.sql`.
2. Publicar a função `ingest`.
3. Fazer o merge e publicar o site. As capas aparecem a partir da próxima execução do Gamer.

### Links de convite e de senha

O convite e o "Esqueci a senha" mandam um link por e-mail que abre o app na tela de criar a senha. Para o link não cair em `localhost`:

1. Em Authentication → URL Configuration, pôr `https://alfredos-caixa.pages.dev` em **Site URL**.
2. Só depois mandar o convite. Cada link vale uma vez e vence; se não abrir, mande outro.

O envio de e-mail que vem com o Supabase é só para teste: tem limite baixo por hora e pode recusar endereços de fora da organização. Se o e-mail não chegar, crie o usuário com senha inicial. A pessoa troca essa senha em Ajustes → Conta, sem depender de e-mail.

### Dar um Gamer próprio a outra pessoa

A pessoa tem a própria lista de desejos, as próprias opiniões e os próprios avisos. Nada do dono aparece para ela, nem o contrário.

1. Aplicar `20261215180000_bot_accounts.sql`, publicar de novo a função `ingest` e só então subir o bot e o app. Se o bot subir antes, ele avisa no log e roda só para o dono.
2. Em Authentication → Users, convidar a pessoa ou criar o usuário com e-mail e senha inicial, e copiar o UUID.
3. Pedir que a pessoa deixe públicos o perfil e os detalhes dos jogos na Steam, e pegar o SteamID64 (os 17 números do perfil).
4. No SQL Editor:

   ```sql
   insert into public.bot_accounts (user_id, steam_id) values ('<UUID_DA_PESSOA>', '<STEAMID64>');
   ```

As mensagens chegam na próxima execução do Gamer. Para pausar, use `update public.bot_accounts set active = false where user_id = '<UUID_DA_PESSOA>'`. Não apague a linha: sem ela, o app passa a tratar a conta como dona e mostra o menu completo, ainda que vazio. Para remover de vez, apague o usuário no Auth.

Não dê `gamer` em `bot_access` a quem está em `bot_accounts`, e nunca ponha o dono em `bot_accounts`.

### Compartilhar Alfredos com outro usuário

Aqui a pessoa vê as **mesmas mensagens** do dono. No Gamer, isso inclui a lista de desejos do dono: para cada um ter a sua, use a seção acima.


1. Aplicar `20261214130000_bot_access.sql`.
2. Em Authentication → Users, criar um usuário separado com e-mail e senha inicial e copiar o UUID. Se houver opção de confirmação de e-mail, confirme a conta. Não compartilhe a conta principal nem uma chave `service_role`; entregue a senha inicial por um canal seguro.
3. No SQL Editor do projeto, substituir os UUIDs pelos valores de `ALFREDOS_OWNER_ID` e do usuário convidado e executar somente os `INSERT`s dos bots autorizados:

   ```sql
   insert into public.bot_access (owner_id, member_id, bot) values
     ('<ALFREDOS_OWNER_ID>', '<UUID_DO_CONVIDADO>', 'gamer'),
     ('<ALFREDOS_OWNER_ID>', '<UUID_DO_CONVIDADO>', 'jornalista'),
     ('<ALFREDOS_OWNER_ID>', '<UUID_DO_CONVIDADO>', 'secretario')
   on conflict do nothing;
   ```

4. Publicar novamente as funções `ingest`, `device` e `dismiss`, e publicar a nova versão do app. O convidado entra com o próprio e-mail e senha, e pode trocar a senha em Ajustes → Conta; não precisa de acesso ao painel do projeto.

O usuário pode ler mensagens e execuções dos bots concedidos, marcar mensagens como lidas/salvas/arquivadas e gerenciar suas próprias candidaturas. Sem uma linha explícita em `bot_access`, não recebe mensagens, execuções nem notificações daquele bot. O Perfil permanece por usuário e não é compartilhado. O app esconde as áreas não concedidas, e as políticas RLS continuam bloqueando acesso direto ao banco.
