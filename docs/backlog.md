# Backlog dos Alfredos

O que já foi combinado e ficou para depois. A ordem é uma sugestão, e o custo continua R$ 0 por mês.

## 1. Alfredo Agenda (bot novo)

Eventos tech, meetups e hackathons no Rio de Janeiro e online, chamadas para palestras e conferências gratuitas.

- **Fontes:** repositórios comunitários de agenda no GitHub (como o da Agenda Tech Brasil; conferir o formato antes de usar), feeds RSS de comunidades e, se houver API pública, plataformas de eventos.
- **Triagem:** o Gemini dá nota conforme os interesses de `config/noticias.json` e o momento de carreira (eventos de entrada, networking e vagas valem mais).
- **No app:** um tipo novo de mensagem (`event`) com data, local ou link, preço e um botão para adicionar à agenda (arquivo `.ics`). O evento encerra sozinho depois da data, como os jogos.
- **Ligação com o Secretário:** eventos com feira de vagas ou empresas contratando ganham destaque.
- **Agendamento:** uma vez por dia.

## 2. Lista de desejos do Gamer

Duas formas, que podem conviver:

- **Lista própria no app:** uma busca de jogos (API de busca da loja Steam, `store.steampowered.com/api/storesearch`, com preço em reais e sem chave) para escolher jogos e, opcionalmente, um preço-alvo. A busca passa por uma Edge Function, porque a Steam não libera chamadas direto do navegador. A lista fica numa tabela `game_watchlist` com RLS, e o Gamer a lê pela função `ingest`, como o estado. De hora em hora, o bot consulta o preço de todos os jogos da lista numa chamada só (`appdetails` com vários `appids` e `cc=br`) e avisa quando entram em promoção ou ficam abaixo do preço-alvo.
- **Feito também:** a biblioteca da Steam (`STEAM_API_KEY`) e os jogos marcados como resgatados no app formam a **Minha biblioteca**, e o Gamer não avisa o que você já tem; a vitrine **Em comum com a conta** mostra os jogos da sua lista que outra pessoa também quer ou já tem.
- **Feito:** a wishlist da Steam já é lida pelo Gamer (`STEAM_PERFIL`) e os preços de todas as lojas vêm do IsThereAnyDeal (`ITAD_API_KEY`). Falta só a lista própria no app, para jogos que não estão na wishlist da Steam; ela pode reaproveitar o mesmo `syncWishlist` com os appids da tabela.

## 3. Opinião nas mensagens (👍/👎) — feito

Os cards de notícias, vagas e jogos têm 👍/👎 (nas vagas, o 👎 aceita um motivo). O Jornalista e o Secretário mandam as últimas opiniões do dono ao Gemini como exemplos, e o Gamer deixa de trazer o jogo que recebeu 👎. Para valer no ar: aplicar a migração `20261215120000_opinioes.sql` e publicar a função `ingest`.

## 4. Alfredo Tutor (jogos no app)

Feito no app, para o dono e para quem ele liberar em **Pessoas**: 26 minigames em dois modos. Jogar tem puzzles e jogos rápidos de tocar e arrastar (Rede, Fios, Pilhas, Deploy, Pixels, Bytes, Python, Bug minado e outros) e o puzzle do dia. Estudar tem os jogos de ler código, as cinco perguntas do dia e o treino por assunto; as perguntas erradas voltam. Níveis e sequência valem para os dois. Fica em `apps/web/src/lib/tutor` (regras e perguntas) e `apps/web/src/components/tutor` (telas); os testes rodam os trechos de JavaScript para conferir o gabarito.

Falta: sincronizar o progresso entre aparelhos (hoje fica no `localStorage`) e um bot que crie perguntas novas.

## 5. Sentinela

- Avisar 7 dias antes do vencimento do token fine-grained (header `github-authentication-token-expiration`).
- Auditar as GitHub Actions dos repositórios (versões antigas e actions sem versão fixa).
- Avisar quando o CI da branch principal de um repositório seu quebrar.

## 6. Limpeza

- Apagar os arquivos antigos de `.github/state/` depois que cada bot rodar uma vez com o estado no Supabase.
- Apagar o secret `ALFREDO_SECRETARIO_BOT_TOKEN` depois de criar `ALFREDO_SECRETARIO_HASH_KEY` com o mesmo valor.
