import { useTheme } from "@/contexts/ThemeContext";
import {
  calcularAutonomiaDias,
  calcularConsumoUltimoDia,
  isEstoqueBaixo,
} from "@/utils/insumoAutonomia";
import { formatarKg, formatarReais } from "@/utils/insumoMovimentacoes";
import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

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

  const indicadores: { rotulo: string; valor: string; largura: number; alerta?: boolean }[] = [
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
      alerta: estoqueBaixo,
    },
  ];

  const identificacao = (
    <View style={styles.identificacao}>
      <Text style={styles.nome} numberOfLines={2}>
        {insumo.nome}
      </Text>
      {insumo.materiaSecaVariavel && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>MS Variável</Text>
        </View>
      )}
      {secagemEmAndamento && (
        <View style={[styles.badge, styles.badgeAndamento]}>
          <Text style={[styles.badgeText, styles.badgeAndamentoText]}>Secagem em andamento</Text>
        </View>
      )}
      {estoqueBaixo && (
        <View style={[styles.badge, styles.badgeAlerta]}>
          <Text style={[styles.badgeText, styles.badgeAlertaText]}>Estoque baixo</Text>
        </View>
      )}
    </View>
  );

  const acoes = (
    <View style={styles.actions}>
      {mostrarConferencias ? (
        <TouchableOpacity
          style={styles.actionButton}
          activeOpacity={0.7}
          accessibilityLabel="Conferências de MS"
          onPress={() => onConferencias?.(insumo)}
        >
          <Feather name="droplet" size={16} color="#E65100" />
        </TouchableOpacity>
      ) : (
        // No layout largo o espaço fica reservado para as ações alinharem em coluna
        largo && <View style={styles.actionPlaceholder} />
      )}
      <TouchableOpacity
        style={styles.actionButton}
        activeOpacity={0.7}
        accessibilityLabel="Compras e movimentações"
        onPress={() => onCompras(insumo)}
      >
        <Feather name="shopping-cart" size={16} color="#2E7D32" />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.actionButton}
        activeOpacity={0.7}
        accessibilityLabel="Editar insumo"
        onPress={() => onEdit(insumo)}
      >
        <Feather name="edit-2" size={16} color={primaryColor} />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.actionButton}
        activeOpacity={0.7}
        accessibilityLabel="Excluir insumo"
        onPress={() => onDelete(insumo)}
      >
        <Feather name="trash-2" size={16} color="#E53935" />
      </TouchableOpacity>
    </View>
  );

  const renderIndicador = (ind: (typeof indicadores)[number]) => (
    <View key={ind.rotulo} style={largo ? { width: ind.largura } : styles.statEmpilhado}>
      <Text style={styles.statLabel} numberOfLines={1}>
        {ind.rotulo}
      </Text>
      <Text style={[styles.statValue, ind.alerta && styles.statValueAlerta]} numberOfLines={1}>
        {ind.valor}
      </Text>
    </View>
  );

  if (largo) {
    return (
      <View style={[styles.card, styles.cardLargo, estoqueBaixo && styles.cardAlerta]}>
        {identificacao}
        {indicadores.map(renderIndicador)}
        {acoes}
      </View>
    );
  }

  return (
    <View style={[styles.card, estoqueBaixo && styles.cardAlerta]}>
      <View style={styles.topRow}>
        {identificacao}
        {acoes}
      </View>
      <View style={styles.statsRow}>{indicadores.map(renderIndicador)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#F5F5F5",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderLeftWidth: 3,
    borderLeftColor: "transparent",
  },
  cardLargo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
  },
  cardAlerta: {
    borderLeftColor: "#E53935",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  identificacao: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    rowGap: 4,
  },
  nome: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: "#FFF3E0",
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#E65100",
  },
  badgeAndamento: {
    backgroundColor: "#E3F2FD",
  },
  badgeAndamentoText: {
    color: "#1565C0",
  },
  badgeAlerta: {
    backgroundColor: "#FFEBEE",
  },
  badgeAlertaText: {
    color: "#C62828",
  },
  statsRow: {
    flexDirection: "row",
    marginTop: 8,
    gap: 8,
  },
  statEmpilhado: {
    flex: 1,
    minWidth: 0,
  },
  statLabel: {
    fontSize: 11,
    color: "#999",
  },
  statValue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  statValueAlerta: {
    color: "#E53935",
  },
  actions: {
    flexDirection: "row",
    gap: 4,
  },
  actionButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  actionPlaceholder: {
    width: 34,
    height: 34,
  },
});
