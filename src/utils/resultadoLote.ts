/**
 * Resultado do lote: indicadores zootécnicos e econômicos de um lote com
 * embarque realizado, no modelo da aba "Pesagens" da planilha de controle.
 * Sem dependência de React Native nem do Firestore.
 *
 * As letras entre parênteses nos comentários são as colunas da aba "Pesagens".
 */
import { calcQtdNaData, custoOperacionalDoLote } from "@/utils/loteCalcCore";

export type MovimentacaoResultado = {
  evento: "Entrada" | "Saida";
  /** Tipo da movimentação ("Venda", "Morte", "Transferência"...). */
  movimentacao: string;
  data: string; // yyyy-mm-dd
  quantidade: number;
  pesoMedio: number;
  /** Peso médio de carcaça do embarque (kg/cab) — opcional, só na saída "Venda". */
  pesoCarcaca?: number | null;
  /** Valor recebido pela arroba (R$) — opcional, só na saída "Venda". */
  valorArroba?: number | null;
};

/** Consumo e custo de um lote em um dia de trato, já por cabeça. */
export type DiaResultadoLote = {
  data: string; // yyyy-mm-dd
  /** Animais no lote no dia (movimentações com data ≤ dia). */
  cabecas: number;
  /** Animais que saíram do lote no dia. */
  saidas: number;
  /** Custo da alimentação do lote no dia (R$). */
  custo: number;
  /** kg de MS por cabeça. */
  cmsKgCab: number;
  /** kg de MO realizados por cabeça. */
  moKgCab: number;
  /** kg de MO previstos por cabeça. */
  previstoKgCab: number;
  /** GMD calculado pelo consumo do dia (kg/cab). */
  gmdConsumo: number;
};

export type MsHistorico = {
  loteId: string;
  totalMO?: number;
  previsto?: number;
  totalMS?: number;
  gmdReal?: number;
  /** Só no histórico migrado da planilha — ver `montarDiasPorLote`. */
  cmsKgCabDia?: number;
};

export type CustoHistorico = {
  loteId: string;
  custo?: number;
};

export type HistoricoDia = {
  data?: string;
  msPorLote?: MsHistorico[];
  custoPorLote?: CustoHistorico[];
};

export type ParametrosResultadoLote = {
  /** Parâmetro `custo_operacional` (R$/cab/dia). */
  custoOperacional: number;
  /** Fração do consumo perdida no cocho (parâmetro `perdas_cocho` ÷ 100). */
  perdasCocho: number;
  /** Rendimento de carcaça na entrada (fração). */
  rendimentoEntrada: number;
  /** Rendimento de carcaça no abate, machos (fração) — para o embarque sem peso de carcaça. */
  rendimentoSaidaMachos: number;
  /** Rendimento de carcaça no abate, fêmeas (fração) — para o embarque sem peso de carcaça. */
  rendimentoSaidaFemeas: number;
  /** Preço de venda da arroba (R$) para o embarque sem valor informado; 0 = sem preço. */
  precoArroba: number;
  /** Dia até onde contam as diárias do lote que ainda tem animais (yyyy-mm-dd). */
  hoje: string;
};

/** Valores da planilha de controle (aba "Pesagens": N, AK3 e AK2). */
export const RENDIMENTO_ENTRADA_PADRAO = 0.5;
export const RENDIMENTO_SAIDA_MACHOS_PADRAO = 0.54;
export const RENDIMENTO_SAIDA_FEMEAS_PADRAO = 0.51;

export const KG_POR_ARROBA = 15;

/**
 * Acima desta fração do lote saindo no dia, o consumo por cabeça do dia não
 * vale: a quantidade do dia já desconta quem saiu, e o trato dado antes do
 * embarque fica dividido por poucos animais (na planilha, o dia do embarque do
 * Lote 1 marca 410 kg de MS por cabeça).
 */
