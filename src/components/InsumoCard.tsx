import { CardLista, CardSelo } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";
import {
  calcularAutonomiaDias,
  calcularConsumoUltimoDia,
  isEstoqueBaixo,
} from "@/utils/insumoAutonomia";
import { formatarKg, formatarReais } from "@/utils/insumoMovimentacoes";

export type Compra = {
  id: string;
  data: string;
  quantidade: number;
  precoKg: number;
  observacao?: string;
};

export type Saida = {
  id: string;
  data: string;
  quantidade: number;
  precoKg: number;
  origem: string;
  roteiroId: string;
  roteiroNumero: number;
  observacao?: string;
};

/** Uma repesagem da amostra durante a secagem. Pesos em gramas. */
export type PesagemMS = {
  /** Minutos de secagem desde a pesagem anterior (60 na primeira, 10 depois). */
  tempoMin: number;
  /** Peso bruto (amostra + recipiente) lido na balança. */
  pesoBruto: number;
};

export type ConferenciaMS = {
  id: string;
  data: string;
  /** %MS resultante (0–100). Na secagem, é a %MS da última pesagem. */
  percentualMS: number;
  // Processo de secagem (opcional: conferências informadas direto não têm).
  /** Peso do recipiente vazio, em gramas. */
  tara?: number;
  /** Peso bruto da amostra úmida + recipiente, em gramas. */
  pesoInicialBruto?: number;
  pesagens?: PesagemMS[];
  /**
   * false enquanto a secagem está em andamento (ainda não conta como MS
   * vigente nem para o alerta de vencimento). Ausente = finalizada.
   */
  finalizada?: boolean;
  observacao?: string;
};

export type Insumo = {
  id: string;
  nome: string;
  percentualMateriaSeca: number;
  materiaSecaVariavel: boolean;
  autonomiaMinimaDias?: number;
  compras: Compra[];
  saidas: Saida[];
  conferencias: ConferenciaMS[];
};

type InsumoCardProps = {
  insumo: Insumo;
  /**
   * Layout em uma linha só (nome | indicadores | ações), para quando a lista
   * tem largura sobrando. Sem ele o card empilha em duas linhas.
   */
  largo?: boolean;
  onEdit: (insumo: Insumo) => void;
  onDelete: (insumo: Insumo) => void;
  onCompras: (insumo: Insumo) => void;
  onConferencias?: (insumo: Insumo) => void;
};

export function calcularEstoque(compras: Compra[], saidas: Saida[] = []): number {
  const totalCompras = compras.reduce((acc, c) => acc + c.quantidade, 0);
  const totalSaidas = saidas.reduce((acc, s) => acc + s.quantidade, 0);
  return totalCompras - totalSaidas;
}

export function calcularPrecoMedio(compras: Compra[], saidas: Saida[] = []): number {
  // Média Ponderada Móvel: processa compras e saídas em ordem cronológica
  type Evento = { data: string; tipo: "E" | "S"; quantidade: number; precoKg: number };
  const eventos: Evento[] = [
    ...compras.map((c) => ({ data: c.data, tipo: "E" as const, quantidade: c.quantidade, precoKg: c.precoKg })),
    ...saidas.map((s) => ({ data: s.data, tipo: "S" as const, quantidade: s.quantidade, precoKg: s.precoKg })),
  ].sort((a, b) => a.data.localeCompare(b.data));

  let estoque = 0;
  let valorTotal = 0;

  for (const ev of eventos) {
    if (ev.tipo === "E") {
      estoque += ev.quantidade;
      valorTotal += ev.quantidade * ev.precoKg;
    } else {
      if (estoque <= 0) continue;
      const avgMomento = valorTotal / estoque;
      valorTotal -= ev.quantidade * avgMomento;
      estoque -= ev.quantidade;
      if (estoque < 0) { estoque = 0; valorTotal = 0; }
    }
  }

  return estoque > 0 ? valorTotal / estoque : 0;
}

export function InsumoCard({
  insumo,
  largo = false,
  onEdit,
  onDelete,
  onCompras,
  onConferencias,
}: InsumoCardProps) {
  const { primaryColor } = useTheme();
  const estoque = calcularEstoque(insumo.compras, insumo.saidas);
  const precoMedio = calcularPrecoMedio(insumo.compras, insumo.saidas);
  const consumoUltimoDia = calcularConsumoUltimoDia(insumo.saidas).quantidade;
  const autonomiaDias = calcularAutonomiaDias(estoque, consumoUltimoDia);
  const estoqueBaixo = isEstoqueBaixo(autonomiaDias, insumo.autonomiaMinimaDias);
  const secagemEmAndamento = insumo.conferencias.some((c) => c.finalizada === false);
  const mostrarConferencias = insumo.materiaSecaVariavel && !!onConferencias;

  const selos: CardSelo[] = [];
  if (insumo.materiaSecaVariavel) {
    selos.push({ texto: "MS Variável", cor: "#E65100", fundo: "#FFF3E0" });
  }
  if (secagemEmAndamento) {
    selos.push({ texto: "Secagem em andamento", cor: "#1565C0", fundo: "#E3F2FD" });
  }
  if (estoqueBaixo) {
    selos.push({ texto: "Estoque baixo", cor: "#C62828", fundo: "#FFEBEE" });
  }

  return (
    <CardLista
      titulo={insumo.nome}
      selos={selos}
      largo={largo}
      corDestaque={estoqueBaixo ? "#E53935" : undefined}
      indicadores={[
        {
          rotulo: "Matéria seca",
          valor: `${String(insumo.percentualMateriaSeca).replace(".", ",")}%`,
          largura: 84,
        },
        { rotulo: "Estoque", valor: estoque > 0 ? formatarKg(Math.round(estoque)) : "-", largura: 100 },
        { rotulo: "Preço médio", valor: precoMedio > 0 ? formatarReais(precoMedio) : "-", largura: 88 },
        {
          rotulo: "Autonomia",
          valor: autonomiaDias !== null ? `${Math.floor(autonomiaDias)} dias` : "-",
          largura: 84,
          cor: estoqueBaixo ? "#E53935" : undefined,
        },
      ]}
      acoes={[
        mostrarConferencias
          ? {
              icone: "droplet",
              cor: "#E65100",
              rotulo: "Conferências de MS",
              onPress: () => onConferencias?.(insumo),
            }
          : null,
        {
          icone: "shopping-cart",
          cor: "#2E7D32",
          rotulo: "Compras e movimentações",
          onPress: () => onCompras(insumo),
        },
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar insumo", onPress: () => onEdit(insumo) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir insumo", onPress: () => onDelete(insumo) },
      ]}
    />
  );
}
