import { CardAcao } from "@/components/CardLista";
import {
  formatarQuantidade,
  InsumoLavoura,
  POSICAO_VAZIA,
  PosicaoEstoque,
  SituacaoEstoque,
  situacaoEstoque,
} from "@/utils/estoqueLavoura";
import { Feather } from "@expo/vector-icons";
import { Image, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export const APARENCIA_SITUACAO: Record<SituacaoEstoque, { rotulo: string; cor: string; fundo: string }> = {
  ok: { rotulo: "Em estoque", cor: "#2E7D32", fundo: "#E8F5E9" },
  baixo: { rotulo: "Estoque baixo", cor: "#E65100", fundo: "#FFF3E0" },
  zerado: { rotulo: "Sem estoque", cor: "#757575", fundo: "#EEEEEE" },
  negativo: { rotulo: "Negativo", cor: "#C62828", fundo: "#FFEBEE" },
};

type InsumoLavouraCardProps = {
  insumo: InsumoLavoura;
  posicao?: PosicaoEstoque;
  /** Ações em uma linha com o resto do card, para quando a lista tem largura sobrando. */
  largo?: boolean;
  acoes?: CardAcao[];
  /** Toque na miniatura (só quando o insumo tem foto). */
  onFoto?: (insumo: InsumoLavoura) => void;
  /** Toque no card inteiro (ex.: abrir as movimentações do produto). */
  onPress?: (insumo: InsumoLavoura) => void;
};

/** Card do insumo da lavoura: foto da embalagem, identificação e a quantidade em estoque em destaque. */
export function InsumoLavouraCard({
  insumo,
  posicao = POSICAO_VAZIA,
  largo = false,
  acoes = [],
  onFoto,
  onPress,
}: InsumoLavouraCardProps) {
  const situacao = situacaoEstoque(posicao.saldo, insumo.estoqueMinimo);
  const aparencia = APARENCIA_SITUACAO[situacao];
  const detalhes = [insumo.categoria, insumo.fabricante, insumo.principioAtivo].filter(Boolean).join(" · ");

  const botoes = acoes.length > 0 && (
    <View style={styles.acoes}>
      {acoes.map((acao) => (
        <TouchableOpacity
          key={acao.rotulo}
          style={styles.acaoBotao}
          activeOpacity={0.7}
          accessibilityLabel={acao.rotulo}
          onPress={acao.onPress}
        >
          <Feather name={acao.icone} size={16} color={acao.cor} />
        </TouchableOpacity>
      ))}
    </View>
  );

  const estiloCard = [
    styles.card,
    situacao !== "ok" && situacao !== "zerado" && { borderLeftColor: aparencia.cor },
  ];

  const conteudo = (
    <>
      <View style={styles.linha}>
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={!insumo.fotoUrl || !onFoto}
          accessibilityLabel={`Ver foto da embalagem de ${insumo.nome}`}
          onPress={() => onFoto?.(insumo)}
        >
          {insumo.fotoUrl ? (
            <Image source={{ uri: insumo.fotoUrl }} style={styles.foto} resizeMode="cover" />
          ) : (
            <View style={[styles.foto, styles.fotoVazia]}>
              <Feather name="package" size={22} color="#BDBDBD" />
            </View>
          )}
        </TouchableOpacity>

        <View style={styles.identificacao}>
          <Text style={styles.titulo} numberOfLines={2}>
            {insumo.nome}
          </Text>
          {!!detalhes && (
            <Text style={styles.detalhe} numberOfLines={2}>
              {detalhes}
            </Text>
          )}
          <View style={styles.selosLinha}>
            <View style={[styles.selo, { backgroundColor: aparencia.fundo }]}>
              <Text style={[styles.seloText, { color: aparencia.cor }]}>{aparencia.rotulo}</Text>
            </View>
            {insumo.estoqueMinimo != null && insumo.estoqueMinimo > 0 && (
              <Text style={styles.minimo}>mín. {formatarQuantidade(insumo.estoqueMinimo, insumo.unidade)}</Text>
            )}
          </View>
        </View>

        <View style={styles.saldoBox}>
          <Text style={[styles.saldo, { color: situacao === "ok" ? "#1a1a1a" : aparencia.cor }]} numberOfLines={1}>
            {posicao.saldo.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}
          </Text>
          <Text style={styles.unidade}>{insumo.unidade}</Text>
        </View>

        {largo && botoes}
        {!!onPress && <Feather name="chevron-right" size={18} color="#BDBDBD" />}
      </View>
      {!largo && botoes && <View style={styles.acoesLinha}>{botoes}</View>}
    </>
  );

  if (!onPress) return <View style={estiloCard}>{conteudo}</View>;

  return (
    <TouchableOpacity style={estiloCard} activeOpacity={0.7} onPress={() => onPress(insumo)}>
      {conteudo}
    </TouchableOpacity>
  );
}

type FotoEmbalagemModalProps = {
  /** Insumo cuja foto é mostrada; null fecha o modal. */
  insumo: Pick<InsumoLavoura, "nome" | "fotoUrl"> | null;
  onClose: () => void;
};

/** Foto da embalagem em tela cheia, para conferir o rótulo. */
export function FotoEmbalagemModal({ insumo, onClose }: FotoEmbalagemModalProps) {
  return (
    <Modal visible={!!insumo?.fotoUrl} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.fotoOverlay}>
        <View style={styles.fotoTopo}>
          <Text style={styles.fotoTitulo} numberOfLines={1}>
            {insumo?.nome ?? ""}
          </Text>
          <TouchableOpacity onPress={onClose} activeOpacity={0.7} accessibilityLabel="Fechar foto">
            <Feather name="x" size={28} color="#FFF" />
          </TouchableOpacity>
        </View>
        {!!insumo?.fotoUrl && (
          <Image source={{ uri: insumo.fotoUrl }} style={styles.fotoAmpliada} resizeMode="contain" />
        )}
      </View>
    </Modal>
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
  linha: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  foto: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: "#E0E0E0",
  },
  fotoVazia: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ECECEC",
  },
  identificacao: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titulo: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  detalhe: {
    fontSize: 12,
    color: "#888",
  },
  selosLinha: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    rowGap: 2,
    marginTop: 2,
  },
  selo: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  seloText: {
    fontSize: 11,
    fontWeight: "700",
  },
  minimo: {
    fontSize: 11,
    color: "#999",
  },
  saldoBox: {
    alignItems: "flex-end",
    minWidth: 72,
  },
  saldo: {
    fontSize: 22,
    fontWeight: "800",
  },
  unidade: {
    fontSize: 12,
    fontWeight: "600",
    color: "#888",
  },
  acoesLinha: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 6,
  },
  acoes: {
    flexDirection: "row",
    gap: 4,
  },
  acaoBotao: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  fotoOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    padding: 16,
  },
  fotoTopo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 24,
    paddingBottom: 12,
  },
  fotoTitulo: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: "#FFF",
  },
  fotoAmpliada: {
    flex: 1,
    width: "100%",
  },
});