export const FRACAO_SAIDA_DISTORCE_CONSUMO = 0.1;

/**
 * Consumo de MS por cabeça acima desta fração do peso de saída não é consumo de
 * verdade — é trato dividido pela quantidade errada de animais (sobra de lote
 * já embarcado, movimentação lançada com atraso).
 */
export const CMS_MAXIMO_FRACAO_PESO_SAIDA = 0.04;

/**
 * Faixa aceita para o peso de carcaça informado no embarque, como fração do
 * peso vivo. Fora dela o valor é erro de digitação (peso total do lote, peso
 * vivo no lugar da carcaça, arrobas no lugar de kg).
 */
export const RENDIMENTO_CARCACA_MINIMO = 0.35;
export const RENDIMENTO_CARCACA_MAXIMO = 0.7;

export type EmbarqueLote = {
  data: string;
  quantidade: number;
  pesoMedio: number;
  /** Peso de carcaça por cabeça (kg): o informado no embarque ou o estimado pelo rendimento. */
  pesoCarcaca: number;
  carcacaInformada: boolean;
  /** Valor da arroba (R$): o informado no embarque ou o preço dos parâmetros; 0 = sem preço. */
  valorArroba: number;
  valorInformado: boolean;
};

export type OrigemDado = "informado" | "estimado" | "parcial";

/** Classifica a fração dos animais abatidos que tem o dado informado no embarque. */
export function origemDoDado(fracaoInformada: number): OrigemDado {
  if (fracaoInformada >= 1) return "informado";
  return fracaoInformada > 0 ? "parcial" : "estimado";
}

export type ResultadoLote = {
  // Animais
  qtdEntrada: number;
  /** Animais embarcados para abate — saídas "Venda" (K). */
  qtdAbatida: number;
  qtdMortes: number;
  /** Saídas que não são venda nem morte (transferência, não adaptação...). */
  qtdOutrasSaidas: number;
  /** Animais que ainda estão no lote. */
  saldo: number;
  /** Mortes ÷ animais entrados (fração). */
  mortalidade: number;
  encerrado: boolean;
  embarques: EmbarqueLote[];

  // Período e peso
  /** Data média das entradas, ponderada pela quantidade (E). */
  dataInicial: string;
  /** Data média dos embarques, ponderada pela quantidade (G). */
  dataFinal: string;
  /** Dias entre a data inicial e a final (L). */
  diasCocho: number;
  /** Cabeças-dia do lote (M). */
  diarias: number;
  pesoEntrada: number; // F
  pesoSaida: number; // H
  /** Ganho de peso vivo por cabeça no período (H − F). */
  ganhoPeso: number;
  /** GMD real: do peso de entrada ao peso de embarque (J). */
  gmd: number;

  // Consumo e eficiência
  /** Dias de trato que entram nas médias de consumo — ver `consumoDoDiaVale`. */
  diasComConsumo: number;
  /** Média dos consumos diários, kg MS/cab/dia (P). */
  cmsKgCab: number;
  /** CMS médio ÷ peso médio do período, fração (Q). */
  cmsPctPV: number;
  consumoMOKgCab: number;
  consumoPrevistoMOKgCab: number;
  /** MO realizada ÷ MO prevista nos dias com as duas (1 = igual ao previsto). */
  realizadoPrevisto: number;
  /** Fração de perdas de cocho usada na conversão (R). */
  perdas: number;
  /** kg de MS consumida por kg de ganho de peso vivo (S). */
  conversaoAlimentar: number;
  /** kg de ganho por kg de MS consumida (V). */
  eficienciaAlimentar: number;
  /** Média do GMD calculado pelo consumo diário (AM). */
  gmdConsumo: number;
  /** GMD pelo consumo − GMD real. */
  desvioGmd: number;

  // Custos
  custoAlimentar: number; // X
  custoOperacional: number; // Y
  custoTotal: number;
  /** (alimentar + operacional) ÷ diárias (Z). */
  custoDiaria: number;
  /** Custo alimentar ÷ diárias (AA). */
  custoDiariaAlimento: number;
  /** Custo do lote que cabe aos abatidos ÷ abatidos (AC). */
  custoCab: number;
  custoKgGanho: number;
  custoKgMS: number;

  // Carcaça — a de entrada é sempre estimada pelo rendimento; a de saída é a
  // informada no embarque, ou a estimada quando o embarque não tem o peso
  rendimentoEntrada: number;
  /** Peso de carcaça ÷ peso de saída (O). */
  rendimentoSaida: number;
  /** Média dos embarques, ponderada pela quantidade (I). */
  pesoCarcaca: number;
  /** Fração dos abatidos com peso de carcaça informado no embarque. */
  fracaoCarcacaInformada: number;
  arrobasEntrada: number;
  arrobasSaida: number;
  /** Arrobas de carcaça produzidas por cabeça (T). */
  arrobasProduzidas: number;
  /** Ganho de carcaça por dia, kg (AR). */
  ganhoCarcacaDia: number;
  /** Ganho de carcaça ÷ ganho de peso vivo (fração). */
  rendimentoGanho: number;
  /** kg de MS por arroba produzida (U). */
  conversaoMSArroba: number;
  /** Custo por cabeça ÷ arrobas produzidas (AB). */
  custoArrobaProduzida: number;

  // Financeiro — só com valor da arroba (do embarque ou dos parâmetros)
  /** Valor médio da arroba dos embarques, ponderado pelas arrobas; 0 = sem preço (AE). */
  precoArroba: number;
  /** Fração dos abatidos com valor da arroba informado no embarque. */
  fracaoPrecoInformado: number;
  /** Preço × arrobas no abate. */
  valorVendaCab: number;
  /** Preço × arrobas produzidas (AF). */
  receitaCab: number;
  /** (Preço − custo da arroba produzida) × arrobas produzidas (AJ). */
  lucroCab: number;
  /** Lucro ÷ receita da carcaça inteira (AH). */
  margem: number;
  /** Margem ÷ dias de cocho × 30,5 (AI). */
  margemMes: number;
};

