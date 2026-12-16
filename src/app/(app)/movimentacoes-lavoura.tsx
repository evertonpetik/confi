import {
  APARENCIA_TIPO_MOVIMENTACAO,
  BotoesLancamentoLavoura,
  TIPOS_MOVIMENTACAO_LAVOURA,
} from "@/components/BotoesLancamentoLavoura";
import { CardIndicador, CardLista } from "@/components/CardLista";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DrawerSceneWrapper } from "@/components/drawe-scene-wrapper";
import { DrawerToggleButton } from "@/components/DrawerToggleButton";
import { FotoEmbalagemModal, InsumoLavouraCard } from "@/components/InsumoLavouraCard";
import { LancamentoLavouraModal } from "@/components/LancamentoLavouraModal";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { Select } from "@/components/Select";
import { useTheme } from "@/contexts/ThemeContext";
import { useCardLargo } from "@/hooks/useCardLargo";
import { useEstoqueLavoura } from "@/hooks/useEstoqueLavoura";
import { useResponsive } from "@/hooks/useResponsive";
import { avisar } from "@/services/alerta";
import {
  dosePorHectare,
  formatarDataBR,
  formatarQuantidade,
  InsumoLavoura,
  LancamentoLavoura,
  montarExtrato,
  MovimentacaoComSaldo,
  MovimentacaoLavoura,
  ROTULO_TIPO_MOVIMENTACAO,
  sinalDaMovimentacao,
  TipoMovimentacaoLavoura,
} from "@/utils/estoqueLavoura";
import { formatarReais } from "@/utils/insumoMovimentacoes";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

/** Lançamentos mostrados por vez; o restante entra com "Mostrar mais". */
const POR_PAGINA = 30;

const ROTULO_FILTRO_TIPO: Record<TipoMovimentacaoLavoura, string> = {
  entrada: "Entradas",
  aplicacao: "Aplicações",
  saida: "Saídas",
};

