/**
 * Verifica o estoque de insumos da lavoura (módulo iAgri).
 *
 * O que não pode quebrar: o saldo como soma das movimentações (entrada −
 * aplicação − saída), a entrada antes da baixa no mesmo dia, o custo médio
 * ponderado móvel, a classificação do estoque (baixo / zerado / negativo) e a
 * leitura dos números digitados no formulário.
 *
 * Rodar:  npx tsx scripts/verificar-estoque-lavoura.ts
 */
import {
  calcularPosicoes,
  camposDaMovimentacao,
  dosePorHectare,
  faltaEmEstoque,
  filtrarInsumos,
  formatarDataBR,
  InsumoLavoura,
  LancamentoLavoura,
  montarExtrato,
  montarMovimentacoesDoLancamento,
  MovimentacaoLavoura,
  normalizarTexto,
  numeroParaTexto,
  parseNumero,
  POSICAO_VAZIA,
  resumirEstoque,
  situacaoEstoque,
  sugestoesDeCampo,
  TipoMovimentacaoLavoura,
  validarLancamento,
} from "../src/utils/estoqueLavoura";

let falhas = 0;
function checar(nome: string, obtido: unknown, esperado: unknown) {
  const ok = String(obtido) === String(esperado);
  if (!ok) falhas++;
  console.log(`  ${ok ? "ok  " : "FALHA"}  ${nome}${ok ? "" : `  →  obtido ${obtido}, esperado ${esperado}`}`);
}
function perto(nome: string, obtido: number | null, esperado: number, tolerancia = 1e-6) {
  const ok = obtido !== null && Math.abs(obtido - esperado) <= tolerancia;
  if (!ok) falhas++;
  console.log(`  ${ok ? "ok  " : "FALHA"}  ${nome}${ok ? "" : `  →  obtido ${obtido}, esperado ${esperado}`}`);
}

const mov = (
  id: string,
  insumoId: string,
  tipo: TipoMovimentacaoLavoura,
  data: string,
  quantidade: number,
  extra: Partial<MovimentacaoLavoura> = {}
): MovimentacaoLavoura => ({ id, insumoId, tipo, data, quantidade, ...extra });

const insumos: InsumoLavoura[] = [
  { id: "gli", nome: "Glifosato 480", categoria: "Herbicida", unidade: "L", fabricante: "Nortox", estoqueMinimo: 50 },
  { id: "oleo", nome: "Óleo Mineral", categoria: "Adjuvante", unidade: "L", principioAtivo: "óleo mineral" },
  { id: "kcl", nome: "Cloreto de Potássio", categoria: "Fertilizante", unidade: "t", estoqueMinimo: 2 },
  { id: "soja", nome: "Semente Soja 64I61", categoria: "Semente", unidade: "sc" },
  { id: "novo", nome: "Fungicida sem movimento", categoria: "Fungicida", unidade: "L" },
];

// Fora de ordem de propósito, como vêm do Firestore (ordenadas pelo id do doc)
const movimentacoes: MovimentacaoLavoura[] = [
  mov("a2", "gli", "aplicacao", "2026-10-20", 60, { talhao: "Talhão 3", cultura: "Soja", areaHa: 30 }),
  mov("e2", "gli", "entrada", "2026-10-20", 100, { valorUnitario: 26, fornecedor: "Agro Sul" }),
  mov("e1", "gli", "entrada", "2026-10-01", 200, { valorUnitario: 20, fornecedor: "Coopasul" }),
  mov("a1", "gli", "aplicacao", "2026-10-10", 120, { talhao: "Talhão 1", cultura: "Soja", areaHa: 60 }),
  mov("s1", "gli", "saida", "2026-11-05", 80, { motivo: "Perda / avaria" }),
  // Óleo: entrada sem valor (saldo inicial) e nenhuma entrada com valor depois
  mov("e3", "oleo", "entrada", "2026-10-01", 40, { motivo: "Saldo inicial" }),
  mov("a3", "oleo", "aplicacao", "2026-10-10", 15, { talhao: "talhão 1", cultura: "soja", areaHa: 60 }),
  // KCl: 0,1 + 0,2 em ponto flutuante não pode deixar resíduo
  mov("e4", "kcl", "entrada", "2026-09-01", 0.3, { valorUnitario: 3000 }),
  mov("a4", "kcl", "aplicacao", "2026-09-10", 0.1, { talhao: "Talhão 2", cultura: "Milho" }),
  mov("a5", "kcl", "aplicacao", "2026-09-11", 0.2, { talhao: "Talhão 2", cultura: "Milho" }),
  // Semente: aplicação lançada antes da entrada → saldo negativo
  mov("a6", "soja", "aplicacao", "2026-10-15", 10, { talhao: "Talhão 1", cultura: "Soja", areaHa: 8 }),
];

