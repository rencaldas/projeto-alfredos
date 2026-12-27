import { idOf, type Bug, type Puzzle, type Topic } from './types';

// "Caça ao bug" e "Monte o código". Com `check`, os testes rodam o código e conferem o gabarito.

const bug = (topic: Topic, title: string, code: string, bad: number, fix: string, why: string, call?: string, ok?: string): Bug => ({
  id: idOf('bug', title), topic, title, code, bad, fix, why, check: call && ok ? { call, ok } : undefined
});

export const BUGS: Bug[] = [
  bug('JavaScript', 'A soma dá NaN', `function soma(lista) {
  let total = 0;
  for (let i = 0; i <= lista.length; i++) {
    total += lista[i];
  }
  return total;
}`, 3, '  for (let i = 0; i < lista.length; i++) {', 'Com <=, o laço passa do fim e soma undefined. O último índice é length - 1.', 'soma([1, 2, 3])', '6'),
  bug('JavaScript', 'Todo mundo é administrador', `function podeApagar(usuario) {
  let cargo = usuario.cargo;
  if (cargo = 'admin') {
    return true;
  }
  return false;
}`, 3, "  if (cargo === 'admin') {", 'Um = só atribui, e o texto "admin" é sempre verdadeiro. Para comparar, use ===.', "podeApagar({ cargo: 'leitor' })", 'false'),
  bug('JavaScript', 'O maior número dá 0', `function maior(numeros) {
  let atual = 0;
  for (const n of numeros) {
    if (n > atual) atual = n;
  }
  return atual;
}`, 2, '  let atual = -Infinity;', 'Se todos forem negativos, nenhum passa do 0. Comece por -Infinity ou pelo primeiro item.', 'maior([-5, -2, -9])', '-2'),
  bug('JavaScript', 'O dobro não chega', `function dobrar(lista) {
  return lista.map((n) => {
    const dobro = n * 2;
    dobro;
  });
}`, 4, '    return dobro;', 'Uma arrow function com chaves só devolve algo com return.', 'JSON.stringify(dobrar([1, 2]))', '[2,4]'),
  bug('JavaScript', 'O carrinho original mudou', `function maisBarato(precos) {
  const ordenados = precos.sort((a, b) => a - b);
  return ordenados[0];
}
const carrinho = [30, 10, 20];
maisBarato(carrinho);`, 2, '  const ordenados = [...precos].sort((a, b) => a - b);', 'sort mexe no próprio array. Copie antes, ou use toSorted.', 'JSON.stringify(carrinho)', '[30,10,20]'),
  bug('JavaScript', 'O desconto some', `function comDesconto(preco, desconto) {
  const taxa = desconto || 10;
  return preco - (preco * taxa) / 100;
}`, 2, '  const taxa = desconto ?? 10;', 'Desconto 0 é um valor válido, mas o || troca 0 por 10. O ?? só troca null e undefined.', 'comDesconto(100, 0)', '100'),
  bug('JavaScript', 'A idade sai errada', `function daquiCincoAnos(campo) {
  const idade = campo.value;
  const futura = idade + 5;
  return futura;
}`, 2, '  const idade = Number(campo.value);', 'O valor de um campo é sempre texto: "20" + 5 vira "205".', "daquiCincoAnos({ value: '20' })", '25'),
  bug('JavaScript', 'O fatorial não termina', `function fatorial(n) {
  if (n === 0) return 1;
  return n * fatorial(n);
}`, 3, '  return n * fatorial(n - 1);', 'A chamada precisa se aproximar do caso base. Com o mesmo n, a pilha estoura.', 'fatorial(4)', '24'),
  bug('JavaScript', 'O palíndromo falha', `function palindromo(texto) {
  const limpo = texto.replace(/\\s/g, '');
  const inverso = [...limpo].reverse().join('');
  return limpo === inverso;
}`, 2, "  const limpo = texto.replace(/\\s/g, '').toLowerCase();", 'O "A" do começo não é igual ao "a" do fim. Iguale maiúsculas e minúsculas antes.', "palindromo('Ame a ema')", 'true'),
  bug('JavaScript', 'A busca binária trava', `function busca(lista, alvo) {
  let ini = 0, fim = lista.length - 1;
  while (ini <= fim) {
    const meio = Math.floor((ini + fim) / 2);
    if (lista[meio] === alvo) return meio;
    if (lista[meio] < alvo) ini = meio;
    else fim = meio - 1;
  }
  return -1;
}`, 6, '    if (lista[meio] < alvo) ini = meio + 1;', 'O meio já foi testado. Sem o + 1, o intervalo para de diminuir e o laço fica eterno.'),
  bug('JavaScript', 'O componente entra em laço', `function Perfil({ id }) {
  const [user, setUser] = useState(null);
  useEffect(() => {
    buscar(id).then(setUser);
  });
  return <p>{user?.nome}</p>;
}`, 5, '  }, [id]);', 'Sem a lista de dependências, o efeito roda a cada renderização: busca, muda o estado, renderiza e busca de novo.'),
  bug('JavaScript', 'A lista não atualiza na tela', `function Tarefas() {
  const [itens, setItens] = useState([]);
  function adicionar(novo) {
    const nova = itens;
    nova.push(novo);
    setItens(nova);
  }
  return <Lista itens={itens} onAdd={adicionar} />;
}`, 4, '    const nova = [...itens];', 'nova é o mesmo array de antes, então o React acha que nada mudou. Copie primeiro.'),
  bug('SQL', 'Todo mundo virou premium', `BEGIN;
UPDATE usuarios
SET plano = 'premium';
SELECT * FROM usuarios WHERE id = 7;
COMMIT;`, 3, "SET plano = 'premium' WHERE id = 7;", 'Sem WHERE, o UPDATE vale para a tabela inteira.'),
  bug('SQL', 'Clientes sem pedido sumiram', `SELECT c.nome, COUNT(p.id) AS pedidos
FROM clientes c
INNER JOIN pedidos p ON p.cliente_id = c.id
GROUP BY c.id, c.nome
ORDER BY pedidos DESC;`, 3, 'LEFT JOIN pedidos p ON p.cliente_id = c.id', 'INNER JOIN só traz quem tem par. O LEFT JOIN mantém todos os clientes, com contagem 0.'),
  bug('PHP', 'Login aceita qualquer coisa', `function entrar(PDO $pdo, string $email, string $senha): bool
{
    $sql = "SELECT senha FROM users WHERE email = '$email'";
    $hash = $pdo->query($sql)->fetchColumn();
    return $hash && password_verify($senha, $hash);
}`, 3, '    $sql = "SELECT senha FROM users WHERE email = ?"; // e prepare/execute', 'O e-mail entra direto no SQL: é uma SQL injection. Use consulta preparada.'),
  bug('PHP', 'N+1 na listagem', `public function index()
{
    $posts = Post::latest()->get();
    foreach ($posts as $post) {
        echo $post->autor->nome;
    }
}`, 3, "    $posts = Post::with('autor')->latest()->get();", 'Cada $post->autor faz uma consulta nova. O with busca todos os autores de uma vez.'),
  bug('Python', 'As listas se misturam', `def nova_turma(aluno, turma=[]):
    turma.append(aluno)
    return turma

a = nova_turma("Ana")
b = nova_turma("Bia")`, 1, 'def nova_turma(aluno, turma=None):  # e crie a lista dentro', 'A lista padrão é criada uma vez e fica compartilhada entre as chamadas.'),
  bug('Docker', 'O app não acha o banco', `services:
  app:
    build: .
    environment:
      DB_HOST: localhost
  db:
    image: postgres:18`, 5, '      DB_HOST: db', 'Dentro do container, localhost é ele mesmo. O banco atende pelo nome do serviço.')
];