const DIA_MS = 86_400_000;

function diaDe(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DIA_MS;
}

function isoDe(dia: number): string {
  return Number.isFinite(dia) ? new Date(Math.round(dia) * DIA_MS).toISOString().slice(0, 10) : "";
}

function normalizar(texto: string): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

/** A saída "Venda" é o embarque para abate — mesma convenção da planilha. */
export function ehVenda(mov: Pick<MovimentacaoResultado, "evento" | "movimentacao">): boolean {
  return mov.evento === "Saida" && normalizar(mov.movimentacao) === "VENDA";
}

export function ehMorte(mov: Pick<MovimentacaoResultado, "evento" | "movimentacao">): boolean {
  return mov.evento === "Saida" && normalizar(mov.movimentacao).includes("MORTE");
}

/** Novilhas e vacas usam o rendimento de carcaça de fêmeas. */
export function ehFemea(categoria: string): boolean {
  const c = normalizar(categoria);
  return c.includes("NOVILHA") || c.includes("VACA") || c.includes("FEMEA");
}

function dividir(a: number, b: number): number {
  return b > 0 && Number.isFinite(a / b) ? a / b : 0;
}

function media(valores: number[]): number {
  return valores.length > 0 ? valores.reduce((a, v) => a + v, 0) / valores.length : 0;
}

/** Média de `valor` ponderada pela quantidade das movimentações. */
function mediaPonderada(movs: MovimentacaoResultado[], valor: (m: MovimentacaoResultado) => number): number {
  let soma = 0;
  let qtd = 0;
  for (const m of movs) {
    const v = valor(m);
    if (!Number.isFinite(v)) continue;
    soma += v * m.quantidade;
    qtd += m.quantidade;
  }
  return qtd > 0 ? soma / qtd : NaN;
}

