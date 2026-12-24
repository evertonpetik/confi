import { CardIndicador, CardLista, CardSelo } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";
import { ModalidadeLote, modalidadeDoLote } from "@/utils/cobrancaBoitel";

export type Movimentacao = {
  id: string;
  evento: "Entrada" | "Saida";
  movimentacao: string;
  data: string;
  quantidade: number;
  pesoMedio: number;
  observacao: string;
  /** Só na saída "Venda" (opcional): peso médio de carcaça do embarque, kg por cabeça. */
  pesoCarcaca?: number | null;
  /** Só na saída "Venda" (opcional): valor recebido pela arroba, R$. */
  valorArroba?: number | null;
};

export type Lote = {
  id: string;
  numero: number;
  raca: string;
  categoria: string;
  compensatorio: string;
  implante: string;
  tamanhoCorporal: string;
  produtor: string;
  produtorId: string;
  gmdEstimado: number;
  ativo: boolean;
  piqueteId: string;
  piqueteNome: string;
  pesoAbate?: number;
  /** Ausente = gado próprio (lotes cadastrados antes da modalidade existir). */
  modalidade?: ModalidadeLote;
  /** R$/cab/dia. `null`/ausente = vale o parâmetro `custo_operacional` da fazenda. */
  custoOperacional?: number | null;
  movimentacoes: Movimentacao[];
};

type LoteCardProps = {
  lote: Lote;
  gmdRealDiario: { data: string; gmdReal: number }[];
  embarqueAgendado?: { data: string; quantidade: number } | null;
  /**
   * Layout em uma linha só (lote | indicadores | ações), para quando a lista
   * tem largura sobrando. Sem ele o card empilha.
   */
  largo?: boolean;
  onEdit: (lote: Lote) => void;
  onDelete: (lote: Lote) => void;
  onMovimentacoes: (lote: Lote) => void;
  onFaturamento: (lote: Lote) => void;
  onAgendarEmbarque: (lote: Lote) => void;
};

function calcularQuantidadeAtual(movimentacoes: Movimentacao[]): number {
  return movimentacoes.reduce((acc, m) => {
    return m.evento === "Entrada" ? acc + m.quantidade : acc - m.quantidade;
  }, 0);
}

function calcularPesoMedio(
  movimentacoes: Movimentacao[],
  gmdEstimado: number
): number {
  const qtdAtual = calcularQuantidadeAtual(movimentacoes);
  if (qtdAtual <= 0) return 0;

  const hoje = new Date();
  let pesoTotal = 0;

  for (const m of movimentacoes) {
    const dataMovimentacao = new Date(m.data + "T00:00:00");
    const diffMs = hoje.getTime() - dataMovimentacao.getTime();
    const dias = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    const pesoAjustado = m.pesoMedio + gmdEstimado * dias;

    if (m.evento === "Entrada") {
      pesoTotal += m.quantidade * pesoAjustado;
    } else {
      pesoTotal -= m.quantidade * pesoAjustado;
    }
  }

  return pesoTotal / qtdAtual;
}

function calcularPesoMedioInicial(movimentacoes: Movimentacao[]): number {
  const entradas = movimentacoes.filter((m) => m.evento === "Entrada");
  if (entradas.length === 0) return 0;
  const totalAnimais = entradas.reduce((acc, m) => acc + m.quantidade, 0);
  if (totalAnimais <= 0) return 0;
  const pesoTotal = entradas.reduce((acc, m) => acc + m.quantidade * m.pesoMedio, 0);
  return pesoTotal / totalAnimais;
}

export { calcularPesoMedio, calcularPesoMedioInicial, calcularQuantidadeAtual };

