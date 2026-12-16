/**
 * Estoque de insumos da lavoura (módulo iAgri), sem dependência de React Native.
 *
 * O estoque não é gravado em lugar nenhum: é sempre a soma das movimentações
 * (entradas − aplicações − saídas). Assim, corrigir ou excluir um lançamento
 * antigo conserta o saldo sozinho, sem campo acumulado para ficar divergente.
 */

export type TipoMovimentacaoLavoura = "entrada" | "aplicacao" | "saida";

export type InsumoLavoura = {
  id: string;
  nome: string;
  categoria: string;
  /** Unidade de controle do estoque (L, kg, sc...). Todas as quantidades do insumo usam esta unidade. */
  unidade: string;
  fabricante?: string;
  principioAtivo?: string;
  /** Abaixo ou igual a este saldo o produto aparece como "estoque baixo". */
  estoqueMinimo?: number | null;
  observacao?: string;
  /** Foto da embalagem no Storage. */
  fotoUrl?: string | null;
  fotoPath?: string | null;
};

export type MovimentacaoLavoura = {
  id: string;
  insumoId: string;
  tipo: TipoMovimentacaoLavoura;
  data: string; // yyyy-mm-dd
  /** Sempre positiva, na unidade do insumo; o sinal vem do tipo. */
  quantidade: number;
  /** Entrada: valor pago por unidade (R$). */
  valorUnitario?: number | null;
  fornecedor?: string;
  notaFiscal?: string;
  /** Aplicação: onde e em quê o produto foi usado. */
  talhao?: string;
  cultura?: string;
  areaHa?: number | null;
  /** Origem da entrada (compra, saldo inicial...) ou motivo da saída (perda, vencimento...). */
  motivo?: string;
  observacao?: string;
  /** Produtos lançados juntos (mesma nota ou mesma calda) compartilham este id. */
  lancamentoId?: string;
  criadoEm?: string;
  criadoPor?: string;
};

export type MovimentacaoLavouraDados = Omit<MovimentacaoLavoura, "id">;

export const CATEGORIAS_INSUMO_LAVOURA = [
  "Herbicida",
  "Inseticida",
  "Fungicida",
  "Adjuvante",
  "Fertilizante",
  "Corretivo",
  "Semente",
  "Inoculante",
  "Tratamento de sementes",
  "Outros",
];

export const UNIDADES_INSUMO_LAVOURA: { value: string; label: string }[] = [
  { value: "L", label: "Litro (L)" },
  { value: "mL", label: "Mililitro (mL)" },
  { value: "kg", label: "Quilo (kg)" },
  { value: "g", label: "Grama (g)" },
  { value: "t", label: "Tonelada (t)" },
  { value: "sc", label: "Saco (sc)" },
  { value: "un", label: "Unidade (un)" },
  { value: "dose", label: "Dose" },
];

export const MOTIVOS_ENTRADA_LAVOURA = [
  "Compra",
  "Saldo inicial",
  "Sobra de aplicação",
  "Transferência",
  "Ajuste de inventário",
];

export const MOTIVOS_SAIDA_LAVOURA = [
  "Perda / avaria",
  "Vencimento",
  "Devolução ao fornecedor",
  "Transferência",
  "Venda",
  "Ajuste de inventário",
  "Outro",
];

export const ROTULO_TIPO_MOVIMENTACAO: Record<TipoMovimentacaoLavoura, string> = {
  entrada: "Entrada",
  aplicacao: "Aplicação",
  saida: "Saída",
};

/** Somas em ponto flutuante deixam resíduos (0,1 + 0,2); o estoque é arredondado a 6 casas. */
function arredondar(valor: number): number {
  return Math.round(valor * 1e6) / 1e6;
}

function numero(valor: unknown): number {
  return typeof valor === "number" && isFinite(valor) ? valor : 0;
}

/** +1 para o que entra no estoque, −1 para o que sai (aplicação e saída). */
export function sinalDaMovimentacao(tipo: TipoMovimentacaoLavoura): 1 | -1 {
  return tipo === "entrada" ? 1 : -1;
}

/**
 * Ordem cronológica (mais antiga primeiro). No mesmo dia a entrada vem antes
 * das baixas — a mesma convenção do estoque do iConfi — e o desempate final é
 * a ordem de lançamento.
 */
export function ordenarMovimentacoes<T extends MovimentacaoLavoura>(movimentacoes: T[]): T[] {
  return [...movimentacoes].sort(
    (a, b) =>
      (a.data ?? "").localeCompare(b.data ?? "") ||
      sinalDaMovimentacao(b.tipo) - sinalDaMovimentacao(a.tipo) ||
      (a.criadoEm ?? "").localeCompare(b.criadoEm ?? "") ||
      a.id.localeCompare(b.id)
  );
}

