import { calcularPesoMedioInicial, Movimentacao } from "@/components/LoteCard";
import type { RastreadorProgresso } from "@/hooks/useProgresso";
import { getCollection } from "@/services/firestoreService";
import { gerarXlsx, serialDataXlsx } from "@/services/xlsx";

export type HistoricoLoteRow = {
  loteId: string;
  loteNumero: number;
  data: string; // yyyy-mm-dd
  quantidade: number;
  dieta: string;
  cmsPctPV: number;
  gmdCalculado: number;
  consumoMS: number; // kg MS / cab
  consumoPrevistoMO: number; // kg MO / cab
  consumoRealizadoMO: number; // kg MO / cab
  faturamento: number; // custo do dia (R$)
  evolucaoPeso: number; // kg
};

type MsPorLoteEntry = {
  loteId: string;
  totalMO?: number;
  previsto?: number;
  totalMS?: number;
  cmsRealizado?: number;
  gmdReal?: number;
  dieta?: string; // só no histórico migrado da planilha (um doc por dia, dieta por lote)
};

type CustoPorLoteEntry = {
  loteId: string;
  custo?: number;
};

type HistoricoEntry = {
  data: string;
  dieta: string;
  ms?: MsPorLoteEntry;
  custo?: CustoPorLoteEntry;
};

function calcularQuantidadeAteData(movimentacoes: Movimentacao[], data: string): number {
  return movimentacoes.reduce((acc, m) => {
    if (m.data > data) return acc;
    return m.evento === "Entrada" ? acc + m.quantidade : acc - m.quantidade;
  }, 0);
}

/**
 * @param progresso rastreador opcional: 2 etapas iniciais (lotes, historico)
 *   + 1 por lote (movimentacoes), acrescentadas quando o nº de lotes é conhecido.
 */
export async function buscarRelatorioHistoricoLotes(
  progresso?: RastreadorProgresso
): Promise<HistoricoLoteRow[]> {
  progresso?.iniciar(2);
  const rastrear = <T>(p: Promise<T>): Promise<T> => (progresso ? progresso.rastrear(p) : p);
  const [lotesSnap, histSnap] = await Promise.all([
    rastrear(getCollection("lotes")),
    rastrear(getCollection("historicoMapaTrato")),
  ]);

  progresso?.adicionarEtapas(lotesSnap.docs.length);
  const movSnaps = await Promise.all(
    lotesSnap.docs.map((loteDoc) => rastrear(getCollection("lotes", loteDoc.id, "movimentacoes")))
  );

  const lotesInfo = new Map<
    string,
    { numero: number; movimentacoes: Movimentacao[]; pesoEntrada: number }
  >();
  lotesSnap.docs.forEach((loteDoc, idx) => {
    const movimentacoes = movSnaps[idx].docs.map((m) => ({
      id: m.id,
      ...(m.data() as Omit<Movimentacao, "id">),
    }));
    lotesInfo.set(loteDoc.id, {
      numero: loteDoc.data().numero ?? 0,
      movimentacoes,
      pesoEntrada: calcularPesoMedioInicial(movimentacoes),
    });
  });

  // Agrupa entradas do historico por loteId
  const entriesPorLote = new Map<string, HistoricoEntry[]>();
  for (const hDoc of histSnap.docs) {
    const h = hDoc.data();
    const data = h.data as string | undefined;
    if (!data) continue;
    const dietaDoc = (h.dietaNome as string) ?? "";
    const msPorLote = (h.msPorLote ?? []) as MsPorLoteEntry[];
    const custoPorLote = (h.custoPorLote ?? []) as CustoPorLoteEntry[];

    const loteIds = new Set<string>([
      ...msPorLote.map((m) => m.loteId),
      ...custoPorLote.map((c) => c.loteId),
    ]);

    for (const loteId of loteIds) {
      if (!loteId) continue;
      const ms = msPorLote.find((m) => m.loteId === loteId);
      const custo = custoPorLote.find((c) => c.loteId === loteId);
      const prev = entriesPorLote.get(loteId) ?? [];
      prev.push({ data, dieta: ms?.dieta || dietaDoc || "-", ms, custo });
      entriesPorLote.set(loteId, prev);
    }
  }

  const rows: HistoricoLoteRow[] = [];

  for (const [loteId, entries] of entriesPorLote) {
    const info = lotesInfo.get(loteId);
    if (!info) continue;

    entries.sort((a, b) => a.data.localeCompare(b.data));

    let pesoAcumulado = info.pesoEntrada;
    for (const entry of entries) {
      if (entry.ms?.gmdReal != null && entry.ms.gmdReal > 0) {
        pesoAcumulado += entry.ms.gmdReal;
      }

      const quantidade = calcularQuantidadeAteData(info.movimentacoes, entry.data);
      const totalMS = entry.ms?.totalMS ?? 0;
      const previsto = entry.ms?.previsto ?? 0;
      const totalMO = entry.ms?.totalMO ?? 0;

      rows.push({
        loteId,
        loteNumero: info.numero,
        data: entry.data,
        quantidade,
        dieta: entry.dieta,
        cmsPctPV: entry.ms?.cmsRealizado ?? 0,
        gmdCalculado: entry.ms?.gmdReal ?? 0,
        consumoMS: quantidade > 0 ? totalMS / quantidade : 0,
        consumoPrevistoMO: quantidade > 0 ? previsto / quantidade : 0,
        consumoRealizadoMO: quantidade > 0 ? totalMO / quantidade : 0,
        faturamento: entry.custo?.custo ?? 0,
        evolucaoPeso: pesoAcumulado,
      });
    }
  }

  rows.sort((a, b) => a.data.localeCompare(b.data) || a.loteNumero - b.loteNumero);

  return rows;
}

const COLUNAS_RELATORIO_HISTORICO = [
  "Lote",
  "Data",
  "Quantidade",
  "Dieta",
  "CMS % PV",
  "GMD Calculado",
  "Consumo MS",
  "Consumo Previsto Ração KG MO",
  "Consumo Realizado Ração KG MO",
  "Faturamento",
  "Evolução de Peso",
];

function dataBr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

/**
 * Planilha do relatório histórico em .xlsx, no layout da planilha de controle:
 * "Lote N", data como data (29-nov), CMS em % e faturamento em R$.
 *
 * Data, "%" e "R$" são formato de célula — o valor gravado continua número, e
 * o Power BI lê como número, não como texto formatado.
 */
export function gerarXlsxRelatorioHistoricoLotes(rows: HistoricoLoteRow[]): Uint8Array {
  const linhas = rows.map((r) => [
    `Lote ${r.loteNumero}`,
    serialDataXlsx(r.data) ?? dataBr(r.data),
    r.quantidade,
    r.dieta,
    // cmsPctPV está em escala 0–100; o formato percentual do Excel espera fração
    r.cmsPctPV / 100,
    r.gmdCalculado,
    r.consumoMS,
    r.consumoPrevistoMO,
    r.consumoRealizadoMO,
    r.faturamento,
    r.evolucaoPeso,
  ]);

  return gerarXlsx({
    nome: "Relatório Histórico",
    cabecalho: COLUNAS_RELATORIO_HISTORICO,
    linhas,
    larguras: [10, 10, 12, 16, 11, 15, 13, 30, 31, 16, 18],
    formatos: [
      undefined,
      "data",
      undefined,
      undefined,
      "percentual",
      undefined,
      "decimal",
      "decimal",
      "decimal",
      "moeda",
      "decimal",
    ],
    filtro: true,
  });
}
