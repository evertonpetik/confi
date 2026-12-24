/**
 * Verifica os indicadores do Resultado do Lote contra a aba "Pesagens" da
 * planilha de controle de confinamento.
 *
 * O que não pode quebrar: o Lote 2 da planilha reproduzido coluna a coluna, a
 * leitura das duas unidades do histórico (dias do app, com totais do lote, e
 * dias migrados, já por cabeça), o descarte do consumo do dia do embarque, o
 * rateio do custo quando parte do lote sai sem ser abatida e a carcaça e o
 * valor da arroba informados no embarque valendo no lugar da estimativa.
 *
 * Rodar:  npx tsx scripts/verificar-resultado-lote.ts
 */
import {
  calcularResultadoLote,
  consolidarResultados,
  consumoDoDiaVale,
  ehFemea,
  ehMorte,
  ehVenda,
  montarDiasPorLote,
  origemDoDado,
  type DiaResultadoLote,
  type HistoricoDia,
  type MovimentacaoResultado,
  type ParametrosResultadoLote,
} from "../src/utils/resultadoLote";

let falhas = 0;
function checar(nome: string, obtido: unknown, esperado: unknown) {
  const ok = String(obtido) === String(esperado);
  if (!ok) falhas++;
  console.log(`  ${ok ? "ok  " : "FALHA"}  ${nome}${ok ? "" : `  →  obtido ${obtido}, esperado ${esperado}`}`);
}
function perto(nome: string, obtido: number | undefined, esperado: number, casas = 6) {
  checar(nome, obtido?.toFixed(casas), esperado.toFixed(casas));
}

const mov = (
  evento: "Entrada" | "Saida",
  movimentacao: string,
  data: string,
  quantidade: number,
  pesoMedio = 0,
  venda: Pick<MovimentacaoResultado, "pesoCarcaca" | "valorArroba"> = {}
): MovimentacaoResultado => ({ evento, movimentacao, data, quantidade, pesoMedio, ...venda });

const params = (p: Partial<ParametrosResultadoLote> = {}): ParametrosResultadoLote => ({
  custoOperacional: 0,
  perdasCocho: 0,
  rendimentoEntrada: 0.5,
  rendimentoSaidaMachos: 0.54,
  rendimentoSaidaFemeas: 0.51,
  precoArroba: 0,
  hoje: "2026-01-01",
  ...p,
});

const dia = (d: Partial<DiaResultadoLote>): DiaResultadoLote => ({
  data: "2026-01-02",
  cabecas: 100,
  saidas: 0,
  custo: 0,
  cmsKgCab: 0,
  moKgCab: 0,
  previstoKgCab: 0,
  gmdConsumo: 0,
  ...d,
});

/** Datas consecutivas a partir de `inicio` (yyyy-mm-dd). */
function datas(inicio: string, quantidade: number): string[] {
  const base = Date.parse(`${inicio}T00:00:00Z`);
  return Array.from({ length: quantidade }, (_, i) => new Date(base + i * 86_400_000).toISOString().slice(0, 10));
}

console.log("Tipos de movimentação");
checar("saída Venda é embarque", ehVenda(mov("Saida", "Venda", "2026-01-01", 1)), true);
checar("entrada Compra não é embarque", ehVenda(mov("Entrada", "Compra", "2026-01-01", 1)), false);
checar("saída Transferência não é embarque", ehVenda(mov("Saida", "Transferência", "2026-01-01", 1)), false);
checar("saída Morte é morte", ehMorte(mov("Saida", "Morte", "2026-01-01", 1)), true);
checar("Novilhas usa rendimento de fêmea", ehFemea("Novilhas"), true);
checar("Vacas usa rendimento de fêmea", ehFemea("Vacas"), true);
checar("Macho inteiro usa rendimento de macho", ehFemea("Macho inteiro"), false);