export type PosicaoEstoque = {
  saldo: number;
  entradas: number;
  aplicado: number;
  saidas: number;
  /** Custo médio ponderado móvel (R$ por unidade); null enquanto nenhuma entrada tiver valor. */
  custoMedio: number | null;
  /** saldo × custo médio; null quando há saldo mas nenhuma entrada com valor. */
  valorEstoque: number | null;
  ultimaMovimentacao: string | null;
  ultimaAplicacao: string | null;
};

export const POSICAO_VAZIA: PosicaoEstoque = {
  saldo: 0,
  entradas: 0,
  aplicado: 0,
  saidas: 0,
  custoMedio: null,
  valorEstoque: 0,
  ultimaMovimentacao: null,
  ultimaAplicacao: null,
};

/**
 * Posição de estoque de cada insumo a partir de todas as movimentações.
 *
 * Custo médio ponderado móvel: cada entrada com valor é ponderada com o saldo
 * que havia antes dela; baixas não alteram o custo. Entrada sem valor entra
 * pelo custo médio vigente (não dilui). Se o saldo estava zerado ou negativo,
 * o custo passa a ser o da nova entrada.
 */
export function calcularPosicoes(movimentacoes: MovimentacaoLavoura[]): Map<string, PosicaoEstoque> {
  const posicoes = new Map<string, PosicaoEstoque>();

  for (const mov of ordenarMovimentacoes(movimentacoes)) {
    const pos = posicoes.get(mov.insumoId) ?? { ...POSICAO_VAZIA };
    const quantidade = numero(mov.quantidade);

    if (mov.tipo === "entrada") {
      const valor = numero(mov.valorUnitario);
      if (valor > 0) {
        pos.custoMedio =
          pos.custoMedio === null || pos.saldo <= 0
            ? valor
            : (pos.saldo * pos.custoMedio + quantidade * valor) / (pos.saldo + quantidade);
      }
      pos.entradas = arredondar(pos.entradas + quantidade);
      pos.saldo = arredondar(pos.saldo + quantidade);
    } else {
      if (mov.tipo === "aplicacao") {
        pos.aplicado = arredondar(pos.aplicado + quantidade);
        pos.ultimaAplicacao = mov.data;
      } else {
        pos.saidas = arredondar(pos.saidas + quantidade);
      }
      pos.saldo = arredondar(pos.saldo - quantidade);
    }

    pos.ultimaMovimentacao = mov.data;
    posicoes.set(mov.insumoId, pos);
  }

  for (const pos of posicoes.values()) {
    pos.valorEstoque = pos.saldo <= 0 ? 0 : pos.custoMedio === null ? null : pos.saldo * pos.custoMedio;
  }
  return posicoes;
}

export type MovimentacaoComSaldo = MovimentacaoLavoura & {
  /** Estoque do insumo logo após a movimentação. */
  saldo: number;
};

/**
 * Extrato cronológico com o saldo do insumo após cada movimentação. Aceita
 * movimentações de vários insumos de uma vez: o saldo é acompanhado por insumo,
 * e o último saldo de cada um é o estoque de `calcularPosicoes`.
 */
export function montarExtrato(movimentacoes: MovimentacaoLavoura[]): MovimentacaoComSaldo[] {
  const saldos = new Map<string, number>();
  return ordenarMovimentacoes(movimentacoes).map((mov) => {
    const saldo = arredondar(
      (saldos.get(mov.insumoId) ?? 0) + sinalDaMovimentacao(mov.tipo) * numero(mov.quantidade)
    );
    saldos.set(mov.insumoId, saldo);
    return { ...mov, saldo };
  });
}

export type SituacaoEstoque = "ok" | "baixo" | "zerado" | "negativo";

/** Negativo = baixa lançada sem a entrada correspondente; precisa de conferência. */
export function situacaoEstoque(saldo: number, estoqueMinimo?: number | null): SituacaoEstoque {
  if (saldo < 0) return "negativo";
  if (saldo === 0) return "zerado";
  if (estoqueMinimo != null && estoqueMinimo > 0 && saldo <= estoqueMinimo) return "baixo";
  return "ok";
}

export type ResumoEstoque = {
  produtos: number;
  comEstoque: number;
  baixos: number;
  zerados: number;
  negativos: number;
  /** Soma do valor em estoque dos produtos com custo conhecido. */
  valorTotal: number;
  /** Produtos com saldo mas sem nenhuma entrada com valor: ficam fora do `valorTotal`. */
  semCusto: number;
};

