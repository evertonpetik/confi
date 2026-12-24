import type { RastreadorProgresso } from "@/hooks/useProgresso";
import { getCollection } from "@/services/firestoreService";
import { gerarXlsx, serialDataXlsx, type CelulaXlsx, type FormatoXlsx } from "@/services/xlsx";
import { PERDAS_COCHO_PADRAO } from "@/utils/gmdCalc";
import {
  calcularResultadoLote,
  ehVenda,
  montarDiasPorLote,
  origemDoDado,
  type DiaResultadoLote,
  type HistoricoDia,
  type MovimentacaoResultado,
  type ParametrosResultadoLote,
  type ResultadoLote,
} from "@/utils/resultadoLote";

export type LoteComEmbarque = {
  loteId: string;
  numero: number;
  produtor: string;
  categoria: string;
  raca: string;
  /** Custo operacional do cadastro do lote (R$/cab/dia); `null` = parâmetro da fazenda. */
  custoOperacional: number | null;
  movimentacoes: MovimentacaoResultado[];
  dias: DiaResultadoLote[];
};

export type DadosResultadoLotes = {
  /** Só os lotes com ao menos um embarque (saída "Venda"). */
  lotes: LoteComEmbarque[];
  /** Parâmetro `custo_operacional` (R$/cab/dia). */
  custoOperacional: number;
  /** Parâmetro `perdas_cocho` como fração. */
  perdasCocho: number;
};

export type ResultadoLoteRow = ResultadoLote & {
  loteId: string;
  numero: number;
  produtor: string;
  categoria: string;
  raca: string;
};

/**
 * @param progresso rastreador opcional: 3 etapas iniciais (lotes, historico,
 *   parametros) + 1 por lote (movimentacoes), acrescentadas quando o nº de
 *   lotes é conhecido.
 */
export async function buscarDadosResultadoLotes(
  progresso?: RastreadorProgresso
): Promise<DadosResultadoLotes> {
  progresso?.iniciar(3);
  const rastrear = <T>(p: Promise<T>): Promise<T> => (progresso ? progresso.rastrear(p) : p);
  const [lotesSnap, histSnap, parametrosSnap] = await Promise.all([
    rastrear(getCollection("lotes")),
    rastrear(getCollection("historicoMapaTrato")),
    rastrear(getCollection("parametros")),
  ]);

  progresso?.adicionarEtapas(lotesSnap.docs.length);
  const movSnaps = await Promise.all(
    lotesSnap.docs.map((loteDoc) => rastrear(getCollection("lotes", loteDoc.id, "movimentacoes")))
  );

  const lotes: LoteComEmbarque[] = [];
  lotesSnap.docs.forEach((loteDoc, idx) => {
    const movimentacoes = movSnaps[idx].docs.map((m) => m.data() as MovimentacaoResultado);
    if (!movimentacoes.some(ehVenda)) return;
    const d = loteDoc.data();
    lotes.push({
      loteId: loteDoc.id,
      numero: d.numero ?? 0,
      produtor: d.produtor ?? "",
      categoria: d.categoria ?? "",
      raca: d.raca ?? "",
      custoOperacional: typeof d.custoOperacional === "number" ? d.custoOperacional : null,
      movimentacoes,
      dias: [],
    });
  });

  const porId = new Map(lotes.map((l) => [l.loteId, l]));
  const diasPorLote = montarDiasPorLote(
    histSnap.docs.map((h) => h.data() as HistoricoDia),
    (loteId) => porId.get(loteId)?.movimentacoes
  );
  for (const lote of lotes) lote.dias = diasPorLote.get(lote.loteId) ?? [];
  lotes.sort((a, b) => a.numero - b.numero);

  const parametro = (descricao: string) => {
    const doc = parametrosSnap.docs.find((p) => p.data().descricao === descricao);
    return doc ? Number(doc.data().valor) : NaN;
  };
  const custoOp = parametro("custo_operacional");
  const perdasPct = parametro("perdas_cocho");

  return {
    lotes,
    custoOperacional: custoOp > 0 ? custoOp : 0,
    perdasCocho: perdasPct >= 0 && perdasPct < 100 ? perdasPct / 100 : PERDAS_COCHO_PADRAO,
  };
}

