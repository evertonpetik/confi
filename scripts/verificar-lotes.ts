/**
 * Verifica o extrato de movimentações de lote e o pareamento das
 * transferências entre lotes.
 *
 * O que não pode quebrar: a ordem cronológica (entrada antes da saída no mesmo
 * dia), o saldo final batendo com a quantidade mostrada no card e a localização
 * da outra ponta de uma transferência — é por ela que a edição de uma
 * transferência corrige os dois lotes.
 *
 * Rodar:  npx tsx scripts/verificar-lotes.ts
 */
import type { Movimentacao } from "../src/components/LoteCard";
import {
  ehTransferencia,
  localizarParTransferencia,
  loteDaTransferencia,
  montarExtratoLote,
} from "../src/utils/loteMovimentacoes";

let falhas = 0;
function checar(nome: string, obtido: unknown, esperado: unknown) {
  const ok = String(obtido) === String(esperado);
  if (!ok) falhas++;
  console.log(`  ${ok ? "ok  " : "FALHA"}  ${nome}${ok ? "" : `  →  obtido ${obtido}, esperado ${esperado}`}`);
}

const mov = (
  id: string,
  evento: "Entrada" | "Saida",
  data: string,
  quantidade: number,
  movimentacao = evento === "Entrada" ? "Compra" : "Venda",
  observacao = "",
  pesoMedio = 350
): Movimentacao => ({ id, evento, movimentacao, data, quantidade, pesoMedio, observacao });

// Fora de ordem de propósito, como vêm do Firestore (ordenadas pelo id do doc)
const movs: Movimentacao[] = [
  mov("m4", "Saida", "2026-11-20", 30),
  mov("m2", "Saida", "2026-10-15", 10),
  mov("m1", "Entrada", "2026-10-01", 80),
  mov("m3", "Entrada", "2026-10-15", 20),
  mov("m5", "Entrada", "2026-10-15", 5),
];

console.log("\nExtrato do lote");
const extrato = montarExtratoLote(movs);
checar("uma linha por movimentação", extrato.length, 5);
checar(
  "ordem cronológica, entrada antes da saída no mesmo dia, empate na ordem de lançamento",
  extrato.map((m) => m.id).join(","),
  "m1,m3,m5,m2,m4"
);
checar("saldo após cada movimentação", extrato.map((m) => m.saldo).join(","), "80,100,105,95,65");
checar("saldo final = quantidade do card (entradas − saídas)", extrato[extrato.length - 1].saldo, 105 - 40);
checar("sem movimentações → vazio", montarExtratoLote([]).length, 0);
checar("não altera a lista recebida", movs.map((m) => m.id).join(","), "m4,m2,m1,m3,m5");

console.log("\nTransferência entre lotes");
checar("Transferência é transferência", ehTransferencia("Transferência"), true);
checar("TRANSFERENCIA sem acento também", ehTransferencia("TRANSFERENCIA ENTRE LOTES"), true);
checar("Venda não é", ehTransferencia("Venda"), false);

const saidaTransf = mov("t1", "Saida", "2026-11-05", 12, "Transferência", "Transferido para o Lote 12 — apartação", 410.5);
const entradaTransf = mov("t2", "Entrada", "2026-11-05", 12, "Transferência", "Recebido do Lote 1 — apartação", 410.5);
checar("lote de destino lido da saída", loteDaTransferencia(saidaTransf), 12);
checar("lote de origem lido da entrada", loteDaTransferencia(entradaTransf), 1);
checar("movimentação comum não tem lote", loteDaTransferencia(mov("x", "Saida", "2026-11-05", 12, "Venda", "Transferido para o Lote 12")), null);
checar(
  "transferência com observação editada à mão não tem lote",
  loteDaTransferencia(mov("x", "Saida", "2026-11-05", 12, "Transferência", "foi pro lote 12")),
  null
);

const lotes = [
  { id: "L1", numero: 1, movimentacoes: [mov("a", "Entrada", "2026-10-01", 80), saidaTransf] },
  // Lote 2 tem uma entrada idêntica, mas vinda de outro lote: não pode casar
  {
    id: "L2",
    numero: 2,
    movimentacoes: [mov("z", "Entrada", "2026-11-05", 12, "Transferência", "Recebido do Lote 11", 410.5)],
  },
  {
    id: "L12",
    numero: 12,
    movimentacoes: [
      // Mesma data e quantidade, mas recebida do Lote 11 — "Lote 1" não pode casar com "Lote 11"
      mov("y", "Entrada", "2026-11-05", 12, "Transferência", "Recebido do Lote 11", 410.5),
      mov("w", "Entrada", "2026-11-06", 12, "Transferência", "Recebido do Lote 1", 410.5),
      entradaTransf,
    ],
  },
];

const parDaSaida = localizarParTransferencia(saidaTransf, "L1", 1, lotes);
checar("par da saída é a entrada no lote de destino", `${parDaSaida?.loteId}/${parDaSaida?.mov.id}`, "L12/t2");
checar("par leva o número do outro lote", parDaSaida?.loteNumero, 12);
const parDaEntrada = localizarParTransferencia(entradaTransf, "L12", 12, lotes);
checar("par da entrada é a saída no lote de origem", `${parDaEntrada?.loteId}/${parDaEntrada?.mov.id}`, "L1/t1");
checar(
  "quantidade diferente não casa",
  localizarParTransferencia({ ...saidaTransf, quantidade: 13 }, "L1", 1, lotes),
  null
);
checar(
  "peso médio diferente não casa",
  localizarParTransferencia({ ...saidaTransf, pesoMedio: 400 }, "L1", 1, lotes),
  null
);
checar(
  "lote citado não existe → sem par",
  localizarParTransferencia({ ...saidaTransf, observacao: "Transferido para o Lote 99" }, "L1", 1, lotes),
  null
);
checar("movimentação comum → sem par", localizarParTransferencia(lotes[0].movimentacoes[0], "L1", 1, lotes), null);

console.log(falhas === 0 ? "\nTudo certo." : `\n${falhas} falha(s).`);
if (falhas > 0) process.exit(1);