export function resumirEstoque(
  insumos: InsumoLavoura[],
  posicoes: Map<string, PosicaoEstoque>
): ResumoEstoque {
  const resumo: ResumoEstoque = {
    produtos: insumos.length,
    comEstoque: 0,
    baixos: 0,
    zerados: 0,
    negativos: 0,
    valorTotal: 0,
    semCusto: 0,
  };
  for (const insumo of insumos) {
    const pos = posicoes.get(insumo.id) ?? POSICAO_VAZIA;
    const situacao = situacaoEstoque(pos.saldo, insumo.estoqueMinimo);
    if (pos.saldo > 0) resumo.comEstoque++;
    if (situacao === "baixo") resumo.baixos++;
    if (situacao === "zerado") resumo.zerados++;
    if (situacao === "negativo") resumo.negativos++;
    if (pos.valorEstoque === null) resumo.semCusto++;
    else resumo.valorTotal += pos.valorEstoque;
  }
  return resumo;
}

// Faixa dos acentos combinantes (U+0300 a U+036F), montada pelos códigos para o
// arquivo não depender de caracteres invisíveis.
const MARCAS_DE_ACENTO = new RegExp(
  `[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`,
  "g"
);

/** Minúsculas e sem acento, para a busca achar "glifosato" em "Glifosato" e "oleo" em "Óleo". */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(MARCAS_DE_ACENTO, "")
    .toLowerCase()
    .trim();
}

export type FiltroEstoque = {
  /** Procura em nome, fabricante, princípio ativo e categoria. */
  busca?: string;
  categoria?: string;
  situacao?: "todos" | "comEstoque" | "baixo" | "semEstoque";
};

export function filtrarInsumos(
  insumos: InsumoLavoura[],
  posicoes: Map<string, PosicaoEstoque>,
  filtro: FiltroEstoque
): InsumoLavoura[] {
  const termos = normalizarTexto(filtro.busca ?? "").split(/\s+/).filter(Boolean);
  return insumos.filter((insumo) => {
    if (filtro.categoria && insumo.categoria !== filtro.categoria) return false;

    const pos = posicoes.get(insumo.id) ?? POSICAO_VAZIA;
    const situacao = situacaoEstoque(pos.saldo, insumo.estoqueMinimo);
    if (filtro.situacao === "comEstoque" && pos.saldo <= 0) return false;
    if (filtro.situacao === "baixo" && situacao !== "baixo") return false;
    if (filtro.situacao === "semEstoque" && pos.saldo > 0) return false;

    if (termos.length === 0) return true;
    const alvo = normalizarTexto(
      [insumo.nome, insumo.fabricante, insumo.principioAtivo, insumo.categoria].filter(Boolean).join(" ")
    );
    return termos.every((t) => alvo.includes(t));
  });
}

/**
 * Quanto falta em estoque para uma baixa. `quantidadeJaLancada` é a quantidade
 * da própria movimentação quando ela está sendo editada (já descontada do saldo).
 */
export function faltaEmEstoque(saldoAtual: number, quantidade: number, quantidadeJaLancada = 0): number {
  return Math.max(0, arredondar(quantidade - (saldoAtual + quantidadeJaLancada)));
}

/** Dose aplicada por hectare; null sem área informada. */
export function dosePorHectare(quantidade: number, areaHa?: number | null): number | null {
  if (!areaHa || areaHa <= 0 || !(quantidade > 0)) return null;
  return quantidade / areaHa;
}

export type ItemLancamentoLavoura = {
  insumoId: string;
  quantidade: number;
  /** Só na entrada. null = não informado; NaN = digitado e inválido. */
  valorUnitario?: number | null;
};

/**
 * O que o formulário de lançamento devolve: um cabeçalho (data, talhão, nota...)
 * e um ou mais produtos. Cada produto vira uma movimentação.
 */
export type LancamentoLavoura = {
  tipo: TipoMovimentacaoLavoura;
  data: string; // yyyy-mm-dd
  itens: ItemLancamentoLavoura[];
  motivo?: string;
  fornecedor?: string;
  notaFiscal?: string;
  talhao?: string;
  cultura?: string;
  /** null = não informada; NaN = digitada e inválida. */
  areaHa?: number | null;
  observacao?: string;
};

/** Mensagem do primeiro problema do lançamento, ou null se pode ser gravado. */
export function validarLancamento(lancamento: LancamentoLavoura): string | null {
  const { tipo, itens } = lancamento;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lancamento.data)) return "Informe a data do lançamento.";
  if (itens.length === 0) return "Informe ao menos um produto.";
  if (itens.some((i) => !i.insumoId)) return "Selecione o produto em todas as linhas.";
  if (new Set(itens.map((i) => i.insumoId)).size !== itens.length) {
    return "O mesmo produto aparece em mais de uma linha. Some as quantidades em uma linha só.";
  }
  if (itens.some((i) => !(i.quantidade > 0) || !isFinite(i.quantidade))) {
    return "Informe uma quantidade maior que zero para cada produto.";
  }

  if (tipo === "entrada") {
    if (itens.some((i) => i.valorUnitario != null && !(i.valorUnitario > 0))) {
      return "O valor unitário deve ser um número maior que zero (ou fique em branco).";
    }
  }
  if (tipo === "aplicacao") {
    if (!lancamento.talhao?.trim()) return "Informe o talhão ou a área onde o produto foi aplicado.";
    if (lancamento.areaHa != null && !(lancamento.areaHa > 0)) {
      return "A área aplicada deve ser um número maior que zero (ou fique em branco).";
    }
  }
  if (tipo === "saida" && !lancamento.motivo?.trim()) return "Selecione o motivo da saída.";
  return null;
}