export function montarLinhasResultado(
  lotes: LoteComEmbarque[],
  params: ParametrosResultadoLote
): ResultadoLoteRow[] {
  const linhas: ResultadoLoteRow[] = [];
  for (const lote of lotes) {
    const resultado = calcularResultadoLote(lote, lote.dias, params);
    if (!resultado) continue;
    linhas.push({
      ...resultado,
      loteId: lote.loteId,
      numero: lote.numero,
      produtor: lote.produtor,
      categoria: lote.categoria,
      raca: lote.raca,
    });
  }
  return linhas;
}

type ColunaXlsx = {
  titulo: string;
  largura: number;
  formato?: FormatoXlsx;
  valor: (r: ResultadoLoteRow) => CelulaXlsx;
};

function arred(valor: number, casas: number): number {
  const f = 10 ** casas;
  return Math.round(valor * f) / f;
}

function dataBr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

const ORIGEM_CARCACA = { informado: "Informada", estimado: "Estimada", parcial: "Parte estimada" };
const ORIGEM_PRECO = { informado: "Informado", estimado: "Parâmetro", parcial: "Parte informado" };

const COLUNAS_XLSX: ColunaXlsx[] = [
  { titulo: "Lote", largura: 10, valor: (r) => `Lote ${r.numero}` },
  { titulo: "Produtor", largura: 24, valor: (r) => r.produtor },
  { titulo: "Categoria", largura: 16, valor: (r) => r.categoria },
  { titulo: "Raça", largura: 14, valor: (r) => r.raca },
  { titulo: "Situação", largura: 12, valor: (r) => (r.encerrado ? "Encerrado" : "Parcial") },
  { titulo: "Data inicial", largura: 12, formato: "data", valor: (r) => serialDataXlsx(r.dataInicial) ?? dataBr(r.dataInicial) },
  { titulo: "Data final", largura: 12, formato: "data", valor: (r) => serialDataXlsx(r.dataFinal) ?? dataBr(r.dataFinal) },
  { titulo: "Dias de cocho", largura: 13, valor: (r) => arred(r.diasCocho, 1) },
  { titulo: "Diárias", largura: 10, valor: (r) => r.diarias },
  { titulo: "Animais entrados", largura: 16, valor: (r) => r.qtdEntrada },
  { titulo: "Animais abatidos", largura: 16, valor: (r) => r.qtdAbatida },
  { titulo: "Mortes", largura: 9, valor: (r) => r.qtdMortes },
  { titulo: "Mortalidade", largura: 12, formato: "percentual", valor: (r) => r.mortalidade },
  { titulo: "Outras saídas", largura: 13, valor: (r) => r.qtdOutrasSaidas },
  { titulo: "Saldo no lote", largura: 13, valor: (r) => r.saldo },
  { titulo: "Peso entrada (kg)", largura: 17, formato: "decimal", valor: (r) => r.pesoEntrada },
  { titulo: "Peso saída (kg)", largura: 16, formato: "decimal", valor: (r) => r.pesoSaida },
  { titulo: "Ganho de peso (kg/cab)", largura: 21, formato: "decimal", valor: (r) => r.ganhoPeso },
  { titulo: "GMD real (kg/dia)", largura: 17, valor: (r) => arred(r.gmd, 3) },
  { titulo: "GMD pelo consumo (kg/dia)", largura: 24, valor: (r) => arred(r.gmdConsumo, 3) },
  { titulo: "Desvio do GMD (kg/dia)", largura: 21, valor: (r) => arred(r.desvioGmd, 3) },
  { titulo: "CMS (kg/cab/dia)", largura: 16, formato: "decimal", valor: (r) => r.cmsKgCab },
  { titulo: "CMS % PV", largura: 10, formato: "percentual", valor: (r) => r.cmsPctPV },
  { titulo: "Consumo MO (kg/cab/dia)", largura: 22, formato: "decimal", valor: (r) => r.consumoMOKgCab },
  { titulo: "Realizado ÷ previsto", largura: 19, formato: "percentual", valor: (r) => r.realizadoPrevisto },
  { titulo: "Perdas de cocho", largura: 15, formato: "percentual", valor: (r) => r.perdas },
  { titulo: "Conversão alimentar (kg MS/kg ganho)", largura: 33, formato: "decimal", valor: (r) => r.conversaoAlimentar },
  { titulo: "Eficiência alimentar (kg ganho/kg MS)", largura: 33, valor: (r) => arred(r.eficienciaAlimentar, 4) },
  { titulo: "Custo alimentar (R$)", largura: 19, formato: "moeda", valor: (r) => r.custoAlimentar },
  { titulo: "Custo operacional (R$)", largura: 21, formato: "moeda", valor: (r) => r.custoOperacional },
  { titulo: "Custo total (R$)", largura: 17, formato: "moeda", valor: (r) => r.custoTotal },
  { titulo: "Custo da diária (R$)", largura: 19, formato: "moeda", valor: (r) => r.custoDiaria },
  { titulo: "Diária só alimento (R$)", largura: 21, formato: "moeda", valor: (r) => r.custoDiariaAlimento },
  { titulo: "Custo por cabeça (R$)", largura: 20, formato: "moeda", valor: (r) => r.custoCab },
  { titulo: "Custo por kg de ganho (R$)", largura: 24, formato: "moeda", valor: (r) => r.custoKgGanho },
  { titulo: "Custo do kg de MS (R$)", largura: 21, formato: "moeda", valor: (r) => r.custoKgMS },
  { titulo: "Rend. carcaça entrada", largura: 20, formato: "percentual", valor: (r) => r.rendimentoEntrada },
  { titulo: "Rend. carcaça saída", largura: 19, formato: "percentual", valor: (r) => r.rendimentoSaida },
  { titulo: "Peso de carcaça (kg)", largura: 19, formato: "decimal", valor: (r) => r.pesoCarcaca },
  { titulo: "Origem da carcaça", largura: 17, valor: (r) => ORIGEM_CARCACA[origemDoDado(r.fracaoCarcacaInformada)] },
  { titulo: "@ produzidas por cabeça", largura: 22, formato: "decimal", valor: (r) => r.arrobasProduzidas },
  { titulo: "Ganho de carcaça (kg/dia)", largura: 23, valor: (r) => arred(r.ganhoCarcacaDia, 3) },
  { titulo: "Rendimento do ganho", largura: 19, formato: "percentual", valor: (r) => r.rendimentoGanho },
  { titulo: "kg MS por @ produzida", largura: 21, formato: "decimal", valor: (r) => r.conversaoMSArroba },
  { titulo: "Custo da @ produzida (R$)", largura: 23, formato: "moeda", valor: (r) => r.custoArrobaProduzida },
];