function formatDataBr(data: string): string {
  const partes = data.split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}` : data;
}

export function LoteCard({
  lote,
  gmdRealDiario,
  embarqueAgendado,
  largo = false,
  onEdit,
  onDelete,
  onMovimentacoes,
  onFaturamento,
  onAgendarEmbarque,
}: LoteCardProps) {
  const { primaryColor } = useTheme();
  const qtdAtual = calcularQuantidadeAtual(lote.movimentacoes);
  const pesoMedio = calcularPesoMedio(lote.movimentacoes, lote.gmdEstimado);
  const pesoMedioInicial = calcularPesoMedioInicial(lote.movimentacoes);

  // GMD Real medio: soma dos ganhos / dias de confinamento — os dias sem
  // ganho (ex.: adaptação, sem registro no histórico) também diluem a média.
  const entradasMov = lote.movimentacoes
    .filter((m) => m.evento === "Entrada")
    .sort((a, b) => a.data.localeCompare(b.data));
  const diasConfinamento = entradasMov.length > 0
    ? Math.max(0, Math.floor((new Date().getTime() - new Date(entradasMov[0].data + "T00:00:00").getTime()) / 86400000))
    : 0;

  const somaGmdReal = gmdRealDiario.reduce((acc, g) => acc + g.gmdReal, 0);
  const gmdRealMedio = gmdRealDiario.length > 0 && diasConfinamento > 0
    ? somaGmdReal / diasConfinamento
    : null;

  // Peso Real = peso medio inicial + soma dos GMD reais diarios
  const pesoReal = gmdRealDiario.length > 0
    ? pesoMedioInicial + somaGmdReal
    : null;

  const selos: CardSelo[] = [
    lote.ativo
      ? { texto: "Ativo", cor: "#2E7D32", fundo: "#E8F5E9" }
      : { texto: "Inativo", cor: "#C62828", fundo: "#FFEBEE" },
  ];
  if (modalidadeDoLote(lote.modalidade) === "boitel") {
    selos.push({ texto: "Boitel", cor: "#1565C0", fundo: "#E3F2FD" });
  }
  if (embarqueAgendado) {
    selos.push({
      texto: `Embarque ${formatDataBr(embarqueAgendado.data)} · ${embarqueAgendado.quantidade}`,
      cor: "#E65100",
      fundo: "#FFF3E0",
      icone: "truck",
    });
  }

  const indicadores: CardIndicador[] = [
    { rotulo: "Animais", valor: String(qtdAtual), largura: 60 },
    {
      rotulo: "KG Inicial",
      valor: pesoMedioInicial > 0 ? `${pesoMedioInicial.toFixed(1)} kg` : "-",
      largura: 76,
    },
    {
      rotulo: "KG Previsto",
      valor: pesoMedio > 0 ? `${pesoMedio.toFixed(1)} kg` : "-",
      largura: 80,
    },
    { rotulo: "GMD Est.", valor: `${lote.gmdEstimado} kg`, largura: 68 },
  ];
  // No layout largo os indicadores do realizado aparecem sempre, para as
  // colunas alinharem entre os cards; empilhado, só quando há dado.
  if (largo || pesoReal !== null) {
    indicadores.push({
      rotulo: "KG Real",
      valor: pesoReal !== null ? `${pesoReal.toFixed(1)} kg` : "-",
      largura: 76,
      cor: pesoReal !== null ? primaryColor : undefined,
    });
  }
  if (largo || gmdRealMedio !== null) {
    indicadores.push({
      rotulo: "GMD Real",
      valor: gmdRealMedio !== null ? `${gmdRealMedio.toFixed(3)} kg` : "-",
      largura: 76,
      cor: gmdRealMedio !== null ? primaryColor : undefined,
    });
  }
  if (largo || gmdRealDiario.length > 0) {
    indicadores.push({
      rotulo: "Dias",
      valor: gmdRealDiario.length > 0 ? String(gmdRealDiario.length) : "-",
      largura: 44,
    });
  }

  return (
    <CardLista
      titulo={`Lote ${lote.numero}`}
      selos={selos}
      detalhes={[
        !!lote.raca && `${lote.raca} - ${lote.categoria}`,
        lote.produtor,
        !!lote.piqueteNome && `Piquete: ${lote.piqueteNome}`,
      ]}
      indicadores={indicadores}
      largo={largo}
      corDestaque={embarqueAgendado ? "#E65100" : undefined}
      fundo={embarqueAgendado ? "#FFF8EF" : undefined}
      acoes={[
        {
          icone: "dollar-sign",
          cor: "#FF9800",
          rotulo: "Faturamento",
          onPress: () => onFaturamento(lote),
        },
        {
          icone: "shopping-cart",
          cor: "#2E7D32",
          rotulo: "Movimentações",
          onPress: () => onMovimentacoes(lote),
        },
        {
          icone: "truck",
          cor: "#E65100",
          rotulo: "Agendar embarque",
          onPress: () => onAgendarEmbarque(lote),
        },
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar lote", onPress: () => onEdit(lote) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir lote", onPress: () => onDelete(lote) },
      ]}
    />
  );
}