const order = (title: string, lines: string[], why: string, call: string, ok: string): Puzzle => ({ id: idOf('monte', title), topic: 'JavaScript', title, lines, why, check: { call, ok } });

export const PUZZLES: Puzzle[] = [
  order('Somar os itens de uma lista', [
    'function somar(lista) {',
    '  let total = 0;',
    '  for (const n of lista) {',
    '    total += n;',
    '  }',
    '  return total;',
    '}'
  ], 'O acumulador nasce antes do laço e é devolvido depois dele.', 'somar([1, 2, 3])', '6'),
  order('FizzBuzz', [
    'function fizzbuzz(n) {',
    "  if (n % 15 === 0) return 'FizzBuzz';",
    "  if (n % 3 === 0) return 'Fizz';",
    "  else if (n % 5 === 0) return 'Buzz';",
    '  return n;',
    '}'
  ], 'O caso mais específico vem primeiro. Se o 3 viesse antes, 15 nunca viraria FizzBuzz.', 'fizzbuzz(15)', 'FizzBuzz'),
  order('Fatorial recursivo', [
    'function fatorial(n) {',
    '  if (n <= 1) {',
    '    return 1;',
    '  }',
    '  return n * fatorial(n - 1);',
    '}'
  ], 'Primeiro o caso base, que para a recursão; depois a chamada menor.', 'fatorial(5)', '120'),
  order('Buscar dados de uma API', [
    'async function buscar(url, pegar) {',
    '  const resposta = await pegar(url);',
    '  if (!resposta.ok) {',
    "    throw new Error('Falhou');",
    '  }',
    '  return (await resposta.json()).nome;',
    '}'
  ], 'Confira resposta.ok antes de ler o corpo: o fetch não lança erro em 404 ou 500.', "await buscar('/x', async () => ({ ok: true, json: async () => ({ nome: 'Ana' }) }))", 'Ana'),
  order('Contar as palavras', [
    'function contar(texto) {',
    '  const mapa = new Map();',
    "  for (const p of texto.split(' ')) {",
    '    const antes = mapa.get(p) ?? 0;',
    '    mapa.set(p, antes + 1);',
    '  }',
    '  return mapa;',
    '}'
  ], 'Lê o valor antigo (ou 0) e grava com mais um.', "contar('a b a').get('a')", '2'),
  order('Busca binária', [
    'function busca(lista, alvo) {',
    '  let ini = 0, fim = lista.length - 1;',
    '  while (ini <= fim) {',
    '    const meio = (ini + fim) >> 1;',
    '    if (lista[meio] === alvo) return meio;',
    '    else if (lista[meio] < alvo) ini = meio + 1;',
    '    else fim = meio - 1;',
    '  }',
    '  return -1;',
    '}'
  ], 'O -1 só pode vir depois do laço: antes disso ainda há onde procurar.', 'busca([1, 3, 5, 7, 9], 7)', '3'),
  order('Contador com closure', [
    'function criarContador() {',
    '  let n = 0;',
    '  return function () {',
    '    n += 1;',
    '    return n;',
    '  };',
    '}'
  ], 'O n fica fora da função interna: é isso que faz ele sobreviver entre as chamadas.', '(() => { const c = criarContador(); c(); return c(); })()', '2'),
  order('Debounce', [
    'function debounce(fn, ms) {',
    '  let timer;',
    '  return (...args) => {',
    '    clearTimeout(timer);',
    '    timer = setTimeout(() => fn(...args), ms);',
    '  };',
    '}'
  ], 'Cada chamada cancela a anterior. Só a última, depois da pausa, roda. É o truque dos campos de busca.', "await new Promise((r) => { const f = debounce(r, 5); f('a'); f('b'); })", 'b'),
  order('Remover repetidos sem Set', [
    'function unicos(lista) {',
    '  const vistos = [];',
    '  for (const item of lista) {',
    '    if (!vistos.includes(item)) {',
    '      vistos.push(item);',
    '    }',
    '  }',
    '  return vistos;',
    '}'
  ], 'Funciona, mas é O(n²). Com Set seria uma linha: [...new Set(lista)].', 'unicos([1, 1, 2]).length', '2'),
  order('Bubble sort', [
    'function ordenar(v) {',
    '  for (let i = 0; i < v.length; i++) {',
    '    for (let j = 0; j < v.length - 1 - i; j++) {',
    '      if (v[j] > v[j + 1]) {',
    '        [v[j], v[j + 1]] = [v[j + 1], v[j]];',
    '      }',
    '    }',
    '  }',
    '  return v;',
    '}'
  ], 'A cada volta de fora, o maior que sobrou vai para o fim.', "ordenar([3, 1, 2]).join('')", '123'),
  order('Tentar de novo quando falha', [
    'async function tentar(fn, vezes) {',
    '  for (let i = 1; i <= vezes; i++) {',
    '    try {',
    '      return await fn();',
    '    } catch (erro) {',
    '      if (i === vezes) throw erro;',
    '    }',
    '  }',
    '}'
  ], 'O await dentro do try é essencial: sem ele, o erro escaparia do catch.', "await (() => { let n = 0; return tentar(async () => { if (++n < 3) throw new Error('x'); return n; }, 5); })()", '3'),
  order('Parênteses balanceados', [
    'function balanceado(texto) {',
    '  let abertos = 0;',
    '  for (const c of texto) {',
    "    if (c === '(') abertos++;",
    "    else if (c === ')' && --abertos < 0) return false;",
    '  }',
    '  return abertos === 0;',
    '}'
  ], 'Se fechar antes de abrir, já está errado. No fim, não pode sobrar nenhum aberto.', "[balanceado('(())'), balanceado(')('), balanceado('(')].join()", 'true,false,false')
];