/**
 * O consumo por cabeça do dia entra nas médias do lote: houve consumo, o dia
 * não teve saída grande de animais (`FRACAO_SAIDA_DISTORCE_CONSUMO`) e o valor
 * é plausível para o peso do lote (`CMS_MAXIMO_FRACAO_PESO_SAIDA`). O custo do
 * dia conta de qualquer forma.
 */
export function consumoDoDiaVale(dia: DiaResultadoLote, pesoSaida: number): boolean {
  if (!(dia.cmsKgCab > 0)) return false;
  if (pesoSaida > 0 && dia.cmsKgCab > pesoSaida * CMS_MAXIMO_FRACAO_PESO_SAIDA) return false;
  const noInicioDoDia = dia.cabecas + dia.saidas;
  return dia.saidas <= 0 || dia.saidas / noInicioDoDia <= FRACAO_SAIDA_DISTORCE_CONSUMO;
}

/**
 * Dias de trato de cada lote, por cabeça, a partir do `historicoMapaTrato`.
 *
 * O histórico tem duas origens com unidades diferentes em `msPorLote`:
 * - dias gravados pelo app: `totalMS`, `totalMO` e `previsto` são do lote
 *   inteiro, e viram valor por cabeça dividindo pelos animais do dia;
 * - dias migrados da planilha (têm `cmsKgCabDia`): `totalMO` e `previsto` já
 *   estão por cabeça, e o consumo de MS por cabeça é o `cmsKgCabDia`.
 *
 * Quando o piquete do lote está em dois roteiros no mesmo dia, o lote aparece
 * em dois documentos, cada um com o consumo do lote inteiro: vale o de maior
 * MO realizada, e os custos somam.
 */
export function montarDiasPorLote(
  historico: HistoricoDia[],
  movimentacoesDoLote: (loteId: string) => MovimentacaoResultado[] | undefined
): Map<string, DiaResultadoLote[]> {
  const bruto = new Map<string, Map<string, { ms?: MsHistorico; custo: number }>>();
  const diaDoLote = (loteId: string, data: string) => {
    let dias = bruto.get(loteId);
    if (!dias) bruto.set(loteId, (dias = new Map()));
    let dia = dias.get(data);
    if (!dia) dias.set(data, (dia = { custo: 0 }));
    return dia;
  };

  for (const h of historico) {
    if (!h.data) continue;
    for (const ms of h.msPorLote ?? []) {
      if (!ms.loteId) continue;
      const dia = diaDoLote(ms.loteId, h.data);
      if (!dia.ms || (ms.totalMO ?? 0) > (dia.ms.totalMO ?? 0)) dia.ms = ms;
    }
    for (const c of h.custoPorLote ?? []) {
      if (!c.loteId) continue;
      diaDoLote(c.loteId, h.data).custo += c.custo ?? 0;
    }
  }

  const resultado = new Map<string, DiaResultadoLote[]>();
  for (const [loteId, dias] of bruto) {
    const movs = movimentacoesDoLote(loteId);
    if (!movs) continue;
    const lista: DiaResultadoLote[] = [];
    for (const [data, { ms, custo }] of dias) {
      const cabecas = calcQtdNaData(movs, data);
      const porCabeca = ms?.cmsKgCabDia != null;
      const divisor = porCabeca ? 1 : cabecas;
      lista.push({
        data,
        cabecas,
        saidas: movs.reduce((a, m) => (m.evento === "Saida" && m.data === data ? a + m.quantidade : a), 0),
        custo,
        cmsKgCab: porCabeca ? ms?.cmsKgCabDia ?? 0 : dividir(ms?.totalMS ?? 0, divisor),
        moKgCab: dividir(ms?.totalMO ?? 0, divisor),
        previstoKgCab: dividir(ms?.previsto ?? 0, divisor),
        gmdConsumo: ms?.gmdReal ?? 0,
      });
    }
    lista.sort((a, b) => a.data.localeCompare(b.data));
    resultado.set(loteId, lista);
  }
  return resultado;
}

