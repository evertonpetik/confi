/**
 * Extrato de movimentações de um insumo (compras + saídas do trato), sem
 * dependência de React Native.
 */
import type { Compra, Saida } from "@/components/InsumoCard";

export type MovimentacaoInsumo = {
  /** `entrada-{id}` / `saida-{id}`: compra e saída podem repetir o id do doc. */
  chave: string;
  id: string;
  tipo: "entrada" | "saida";
  data: string; // yyyy-mm-dd
  quantidade: number; // kg
  precoKg: number;
  /** Estoque (kg) logo após a movimentação. */
  saldo: number;
  roteiroNumero?: number;
  observacao?: string;
};

/**
 * Compras e saídas em ordem cronológica (mais antiga primeiro), com o saldo
 * de estoque após cada uma. No mesmo dia a compra vem antes da saída — a mesma
 * convenção do preço médio ponderado móvel — e as saídas seguem o nº do roteiro.
 *
 * O saldo é a soma simples (entradas − saídas), igual a `calcularEstoque`: o
 * último saldo do extrato é sempre o estoque mostrado no card.
 */
export function montarExtratoInsumo(compras: Compra[], saidas: Saida[] = []): MovimentacaoInsumo[] {
  const movimentacoes: Omit<MovimentacaoInsumo, "saldo">[] = [
    ...compras.map((c) => ({
      chave: `entrada-${c.id}`,
      id: c.id,
      tipo: "entrada" as const,
      data: c.data ?? "",
      quantidade: c.quantidade ?? 0,
      precoKg: c.precoKg ?? 0,
      observacao: c.observacao,
    })),
    ...saidas.map((s) => ({
      chave: `saida-${s.id}`,
      id: s.id,
      tipo: "saida" as const,
      data: s.data ?? "",
      quantidade: s.quantidade ?? 0,
      precoKg: s.precoKg ?? 0,
      roteiroNumero: s.roteiroNumero,
      observacao: s.observacao,
    })),
  ];

  movimentacoes.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      (a.tipo === b.tipo ? 0 : a.tipo === "entrada" ? -1 : 1) ||
      (a.roteiroNumero ?? 0) - (b.roteiroNumero ?? 0)
  );

  let saldo = 0;
  return movimentacoes.map((m) => {
    saldo += m.tipo === "entrada" ? m.quantidade : -m.quantidade;
    return { ...m, saldo };
  });
}

/** "39.608 kg" — até 2 casas, sem zeros à direita. */
export function formatarKg(valor: number): string {
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`;
}

/** "R$ 1.234,56". `casasMax` > 2 preserva preços por kg com mais precisão. */
export function formatarReais(valor: number, casasMax = 2): string {
  return `R$ ${valor.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: casasMax,
  })}`;
}
