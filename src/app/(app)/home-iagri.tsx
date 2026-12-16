import { BotoesLancamentoLavoura } from "@/components/BotoesLancamentoLavoura";
import { DrawerSceneWrapper } from "@/components/drawe-scene-wrapper";
import { DrawerToggleButton } from "@/components/DrawerToggleButton";
import { Input } from "@/components/Input";
import { FotoEmbalagemModal, InsumoLavouraCard } from "@/components/InsumoLavouraCard";
import { LancamentoLavouraModal } from "@/components/LancamentoLavouraModal";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { podeAcessar } from "@/constants/telas";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useEstoqueLavoura } from "@/hooks/useEstoqueLavoura";
import { useResponsive } from "@/hooks/useResponsive";
import { avisar } from "@/services/alerta";
import {
  FiltroEstoque,
  filtrarInsumos,
  InsumoLavoura,
  LancamentoLavoura,
  resumirEstoque,
  TipoMovimentacaoLavoura,
} from "@/utils/estoqueLavoura";
import { formatarReais } from "@/utils/insumoMovimentacoes";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type Situacao = NonNullable<FiltroEstoque["situacao"]>;

export default function HomeIAgri() {
  const { isTablet, isDesktop, maxWidthContent, containerPadding, titleFontSize, headerPaddingTop } = useResponsive();
  const { selectedFazendaNome, userProfile } = useAuth();
  const { primaryColor } = useTheme();
  const router = useRouter();
  const estoque = useEstoqueLavoura();
  const { insumos, posicoes, movimentacoes, loading } = estoque;

  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("todos");
  const [categoria, setCategoria] = useState("");
  const [lancamentoTipo, setLancamentoTipo] = useState<TipoMovimentacaoLavoura | null>(null);
  const [fotoInsumo, setFotoInsumo] = useState<InsumoLavoura | null>(null);

  const podeLancar = podeAcessar(userProfile, "movimentacoes-lavoura");
  const podeCadastrar = podeAcessar(userProfile, "insumos-lavoura");

  const resumo = useMemo(() => resumirEstoque(insumos, posicoes), [insumos, posicoes]);
  const categorias = useMemo(
    () => [...new Set(insumos.map((i) => i.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [insumos]
  );
  const filtrados = useMemo(
    () => filtrarInsumos(insumos, posicoes, { busca, situacao, categoria }),
    [insumos, posicoes, busca, situacao, categoria]
  );

  const indicadores: { valor: Situacao; rotulo: string; numero: number; cor: string }[] = [
    { valor: "todos", rotulo: "Produtos", numero: resumo.produtos, cor: "#1a1a1a" },
    { valor: "comEstoque", rotulo: "Com estoque", numero: resumo.comEstoque, cor: "#2E7D32" },
    { valor: "baixo", rotulo: "Estoque baixo", numero: resumo.baixos, cor: "#E65100" },
    { valor: "semEstoque", rotulo: "Sem estoque", numero: resumo.zerados + resumo.negativos, cor: "#757575" },
  ];

  async function salvarLancamento(lancamento: LancamentoLavoura) {
    try {
      await estoque.lancar(lancamento);
      setLancamentoTipo(null);
    } catch (error) {
      console.error("Erro ao salvar lançamento:", error);
      avisar("Erro", "Não foi possível salvar o lançamento.");
      // Com vários produtos, parte pode ter sido gravada antes da falha.
      estoque.recarregar();
    }
  }

  function abrirMovimentacoes(insumo: InsumoLavoura) {
    router.push({ pathname: "/(app)/movimentacoes-lavoura", params: { insumo: insumo.id } } as any);
  }

  return (
    <DrawerSceneWrapper>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.select({ ios: "padding", android: "height" })}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.container,
              { padding: containerPadding },
              isTablet && !isDesktop && { maxWidth: maxWidthContent, alignSelf: "center" as const, width: "100%" },
            ]}
          >
            <View style={[styles.header, { paddingTop: headerPaddingTop }]}>
              <Text style={[styles.title, { fontSize: titleFontSize, flex: 1 }]} numberOfLines={1}>
                Estoque
              </Text>
              {!isDesktop && <DrawerToggleButton tintColor="#000000" />}
            </View>
            <Text style={styles.subtitle}>
              {selectedFazendaNome ?? ""} - Insumos da lavoura
            </Text>

            {podeLancar && !loading && !estoque.erro && (
              <BotoesLancamentoLavoura temInsumos={insumos.length > 0} onLancar={setLancamentoTipo} />
            )}

            {loading ? (
              <LoadingIndicator
                size="large"
                color={primaryColor}
                style={{ marginTop: 32 }}
                progresso={estoque.progresso}
              />
            ) : estoque.erro ? (
              <View style={styles.vazio}>
                <Text style={styles.emptyText}>Não foi possível carregar o estoque.</Text>
                <TouchableOpacity style={styles.linkButton} activeOpacity={0.7} onPress={estoque.recarregar}>
                  <Text style={[styles.linkButtonLabel, { color: primaryColor }]}>Tentar de novo</Text>
                </TouchableOpacity>
              </View>
            ) : insumos.length === 0 ? (
              <View style={styles.vazio}>
                <Feather name="package" size={40} color="#DCDCDC" />
                <Text style={styles.emptyText}>Nenhum insumo da lavoura cadastrado.</Text>
                {podeCadastrar && (
                  <TouchableOpacity
                    style={[styles.addButton, { backgroundColor: primaryColor }]}
                    activeOpacity={0.8}
                    onPress={() => router.push("/(app)/insumos-lavoura" as any)}
                  >
                    <Feather name="plus" size={20} color="#FFF" />
                    <Text style={styles.addButtonLabel}>Cadastrar insumos</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <>
                {/* Os indicadores também são o filtro de situação */}
                <View style={styles.indicadores}>
                  {indicadores.map((ind) => {
                    const ativo = situacao === ind.valor;
                    return (
                      <TouchableOpacity
                        key={ind.valor}
                        style={[styles.indicador, ativo && { borderColor: primaryColor, backgroundColor: "#FFF" }]}
                        activeOpacity={0.7}
                        onPress={() => setSituacao(ind.valor)}
                      >
                        <Text style={[styles.indicadorNumero, { color: ind.cor }]}>{ind.numero}</Text>
                        <Text style={styles.indicadorRotulo} numberOfLines={2}>
                          {ind.rotulo}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {(resumo.valorTotal > 0 || resumo.negativos > 0) && (
                  <View style={styles.resumoLinha}>
                    {resumo.valorTotal > 0 && (
                      <Text style={styles.resumoTexto}>
                        Valor em estoque: <Text style={styles.resumoForte}>{formatarReais(resumo.valorTotal)}</Text>
                        {resumo.semCusto > 0 ? ` (${resumo.semCusto} sem custo informado)` : ""}
                      </Text>
                    )}
                    {resumo.negativos > 0 && (
                      <Text style={[styles.resumoTexto, { color: "#C62828" }]}>
                        {resumo.negativos === 1
                          ? "1 produto com estoque negativo — confira os lançamentos."
                          : `${resumo.negativos} produtos com estoque negativo — confira os lançamentos.`}
                      </Text>
                    )}
                  </View>
                )}

                <View style={styles.buscaBox}>
                  <Feather name="search" size={18} color="#999" style={styles.buscaIcone} />
                  <Input
                    placeholder="Buscar por nome, fabricante ou princípio ativo"
                    value={busca}
                    onChangeText={setBusca}
                    style={styles.buscaInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {!!busca && (
                    <TouchableOpacity
                      style={styles.buscaLimpar}
                      activeOpacity={0.7}
                      accessibilityLabel="Limpar busca"
                      onPress={() => setBusca("")}
                    >
                      <Feather name="x" size={18} color="#999" />
                    </TouchableOpacity>
                  )}
                </View>

                {categorias.length > 1 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chips}
                    keyboardShouldPersistTaps="handled"
                  >
                    {["", ...categorias].map((c) => {
                      const ativo = categoria === c;
                      return (
                        <TouchableOpacity
                          key={c || "todas"}
                          style={[styles.chip, ativo && { backgroundColor: primaryColor }]}
                          activeOpacity={0.7}
                          onPress={() => setCategoria(c)}
                        >
                          <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>{c || "Todas"}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}

                {filtrados.length === 0 ? (
                  <Text style={styles.emptyText}>Nenhum produto encontrado com esses filtros.</Text>
                ) : (
                  <View style={styles.list}>
                    {filtrados.map((insumo) => (
                      <InsumoLavouraCard
                        key={insumo.id}
                        insumo={insumo}
                        posicao={posicoes.get(insumo.id)}
                        onFoto={setFotoInsumo}
                        onPress={podeLancar ? abrirMovimentacoes : undefined}
                      />
                    ))}
                  </View>
                )}
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LancamentoLavouraModal
        visible={lancamentoTipo !== null}
        tipo={lancamentoTipo ?? "entrada"}
        insumos={insumos}
        posicoes={posicoes}
        movimentacoes={movimentacoes}
        onSalvar={salvarLancamento}
        onClose={() => setLancamentoTipo(null)}
      />

      <FotoEmbalagemModal insumo={fotoInsumo} onClose={() => setFotoInsumo(null)} />
    </DrawerSceneWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FDFDFD",
    padding: 32,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 40,
    marginBottom: 8,
  },
  title: {
    fontSize: 32,
    fontWeight: "900",
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
  },
  indicadores: {
    flexDirection: "row",
    gap: 8,
    marginTop: 24,
  },
  indicador: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#F5F5F5",
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "transparent",
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  indicadorNumero: {
    fontSize: 22,
    fontWeight: "800",
  },
  indicadorRotulo: {
    fontSize: 11,
    fontWeight: "600",
    color: "#888",
    textAlign: "center",
  },
  resumoLinha: {
    marginTop: 12,
    gap: 4,
  },
  resumoTexto: {
    fontSize: 13,
    color: "#666",
  },
  resumoForte: {
    fontWeight: "700",
    color: "#1a1a1a",
  },
  buscaBox: {
    marginTop: 16,
    justifyContent: "center",
  },
  buscaIcone: {
    position: "absolute",
    left: 12,
    zIndex: 1,
  },
  buscaInput: {
    paddingLeft: 38,
    paddingRight: 38,
    backgroundColor: "#FFF",
  },
  buscaLimpar: {
    position: "absolute",
    right: 4,
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  chips: {
    flexDirection: "row",
    gap: 6,
    paddingTop: 12,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#F0F0F0",
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#666",
  },
  chipTextAtivo: {
    color: "#FFF",
  },
  list: {
    marginTop: 16,
    gap: 8,
  },
  vazio: {
    alignItems: "center",
    marginTop: 40,
    gap: 4,
  },
  emptyText: {
    textAlign: "center",
    marginTop: 16,
    fontSize: 16,
    color: "#999",
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    borderRadius: 8,
    height: 48,
    gap: 8,
    marginTop: 24,
  },
  addButtonLabel: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },
  linkButton: {
    alignItems: "center",
    justifyContent: "center",
    height: 40,
    paddingHorizontal: 16,
  },
  linkButtonLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
});