// ── Lote 2 da planilha (aba "Pesagens"): 89 entrados, 1 morte, 88 abatidos ──
console.log("\nLote 2 da planilha, coluna a coluna");
const movsLote2 = [
  mov("Entrada", "Boitel", "2026-03-05", 89, 387),
  mov("Saida", "Morte", "2026-04-03", 1, 400),
  mov("Saida", "Venda", "2026-05-10", 88, 512),
];
// 66 dias de trato no formato migrado da planilha (valores já por cabeça)
const historicoLote2: HistoricoDia[] = datas("2026-03-05", 66).map((data) => ({
  data,
  msPorLote: [{ loteId: "L2", cmsKgCabDia: 11.545498, totalMS: 11.545498, totalMO: 20, previsto: 21, gmdReal: 2.070028 }],
  custoPorLote: [{ loteId: "L2", custo: 87590.07 / 66 }],
}));
const diasLote2 = montarDiasPorLote(historicoLote2, (id) => (id === "L2" ? movsLote2 : undefined)).get("L2") ?? [];
const lote2 = calcularResultadoLote(
  { categoria: "Macho inteiro", movimentacoes: movsLote2 },
  diasLote2,
  params({ custoOperacional: 8, perdasCocho: 0.02, rendimentoSaidaMachos: 0.54828125, precoArroba: 350, hoje: "2026-05-10" })
);
checar("dias de trato lidos", diasLote2.length, 66);
checar("data inicial (E)", lote2?.dataInicial, "2026-03-05");
checar("data final (G)", lote2?.dataFinal, "2026-05-10");
checar("abatidos (K)", lote2?.qtdAbatida, 88);
checar("dias de cocho (L)", lote2?.diasCocho, 66);
checar("diárias (M)", lote2?.diarias, 5837);
checar("mortes", lote2?.qtdMortes, 1);
checar("lote encerrado", lote2?.encerrado, true);
perto("GMD real (J)", lote2?.gmd, 1.893939);
perto("peso de carcaça (I)", lote2?.pesoCarcaca, 280.72, 2);
perto("CMS kg/cab/dia (P)", lote2?.cmsKgCab, 11.545498);
perto("CMS % PV (Q)", lote2?.cmsPctPV, 0.025685);
perto("conversão alimentar (S)", lote2?.conversaoAlimentar, 5.974102);
perto("@ produzidas (T)", lote2?.arrobasProduzidas, 5.814667);
perto("kg MS por @ (U)", lote2?.conversaoMSArroba, 131.048416, 4);
perto("eficiência alimentar (V)", lote2?.eficienciaAlimentar, 0.167389);
perto("custo alimentar (X)", lote2?.custoAlimentar, 87590.07, 2);
perto("custo operacional (Y)", lote2?.custoOperacional, 46696, 2);
perto("custo da diária (Z)", lote2?.custoDiaria, 23.006008);
perto("diária só de alimento (AA)", lote2?.custoDiariaAlimento, 15.006008);
perto("custo da @ produzida (AB)", lote2?.custoArrobaProduzida, 262.436036, 4);
perto("custo por cabeça (AC)", lote2?.custoCab, 1525.978068, 4);
perto("GMD pelo consumo (AM)", lote2?.gmdConsumo, 2.070028);
perto("ganho de carcaça kg/dia (AR)", lote2?.ganhoCarcacaDia, 1.321515);
perto("realizado ÷ previsto", lote2?.realizadoPrevisto, 20 / 21);
perto("lucro = receita do ganho − custo por cabeça", lote2?.lucroCab, (lote2?.receitaCab ?? 0) - (lote2?.custoCab ?? 0), 4);
perto("margem ao mês = margem × 30,5 ÷ dias", lote2?.margemMes, ((lote2?.margem ?? 0) * 30.5) / 66);

// ── Custo operacional informado no cadastro do lote ──
console.log("\nCusto operacional do lote × parâmetro da fazenda");
const paramsLote2 = params({ custoOperacional: 2, perdasCocho: 0.02, hoje: "2026-05-10" });
const custoOpLote2 = (custoOperacional?: number | null) =>
  calcularResultadoLote({ categoria: "Macho inteiro", movimentacoes: movsLote2, custoOperacional }, diasLote2, paramsLote2)
    ?.custoOperacional;
perto("lote com custo próprio usa o dele", custoOpLote2(8), 46696, 2);
perto("lote em branco usa o parâmetro", custoOpLote2(null), 11674, 2);
perto("lote antigo (sem o campo) usa o parâmetro", custoOpLote2(), 11674, 2);
perto("zero no lote é valor, não ausência", custoOpLote2(0), 0, 2);

