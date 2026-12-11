# App web dos Alfredos

Caixa de entrada privada dos bots. Lê do Supabase (`inbox`, `bot_runs`) com login de e-mail e senha.
O mesmo código vira PWA, roda em localhost no PC e, na etapa 4, vira o app Android.

## Comandos

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências (Node 24+). |
| `npm run dev` | Modo de desenvolvimento em http://127.0.0.1:5173. |
| `npm run dev` + `/?demo` | Abre com mensagens de exemplo, sem login (só no modo dev). |
| `npm test` | Testes das regras de exibição (`src/lib/model.test.ts`). |
| `npm run build` | Confere os tipos e gera `dist/`. |
| `npm run preview` | Serve `dist/` só neste PC, em http://127.0.0.1:4173. |

## Abrir com o Windows

Um atalho na pasta Inicializar do usuário (`shell:startup`) deixa o app em http://127.0.0.1:4173 desde o logon:

- Destino: `"C:\Program Files\nodejs\node.exe" "<repo>\apps\web\serve.mjs" --background`
- Iniciar em: `<repo>\apps\web`
- Executar: minimizado

Com `--background`, o servidor reabre a si mesmo sem janela e o atalho termina na hora. Ele serve o que estiver em `dist/`: depois de atualizar o código, rode `npm run build`. Para desligar, apague o atalho.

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