/**
 * Indicadores de um lote. `null` se o lote não tem entrada ou não tem embarque
 * (saída "Venda") — sem peso de saída não há resultado a apurar.
 */
export function calcularResultadoLote(
  lote: {
    categoria: string;
    movimentacoes: MovimentacaoResultado[];
    /** Custo operacional do cadastro do lote (R$/cab/dia); sem ele vale `params.custoOperacional`. */
    custoOperacional?: number | null;
  },
  dias: DiaResultadoLote[],
  params: ParametrosResultadoLote
): ResultadoLote | null {
  const movs = lote.movimentacoes.filter((m) => m.quantidade > 0 && Number.isFinite(diaDe(m.data)));
  const entradas = movs.filter((m) => m.evento === "Entrada");
  const vendas = movs.filter(ehVenda);
  const qtdEntrada = entradas.reduce((a, m) => a + m.quantidade, 0);
  const qtdAbatida = vendas.reduce((a, m) => a + m.quantidade, 0);
  if (qtdEntrada <= 0 || qtdAbatida <= 0) return null;

  const qtdMortes = movs.filter(ehMorte).reduce((a, m) => a + m.quantidade, 0);
  const qtdSaidas = movs.filter((m) => m.evento === "Saida").reduce((a, m) => a + m.quantidade, 0);
  const saldo = qtdEntrada - qtdSaidas;

  // Período e peso
  const diaInicial = mediaPonderada(entradas, (m) => diaDe(m.data));
  const diaFinal = mediaPonderada(vendas, (m) => diaDe(m.data));
  const diasCocho = Math.max(0, diaFinal - diaInicial);
  const pesoEntrada = mediaPonderada(entradas, (m) => m.pesoMedio) || 0;
  const pesoSaida = mediaPonderada(vendas, (m) => m.pesoMedio) || 0;
  const ganhoPeso = pesoSaida - pesoEntrada;
  const gmd = dividir(ganhoPeso, diasCocho);

  // Diárias: cada animal conta do dia em que entra até a véspera do dia em que
  // sai. Com saldo no lote, conta até hoje.
  const ultimoDia = Math.max(diaDe(params.hoje) || 0, ...movs.map((m) => diaDe(m.data)));
  const diarias = movs.reduce(
    (a, m) => a + (ultimoDia - diaDe(m.data)) * (m.evento === "Entrada" ? m.quantidade : -m.quantidade),
    0
  );

  // Consumo
  const diasConsumo = dias.filter((d) => consumoDoDiaVale(d, pesoSaida));
  const cmsKgCab = media(diasConsumo.map((d) => d.cmsKgCab));
  const cmsPctPV = dividir(cmsKgCab, (pesoEntrada + pesoSaida) / 2);
  const diasComPrevisto = diasConsumo.filter((d) => d.moKgCab > 0 && d.previstoKgCab > 0 && d.cabecas > 0);
  const realizadoPrevisto = dividir(
    diasComPrevisto.reduce((a, d) => a + d.moKgCab * d.cabecas, 0),
    diasComPrevisto.reduce((a, d) => a + d.previstoKgCab * d.cabecas, 0)
  );
  const diasComCustoMS = diasConsumo.filter((d) => d.custo > 0 && d.cabecas > 0);
  const custoKgMS = dividir(
    diasComCustoMS.reduce((a, d) => a + d.custo, 0),
    diasComCustoMS.reduce((a, d) => a + d.cmsKgCab * d.cabecas, 0)
  );
  const perdas = params.perdasCocho >= 0 && params.perdasCocho < 1 ? params.perdasCocho : 0;
  const cmsEfetivo = cmsKgCab * (1 - perdas);
  const conversaoAlimentar = gmd > 0 ? dividir(cmsEfetivo, gmd) : 0;
  const eficienciaAlimentar = gmd > 0 ? dividir(gmd, cmsEfetivo) : 0;
  // Dias de consumo sem ganho (adaptação) entram na média, como na planilha
  const gmdConsumo = media(diasConsumo.map((d) => Math.max(0, d.gmdConsumo)));

  // Custos
  const custoAlimentar = dias.reduce((a, d) => a + d.custo, 0);
  const custoOperacional = diarias * custoOperacionalDoLote(lote.custoOperacional, params.custoOperacional);
  const custoTotal = custoAlimentar + custoOperacional;
  // Custo por cabeça abatida: o custo do lote na proporção das diárias dos
  // abatidos e dos mortos. Quem saiu por outro motivo ou ainda está no lote
  // leva a parte dele — estimada da data inicial até a saída (ou até hoje).
  const qtdOutrasSaidas = qtdSaidas - qtdAbatida - qtdMortes;
  const diariasDeOutros =
    movs
      .filter((m) => m.evento === "Saida" && !ehVenda(m) && !ehMorte(m))
      .reduce((a, m) => a + m.quantidade * Math.max(0, diaDe(m.data) - diaInicial), 0) +
    Math.max(0, saldo) * Math.max(0, ultimoDia - diaInicial);
  const fracaoAbatidos = diarias > 0 ? Math.min(1, Math.max(0, 1 - diariasDeOutros / diarias)) : 0;
  const custoCab = dividir(custoTotal * fracaoAbatidos, qtdAbatida);

  // Carcaça e preço: vale o que foi informado em cada embarque; no embarque
  // sem o dado, a carcaça é estimada pelo rendimento e o preço é o dos parâmetros
  const rendimentoEntrada = params.rendimentoEntrada;
  const rendimentoEstimado = ehFemea(lote.categoria) ? params.rendimentoSaidaFemeas : params.rendimentoSaidaMachos;
  const precoParametro = params.precoArroba > 0 ? params.precoArroba : 0;
  const embarques: EmbarqueLote[] = vendas
    .map((m) => {
      const carcaca = Number(m.pesoCarcaca);
      const valor = Number(m.valorArroba);
      const carcacaInformada = carcaca > 0;
      const valorInformado = valor > 0;
      return {
        data: m.data,
        quantidade: m.quantidade,
        pesoMedio: m.pesoMedio,
        pesoCarcaca: carcacaInformada ? carcaca : m.pesoMedio * rendimentoEstimado,
        carcacaInformada,
        valorArroba: valorInformado ? valor : precoParametro,
        valorInformado,
      };
    })
    .sort((a, b) => a.data.localeCompare(b.data));
  const abatidosCom = (tem: (e: EmbarqueLote) => boolean) =>
    embarques.reduce((a, e) => (tem(e) ? a + e.quantidade : a), 0);
  const pesoCarcaca = embarques.reduce((a, e) => a + e.pesoCarcaca * e.quantidade, 0) / qtdAbatida;
  const rendimentoSaida = dividir(pesoCarcaca, pesoSaida);
  const arrobasEntrada = (pesoEntrada * rendimentoEntrada) / KG_POR_ARROBA;
  const arrobasSaida = pesoCarcaca / KG_POR_ARROBA;
  const arrobasProduzidas = arrobasSaida - arrobasEntrada;
  const custoArrobaProduzida = arrobasProduzidas > 0 ? dividir(custoCab, arrobasProduzidas) : 0;

  // Financeiro: preço médio dos embarques com preço, ponderado pelas arrobas
  const comPreco = embarques.filter((e) => e.valorArroba > 0);
  const preco = dividir(
    comPreco.reduce((a, e) => a + e.valorArroba * e.pesoCarcaca * e.quantidade, 0),
    comPreco.reduce((a, e) => a + e.pesoCarcaca * e.quantidade, 0)
  );
  const lucroCab = preco > 0 && custoArrobaProduzida > 0 ? (preco - custoArrobaProduzida) * arrobasProduzidas : 0;
  const margem = preco > 0 ? dividir(lucroCab, arrobasSaida * preco) : 0;

  return {
    qtdEntrada,
    qtdAbatida,
    qtdMortes,
    qtdOutrasSaidas,
    saldo,
    mortalidade: dividir(qtdMortes, qtdEntrada),
    encerrado: saldo <= 0,
    embarques,

    dataInicial: isoDe(diaInicial),
    dataFinal: isoDe(diaFinal),
    diasCocho,
    diarias,
    pesoEntrada,
    pesoSaida,
    ganhoPeso,
    gmd,

    diasComConsumo: diasConsumo.length,
    cmsKgCab,
    cmsPctPV,
    consumoMOKgCab: media(diasConsumo.filter((d) => d.moKgCab > 0).map((d) => d.moKgCab)),
    consumoPrevistoMOKgCab: media(diasComPrevisto.map((d) => d.previstoKgCab)),
    realizadoPrevisto,
    perdas,
    conversaoAlimentar,
    eficienciaAlimentar,
    gmdConsumo,
    desvioGmd: gmdConsumo > 0 && gmd > 0 ? gmdConsumo - gmd : 0,

    custoAlimentar,
    custoOperacional,
    custoTotal,
    custoDiaria: dividir(custoTotal, diarias),
    custoDiariaAlimento: dividir(custoAlimentar, diarias),
    custoCab,
    custoKgGanho: ganhoPeso > 0 ? dividir(custoCab, ganhoPeso) : 0,
    custoKgMS,

    rendimentoEntrada,
    rendimentoSaida,
    pesoCarcaca,
    fracaoCarcacaInformada: abatidosCom((e) => e.carcacaInformada) / qtdAbatida,
    arrobasEntrada,
    arrobasSaida,
    arrobasProduzidas,
    ganhoCarcacaDia: dividir(arrobasProduzidas * KG_POR_ARROBA, diasCocho),
    rendimentoGanho: ganhoPeso > 0 ? (arrobasProduzidas * KG_POR_ARROBA) / ganhoPeso : 0,
    conversaoMSArroba: arrobasProduzidas > 0 ? dividir(diasCocho * cmsKgCab, arrobasProduzidas) : 0,
    custoArrobaProduzida,

    precoArroba: preco,
    fracaoPrecoInformado: abatidosCom((e) => e.valorInformado) / qtdAbatida,
    valorVendaCab: preco * arrobasSaida,
    receitaCab: preco * Math.max(0, arrobasProduzidas),
    lucroCab,
    margem,
    margemMes: dividir(margem * 30.5, diasCocho),
  };
}

