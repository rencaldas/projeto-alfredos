# Protótipo da interface Alfredos

Abra `index.html` no navegador para avaliar o visual. Para testar o botão **Copiar** em um contexto seguro, sirva a pasta em `localhost`:

```powershell
node prototype/server.mjs
```

Depois abra `http://127.0.0.1:4173`. O protótipo abre no **tema escuro** e no **radar semanal**. O painel destaca uma mensagem com imagem; o Jornalista mantém foto, o Secretário usa uma arte PNG própria, o Sentinela usa um escudo vetorial e o Gamer mostra a imagem do jogo também quando aparece em um cartão secundário. A atividade recente e o estado dos bots repetem essas identidades visuais. O resumo da semana combina números com contexto de cada bot. A página rola naturalmente, sem uma barra de rolagem dentro do dashboard. A caixa de entrada tem miniaturas, busca, filtros, ordenação, seleção individual ou de todos os resultados visíveis e ações em lote para leitura, salvamento e arquivamento. A área **Arquivadas** permite restaurar mensagens. O detalhe mostra ações com rótulos e mantém a cópia dos textos de candidatura. Mensagens, contagens, prioridades e estados de execução dos bots são exemplos; recarregar a página restaura tudo. Nenhuma conta, banco, bot ou workflow está conectado.

Os cartões de jogos usam URLs de imagens que o Alfredo Gamer já recebe da GamerPower. Se a fonte deixar de servir uma imagem antiga, aparece um aviso de indisponibilidade. A foto da notícia e o link de material complementar são **ilustrativos**: o bot Jornalista atual ainda não coleta mídia ou anexos. A arte do Secretário também é conceitual e não representa uma vaga ou empresa real. Essa coleta de mídia foi adicionada ao plano da versão real.

No celular, pode ser avaliado redimensionando o navegador para 375 px. A versão real terá hospedagem HTTPS para acesso no aparelho físico.

Direção visual orientada pela skill [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill): composição editorial com uma imagem protagonista, chamadas menores, resumo tipográfico, caixa de entrada e detalhe; navegação previsível, alvos de toque amplos e foco visível. A paleta usa o azul elétrico e o fundo escuro da logo enviada pelo usuário, com superfícies em azul mais vivo e lateral mais saturada. O símbolo na lateral é um traçado vetorial aproximado da imagem enviada; para inserir a marca com fidelidade no produto, usar o arquivo original da logo. Ícones e texto identificam os bots; vermelho, verde e âmbar ficam reservados aos estados que precisam dessa distinção.
