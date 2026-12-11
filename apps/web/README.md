# App web dos Alfredos

Caixa de entrada privada dos bots. Lê do Supabase (`inbox`, `bot_runs`) com login de e-mail e senha.
O mesmo código vira PWA (publicada no Cloudflare Pages e instalada no PC) e, na etapa 4, o app Android.

## Comandos

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências (Node 24+). |
| `npm run dev` | Modo de desenvolvimento em http://127.0.0.1:5173. |
| `npm run dev` + `/?demo` | Abre com mensagens de exemplo, sem login (só no modo dev). |
| `npm test` | Testes das regras de exibição (`src/lib/model.test.ts`). |
| `npm run build` | Confere os tipos e gera `dist/`. |
| `npm run preview` | Serve `dist/` só neste PC, em http://127.0.0.1:4173. |

## Configuração

A URL do projeto e a chave publicável ficam em `src/config.ts`. A chave publicável pode ir para o navegador, porque o acesso aos dados depende do login e das regras RLS.
Para apontar para outro projeto, defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em `apps/web/.env.local`.

Nenhum segredo entra aqui: a chave de serviço e o segredo de ingestão ficam só nos Secrets do Supabase e do GitHub.

## Estrutura

- `src/lib/model.ts`: converte as linhas da view `inbox` e concentra as regras (prateleiras, encerradas, rótulos, painel).
- `src/lib/data.ts`: consultas com React Query, a RPC `set_message_state` (com atualização otimista) e o tempo real: cada evento do Realtime só dispara uma nova busca. Sem conexão, volta a buscar a cada minuto.
- `src/components/`: painel, caixa de entrada, detalhe de cada tipo de mensagem e login.
- `public/sw.js`: service worker da PWA. Guarda só a casca do app, nunca as respostas do Supabase.
- `public/_redirects`: rotas do app no Cloudflare Pages.
- `.node-version`: versão do Node usada no build do Cloudflare Pages.

## Publicação (Cloudflare Pages)

O projeto do Pages lê este repositório e publica a cada merge na `main`:

| Campo | Valor |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Root directory | `apps/web` |
| Build command | `npm run build` |
| Build output directory | `dist` |

Não há variáveis secretas: a URL e a chave publicável já estão em `src/config.ts`.