// ── Unidades do histórico ──
console.log("\nHistórico: dias do app (totais do lote) × dias migrados (por cabeça)");
const movsUnidades = [mov("Entrada", "Compra", "2026-01-01", 100, 400), mov("Saida", "Venda", "2026-03-01", 100, 500)];
const diasUnidades =
  montarDiasPorLote(
    [
      // gravado pelo app: totais do lote inteiro
      { data: "2026-01-10", msPorLote: [{ loteId: "A", totalMS: 1000, totalMO: 2000, previsto: 2100, gmdReal: 1.5 }], custoPorLote: [{ loteId: "A", custo: 900 }] },
      // migrado da planilha: já por cabeça
      { data: "2026-01-09", msPorLote: [{ loteId: "A", cmsKgCabDia: 9.5, totalMS: 9.5, totalMO: 18, previsto: 19, gmdReal: 1.4 }], custoPorLote: [{ loteId: "A", custo: 850 }] },
      // piquete em dois roteiros no mesmo dia: dois documentos com o consumo do lote inteiro
      { data: "2026-01-11", msPorLote: [{ loteId: "A", totalMS: 1100, totalMO: 2200, previsto: 2100, gmdReal: 1.6 }], custoPorLote: [{ loteId: "A", custo: 300 }] },
      { data: "2026-01-11", msPorLote: [{ loteId: "A", totalMS: 700, totalMO: 1500, previsto: 2100, gmdReal: 0.9 }], custoPorLote: [{ loteId: "A", custo: 200 }] },
      // lote que não interessa (sem movimentações informadas) fica fora
      { data: "2026-01-10", msPorLote: [{ loteId: "B", totalMS: 500 }], custoPorLote: [{ loteId: "B", custo: 100 }] },
    ],
    (id) => (id === "A" ? movsUnidades : undefined)
  );
const diasA = diasUnidades.get("A") ?? [];
checar("dias em ordem de data", diasA.map((d) => d.data).join(","), "2026-01-09,2026-01-10,2026-01-11");
checar("lote sem movimentações fica fora", diasUnidades.has("B"), false);
checar("migrado: CMS por cabeça direto", diasA[0]?.cmsKgCab, 9.5);
checar("migrado: MO por cabeça direto", diasA[0]?.moKgCab, 18);
checar("app: CMS = total ÷ cabeças", diasA[1]?.cmsKgCab, 10);
checar("app: MO = total ÷ cabeças", diasA[1]?.moKgCab, 20);
checar("app: previsto = total ÷ cabeças", diasA[1]?.previstoKgCab, 21);
checar("dois roteiros: vale o de maior MO", diasA[2]?.cmsKgCab, 11);
checar("dois roteiros: GMD do mesmo documento", diasA[2]?.gmdConsumo, 1.6);
checar("dois roteiros: custos somam", diasA[2]?.custo, 500);

// ── Dias que não entram na média de consumo ──
console.log("\nDias de consumo válidos");
checar("dia normal vale", consumoDoDiaVale(dia({ cmsKgCab: 10 }), 500), true);
checar("sem consumo não vale", consumoDoDiaVale(dia({ cmsKgCab: 0 }), 500), false);
checar("1 morte em 89 vale", consumoDoDiaVale(dia({ cmsKgCab: 10, cabecas: 88, saidas: 1 }), 500), true);
checar("dia do embarque não vale", consumoDoDiaVale(dia({ cmsKgCab: 15, cabecas: 1, saidas: 46 }), 800), false);
checar("embarque do lote inteiro não vale", consumoDoDiaVale(dia({ cmsKgCab: 10, cabecas: 0, saidas: 47 }), 800), false);
checar("consumo acima de 4% do peso de saída não vale", consumoDoDiaVale(dia({ cmsKgCab: 94 }), 500), false);

// Lote 1 da planilha: 1 animal transferido e 46 embarcados no mesmo dia
const movsLote1 = [
  mov("Entrada", "Boitel", "2026-02-26", 47, 615.74),
  mov("Saida", "Transferência", "2026-06-10", 1, 804.26),
  mov("Saida", "Venda", "2026-06-10", 46, 804.26),
];
const historicoLote1: HistoricoDia[] = datas("2026-02-26", 105).map((data, i) => ({
  data,
  // no dia do embarque (último) a planilha divide o trato pelo animal que sobrou
  msPorLote: [{ loteId: "L1", cmsKgCabDia: i === 104 ? 30 : 13.71, totalMS: 13.71, totalMO: 25, previsto: 25, gmdReal: i === 104 ? 50.7 : 1.8 }],
  custoPorLote: [{ loteId: "L1", custo: 87312.25 / 105 }],
}));
const diasLote1 = montarDiasPorLote(historicoLote1, () => movsLote1).get("L1") ?? [];
const lote1 = calcularResultadoLote(
  { categoria: "Macho inteiro", movimentacoes: movsLote1 },
  diasLote1,
  params({ custoOperacional: 8, perdasCocho: 0.02, hoje: "2026-06-10" })
);
console.log("\nLote 1 da planilha (transferência e embarque no mesmo dia)");
perto("GMD real (J)", lote1?.gmd, 1.812692);
checar("dias de cocho (L)", lote1?.diasCocho, 104);
checar("diárias (M)", lote1?.diarias, 4888);
checar("outras saídas", lote1?.qtdOutrasSaidas, 1);
checar("dia do embarque fora da média", lote1?.diasComConsumo, 104);
perto("CMS sem o dia do embarque", lote1?.cmsKgCab, 13.71);
perto("GMD pelo consumo sem o dia do embarque", lote1?.gmdConsumo, 1.8);
perto("custo alimentar inclui o dia do embarque (X)", lote1?.custoAlimentar, 87312.25, 2);
perto("custo da diária (Z)", lote1?.custoDiaria, (87312.25 + 39104) / 4888);
perto("custo por cabeça: o transferido leva a parte dele", lote1?.custoCab, (87312.25 + 39104) / 47, 4);

