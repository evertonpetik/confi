/**
 * Cobrança do boitel: quanto o dono dos animais deve pelo período em que o lote
 * ficou no confinamento, e quanto já foi recebido.
 * Sem dependência de React Native nem do Firestore.
 *
 * A diária por cabeça soma três parcelas: a comida (custo alimentar do
 * Faturamento), o custo operacional e o custo boitel. A diária acordada, quando
 * informada, vale no lugar dessa soma. O custo adicional é do lote inteiro, por
 * dia, e entra por fora da diária.
 */

export type ModalidadeLote = "proprio" | "boitel";

export const MODALIDADE_LABEL: Record<ModalidadeLote, string> = {
  proprio: "Gado Próprio",
  boitel: "Boitel",
};

/** Lote sem o campo (cadastrado antes da modalidade existir) é gado próprio. */
export function modalidadeDoLote(valor: unknown): ModalidadeLote {
  return valor === "boitel" ? "boitel" : "proprio";
}

export type MovimentacaoBoitel = {
  evento: string;
  data: string; // yyyy-mm-dd
  quantidade: number;
};

export type CustosBoitel = {
  /** Custo operacional (R$/cab/dia) — o do lote ou, sem ele, o parâmetro da fazenda. */
  custoOperacional: number;
  /** Custo boitel (R$/cab/dia), somado à diária. */
  custoBoitel: number;
  /** Custo adicional do lote inteiro (R$/dia), independente da quantidade de animais. */
  custoAdicionalDia: number;
  /** Diária fechada com o dono (R$/cab/dia); maior que zero, vale no lugar da apurada. */
  custoBoitelAcordado: number;
};

export type CobrancaBoitel = {
  /** Animais no lote hoje. */
  animais: number;
  /** Animais-dia: cada animal conta do dia em que entra até a véspera do dia em que sai. */
  diarias: number;
  /** Dias em que o lote teve ao menos um animal. */
  diasComAnimais: number;
  /** Comida do período (R$). */
  alimentacao: number;
  /** diárias × custo operacional (R$). */
  operacional: number;
  /** diárias × custo boitel (R$). */
  boitel: number;
  /** dias com animais × custo adicional do lote (R$). */
  adicional: number;
  /** (comida + operacional + boitel) ÷ diárias (R$/cab/dia). */
  diariaApurada: number;
  /** Diária que vale para a cobrança: a acordada ou, sem ela, a apurada. */
  diariaCobrada: number;
  /** A cobrança usa a diária acordada. */
  acordada: boolean;
  /** Valor das diárias (R$): diárias × acordada, ou comida + operacional + boitel. */
  valorDiarias: number;
  /** Valor das diárias + adicional (R$). */
  total: number;
  recebido: number;
  /** total − recebido; negativo quando o recebido passou do devido. */
  saldo: number;
};

const DIA_MS = 86_400_000;

function diaDe(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DIA_MS;
}

function positivo(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Diárias (animais-dia) e dias com animais do lote, na mesma convenção do
 * Resultado Lote: cada animal conta do dia em que entra até a véspera do dia em
 * que sai; com saldo no lote, conta até `hoje` (hoje não entra).
 */
export function calcularPermanencia(
  movimentacoes: MovimentacaoBoitel[],
  hoje: string
): { animais: number; diarias: number; diasComAnimais: number } {
  const porDia = new Map<number, number>();
  for (const m of movimentacoes) {
    const dia = diaDe(m.data);
    if (!(m.quantidade > 0) || !Number.isFinite(dia)) continue;
    porDia.set(dia, (porDia.get(dia) ?? 0) + (m.evento === "Entrada" ? m.quantidade : -m.quantidade));
  }
  const dias = Array.from(porDia.keys()).sort((a, b) => a - b);
  if (dias.length === 0) return { animais: 0, diarias: 0, diasComAnimais: 0 };

  const ultimoDia = Math.max(diaDe(hoje) || 0, dias[dias.length - 1]);
  let animais = 0;
  let diarias = 0;
  let diasComAnimais = 0;
  dias.forEach((dia, i) => {
    animais += porDia.get(dia) ?? 0;
    const intervalo = (dias[i + 1] ?? ultimoDia) - dia;
    diarias += animais * intervalo;
    if (animais > 0) diasComAnimais += intervalo;
  });
  return { animais, diarias, diasComAnimais };
}

export function calcularCobrancaBoitel(
  movimentacoes: MovimentacaoBoitel[],
  custoAlimentar: number,
  custos: CustosBoitel,
  recebido: number,
  hoje: string
): CobrancaBoitel {
  const { animais, diarias, diasComAnimais } = calcularPermanencia(movimentacoes, hoje);
  const diariasValidas = Math.max(0, diarias);

  const alimentacao = positivo(custoAlimentar);
  const operacional = diariasValidas * positivo(custos.custoOperacional);
  const boitel = diariasValidas * positivo(custos.custoBoitel);
  const adicional = diasComAnimais * positivo(custos.custoAdicionalDia);

  const apurado = alimentacao + operacional + boitel;
  const diariaApurada = diariasValidas > 0 ? apurado / diariasValidas : 0;
  const diariaAcordada = positivo(custos.custoBoitelAcordado);
  const acordada = diariaAcordada > 0;
  const valorDiarias = acordada ? diariasValidas * diariaAcordada : apurado;
  const total = valorDiarias + adicional;
  const totalRecebido = Number.isFinite(recebido) ? recebido : 0;

  return {
    animais,
    diarias,
    diasComAnimais,
    alimentacao,
    operacional,
    boitel,
    adicional,
    diariaApurada,
    diariaCobrada: acordada ? diariaAcordada : diariaApurada,
    acordada,
    valorDiarias,
    total,
    recebido: totalRecebido,
    saldo: total - totalRecebido,
  };
}

/** Abaixo de meio centavo o saldo é resto de arredondamento, não dívida. */
export function estaQuitado(cobranca: Pick<CobrancaBoitel, "total" | "saldo">): boolean {
  return cobranca.total > 0 && cobranca.saldo < 0.005;
}

/** 1234.5 → "R$ 1.234,50". */
export function formatarMoeda(valor: number): string {
  const n = Number.isFinite(valor) ? valor : 0;
  const [inteiro, decimal] = Math.abs(n).toFixed(2).split(".");
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < -0.004 ? "-" : ""}R$ ${comMilhar},${decimal}`;
}

/** Lê um valor digitado ("2,50" ou "1.234,50"); `null` se vazio, `NaN` se inválido. */
export function lerValorDigitado(texto: string): number | null {
  const limpo = (texto ?? "").trim().replace(/^R\$\s*/i, "");
  if (!limpo) return null;
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return /^-?\d+(\.\d+)?$/.test(normalizado) ? Number(normalizado) : NaN;
}

/** Número para o campo de texto do formulário (2.5 → "2,50"); vazio para `null`. */
export function valorParaCampo(valor: number | null | undefined): string {
  return typeof valor === "number" && Number.isFinite(valor) ? valor.toFixed(2).replace(".", ",") : "";
}
