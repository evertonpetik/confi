import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DrawerSceneWrapper } from "@/components/drawe-scene-wrapper";
import { DrawerToggleButton } from "@/components/DrawerToggleButton";
import { FotoEmbalagemModal, InsumoLavouraCard } from "@/components/InsumoLavouraCard";
import { FotoAlteracao, InsumoLavouraFormModal } from "@/components/InsumoLavouraFormModal";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { useTheme } from "@/contexts/ThemeContext";
import { useCardLargo } from "@/hooks/useCardLargo";
import { useEstoqueLavoura } from "@/hooks/useEstoqueLavoura";
import { useResponsive } from "@/hooks/useResponsive";
import { avisar } from "@/services/alerta";
import {
  atualizarInsumoLavoura,
  criarInsumoLavoura,
  enviarFotoInsumoLavoura,
  excluirInsumoLavoura,
  InsumoLavouraDados,
  removerFotoInsumoLavoura,
} from "@/services/estoqueLavoura";
import { InsumoLavoura } from "@/utils/estoqueLavoura";
import { Feather } from "@expo/vector-icons";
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

export default function InsumosLavoura() {
  const { primaryColor } = useTheme();
  const { isTablet, isDesktop, maxWidthContent, containerPadding, titleFontSize, headerPaddingTop } = useResponsive();
  const cardLargo = useCardLargo();
  const estoque = useEstoqueLavoura();
  const { insumos, setInsumos, movimentacoes, setMovimentacoes, posicoes, loading } = estoque;

  const [formVisible, setFormVisible] = useState(false);
  const [editingInsumo, setEditingInsumo] = useState<InsumoLavoura | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InsumoLavoura | null>(null);
  const [fotoInsumo, setFotoInsumo] = useState<InsumoLavoura | null>(null);

  const lancamentosPorInsumo = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const m of movimentacoes) contagem.set(m.insumoId, (contagem.get(m.insumoId) ?? 0) + 1);
    return contagem;
  }, [movimentacoes]);

  function handleNew() {
    setEditingInsumo(null);
    setFormVisible(true);
  }

  function handleEdit(insumo: InsumoLavoura) {
    setEditingInsumo(insumo);
    setFormVisible(true);
  }

  function fecharForm() {
    setFormVisible(false);
    setEditingInsumo(null);
  }

  function guardarNaLista(insumo: InsumoLavoura) {
    setInsumos((prev) =>
      [...prev.filter((i) => i.id !== insumo.id), insumo].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    );
  }

  async function handleSave(dados: InsumoLavouraDados, foto: FotoAlteracao) {
    let salvo: InsumoLavoura;
    try {
      if (editingInsumo) {
        await atualizarInsumoLavoura(editingInsumo.id, dados);
        salvo = { ...editingInsumo, ...dados };
      } else {
        salvo = await criarInsumoLavoura(dados);
      }
      guardarNaLista(salvo);
    } catch (error) {
      console.error("Erro ao salvar insumo da lavoura:", error);
      avisar("Erro", "Não foi possível salvar o insumo.");
      return;
    }

    // O cadastro já está gravado: uma falha na foto não desfaz o insumo.
    try {
      if (foto.tipo === "nova") {
        const enviada = await enviarFotoInsumoLavoura(salvo, foto.uri);
        guardarNaLista({ ...salvo, ...enviada });
      } else if (foto.tipo === "remover") {
        await removerFotoInsumoLavoura(salvo);
        guardarNaLista({ ...salvo, fotoUrl: null, fotoPath: null });
      }
    } catch (error) {
      console.error("Erro ao salvar a foto da embalagem:", error);
      avisar(
        "Foto não enviada",
        "O insumo foi salvo, mas não foi possível atualizar a foto. Verifique a conexão e tente de novo pela edição do insumo."
      );
    }
    fecharForm();
  }

  async function handleConfirmDelete() {
    const insumo = deleteTarget;
    if (!insumo) return;
    setDeleteTarget(null);
    try {
      await excluirInsumoLavoura(insumo, movimentacoes);
      setInsumos((prev) => prev.filter((i) => i.id !== insumo.id));
      setMovimentacoes((prev) => prev.filter((m) => m.insumoId !== insumo.id));
    } catch (error) {
      console.error("Erro ao excluir insumo da lavoura:", error);
      avisar("Erro", "Não foi possível excluir o insumo.");
      // A exclusão pode ter parado no meio: recarrega para mostrar o que ficou.
      estoque.recarregar();
    }
  }

  const lancamentosDoAlvo = deleteTarget ? lancamentosPorInsumo.get(deleteTarget.id) ?? 0 : 0;
  const avisoLancamentos =
    lancamentosDoAlvo === 0
      ? ""
      : lancamentosDoAlvo === 1
        ? " O lançamento de estoque deste insumo também será excluído."
        : ` Os ${lancamentosDoAlvo} lançamentos de estoque deste insumo também serão excluídos.`;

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
              <Text style={[styles.title, { fontSize: titleFontSize, flex: 1 }]} numberOfLines={1}>Insumos</Text>
              {!isDesktop && <DrawerToggleButton tintColor="#000000" />}
            </View>

            <Text style={styles.subtitle}>
              Cadastre os insumos da lavoura e a foto da embalagem.
            </Text>

            <TouchableOpacity
              style={[styles.addButton, { backgroundColor: primaryColor }]}
              activeOpacity={0.8}
              onPress={handleNew}
            >
              <Feather name="plus" size={20} color="#FFF" />
              <Text style={styles.addButtonLabel}>Novo Insumo</Text>
            </TouchableOpacity>

            {loading ? (
              <LoadingIndicator
                size="large"
                color={primaryColor}
                style={{ marginTop: 32 }}
                progresso={estoque.progresso}
              />
            ) : estoque.erro ? (
              <Text style={styles.emptyText}>
                Não foi possível carregar os insumos.
              </Text>
            ) : insumos.length === 0 ? (
              <Text style={styles.emptyText}>
                Nenhum insumo encontrado.
              </Text>
            ) : (
              <View style={styles.list}>
                {insumos.map((insumo) => (
                  <InsumoLavouraCard
                    key={insumo.id}
                    insumo={insumo}
                    posicao={posicoes.get(insumo.id)}
                    largo={cardLargo.largo}
                    onFoto={setFotoInsumo}
                    acoes={[
                      { icone: "edit-2", cor: primaryColor, rotulo: "Editar", onPress: () => handleEdit(insumo) },
                      { icone: "trash-2", cor: "#E53935", rotulo: "Excluir", onPress: () => setDeleteTarget(insumo) },
                    ]}
                  />
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <InsumoLavouraFormModal
        visible={formVisible}
        insumo={editingInsumo}
        insumos={insumos}
        temMovimentacoes={!!editingInsumo && (lancamentosPorInsumo.get(editingInsumo.id) ?? 0) > 0}
        onSave={handleSave}
        onClose={fecharForm}
      />

      <FotoEmbalagemModal insumo={fotoInsumo} onClose={() => setFotoInsumo(null)} />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Excluir Insumo"
        message={`Deseja realmente excluir o insumo "${deleteTarget?.nome ?? ""}"?${avisoLancamentos}`}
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
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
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
  emptyText: {
    textAlign: "center",
    marginTop: 32,
    fontSize: 16,
    color: "#999",
  },
  list: {
    marginTop: 24,
    gap: 8,
  },
});