// ── Datas e pesos ponderados ──
console.log("\nEntradas e embarques em mais de uma data");
const ponderado = calcularResultadoLote(
  {
    categoria: "Novilhas",
    movimentacoes: [
      mov("Entrada", "Compra", "2026-01-01", 60, 400),
      mov("Entrada", "Compra", "2026-01-11", 40, 350),
      mov("Saida", "Venda", "2026-04-01", 50, 520),
      mov("Saida", "Venda", "2026-04-11", 50, 540),
    ],
  },
  [],
  params({ hoje: "2026-04-11" })
);
checar("data inicial ponderada", ponderado?.dataInicial, "2026-01-05");
checar("data final ponderada", ponderado?.dataFinal, "2026-04-06");
checar("dias de cocho", ponderado?.diasCocho, 91);
checar("diárias", ponderado?.diarias, 9100);
checar("peso de entrada ponderado", ponderado?.pesoEntrada, 380);
checar("peso de saída ponderado", ponderado?.pesoSaida, 530);
perto("GMD real", ponderado?.gmd, 150 / 91);
checar("embarques em ordem", ponderado?.embarques.map((e) => e.data).join(","), "2026-04-01,2026-04-11");
perto("fêmeas: rendimento de abate estimado", ponderado?.rendimentoSaida, 0.51);
checar("sem carcaça informada: tudo estimado", ponderado?.fracaoCarcacaInformada, 0);
checar("sem trato: CMS zero", ponderado?.cmsKgCab, 0);
checar("sem trato: conversão zero", ponderado?.conversaoAlimentar, 0);
checar("sem preço: lucro zero", ponderado?.lucroCab, 0);

console.log("\nLotes sem resultado");
checar(
  "sem embarque → null",
  calcularResultadoLote(
    { categoria: "", movimentacoes: [mov("Entrada", "Compra", "2026-01-01", 10, 400), mov("Saida", "Morte", "2026-01-05", 1, 400)] },
    [],
    params()
  ),
  null
);
checar(
  "sem entrada → null",
  calcularResultadoLote({ categoria: "", movimentacoes: [mov("Saida", "Venda", "2026-01-01", 10, 500)] }, [], params()),
  null
);

// ── Custo por cabeça quando parte do lote não é abatida ──
console.log("\nCusto por cabeça abatida");
const comTransferencia = calcularResultadoLote(
  {
    categoria: "Macho inteiro",
    movimentacoes: [
      mov("Entrada", "Compra", "2026-01-01", 100, 400),
      mov("Saida", "Transferência", "2026-01-31", 20, 440),
      mov("Saida", "Venda", "2026-04-11", 80, 550),
    ],
  },
  [dia({ custo: 86000, cmsKgCab: 10 })],
  params({ hoje: "2026-04-11" })
);
checar("transferência: diárias", comTransferencia?.diarias, 8600);
checar("transferência: outras saídas", comTransferencia?.qtdOutrasSaidas, 20);
perto("transferência: custo só das diárias dos abatidos", comTransferencia?.custoCab, 1000);
perto("transferência: custo por kg de ganho", comTransferencia?.custoKgGanho, 1000 / 150);

