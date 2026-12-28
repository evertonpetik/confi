/**
 * Dados da tela Boitel: custos de cobrança e recebimentos dos lotes de boitel.
 *
 * Ficam fora do documento do lote, em `boitel/{loteId}` (+ subcoleção
 * `recebimentos`), para a tela Lotes não carregar valores que só alguns
 * usuários podem ver.
 */
import type { RastreadorProgresso } from "@/hooks/useProgresso";
import {
  addDocument,
  deleteDocument,
  fsOrderBy,
  getCollection,
  queryCollection,
  setDocument,
  updateDocument,
} from "@/services/firestoreService";
import {
  calcularCobrancaBoitel,
  modalidadeDoLote,
  type CobrancaBoitel,
  type MovimentacaoBoitel,
} from "@/utils/cobrancaBoitel";
import { custoOperacionalDoLote } from "@/utils/loteCalcCore";

export type ConfigBoitel = {
  /** R$/cab/dia, somado à diária. */
  custoBoitel: number;
  /** R$/dia do lote inteiro. */
  custoAdicionalDia: number;
  /** Parcela acordada do custo boitel (R$/cab/dia), informativa; `null` = não informada. */
  custoBoitelAcordado: number | null;
};

export const CONFIG_BOITEL_VAZIA: ConfigBoitel = {
  custoBoitel: 0,
  custoAdicionalDia: 0,
  custoBoitelAcordado: null,
};

export type RecebimentoBoitel = {
  id: string;
  data: string; // yyyy-mm-dd
  valor: number;
  observacao: string;
};

export type RecebimentoDados = Omit<RecebimentoBoitel, "id">;

export type LoteBoitel = {
  loteId: string;
  numero: number;
  produtor: string;
  categoria: string;
  raca: string;
  piqueteNome: string;
  ativo: boolean;
  /** Custo operacional que vale para o lote (R$/cab/dia). */
  custoOperacional: number;
  /** O custo operacional veio do cadastro do lote (e não do parâmetro da fazenda). */
  custoOperacionalProprio: boolean;
  /** Comida do período (R$): soma do `custoPorLote` do histórico de trato. */
  custoAlimentar: number;
  movimentacoes: MovimentacaoBoitel[];
  config: ConfigBoitel;
  recebimentos: RecebimentoBoitel[];
};

export type DadosBoitel = {
  /** Só os lotes de modalidade Boitel. */
  lotes: LoteBoitel[];
  /** Parâmetro `custo_operacional` da fazenda (R$/cab/dia). */
  custoOperacionalPadrao: number;
};

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Cobrança do lote até `hoje`; `config` permite simular custos ainda não gravados. */
export function cobrancaDoLote(
  lote: LoteBoitel,
  hoje: string,
  config: ConfigBoitel = lote.config
): CobrancaBoitel {
  return calcularCobrancaBoitel(
    lote.movimentacoes,
    lote.custoAlimentar,
    {
      custoOperacional: lote.custoOperacional,
      custoBoitel: config.custoBoitel,
      custoAdicionalDia: config.custoAdicionalDia,
      custoBoitelAcordado: config.custoBoitelAcordado ?? 0,
    },
    lote.recebimentos.reduce((a, r) => a + r.valor, 0),
    hoje
  );
}

function lerConfig(dados: any): ConfigBoitel {
  const acordado = numero(dados?.custoBoitelAcordado);
  return {
    custoBoitel: numero(dados?.custoBoitel),
    custoAdicionalDia: numero(dados?.custoAdicionalDia),
    custoBoitelAcordado: acordado > 0 ? acordado : null,
  };
}

function lerRecebimento(id: string, dados: any): RecebimentoBoitel {
  return {
    id,
    data: String(dados?.data ?? ""),
    valor: Number(dados?.valor) || 0,
    observacao: String(dados?.observacao ?? ""),
  };
}

/**
 * @param progresso rastreador opcional: 4 etapas iniciais (lotes, historico,
 *   parametros, boitel) + 2 por lote de boitel (movimentacoes, recebimentos),
 *   acrescentadas quando o nº de lotes é conhecido.
 */