console.log("\nPosição de estoque");
const posicoes = calcularPosicoes(movimentacoes);
const gli = posicoes.get("gli")!;
checar("saldo = entradas − aplicações − saídas", gli.saldo, 200 + 100 - 120 - 60 - 80);
checar("entradas somadas", gli.entradas, 300);
checar("aplicado somado", gli.aplicado, 180);
checar("saídas somadas", gli.saidas, 80);
checar("última movimentação", gli.ultimaMovimentacao, "2026-11-05");
checar("última aplicação", gli.ultimaAplicacao, "2026-10-20");
// 200 L a R$ 20; sobram 80 L; entram 100 L a R$ 26 → (80×20 + 100×26) / 180
perto("custo médio ponderado móvel", gli.custoMedio, (80 * 20 + 100 * 26) / 180);
perto("valor em estoque = saldo × custo médio", gli.valorEstoque, 40 * ((80 * 20 + 100 * 26) / 180));

const oleo = posicoes.get("oleo")!;
checar("entrada sem valor conta no saldo", oleo.saldo, 25);
checar("sem entrada com valor não há custo médio", oleo.custoMedio, null);
checar("saldo sem custo → valor em estoque desconhecido", oleo.valorEstoque, null);

const kcl = posicoes.get("kcl")!;
checar("0,3 − 0,1 − 0,2 fecha em zero (sem resíduo de ponto flutuante)", kcl.saldo, 0);
checar("estoque zerado vale zero", kcl.valorEstoque, 0);

checar("aplicação sem entrada deixa o saldo negativo", posicoes.get("soja")!.saldo, -10);
checar("insumo sem movimentação não tem posição", posicoes.get("novo"), undefined);

console.log("\nCusto médio — casos de borda");
const recompra = calcularPosicoes([
  mov("1", "x", "entrada", "2026-01-01", 10, { valorUnitario: 5 }),
  mov("2", "x", "aplicacao", "2026-01-02", 10),
  mov("3", "x", "entrada", "2026-01-03", 4, { valorUnitario: 9 }),
]).get("x")!;
checar("estoque zerado: o custo passa a ser o da nova entrada", recompra.custoMedio, 9);
const semValorDepois = calcularPosicoes([
  mov("1", "x", "entrada", "2026-01-01", 10, { valorUnitario: 5 }),
  mov("2", "x", "entrada", "2026-01-02", 10),
]).get("x")!;
checar("entrada sem valor entra pelo custo vigente (não dilui)", semValorDepois.custoMedio, 5);
checar("e o valor em estoque acompanha o saldo todo", semValorDepois.valorEstoque, 100);

console.log("\nExtrato");
const extrato = montarExtrato(movimentacoes).filter((m) => m.insumoId === "gli");
checar(
  "ordem cronológica, entrada antes da baixa no mesmo dia",
  extrato.map((m) => m.id).join(","),
  "e1,a1,e2,a2,s1"
);
checar("saldo após cada movimentação", extrato.map((m) => m.saldo).join(","), "200,80,180,120,40");
checar("último saldo do extrato = estoque", extrato[extrato.length - 1].saldo, gli.saldo);
const mesmoDia = montarExtrato([
  mov("b", "x", "saida", "2026-01-01", 1, { criadoEm: "2026-01-01T10:00:00.000Z" }),
  mov("a", "x", "saida", "2026-01-01", 2, { criadoEm: "2026-01-01T09:00:00.000Z" }),
  mov("c", "y", "entrada", "2026-01-01", 7),
]);
checar("mesmo dia e mesmo tipo: ordem de lançamento", mesmoDia.map((m) => m.id).join(","), "c,a,b");
checar("o saldo é acompanhado por insumo", mesmoDia.map((m) => m.saldo).join(","), "7,-2,-3");

console.log("\nSituação do estoque");
checar("acima do mínimo", situacaoEstoque(51, 50), "ok");
checar("igual ao mínimo já é baixo", situacaoEstoque(50, 50), "baixo");
checar("abaixo do mínimo", situacaoEstoque(40, 50), "baixo");
checar("sem mínimo cadastrado nunca é baixo", situacaoEstoque(0.5, null), "ok");
checar("zerado", situacaoEstoque(0, 50), "zerado");
checar("negativo", situacaoEstoque(-10, 50), "negativo");

