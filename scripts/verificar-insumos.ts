/**
 * Verifica o extrato de movimentações de insumo (compras + saídas do trato).
 *
 * O que não pode quebrar: a ordem cronológica, a compra antes da saída no
 * mesmo dia (mesma convenção do preço médio) e o saldo final batendo com o
 * estoque mostrado no card.
 *
 * Rodar:  npx tsx scripts/verificar-insumos.ts
 */
import type { Compra, Saida } from "../src/components/InsumoCard";
import { montarExtratoInsumo } from "../src/utils/insumoMovimentacoes";

let falhas = 0;
function checar(nome: string, obtido: unknown, esperado: unknown) {
  const ok = String(obtido) === String(esperado);
  if (!ok) falhas++;
  console.log(`  ${ok ? "ok  " : "FALHA"}  ${nome}${ok ? "" : `  →  obtido ${obtido}, esperado ${esperado}`}`);
}

const saida = (id: string, data: string, quantidade: number, roteiroNumero: number): Saida => ({
  id,
  data,
  quantidade,
  precoKg: 0.5,
  origem: "mapa-trato",
  roteiroId: `r${roteiroNumero}`,
  roteiroNumero,
});

// Fora de ordem de propósito, como vêm do Firestore (ordenadas pelo id do doc)
const compras: Compra[] = [
  { id: "c3", data: "2026-11-14", quantidade: 3000, precoKg: 0.8 },
  { id: "c1", data: "2026-10-08", quantidade: 5000, precoKg: 0.5, observacao: "saldo inicial" },
  { id: "c2", data: "2026-10-20", quantidade: 2000, precoKg: 0.6 },
];
const saidas: Saida[] = [
  saida("s4", "2026-11-14", 400, 6),
  saida("s2", "2026-10-20", 700, 6),
  saida("s1", "2026-10-20", 300, 5),
  saida("s3", "2026-11-01", 6500, 5),
];

console.log("\nExtrato do insumo");
const extrato = montarExtratoInsumo(compras, saidas);
checar("uma linha por compra e por saída", extrato.length, 7);
checar(
  "ordem cronológica, compra antes da saída no mesmo dia, saídas por roteiro",
  extrato.map((m) => m.id).join(","),
  "c1,c2,s1,s2,s3,c3,s4"
);
checar("saldo após cada movimentação", extrato.map((m) => m.saldo).join(","), "5000,7000,6700,6000,-500,2500,2100");
checar(
  "saldo final = estoque do card (compras − saídas)",
  extrato[extrato.length - 1].saldo,
  10000 - 7900
);
checar("tipos", extrato.map((m) => (m.tipo === "entrada" ? "E" : "S")).join(""), "EESSSES");
checar("observação da compra é mantida", extrato[0].observacao, "saldo inicial");
checar("saída leva o nº do roteiro", extrato[2].roteiroNumero, 5);
checar("chaves únicas mesmo com ids repetidos entre compra e saída",
  new Set(montarExtratoInsumo([{ id: "x", data: "2026-01-01", quantidade: 1, precoKg: 1 }], [saida("x", "2026-01-01", 1, 1)]).map((m) => m.chave)).size, 2);
checar("sem movimentações → vazio", montarExtratoInsumo([], []).length, 0);
checar("não altera a lista recebida", compras.map((c) => c.id).join(","), "c3,c1,c2");

console.log(falhas === 0 ? "\nTudo certo." : `\n${falhas} falha(s).`);
if (falhas > 0) process.exit(1);