export async function buscarDadosBoitel(progresso?: RastreadorProgresso): Promise<DadosBoitel> {
  progresso?.iniciar(4);
  const rastrear = <T>(p: Promise<T>): Promise<T> => (progresso ? progresso.rastrear(p) : p);
  const [lotesSnap, histSnap, parametrosSnap, boitelSnap] = await Promise.all([
    rastrear(getCollection("lotes")),
    rastrear(getCollection("historicoMapaTrato")),
    rastrear(getCollection("parametros")),
    rastrear(getCollection("boitel")),
  ]);

  const custoOpDoc = parametrosSnap.docs.find((p) => p.data().descricao === "custo_operacional");
  const custoOperacionalPadrao = numero(custoOpDoc?.data().valor);

  const lotesBoitel = lotesSnap.docs.filter((d) => modalidadeDoLote(d.data().modalidade) === "boitel");
  progresso?.adicionarEtapas(lotesBoitel.length * 2);
  const [movSnaps, recSnaps] = await Promise.all([
    Promise.all(lotesBoitel.map((d) => rastrear(getCollection("lotes", d.id, "movimentacoes")))),
    Promise.all(lotesBoitel.map((d) => rastrear(listarRecebimentos(d.id)))),
  ]);

  const custoAlimentar = new Map<string, number>();
  for (const h of histSnap.docs) {
    const custoPorLote = (h.data().custoPorLote ?? []) as { loteId?: string; custo?: number }[];
    for (const c of custoPorLote) {
      if (!c.loteId) continue;
      custoAlimentar.set(c.loteId, (custoAlimentar.get(c.loteId) ?? 0) + (Number(c.custo) || 0));
    }
  }
  const configPorLote = new Map(boitelSnap.docs.map((d) => [d.id, lerConfig(d.data())]));

  const lotes: LoteBoitel[] = lotesBoitel.map((loteDoc, idx) => {
    const d = loteDoc.data();
    return {
      loteId: loteDoc.id,
      numero: d.numero ?? 0,
      produtor: d.produtor ?? "",
      categoria: d.categoria ?? "",
      raca: d.raca ?? "",
      piqueteNome: d.piqueteNome ?? "",
      ativo: d.ativo ?? true,
      custoOperacional: custoOperacionalDoLote(d.custoOperacional, custoOperacionalPadrao),
      custoOperacionalProprio: typeof d.custoOperacional === "number",
      custoAlimentar: custoAlimentar.get(loteDoc.id) ?? 0,
      movimentacoes: movSnaps[idx].docs.map((m) => ({
        evento: String(m.data().evento ?? ""),
        data: String(m.data().data ?? ""),
        quantidade: Number(m.data().quantidade) || 0,
      })),
      config: configPorLote.get(loteDoc.id) ?? CONFIG_BOITEL_VAZIA,
      recebimentos: recSnaps[idx],
    };
  });
  lotes.sort((a, b) => a.numero - b.numero);

  return { lotes, custoOperacionalPadrao };
}

export async function salvarConfigBoitel(loteId: string, config: ConfigBoitel): Promise<void> {
  await setDocument(
    ["boitel"],
    loteId,
    {
      custoBoitel: config.custoBoitel,
      custoAdicionalDia: config.custoAdicionalDia,
      custoBoitelAcordado: config.custoBoitelAcordado,
      atualizadoEm: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function listarRecebimentos(loteId: string): Promise<RecebimentoBoitel[]> {
  const snap = await queryCollection(["boitel", loteId, "recebimentos"], [fsOrderBy("data", "asc")]);
  return snap.docs.map((d) => lerRecebimento(d.id, d.data()));
}

export async function adicionarRecebimento(loteId: string, dados: RecebimentoDados): Promise<void> {
  await addDocument(["boitel", loteId, "recebimentos"], {
    data: dados.data,
    valor: dados.valor,
    observacao: dados.observacao.trim(),
    criadoEm: new Date().toISOString(),
  });
}

export async function atualizarRecebimento(
  loteId: string,
  recebimentoId: string,
  dados: RecebimentoDados
): Promise<void> {
  await updateDocument(["boitel", loteId, "recebimentos"], recebimentoId, {
    data: dados.data,
    valor: dados.valor,
    observacao: dados.observacao.trim(),
  });
}

export async function excluirRecebimento(loteId: string, recebimentoId: string): Promise<void> {
  await deleteDocument(["boitel", loteId, "recebimentos"], recebimentoId);
}

/** Apaga os custos e os recebimentos do lote — chamado quando o lote é excluído. */
export async function excluirDadosBoitel(loteId: string): Promise<void> {
  const recebimentos = await getCollection("boitel", loteId, "recebimentos");
  for (const r of recebimentos.docs) {
    await deleteDocument(["boitel", loteId, "recebimentos"], r.id);
  }
  await deleteDocument(["boitel"], loteId);
}