const comSaldo = calcularResultadoLote(
  {
    categoria: "Macho inteiro",
    movimentacoes: [mov("Entrada", "Compra", "2026-01-01", 100, 400), mov("Saida", "Venda", "2026-04-11", 80, 550)],
  },
  [dia({ custo: 102000, cmsKgCab: 10 })],
  params({ hoje: "2026-04-21" })
);
checar("saldo: lote parcial", comSaldo?.encerrado, false);
checar("saldo: animais no lote", comSaldo?.saldo, 20);
checar("saldo: diárias contam até hoje", comSaldo?.diarias, 10200);
perto("saldo: custo só das diárias dos abatidos", comSaldo?.custoCab, 1000);

// ── Carcaça e valor da arroba informados no embarque ──
console.log("\nEmbarque com peso de carcaça e valor da arroba");
checar("origem: todos com o dado", origemDoDado(1), "informado");
checar("origem: nenhum com o dado", origemDoDado(0), "estimado");
checar("origem: parte com o dado", origemDoDado(0.6), "parcial");

const entrada100 = mov("Entrada", "Compra", "2026-01-01", 100, 400);
const informado = calcularResultadoLote(
  {
    categoria: "Macho inteiro",
    movimentacoes: [entrada100, mov("Saida", "Venda", "2026-04-11", 100, 550, { pesoCarcaca: 302.5, valorArroba: 320 })],
  },
  [dia({ custo: 150000, cmsKgCab: 10 })],
  // o rendimento e o preço dos parâmetros não podem entrar: o embarque tem os dois
  params({ rendimentoSaidaMachos: 0.54, precoArroba: 250, hoje: "2026-04-11" })
);
perto("informado: peso de carcaça do embarque", informado?.pesoCarcaca, 302.5);
perto("informado: rendimento real, não o do parâmetro", informado?.rendimentoSaida, 0.55);
checar("informado: carcaça de todos os abatidos", informado?.fracaoCarcacaInformada, 1);
perto("informado: @ produzidas", informado?.arrobasProduzidas, (302.5 - 200) / 15);
perto("informado: valor da arroba do embarque", informado?.precoArroba, 320);
checar("informado: preço de todos os abatidos", informado?.fracaoPrecoInformado, 1);
perto("informado: valor de venda por cabeça", informado?.valorVendaCab, (320 * 302.5) / 15, 4);
perto("informado: receita do ganho", informado?.receitaCab, (320 * 102.5) / 15, 4);
perto("informado: lucro por cabeça", informado?.lucroCab, (320 * 102.5) / 15 - 1500, 4);
perto("informado: margem", informado?.margem, ((320 * 102.5) / 15 - 1500) / ((320 * 302.5) / 15));

const semParametro = calcularResultadoLote(
  {
    categoria: "Macho inteiro",
    movimentacoes: [entrada100, mov("Saida", "Venda", "2026-04-11", 100, 550, { valorArroba: 320 })],
  },
  [dia({ custo: 150000, cmsKgCab: 10 })],
  params({ hoje: "2026-04-11" })
);
perto("só o valor informado: carcaça estimada", semParametro?.pesoCarcaca, 550 * 0.54);
checar("só o valor informado: carcaça estimada (fração)", semParametro?.fracaoCarcacaInformada, 0);
perto("só o valor informado: financeiro sai sem preço nos parâmetros", semParametro?.precoArroba, 320);
checar("só o valor informado: lucro calculado", (semParametro?.lucroCab ?? 0) > 0, true);

// Dois embarques: o primeiro com carcaça e valor, o segundo sem nenhum dos dois
const movsMisto = [
  entrada100,
  mov("Saida", "Venda", "2026-04-11", 40, 500),
  mov("Saida", "Venda", "2026-04-01", 60, 540, { pesoCarcaca: 302.4, valorArroba: 330 }),
];
const misto = calcularResultadoLote(
  { categoria: "Macho inteiro", movimentacoes: movsMisto },
  [],
  params({ precoArroba: 300, hoje: "2026-04-11" })
);
checar("misto: 1º embarque com carcaça informada", misto?.embarques[0]?.carcacaInformada, true);
checar("misto: 2º embarque com carcaça estimada", misto?.embarques[1]?.carcacaInformada, false);
perto("misto: 2º embarque estimado pelo rendimento", misto?.embarques[1]?.pesoCarcaca, 270);
checar("misto: 2º embarque com o preço dos parâmetros", misto?.embarques[1]?.valorArroba, 300);
checar("misto: 2º embarque sem valor informado", misto?.embarques[1]?.valorInformado, false);
perto("misto: carcaça ponderada pela quantidade", misto?.pesoCarcaca, 289.44);
perto("misto: rendimento = carcaça ÷ peso de saída", misto?.rendimentoSaida, 289.44 / 524);
perto("misto: fração com carcaça informada", misto?.fracaoCarcacaInformada, 0.6);
checar("misto: origem da carcaça", origemDoDado(misto?.fracaoCarcacaInformada ?? 0), "parcial");
perto("misto: preço ponderado pelas arrobas", misto?.precoArroba, (330 * 60 * 302.4 + 300 * 40 * 270) / (60 * 302.4 + 40 * 270));
perto("misto: fração com valor informado", misto?.fracaoPrecoInformado, 0.6);