/**
 * Campos de uma movimentação a partir do lançamento. Só grava o que pertence
 * ao tipo: uma saída não leva talhão, uma aplicação não leva fornecedor.
 */
export function camposDaMovimentacao(
  lancamento: LancamentoLavoura,
  item: ItemLancamentoLavoura
): MovimentacaoLavouraDados {
  const texto = (valor?: string) => (valor ?? "").trim();
  const base: MovimentacaoLavouraDados = {
    insumoId: item.insumoId,
    tipo: lancamento.tipo,
    data: lancamento.data,
    quantidade: item.quantidade,
    observacao: texto(lancamento.observacao),
  };
  if (lancamento.tipo === "entrada") {
    return {
      ...base,
      motivo: texto(lancamento.motivo) || MOTIVOS_ENTRADA_LAVOURA[0],
      valorUnitario: item.valorUnitario ?? null,
      fornecedor: texto(lancamento.fornecedor),
      notaFiscal: texto(lancamento.notaFiscal),
    };
  }
  if (lancamento.tipo === "aplicacao") {
    return {
      ...base,
      talhao: texto(lancamento.talhao),
      cultura: texto(lancamento.cultura),
      areaHa: lancamento.areaHa ?? null,
    };
  }
  return { ...base, motivo: texto(lancamento.motivo) };
}

/**
 * Uma movimentação por produto do lançamento. Com mais de um produto, todas
 * levam o mesmo `lancamentoId` (a mesma nota ou a mesma calda).
 */
export function montarMovimentacoesDoLancamento(
  lancamento: LancamentoLavoura,
  meta: { criadoEm: string; criadoPor?: string; lancamentoId: string }
): MovimentacaoLavouraDados[] {
  return lancamento.itens.map((item) => ({
    ...camposDaMovimentacao(lancamento, item),
    ...(lancamento.itens.length > 1 ? { lancamentoId: meta.lancamentoId } : {}),
    criadoEm: meta.criadoEm,
    ...(meta.criadoPor ? { criadoPor: meta.criadoPor } : {}),
  }));
}

/**
 * Valores já usados em um campo de texto (talhão, cultura, fornecedor), do mais
 * recente para o mais antigo, para o formulário oferecer como sugestão.
 */
export function sugestoesDeCampo(
  movimentacoes: MovimentacaoLavoura[],
  campo: "talhao" | "cultura" | "fornecedor",
  limite = 6
): string[] {
  const vistos = new Set<string>();
  const sugestoes: string[] = [];
  for (const mov of ordenarMovimentacoes(movimentacoes).reverse()) {
    const valor = (mov[campo] ?? "").trim();
    const chave = normalizarTexto(valor);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    sugestoes.push(valor);
    if (sugestoes.length >= limite) break;
  }
  return sugestoes;
}

/**
 * Lê um número digitado em português: "1.234,5" → 1234.5 e "12,5" → 12.5.
 * Sem vírgula o ponto é decimal ("12.5" → 12.5), como nos demais formulários.
 * Devolve NaN para texto vazio ou inválido.
 */
export function parseNumero(texto: string): number {
  const limpo = texto.trim().replace(/\s/g, "");
  if (!limpo) return NaN;
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return /^-?\d*\.?\d+$/.test(normalizado) ? parseFloat(normalizado) : NaN;
}

/** Número para o campo de texto do formulário ("12,5"). */
export function numeroParaTexto(valor: number | null | undefined): string {
  return valor == null || !isFinite(valor) ? "" : String(valor).replace(".", ",");
}

/** "1.250,5 L" — até 3 casas, sem zeros à direita. */
export function formatarQuantidade(valor: number, unidade: string, casasMax = 3): string {
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: casasMax })} ${unidade}`.trim();
}

export function dataParaISO(data: Date): string {
  const yyyy = data.getFullYear();
  const mm = String(data.getMonth() + 1).padStart(2, "0");
  const dd = String(data.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function isoParaData(iso: string): Date {
  const data = new Date(`${iso}T00:00:00`);
  return isNaN(data.getTime()) ? new Date() : data;
}

/** "2026-12-16" → "16/12/2026". */
export function formatarDataBR(iso: string | null | undefined): string {
  if (!iso) return "-";
  const partes = iso.split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : iso;
}
