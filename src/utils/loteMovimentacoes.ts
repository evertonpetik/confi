/**
 * Extrato de movimentações de um lote (entradas e saídas de animais) e
 * pareamento das transferências entre lotes, sem dependência de React Native.
 */
import type { Movimentacao } from "@/components/LoteCard";

export type MovimentacaoLoteExtrato = Movimentacao & {
  /** Animais no lote logo após a movimentação. */
  saldo: number;
};

/**
 * Movimentações em ordem cronológica (mais antiga primeiro), com o saldo de
 * animais após cada uma. No mesmo dia a entrada vem antes da saída; empates
 * mantêm a ordem em que foram lançadas.
 *
 * O saldo é a soma simples (entradas − saídas), igual a
 * `calcularQuantidadeAtual`: o último saldo é a quantidade mostrada no card.
 */
export function montarExtratoLote(movimentacoes: Movimentacao[]): MovimentacaoLoteExtrato[] {
  const ordenadas = [...movimentacoes].sort(
    (a, b) =>
      (a.data ?? "").localeCompare(b.data ?? "") ||
      (a.evento === b.evento ? 0 : a.evento === "Entrada" ? -1 : 1)
  );

  let saldo = 0;
  return ordenadas.map((m) => {
    saldo += m.evento === "Entrada" ? m.quantidade : -m.quantidade;
    return { ...m, saldo };
  });
}

/** O tipo de movimentação é uma transferência ("Transferência", "TRANSFERENCIA"...). */
export function ehTransferencia(descricao: string): boolean {
  const semAcentos = (descricao ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return semAcentos.toUpperCase().includes("TRANSFER");
}

const OBS_SAIDA = /^Transferido para o Lote (\d+)/;
const OBS_ENTRADA = /^Recebido do Lote (\d+)/;

/**
 * Número do outro lote de uma transferência entre lotes, lido da observação
 * gravada por `transferirEntreLotes` ("Transferido para o Lote N" na saída,
 * "Recebido do Lote N" na entrada). `null` se a movimentação não é uma
 * transferência entre lotes.
 */
export function loteDaTransferencia(
  mov: Pick<Movimentacao, "evento" | "movimentacao" | "observacao">
): number | null {
  if (!ehTransferencia(mov.movimentacao)) return null;
  const match = (mov.evento === "Saida" ? OBS_SAIDA : OBS_ENTRADA).exec(mov.observacao ?? "");
  return match ? Number(match[1]) : null;
}

export type LoteComMovimentacoes = {
  id: string;
  numero: number;
  movimentacoes: Movimentacao[];
};

export type ParTransferencia = {
  loteId: string;
  loteNumero: number;
  mov: Movimentacao;
};

/**
 * Localiza a outra ponta de uma transferência entre lotes. As duas
 * movimentações não guardam o id uma da outra: o par é a movimentação do lote
 * citado na observação, de evento oposto, com a mesma data, quantidade e peso
 * médio, e cuja observação cita o lote de origem da busca.
 */
export function localizarParTransferencia(
  mov: Movimentacao,
  loteId: string,
  loteNumero: number,
  lotes: LoteComMovimentacoes[]
): ParTransferencia | null {
  const numeroOutro = loteDaTransferencia(mov);
  if (numeroOutro === null) return null;

  for (const outro of lotes) {
    if (outro.id === loteId || outro.numero !== numeroOutro) continue;
    const par = outro.movimentacoes.find(
      (m) =>
        m.evento !== mov.evento &&
        m.data === mov.data &&
        m.quantidade === mov.quantidade &&
        Math.abs(m.pesoMedio - mov.pesoMedio) < 1e-6 &&
        loteDaTransferencia(m) === loteNumero
    );
    if (par) return { loteId: outro.id, loteNumero: outro.numero, mov: par };
  }
  return null;
}
