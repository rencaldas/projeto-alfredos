# Supabase dos Alfredos

Backend da caixa de entrada: banco com RLS, a função `ingest`, que recebe as mensagens assinadas dos bots e dispara o push, e as funções `device` e `dismiss`, usadas pelo app. O plano completo está em [docs/plano-interface.md](../docs/plano-interface.md) e [docs/plano-app.md](../docs/plano-app.md).

| Caminho | Conteúdo |
| --- | --- |
| `migrations/20261211015446_inbox_base.sql` | Tabelas `messages`, `message_state` e `bot_runs`; RLS; visão `inbox`; `set_message_state` (app) e `ingest_message`, `expire_message`, `record_bot_run` (só `service_role`). |
| `migrations/20261211221721_inbox_realtime.sql` | As três tabelas na publicação `supabase_realtime`, para o app atualizar na hora. |
| `migrations/20261212170000_push_devices.sql` | Tabela `devices` (sem acesso direto) e `register_device` / `unregister_device`, com no máximo 10 aparelhos por conta. |
| `migrations/20261212190000_device_actions.sql` | Chave por aparelho (o banco guarda só o hash) e `set_message_state_for`, só para `service_role`. |
| `migrations/20261212210000_cleanup_messages.sql` | `cleanup_messages`: arquiva notícias com mais de 30 dias, jogos encerrados há mais de 1 dia e relatórios do Sentinela com mais de 14 dias. Nada é apagado e o que foi salvo fica. |
| `functions/_shared/` | Contrato das mensagens, assinatura HMAC, núcleo da ingestão, push pelo FCM v1 e núcleos de `device` e `dismiss`. Não dependem de Deno e são testados no Node. |
| `functions/ingest/` | Recebe `publish`, `expire` e `run` dos bots, grava pelo `supabase-js`, manda o push das mensagens novas, avisa falhas no canal "Saúde dos bots" e chama a limpeza ao fim de cada execução bem-sucedida. |
| `functions/device/` | Chamada pelo Android direto da notificação, com o token e a chave do aparelho: `preview` devolve o texto completo e `state` marca como lida ou salva. |
| `functions/dismiss/` | Chamada pelo app depois de ler ou arquivar: confere a sessão e manda ao celular só os ids, para a notificação sumir. |

Todas usam `verify_jwt = false` (ver `config.toml`): a `ingest` confere a assinatura HMAC, a `device` confere a chave do aparelho e a `dismiss` confere a sessão com `auth.getUser`.

### Push

O push usa a API HTTP v1 do Firebase Cloud Messaging com a conta de serviço no secret `FCM_SERVICE_ACCOUNT`. Sem ele, as mensagens continuam sendo gravadas e só não avisam. O aviso leva só dados: Jornalista e Gamer mandam título, resumo e imagem, que são públicos; Secretário e Sentinela mandam texto genérico, e o celular busca o resto na função `device`. Tokens que o Google diz não existirem mais são apagados.

## Testes locais

```bash
npm test
```

`tests/db.test.mjs` aplica as migrações num Postgres real (PGlite, sem Docker) e confere: anônimo não lê nada, cada dono só vê o que é dele, usuário logado não cria nem edita conteúdo, idempotência por `source_key` e estado por usuário. `tests/ingest.test.mjs` cobre assinatura, prazo, tamanho, contrato e o cliente `scripts/publisher.mjs`. `tests/push.test.mjs`, `tests/device.test.mjs` e `tests/dismiss.test.mjs` cobrem o push, as ações da notificação e a sincronia entre aparelhos.

## Para ligar no projeto remoto (cada passo com confirmação)

1. Aplicar a migração no projeto `alfredos`.
2. Criar o usuário único no Auth e desativar novos cadastros.
3. Gerar o segredo de ingestão (ao menos 32 caracteres) e gravar os secrets da função: `ALFREDOS_INGEST_SECRET` e `ALFREDOS_OWNER_ID` (id do usuário). `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` já existem nas funções. Os dois valores ficam em `.env.local` (ignorado pelo git) e sobem sem aparecer na tela com `npx supabase secrets set --env-file .env.local --remote=<ref>`, depois de `npx supabase login`.
4. Publicar as funções `ingest`, `device` e `dismiss` com `verify_jwt = false` (ver `config.toml`) e gravar o secret `FCM_SERVICE_ACCOUNT` para o push.
5. No GitHub, criar os secrets `ALFREDOS_INGEST_URL` e `ALFREDOS_INGEST_SECRET` para os workflows.

O segredo de ingestão nunca vai para o repositório nem para o app.