export default function MovimentacoesLavoura() {
  const { primaryColor } = useTheme();
  const { isTablet, isDesktop, maxWidthContent, containerPadding, titleFontSize, headerPaddingTop } = useResponsive();
  const cardLargo = useCardLargo();
  const params = useLocalSearchParams<{ insumo?: string }>();
  const estoque = useEstoqueLavoura();
  const { insumos, movimentacoes, posicoes, loading } = estoque;

  const [insumoId, setInsumoId] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState<TipoMovimentacaoLavoura | "">("");
  const [limite, setLimite] = useState(POR_PAGINA);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalTipo, setModalTipo] = useState<TipoMovimentacaoLavoura>("entrada");
  const [editando, setEditando] = useState<MovimentacaoLavoura | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MovimentacaoComSaldo | null>(null);
  const [fotoInsumo, setFotoInsumo] = useState<InsumoLavoura | null>(null);

  // Vindo da tela de estoque, a lista já abre no produto tocado.
  useEffect(() => {
    setInsumoId(typeof params.insumo === "string" ? params.insumo : "");
  }, [params.insumo]);

  useEffect(() => {
    setLimite(POR_PAGINA);
  }, [insumoId, tipoFiltro]);

  const insumoPorId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const insumoSelecionado = insumoPorId.get(insumoId) ?? null;
  const posicaoSelecionada = insumoSelecionado ? posicoes.get(insumoSelecionado.id) : undefined;

  const opcoesInsumo = useMemo(
    () => [{ label: "Todos os produtos", value: "" }, ...insumos.map((i) => ({ label: i.nome, value: i.id }))],
    [insumos]
  );

  // O saldo após cada lançamento é calculado sobre o histórico inteiro, antes dos filtros.
  const extrato = useMemo(() => montarExtrato(movimentacoes).reverse(), [movimentacoes]);
  const filtradas = useMemo(
    () =>
      extrato.filter(
        (m) => (!insumoSelecionado || m.insumoId === insumoSelecionado.id) && (!tipoFiltro || m.tipo === tipoFiltro)
      ),
    [extrato, insumoSelecionado, tipoFiltro]
  );
  const visiveis = filtradas.slice(0, limite);

  function abrirNovo(tipo: TipoMovimentacaoLavoura) {
    setEditando(null);
    setModalTipo(tipo);
    setModalVisible(true);
  }

  function abrirEdicao(mov: MovimentacaoLavoura) {
    if (!insumoPorId.has(mov.insumoId)) {
      avisar("Atenção", "O insumo deste lançamento não existe mais. Só é possível excluí-lo.");
      return;
    }
    setEditando(mov);
    setModalTipo(mov.tipo);
    setModalVisible(true);
  }

  function fecharModal() {
    setModalVisible(false);
    setEditando(null);
  }

  async function salvarLancamento(lancamento: LancamentoLavoura) {
    try {
      if (editando) {
        await estoque.atualizar(editando.id, lancamento);
      } else {
        await estoque.lancar(lancamento);
      }
      fecharModal();
    } catch (error) {
      console.error("Erro ao salvar lançamento:", error);
      avisar("Erro", "Não foi possível salvar o lançamento.");
      // Com vários produtos, parte pode ter sido gravada antes da falha.
      estoque.recarregar();
    }
  }

  async function handleConfirmDelete() {
    const mov = deleteTarget;
    if (!mov) return;
    setDeleteTarget(null);
    try {
      await estoque.excluir(mov.id);
    } catch (error) {
      console.error("Erro ao excluir lançamento:", error);
      avisar("Erro", "Não foi possível excluir o lançamento.");
    }
  }

  function renderMovimentacao(mov: MovimentacaoComSaldo) {
    const insumo = insumoPorId.get(mov.insumoId);
    const unidade = insumo?.unidade ?? "";
    const aparencia = APARENCIA_TIPO_MOVIMENTACAO[mov.tipo];
    const sinal = sinalDaMovimentacao(mov.tipo) > 0 ? "+" : "−";
    const dose = mov.tipo === "aplicacao" ? dosePorHectare(mov.quantidade, mov.areaHa) : null;
    const temValor = mov.tipo === "entrada" && mov.valorUnitario != null && mov.valorUnitario > 0;

    const indicadores: CardIndicador[] = [
      {
        rotulo: "Quantidade",
        valor: `${sinal}${formatarQuantidade(mov.quantidade, unidade)}`,
        largura: 120,
        cor: aparencia.cor,
      },
      {
        rotulo: "Estoque após",
        valor: formatarQuantidade(mov.saldo, unidade),
        largura: 120,
        cor: mov.saldo < 0 ? "#C62828" : undefined,
      },
    ];
    if (mov.tipo === "entrada") {
      indicadores.push({
        rotulo: "Valor total",
        valor: temValor ? formatarReais(mov.quantidade * mov.valorUnitario!) : "-",
        largura: 120,
      });
    } else if (mov.tipo === "aplicacao") {
      indicadores.push({
        rotulo: "Dose",
        valor: dose !== null ? `${formatarQuantidade(dose, unidade, 2)}/ha` : "-",
        largura: 120,
      });
    } else if (cardLargo.largo) {
      // Só reserva a coluna, para os botões alinharem com os outros cards.
      indicadores.push({ rotulo: "", valor: "", largura: 120 });
    }

    return (
      <CardLista
        key={mov.id}
        titulo={insumo?.nome ?? "Insumo excluído"}
        selos={[
          {
            texto: ROTULO_TIPO_MOVIMENTACAO[mov.tipo],
            cor: aparencia.cor,
            fundo: aparencia.fundo,
            icone: aparencia.icone,
          },
        ]}
        detalhes={[
          formatarDataBR(mov.data),
          mov.tipo === "aplicacao" && mov.talhao,
          mov.tipo === "aplicacao" && mov.cultura,
          mov.tipo === "aplicacao" && !!mov.areaHa && formatarQuantidade(mov.areaHa, "ha", 2),
          mov.tipo !== "aplicacao" && mov.motivo,
          mov.tipo === "entrada" && mov.fornecedor,
          mov.tipo === "entrada" && !!mov.notaFiscal && `NF ${mov.notaFiscal}`,
          temValor && `${formatarReais(mov.valorUnitario!, 4)}/${unidade}`,
          mov.criadoPor,
        ]}
        nota={mov.observacao}
        indicadores={indicadores}
        largo={cardLargo.largo}
        corDestaque={aparencia.cor}
        acoes={[
          { icone: "edit-2", cor: primaryColor, rotulo: "Editar", onPress: () => abrirEdicao(mov) },
          { icone: "trash-2", cor: "#E53935", rotulo: "Excluir", onPress: () => setDeleteTarget(mov) },
        ]}
      />
    );
  }

  const alvoInsumo = deleteTarget ? insumoPorId.get(deleteTarget.insumoId) : undefined;
  const mensagemExclusao = deleteTarget
    ? `Deseja realmente excluir a ${ROTULO_TIPO_MOVIMENTACAO[deleteTarget.tipo].toLowerCase()} de ${formatarQuantidade(
        deleteTarget.quantidade,
        alvoInsumo?.unidade ?? ""
      )} de "${alvoInsumo?.nome ?? "insumo excluído"}" em ${formatarDataBR(deleteTarget.data)}? O estoque será recalculado.`
    : "";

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
          <View style={[styles.container, { padding: containerPadding }, isTablet && !isDesktop && { maxWidth: maxWidthContent, alignSelf: "center" as const, width: "100%" }]}>
            <View
              style={[styles.header, { paddingTop: headerPaddingTop }]}
              onLayout={cardLargo.onLayout}
            >
              <Text style={[styles.title, { fontSize: titleFontSize, flex: 1 }]} numberOfLines={1}>Lançamentos</Text>
              {!isDesktop && <DrawerToggleButton tintColor="#000000" />}
            </View>

            <Text style={styles.subtitle}>
              Entradas, aplicações e saídas do estoque da lavoura.
            </Text>

            {loading ? (
              <LoadingIndicator
                size="large"
                color={primaryColor}
                style={{ marginTop: 32 }}
                progresso={estoque.progresso}
              />
            ) : estoque.erro ? (
              <Text style={styles.emptyText}>
                Não foi possível carregar os lançamentos.
              </Text>
            ) : (
              <>
                <BotoesLancamentoLavoura temInsumos={insumos.length > 0} onLancar={abrirNovo} />

                <View style={styles.filtros}>
                  <Select
                    placeholder="Todos os produtos"
                    value={insumoSelecionado?.id ?? ""}
                    options={opcoesInsumo}
                    onSelect={setInsumoId}
                  />
                  <View style={styles.chips}>
                    {(["", ...TIPOS_MOVIMENTACAO_LAVOURA] as const).map((t) => {
                      const ativo = tipoFiltro === t;
                      return (
                        <TouchableOpacity
                          key={t || "todos"}
                          style={[styles.chip, ativo && { backgroundColor: primaryColor }]}
                          activeOpacity={0.7}
                          onPress={() => setTipoFiltro(t)}
                        >
                          <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>
                            {t ? ROTULO_FILTRO_TIPO[t] : "Todos"}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {insumoSelecionado && (
                  <View style={styles.produto}>
                    <InsumoLavouraCard
                      insumo={insumoSelecionado}
                      posicao={posicaoSelecionada}
                      onFoto={setFotoInsumo}
                    />
                    {posicaoSelecionada && (
                      <Text style={styles.produtoResumo}>
                        {[
                          posicaoSelecionada.custoMedio !== null &&
                            `Custo médio: ${formatarReais(posicaoSelecionada.custoMedio, 4)}/${insumoSelecionado.unidade}`,
                          !!posicaoSelecionada.valorEstoque &&
                            `Valor em estoque: ${formatarReais(posicaoSelecionada.valorEstoque)}`,
                          posicaoSelecionada.aplicado > 0 &&
                            `Total aplicado: ${formatarQuantidade(posicaoSelecionada.aplicado, insumoSelecionado.unidade)}`,
                          posicaoSelecionada.ultimaAplicacao &&
                            `Última aplicação: ${formatarDataBR(posicaoSelecionada.ultimaAplicacao)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    )}
                  </View>
                )}

                {filtradas.length === 0 ? (
                  <Text style={styles.emptyText}>
                    {movimentacoes.length === 0
                      ? "Nenhum lançamento ainda."
                      : "Nenhum lançamento encontrado com esses filtros."}
                  </Text>
                ) : (
                  <View style={styles.list}>
                    {visiveis.map(renderMovimentacao)}
                    {filtradas.length > visiveis.length && (
                      <TouchableOpacity
                        style={styles.maisButton}
                        activeOpacity={0.7}
                        onPress={() => setLimite((l) => l + POR_PAGINA)}
                      >
                        <Text style={[styles.maisButtonLabel, { color: primaryColor }]}>
                          Mostrar mais ({filtradas.length - visiveis.length} restantes)
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LancamentoLavouraModal
        visible={modalVisible}
        tipo={modalTipo}
        insumos={insumos}
        posicoes={posicoes}
        movimentacoes={movimentacoes}
        editando={editando}
        insumoInicialId={insumoSelecionado?.id}
        onSalvar={salvarLancamento}
        onClose={fecharModal}
      />

      <FotoEmbalagemModal insumo={fotoInsumo} onClose={() => setFotoInsumo(null)} />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Excluir Lançamento"
        message={mensagemExclusao}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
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
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: "900",
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
    marginTop: 8,
  },
  filtros: {
    marginTop: 24,
    gap: 12,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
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
  produto: {
    marginTop: 16,
    gap: 6,
  },
  produtoResumo: {
    fontSize: 13,
    color: "#666",
  },
  emptyText: {
    textAlign: "center",
    marginTop: 32,
    fontSize: 16,
    color: "#999",
  },
  list: {
    marginTop: 16,
    gap: 8,
  },
  maisButton: {
    alignItems: "center",
    justifyContent: "center",
    height: 44,
  },
  maisButtonLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
});