export type ResumoResultadoLotes = {
  lotes: number;
  qtdEntrada: number;
  qtdAbatida: number;
  qtdMortes: number;
  mortalidade: number;
  pesoEntrada: number;
  pesoSaida: number;
  diasCocho: number;
  gmd: number;
  gmdConsumo: number;
  cmsKgCab: number;
  cmsPctPV: number;
  conversaoAlimentar: number;
  eficienciaAlimentar: number;
  custoTotal: number;
  custoDiaria: number;
  custoCab: number;
  custoKgGanho: number;
  arrobasProduzidas: number;
  ganhoCarcacaDia: number;
  custoArrobaProduzida: number;
  /** Fração dos abatidos com peso de carcaça informado no embarque. */
  fracaoCarcacaInformada: number;
  /** Lotes com valor da arroba (do embarque ou dos parâmetros). */
  lotesComPreco: number;
  /** Lucro por cabeça abatida, só dos lotes com preço. */
  lucroCab: number;
};

/**
 * Consolida vários lotes como se fossem um só. Pesos, dias e arrobas são médias
 * ponderadas pelos animais abatidos; consumo, pelas diárias; e as razões (GMD,
 * conversão, custos) saem dos totais, não da média das razões de cada lote.
 */
export function consolidarResultados(resultados: ResultadoLote[]): ResumoResultadoLotes {
  const soma = (valor: (r: ResultadoLote) => number) => resultados.reduce((a, r) => a + valor(r), 0);
  // Lotes sem o indicador (0) ficam fora da média em vez de puxá-la para baixo.
  const ponderada = (valor: (r: ResultadoLote) => number, peso: (r: ResultadoLote) => number) => {
    const validos = resultados.filter((r) => valor(r) > 0 && peso(r) > 0);
    return dividir(
      validos.reduce((a, r) => a + valor(r) * peso(r), 0),
      validos.reduce((a, r) => a + peso(r), 0)
    );
  };
  const abatidos = (r: ResultadoLote) => r.qtdAbatida;
  const diarias = (r: ResultadoLote) => r.diarias;

  const qtdAbatida = soma(abatidos);
  const diasCocho = ponderada((r) => r.diasCocho, abatidos);
  const ganhoTotal = soma((r) => r.ganhoPeso * r.qtdAbatida);
  const gmd = dividir(ganhoTotal, soma((r) => r.diasCocho * r.qtdAbatida));
  const cmsKgCab = ponderada((r) => r.cmsKgCab, diarias);
  const cmsEfetivo = ponderada((r) => r.cmsKgCab * (1 - r.perdas), diarias);
  const custoTotal = soma((r) => r.custoTotal);
  const custoAbatidos = soma((r) => r.custoCab * r.qtdAbatida);
  const custoCab = dividir(custoAbatidos, qtdAbatida);
  const arrobasTotais = soma((r) => Math.max(0, r.arrobasProduzidas) * r.qtdAbatida);
  const arrobasProduzidas = dividir(arrobasTotais, qtdAbatida);
  const ganhoPeso = dividir(ganhoTotal, qtdAbatida);
  const comPreco = resultados.filter((r) => r.precoArroba > 0);

  return {
    lotes: resultados.length,
    qtdEntrada: soma((r) => r.qtdEntrada),
    qtdAbatida,
    qtdMortes: soma((r) => r.qtdMortes),
    mortalidade: dividir(soma((r) => r.qtdMortes), soma((r) => r.qtdEntrada)),
    pesoEntrada: ponderada((r) => r.pesoEntrada, abatidos),
    pesoSaida: ponderada((r) => r.pesoSaida, abatidos),
    diasCocho,
    gmd,
    gmdConsumo: ponderada((r) => r.gmdConsumo, diarias),
    cmsKgCab,
    cmsPctPV: ponderada((r) => r.cmsPctPV, diarias),
    conversaoAlimentar: gmd > 0 ? dividir(cmsEfetivo, gmd) : 0,
    eficienciaAlimentar: gmd > 0 ? dividir(gmd, cmsEfetivo) : 0,
    custoTotal,
    custoDiaria: dividir(custoTotal, soma(diarias)),
    custoCab,
    custoKgGanho: ganhoPeso > 0 ? dividir(custoCab, ganhoPeso) : 0,
    arrobasProduzidas,
    ganhoCarcacaDia: dividir(arrobasProduzidas * KG_POR_ARROBA, diasCocho),
    custoArrobaProduzida: dividir(custoAbatidos, arrobasTotais),
    fracaoCarcacaInformada: dividir(soma((r) => r.fracaoCarcacaInformada * r.qtdAbatida), qtdAbatida),
    lotesComPreco: comPreco.length,
    lucroCab: dividir(
      comPreco.reduce((a, r) => a + r.lucroCab * r.qtdAbatida, 0),
      comPreco.reduce((a, r) => a + r.qtdAbatida, 0)
    ),
  };
}
