import { Feather } from "@expo/vector-icons";
import { ComponentProps, ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type NomeIcone = ComponentProps<typeof Feather>["name"];

export type CardSelo = {
  texto: string;
  cor: string;
  fundo: string;
  icone?: NomeIcone;
  /** Cor da borda, para selos de fundo neutro (ex.: "Inativo"). */
  borda?: string;
};

export type CardIndicador = {
  rotulo: string;
  valor: string;
  /** Largura da coluna no layout largo, para os valores alinharem entre os cards. */
  largura: number;
  cor?: string;
};

export type CardAcao = {
  icone: NomeIcone;
  cor: string;
  /** Rótulo de acessibilidade. */
  rotulo: string;
  onPress: () => void;
};

type CardListaProps = {
  titulo: string;
  selos?: CardSelo[];
  /** Informações secundárias, mostradas em uma linha separadas por "·". */
  detalhes?: (string | false | null | undefined)[];
  /** Observação livre, em itálico. */
  nota?: string;
  indicadores?: CardIndicador[];
  /** Conteúdo próprio do card (ex.: barra de nível do tanque). */
  extra?: ReactNode;
  larguraExtra?: number;
  /** `null` reserva o espaço da ação no layout largo, para os botões alinharem em coluna. */
  acoes?: (CardAcao | null)[];
  /**
   * Layout em uma linha só (identificação | indicadores | ações), para quando a
   * lista tem largura sobrando. Sem ele o card empilha em duas linhas.
   */
  largo?: boolean;
  /** Cor da borda esquerda, para destacar alertas. */
  corDestaque?: string;
  fundo?: string;
};

/** No layout empilhado os indicadores quebram em linhas de até 4 colunas. */
const COLUNAS_EMPILHADO = 4;

/** Card compacto das listas de cadastro (insumos, lotes, dietas, roteiros...). */
export function CardLista({
  titulo,
  selos = [],
  detalhes = [],
  nota,
  indicadores = [],
  extra,
  larguraExtra = 220,
  acoes = [],
  largo = false,
  corDestaque,
  fundo,
}: CardListaProps) {
  const textoDetalhes = detalhes.filter(Boolean).join(" · ");

  const identificacao = (
    <View style={largo ? styles.identificacao : styles.identificacaoEmpilhada}>
      <View style={styles.tituloLinha}>
        <Text style={styles.titulo} numberOfLines={2}>
          {titulo}
        </Text>
        {selos.map((selo) => (
          <View
            key={selo.texto}
            style={[
              styles.selo,
              { backgroundColor: selo.fundo },
              !!selo.borda && { borderWidth: 1, borderColor: selo.borda },
            ]}
          >
            {selo.icone && <Feather name={selo.icone} size={11} color={selo.cor} />}
            <Text style={[styles.seloText, { color: selo.cor }]}>{selo.texto}</Text>
          </View>
        ))}
      </View>
      {!!textoDetalhes && (
        <Text style={styles.detalhe} numberOfLines={2}>
          {textoDetalhes}
        </Text>
      )}
      {!!nota && (
        <Text style={styles.nota} numberOfLines={2}>
          {nota}
        </Text>
      )}
    </View>
  );

  const botoes = acoes.some((a) => a !== null) && (
    <View style={styles.acoes}>
      {acoes.map((acao, i) =>
        acao ? (
          <TouchableOpacity
            key={acao.rotulo}
            style={styles.acaoBotao}
            activeOpacity={0.7}
            accessibilityLabel={acao.rotulo}
            onPress={acao.onPress}
          >
            <Feather name={acao.icone} size={16} color={acao.cor} />
          </TouchableOpacity>
        ) : (
          largo && <View key={`vazio-${i}`} style={styles.acaoVazia} />
        )
      )}
    </View>
  );

  const renderIndicador = (ind: CardIndicador) => (
    <View key={ind.rotulo} style={largo ? { width: ind.largura } : styles.indicadorEmpilhado}>
      <Text style={styles.indicadorRotulo} numberOfLines={1}>
        {ind.rotulo}
      </Text>
      <Text style={[styles.indicadorValor, !!ind.cor && { color: ind.cor }]} numberOfLines={1}>
        {ind.valor}
      </Text>
    </View>
  );

  const estiloCard = [
    styles.card,
    !!fundo && { backgroundColor: fundo },
    !!corDestaque && { borderLeftColor: corDestaque },
  ];

  if (largo) {
    return (
      <View style={[estiloCard, styles.cardLargo]}>
        {identificacao}
        {!!extra && <View style={{ width: larguraExtra }}>{extra}</View>}
        {indicadores.map(renderIndicador)}
        {botoes}
      </View>
    );
  }

  // Empilhado: linhas de até 4 indicadores; a última é completada com colunas
  // vazias para as colunas continuarem alinhadas com a linha de cima.
  const linhas: CardIndicador[][] = [];
  for (let i = 0; i < indicadores.length; i += COLUNAS_EMPILHADO) {
    linhas.push(indicadores.slice(i, i + COLUNAS_EMPILHADO));
  }

  return (
    <View style={estiloCard}>
      <View style={styles.topo}>
        {identificacao}
        {botoes}
      </View>
      {!!extra && <View style={styles.extraEmpilhado}>{extra}</View>}
      {linhas.map((linha, i) => (
        <View key={i} style={styles.indicadoresLinha}>
          {linha.map(renderIndicador)}
          {linhas.length > 1 &&
            Array.from({ length: COLUNAS_EMPILHADO - linha.length }, (_, j) => (
              <View key={`vazio-${j}`} style={styles.indicadorEmpilhado} />
            ))}
        </View>
      ))}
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
  // Com muitas ações em tela estreita os botões descem para uma linha própria
  // (alinhados à direita) em vez de espremer a identificação.
  topo: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: 8,
  },
  identificacao: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  identificacaoEmpilhada: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
    minWidth: 0,
    gap: 2,
  },
  tituloLinha: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    rowGap: 4,
  },
  titulo: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
    flexShrink: 1,
  },
  selo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  seloText: {
    fontSize: 11,
    fontWeight: "700",
  },
  detalhe: {
    fontSize: 12,
    color: "#888",
  },
  nota: {
    fontSize: 12,
    color: "#666",
    fontStyle: "italic",
  },
  extraEmpilhado: {
    marginTop: 8,
  },
  indicadoresLinha: {
    flexDirection: "row",
    marginTop: 8,
    gap: 8,
  },
  indicadorEmpilhado: {
    flex: 1,
    minWidth: 0,
  },
  indicadorRotulo: {
    fontSize: 11,
    color: "#999",
  },
  indicadorValor: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  acoes: {
    flexDirection: "row",
    gap: 4,
    marginLeft: "auto",
  },
  acaoBotao: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  acaoVazia: {
    width: 34,
    height: 34,
  },
});
