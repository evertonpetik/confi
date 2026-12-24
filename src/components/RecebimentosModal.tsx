import { DatePickerInput } from "@/components/DatePickerInput";
import { Input } from "@/components/Input";
import { avisar, confirmar } from "@/services/alerta";
import {
  adicionarRecebimento,
  atualizarRecebimento,
  excluirRecebimento,
  listarRecebimentos,
  LoteBoitel,
  RecebimentoBoitel,
} from "@/services/boitel";
import {
  CobrancaBoitel,
  formatarMoeda,
  lerValorDigitado,
  valorParaCampo,
} from "@/utils/cobrancaBoitel";
import { Feather } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type RecebimentosModalProps = {
  visible: boolean;
  lote: LoteBoitel | null;
  /** Cobrança do lote já calculada pela tela (devido, recebido e saldo). */
  cobranca: CobrancaBoitel | null;
  /** Lista nova do lote, depois de lançar, alterar ou excluir um recebimento. */
  onAlterado: (loteId: string, recebimentos: RecebimentoBoitel[]) => void;
  onClose: () => void;
};

type Modo = "lista" | "form";

function dateToISO(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isoToDate(iso: string): Date {
  const d = new Date(iso + "T00:00:00");
  return isNaN(d.getTime()) ? new Date() : d;
}

function formatDataBr(data: string): string {
  const partes = data.split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : data;
}

export function RecebimentosModal({ visible, lote, cobranca, onAlterado, onClose }: RecebimentosModalProps) {
  const [modo, setModo] = useState<Modo>("lista");
  const [editando, setEditando] = useState<RecebimentoBoitel | null>(null);
  const [data, setData] = useState(new Date());
  const [valor, setValor] = useState("");
  const [observacao, setObservacao] = useState("");
  const [saving, setSaving] = useState(false);

  const loteId = lote?.loteId;
  useEffect(() => {
    if (!visible) return;
    setModo("lista");
    setEditando(null);
  }, [visible, loteId]);

  if (!lote || !cobranca) return null;

  const recebimentos = lote.recebimentos;
  // Quanto falta receber sem contar o recebimento em edição
  const saldoParaLancar = cobranca.saldo + (editando?.valor ?? 0);

  function voltarParaLista() {
    setModo("lista");
    setEditando(null);
  }

  function novoRecebimento() {
    setEditando(null);
    setData(new Date());
    setValor("");
    setObservacao("");
    setModo("form");
  }

  function editarRecebimento(r: RecebimentoBoitel) {
    setEditando(r);
    setData(isoToDate(r.data));
    setValor(valorParaCampo(r.valor));
    setObservacao(r.observacao);
    setModo("form");
  }

  async function recarregar(id: string) {
    onAlterado(id, await listarRecebimentos(id));
  }

  async function handleConfirmar() {
    if (!loteId) return;
    const valorNum = lerValorDigitado(valor);
    if (valorNum === null || !(valorNum > 0)) {
      avisar("Atenção", "Informe o valor recebido (maior que zero).");
      return;
    }
    setSaving(true);
    try {
      const dados = { data: dateToISO(data), valor: valorNum, observacao };
      if (editando) await atualizarRecebimento(loteId, editando.id, dados);
      else await adicionarRecebimento(loteId, dados);
      await recarregar(loteId);
      voltarParaLista();
    } catch (error) {
      console.error("Erro ao salvar recebimento:", error);
      avisar("Erro", "Não foi possível salvar o recebimento.");
    } finally {
      setSaving(false);
    }
  }

  async function handleExcluir(recebimentoId: string) {
    if (!loteId) return;
    try {
      await excluirRecebimento(loteId, recebimentoId);
      await recarregar(loteId);
    } catch (error) {
      console.error("Erro ao excluir recebimento:", error);
      avisar("Erro", "Não foi possível excluir o recebimento.");
    }
  }

  function confirmarExclusao(r: RecebimentoBoitel) {
    confirmar(
      "Excluir recebimento",
      `Excluir o recebimento de ${formatarMoeda(r.valor)} do dia ${formatDataBr(r.data)}?`,
      [
        { text: "Voltar", style: "cancel" },
        { text: "Excluir", style: "destructive", onPress: () => handleExcluir(r.id) },
      ]
    );
  }

  function renderLista() {
    return (
      <>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Total devido</Text>
            <Text style={styles.statValue}>{formatarMoeda(cobranca!.total)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Recebido</Text>
            <Text style={[styles.statValue, { color: "#2E7D32" }]}>{formatarMoeda(cobranca!.recebido)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>{cobranca!.saldo < -0.004 ? "Recebido a mais" : "Saldo a receber"}</Text>
            <Text style={[styles.statValue, cobranca!.saldo >= 0.005 && { color: "#E65100" }]}>
              {formatarMoeda(Math.abs(cobranca!.saldo))}
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.addButton} activeOpacity={0.8} onPress={novoRecebimento}>
          <Feather name="plus" size={18} color="#FFF" />
          <Text style={styles.addButtonLabel}>Novo Recebimento</Text>
        </TouchableOpacity>

        <Text style={styles.listTitle}>Recebimentos lançados</Text>

        {recebimentos.length === 0 ? (
          <Text style={styles.emptyText}>Nenhum recebimento lançado.</Text>
        ) : (
          <View style={styles.list}>
            {recebimentos.map((r) => (
              <View key={r.id} style={styles.item}>
                <View style={styles.itemIcone}>
                  <Feather name="dollar-sign" size={15} color="#2E7D32" />
                </View>
                <View style={styles.itemContent}>
                  <Text style={styles.itemValor}>{formatarMoeda(r.valor)}</Text>
                  <Text style={styles.itemDetalhe}>{formatDataBr(r.data)}</Text>
                  {!!r.observacao && <Text style={styles.itemObs}>{r.observacao}</Text>}
                </View>
                <View style={styles.itemAcoes}>
                  <TouchableOpacity
                    style={styles.itemAcaoBtn}
                    activeOpacity={0.7}
                    accessibilityLabel="Editar recebimento"
                    onPress={() => editarRecebimento(r)}
                  >
                    <Feather name="edit-2" size={15} color="#2E7D32" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.itemAcaoBtn}
                    activeOpacity={0.7}
                    accessibilityLabel="Excluir recebimento"
                    onPress={() => confirmarExclusao(r)}
                  >
                    <Feather name="trash-2" size={15} color="#E53935" />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </>
    );
  }

  function renderForm() {
    return (
      <View style={styles.form}>
        <Text style={styles.label}>Data do Recebimento</Text>
        <DatePickerInput value={data} onChange={(d) => setData(d || new Date())} />

        <Text style={styles.label}>Valor Recebido (R$)</Text>
        <Input
          placeholder="Ex: 1.500,00"
          value={valor}
          onChangeText={setValor}
          keyboardType="decimal-pad"
        />
        {saldoParaLancar >= 0.005 && (
          <TouchableOpacity
            style={styles.atalho}
            activeOpacity={0.7}
            onPress={() => setValor(valorParaCampo(saldoParaLancar))}
          >
            <Feather name="corner-down-right" size={14} color="#2E7D32" />
            <Text style={styles.atalhoLabel}>
              Receber o saldo inteiro ({formatarMoeda(saldoParaLancar)})
            </Text>
          </TouchableOpacity>
        )}

        <Text style={styles.label}>Observação</Text>
        <Input
          placeholder="Observação (opcional)"
          value={observacao}
          onChangeText={setObservacao}
        />

        <View style={styles.buttonWrapper}>
          <TouchableOpacity
            style={[styles.addButton, saving && styles.disabled]}
            activeOpacity={0.8}
            onPress={handleConfirmar}
            disabled={saving}
          >
            <Feather name="check" size={18} color="#FFF" />
            <Text style={styles.addButtonLabel}>{editando ? "Salvar Alterações" : "Lançar Recebimento"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkButton} activeOpacity={0.7} onPress={voltarParaLista}>
            <Text style={styles.linkButtonLabel}>Cancelar</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const titulo =
    modo === "lista"
      ? `Recebimentos — Lote ${lote.numero}`
      : editando
        ? `Editar recebimento — Lote ${lote.numero}`
        : `Novo recebimento — Lote ${lote.numero}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.keyboardView}>
          <View style={styles.card}>
            <View style={styles.header}>
              {modo !== "lista" && (
                <TouchableOpacity onPress={voltarParaLista} activeOpacity={0.7} style={styles.backBtn}>
                  <Feather name="arrow-left" size={22} color="#666" />
                </TouchableOpacity>
              )}
              <Text style={styles.title} numberOfLines={2}>
                {titulo}
              </Text>
              <TouchableOpacity onPress={onClose} activeOpacity={0.7}>
                <Feather name="x" size={24} color="#666" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {modo === "lista" ? renderLista() : renderForm()}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
    alignItems: "center",
  },
  keyboardView: {
    maxHeight: "92%",
    width: "100%",
    maxWidth: 560,
  },
  card: {
    backgroundColor: "#FDFDFD",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: Platform.OS === "ios" ? 34 : 24,
    maxHeight: "100%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    gap: 8,
  },
  backBtn: {
    marginRight: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1a1a1a",
    flex: 1,
  },
  scrollContent: {
    flexGrow: 0,
  },
  statsRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    padding: 12,
  },
  stat: {
    alignItems: "center",
    flex: 1,
  },
  statLabel: {
    fontSize: 12,
    color: "#999",
  },
  statValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  listTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: "#999",
    textAlign: "center",
    paddingVertical: 16,
  },
  list: {
    gap: 6,
    marginBottom: 8,
  },
  item: {
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  itemIcone: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#E8F5E9",
    alignItems: "center",
    justifyContent: "center",
  },
  itemContent: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemValor: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  itemDetalhe: {
    fontSize: 12,
    color: "#888",
  },
  itemObs: {
    fontSize: 12,
    color: "#666",
    fontStyle: "italic",
  },
  itemAcoes: {
    width: 68,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 4,
  },
  itemAcaoBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
  },
  form: {
    gap: 6,
    paddingBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#444",
    marginTop: 6,
  },
  atalho: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  atalhoLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#2E7D32",
  },
  buttonWrapper: {
    marginTop: 16,
    gap: 8,
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2E7D32",
    borderRadius: 8,
    height: 48,
    gap: 8,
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
  },
  linkButtonLabel: {
    color: "#666",
    fontSize: 14,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.6,
  },
});