const mistoSemParametro = calcularResultadoLote({ categoria: "Macho inteiro", movimentacoes: movsMisto }, [], params({ hoje: "2026-04-11" }));
perto("misto sem preço nos parâmetros: vale o preço informado", mistoSemParametro?.precoArroba, 330);
checar("misto sem preço nos parâmetros: 2º embarque sem preço", mistoSemParametro?.embarques[1]?.valorArroba, 0);

const vazio = calcularResultadoLote(
  {
    categoria: "Macho inteiro",
    movimentacoes: [entrada100, mov("Saida", "Venda", "2026-04-11", 100, 550, { pesoCarcaca: null, valorArroba: 0 })],
  },
  [dia({ custo: 150000, cmsKgCab: 10 })],
  params({ hoje: "2026-04-11" })
);
perto("campos apagados (null/0): carcaça estimada", vazio?.pesoCarcaca, 550 * 0.54);
checar("campos apagados: sem preço", vazio?.precoArroba, 0);
checar("campos apagados: valor de venda zero", vazio?.valorVendaCab, 0);
checar("campos apagados: lucro zero", vazio?.lucroCab, 0);

// ── Consolidação ──
console.log("\nConsolidação de lotes");
const loteA = calcularResultadoLote(
  { categoria: "Macho inteiro", movimentacoes: [mov("Entrada", "Compra", "2026-01-01", 100, 400), mov("Saida", "Venda", "2026-04-11", 100, 550)] },
  [dia({ custo: 50000, cmsKgCab: 10 })],
  params({ hoje: "2026-04-11" })
);
const loteB = calcularResultadoLote(
  { categoria: "Macho inteiro", movimentacoes: [mov("Entrada", "Compra", "2026-01-01", 50, 300), mov("Saida", "Venda", "2026-02-20", 50, 400)] },
  [dia({ cabecas: 50, custo: 10000, cmsKgCab: 8 })],
  params({ hoje: "2026-04-11" })
);
const resumo = consolidarResultados([loteA, loteB].filter((r) => r !== null));
checar("lotes", resumo.lotes, 2);
checar("abatidos somam", resumo.qtdAbatida, 150);
checar("lote encerrado não ganha diárias depois do embarque", loteB?.diarias, 2500);
perto("peso de entrada ponderado pelos abatidos", resumo.pesoEntrada, 55000 / 150);
perto("peso de saída ponderado pelos abatidos", resumo.pesoSaida, 500);
perto("dias de cocho ponderados", resumo.diasCocho, 12500 / 150);
perto("GMD dos totais (não média dos GMDs)", resumo.gmd, 1.6);
perto("CMS ponderado pelas diárias", resumo.cmsKgCab, 9.6);
perto("conversão dos totais", resumo.conversaoAlimentar, 6);
perto("custo da diária dos totais", resumo.custoDiaria, 4.8);
perto("custo por cabeça", resumo.custoCab, 400);
perto("custo por kg de ganho", resumo.custoKgGanho, 3);
checar("sem preço: nenhum lote com financeiro", resumo.lotesComPreco, 0);
checar("sem preço: lucro zero", resumo.lucroCab, 0);
checar("sem carcaça informada: fração zero", resumo.fracaoCarcacaInformada, 0);
const resumoMisto = consolidarResultados([loteB, informado].filter((r) => r !== null));
checar("um lote com preço", resumoMisto.lotesComPreco, 1);
perto("lucro só do lote com preço", resumoMisto.lucroCab, informado?.lucroCab ?? 0);
perto("carcaça informada ponderada pelos abatidos", resumoMisto.fracaoCarcacaInformada, 100 / 150);
checar("sem lotes: tudo zero", consolidarResultados([]).gmd, 0);

console.log(falhas === 0 ? "\nTudo certo." : `\n${falhas} falha(s).`);
if (falhas > 0) process.exit(1);