console.log("\nResumo");
const resumo = resumirEstoque(insumos, posicoes);
checar("produtos cadastrados", resumo.produtos, 5);
checar("com estoque (glifosato e óleo)", resumo.comEstoque, 2);
checar("estoque baixo (glifosato: 40 ≤ 50)", resumo.baixos, 1);
checar("zerados (KCl e o fungicida sem movimento)", resumo.zerados, 2);
checar("negativos (semente)", resumo.negativos, 1);
checar("produtos com saldo e sem custo (óleo)", resumo.semCusto, 1);
perto("valor total só dos produtos com custo", resumo.valorTotal, gli.valorEstoque!);
checar("posição vazia não é alterada pelos cálculos", POSICAO_VAZIA.saldo + POSICAO_VAZIA.entradas, 0);

console.log("\nBusca e filtros");
const nomes = (lista: InsumoLavoura[]) => lista.map((i) => i.id).join(",");
checar("busca sem acento acha nome acentuado", nomes(filtrarInsumos(insumos, posicoes, { busca: "oleo" })), "oleo");
checar("busca pelo fabricante", nomes(filtrarInsumos(insumos, posicoes, { busca: "NORTOX" })), "gli");
checar("todos os termos precisam aparecer", nomes(filtrarInsumos(insumos, posicoes, { busca: "soja 64" })), "soja");
checar("busca pela categoria", nomes(filtrarInsumos(insumos, posicoes, { busca: "fertiliz" })), "kcl");
checar("filtro de categoria", nomes(filtrarInsumos(insumos, posicoes, { categoria: "Herbicida" })), "gli");
checar("só com estoque", nomes(filtrarInsumos(insumos, posicoes, { situacao: "comEstoque" })), "gli,oleo");
checar("só estoque baixo", nomes(filtrarInsumos(insumos, posicoes, { situacao: "baixo" })), "gli");
checar("sem estoque (zerados e negativos)", nomes(filtrarInsumos(insumos, posicoes, { situacao: "semEstoque" })), "kcl,soja,novo");
checar("sem filtro devolve tudo", filtrarInsumos(insumos, posicoes, {}).length, 5);
checar("normalização", normalizarTexto("  Óleo Mineral Ação "), "oleo mineral acao");

console.log("\nBaixas e dose");
checar("baixa dentro do saldo", faltaEmEstoque(40, 40), 0);
checar("baixa maior que o saldo", faltaEmEstoque(40, 55), 15);
checar("edição: a quantidade já lançada volta para o saldo", faltaEmEstoque(40, 55, 20), 0);
checar("saldo negativo: falta tudo", faltaEmEstoque(-10, 5), 15);
checar("dose por hectare", dosePorHectare(60, 30), 2);
checar("sem área não há dose", dosePorHectare(60, null), null);
checar("área zero não divide", dosePorHectare(60, 0), null);

console.log("\nSugestões");
checar(
  "talhões do mais recente para o mais antigo, sem repetir (ignora caixa)",
  sugestoesDeCampo(movimentacoes, "talhao").join("|"),
  "Talhão 3|Talhão 1|Talhão 2"
);
checar("fornecedores", sugestoesDeCampo(movimentacoes, "fornecedor").join("|"), "Agro Sul|Coopasul");
checar("limite de sugestões", sugestoesDeCampo(movimentacoes, "talhao", 1).length, 1);