const COLUNAS_XLSX_FINANCEIRO: ColunaXlsx[] = [
  { titulo: "Valor da @ (R$)", largura: 15, formato: "moeda", valor: (r) => r.precoArroba },
  { titulo: "Origem do valor da @", largura: 19, valor: (r) => (r.precoArroba > 0 ? ORIGEM_PRECO[origemDoDado(r.fracaoPrecoInformado)] : "") },
  { titulo: "Valor de venda (R$/cab)", largura: 22, formato: "moeda", valor: (r) => r.valorVendaCab },
  { titulo: "Receita do ganho (R$/cab)", largura: 24, formato: "moeda", valor: (r) => r.receitaCab },
  { titulo: "Lucro (R$/cab)", largura: 15, formato: "moeda", valor: (r) => r.lucroCab },
  { titulo: "Margem", largura: 10, formato: "percentual", valor: (r) => r.margem },
  { titulo: "Margem ao mês", largura: 14, formato: "percentual", valor: (r) => r.margemMes },
];

/**
 * Resultado dos lotes em .xlsx, uma linha por lote. As colunas financeiras só
 * entram quando algum lote tem valor da arroba (do embarque ou dos parâmetros).
 */
export function gerarXlsxResultadoLotes(rows: ResultadoLoteRow[], comFinanceiro: boolean): Uint8Array {
  const colunas = comFinanceiro ? [...COLUNAS_XLSX, ...COLUNAS_XLSX_FINANCEIRO] : COLUNAS_XLSX;
  return gerarXlsx({
    nome: "Resultado Lote",
    cabecalho: colunas.map((c) => c.titulo),
    linhas: rows.map((r) => colunas.map((c) => c.valor(r))),
    larguras: colunas.map((c) => c.largura),
    formatos: colunas.map((c) => c.formato),
    filtro: true,
  });
}
