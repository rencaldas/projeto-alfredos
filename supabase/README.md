# Supabase dos Alfredos

Backend da caixa de entrada: banco com RLS e a função `ingest`, que recebe as mensagens assinadas dos bots. O plano completo está em [docs/plano-interface.md](../docs/plano-interface.md) e [docs/plano-app.md](../docs/plano-app.md).

| Caminho | Conteúdo |
| --- | --- |
| `migrations/` | Tabelas `messages`, `message_state` e `bot_runs`; RLS; visão `inbox`; funções `set_message_state` (app) e `ingest_message`, `expire_message`, `record_bot_run` (só `service_role`); as três tabelas na publicação `supabase_realtime`, para o app atualizar na hora. |
| `functions/_shared/` | Contrato das mensagens, assinatura HMAC e núcleo da ingestão. Não dependem de Deno e são testados no Node. |
| `functions/ingest/` | Adaptador Deno da função: lê o corpo, chama o núcleo e grava pelo `supabase-js`. |

## Testes locais

```bash
npm test
```

`tests/db.test.mjs` aplica as migrações num Postgres real (PGlite, sem Docker) e confere: anônimo não lê nada, cada dono só vê o que é dele, usuário logado não cria nem edita conteúdo, idempotência por `source_key` e estado por usuário. `tests/ingest.test.mjs` cobre assinatura, prazo, tamanho, contrato e o cliente `scripts/publisher.mjs`.

## Para ligar no projeto remoto (cada passo com confirmação)

1. Aplicar a migração no projeto `alfredos`.
2. Criar o usuário único no Auth e desativar novos cadastros.
3. Gerar o segredo de ingestão (ao menos 32 caracteres) e gravar os secrets da função: `ALFREDOS_INGEST_SECRET` e `ALFREDOS_OWNER_ID` (id do usuário). `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` já existem nas funções. Os dois valores ficam em `.env.local` (ignorado pelo git) e sobem sem aparecer na tela com `npx supabase secrets set --env-file .env.local --remote=<ref>`, depois de `npx supabase login`.
4. Publicar a função `ingest` com `verify_jwt = false` (ver `config.toml`).
5. No GitHub, criar os secrets `ALFREDOS_INGEST_URL` e `ALFREDOS_INGEST_SECRET` para os workflows.

O segredo de ingestão nunca vai para o repositório nem para o app.