console.log("\nLançamento");
const calda: LancamentoLavoura = {
  tipo: "aplicacao",
  data: "2026-12-16",
  itens: [
    { insumoId: "gli", quantidade: 30 },
    { insumoId: "oleo", quantidade: 5 },
  ],
  talhao: " Talhão 4 ",
  cultura: "Soja",
  areaHa: 15,
  fornecedor: "não deveria ser gravado",
  observacao: "",
};
checar("aplicação válida", validarLancamento(calda), null);
checar("sem produto", validarLancamento({ ...calda, itens: [] }), "Informe ao menos um produto.");
checar(
  "linha sem produto",
  validarLancamento({ ...calda, itens: [{ insumoId: "", quantidade: 1 }] }),
  "Selecione o produto em todas as linhas."
);
checar(
  "produto repetido",
  validarLancamento({ ...calda, itens: [calda.itens[0], calda.itens[0]] })?.startsWith("O mesmo produto"),
  true
);
checar(
  "quantidade zero ou inválida",
  [0, -1, NaN].every((q) => validarLancamento({ ...calda, itens: [{ insumoId: "gli", quantidade: q }] }) !== null),
  true
);
checar("aplicação sem talhão", validarLancamento({ ...calda, talhao: "  " })?.startsWith("Informe o talhão"), true);
checar("área em branco é aceita", validarLancamento({ ...calda, areaHa: null }), null);
checar("área inválida", validarLancamento({ ...calda, areaHa: NaN })?.startsWith("A área aplicada"), true);
checar("saída sem motivo", validarLancamento({ tipo: "saida", data: "2026-12-16", itens: [calda.itens[0]] }), "Selecione o motivo da saída.");
checar(
  "entrada sem valor é aceita",
  validarLancamento({ tipo: "entrada", data: "2026-12-16", itens: [{ insumoId: "gli", quantidade: 10, valorUnitario: null }] }),
  null
);
checar(
  "entrada com valor inválido",
  validarLancamento({ tipo: "entrada", data: "2026-12-16", itens: [{ insumoId: "gli", quantidade: 10, valorUnitario: NaN }] })?.startsWith("O valor unitário"),
  true
);
checar("data fora do formato", validarLancamento({ ...calda, data: "16/12/2026" }), "Informe a data do lançamento.");

const gravadas = montarMovimentacoesDoLancamento(calda, {
  criadoEm: "2026-12-16T12:00:00.000Z",
  criadoPor: "Everton",
  lancamentoId: "L1",
});
checar("uma movimentação por produto", gravadas.length, 2);
checar("produtos da mesma calda compartilham o lançamento", gravadas.map((m) => m.lancamentoId).join(","), "L1,L1");
checar("texto é aparado", gravadas[0].talhao, "Talhão 4");
checar("aplicação não leva fornecedor", "fornecedor" in gravadas[0], false);
checar("aplicação leva área e cultura", `${gravadas[1].areaHa}|${gravadas[1].cultura}`, "15|Soja");
checar("autor e horário do lançamento", `${gravadas[0].criadoPor}|${gravadas[0].criadoEm}`, "Everton|2026-12-16T12:00:00.000Z");
const entradaUnica = montarMovimentacoesDoLancamento(
  { tipo: "entrada", data: "2026-12-16", itens: [{ insumoId: "gli", quantidade: 10 }], notaFiscal: " 123 " },
  { criadoEm: "x", lancamentoId: "L2" }
);
checar("lançamento de um produto só não cria agrupamento", "lancamentoId" in entradaUnica[0], false);
checar("entrada sem origem informada é compra", entradaUnica[0].motivo, "Compra");
checar("entrada sem valor grava null", entradaUnica[0].valorUnitario, null);
checar("nota fiscal aparada", entradaUnica[0].notaFiscal, "123");
checar("sem autor não grava o campo", "criadoPor" in entradaUnica[0], false);
checar(
  "saída só leva o motivo",
  Object.keys(camposDaMovimentacao({ tipo: "saida", data: "2026-12-16", itens: [], motivo: "Vencimento", talhao: "x" }, { insumoId: "gli", quantidade: 2 })).sort().join(","),
  "data,insumoId,motivo,observacao,quantidade,tipo"
);
// As movimentações montadas alimentam o mesmo cálculo de saldo
const depois = calcularPosicoes([...movimentacoes, ...gravadas.map((m, i) => ({ id: `n${i}`, ...m }))]);
checar("o lançamento baixa o estoque dos dois produtos", `${depois.get("gli")!.saldo}|${depois.get("oleo")!.saldo}`, "10|20");

console.log("\nNúmeros digitados");
checar("vírgula decimal", parseNumero("12,5"), 12.5);
checar("milhar com ponto e vírgula decimal", parseNumero("1.234,56"), 1234.56);
checar("ponto decimal sem vírgula", parseNumero("12.5"), 12.5);
checar("inteiro", parseNumero(" 300 "), 300);
checar("vazio é inválido", isNaN(parseNumero("")), true);
checar("texto é inválido", isNaN(parseNumero("12 kg")), true);
checar("duas vírgulas é inválido", isNaN(parseNumero("1,2,3")), true);
checar("número para o campo", numeroParaTexto(12.5), "12,5");
checar("vazio para o campo", numeroParaTexto(null), "");
checar("data por extenso", formatarDataBR("2026-12-16"), "16/12/2026");

console.log(falhas === 0 ? "\nTudo certo.\n" : `\n${falhas} verificação(ões) falharam.\n`);
process.exit(falhas === 0 ? 0 : 1);
