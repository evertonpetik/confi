import { DatePickerInput } from "@/components/DatePickerInput";
import { Input } from "@/components/Input";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { useTheme } from "@/contexts/ThemeContext";
import { useProgresso } from "@/hooks/useProgresso";
import { avisar, confirmar } from "@/services/alerta";
import {
  agendarEmbarque,
  atualizarEmbarqueAgendado,
  cancelarEmbarqueAgendado,
  EmbarqueAgendadoDoc,
  listarEmbarquesAgendados,
} from "@/services/embarqueAgendado";
import { Feather } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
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

export type AgendarEmbarqueLote = {
  id: string;
  numero: number;
  qtdAtual: number;
};

type AgendarEmbarqueModalProps = {
  visible: boolean;
  lote: AgendarEmbarqueLote | null;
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

export function AgendarEmbarqueModal({ visible, lote, onClose }: AgendarEmbarqueModalProps) {
  const { primaryColor } = useTheme();

  const [modo, setModo] = useState<Modo>("lista");
  const [editando, setEditando] = useState<EmbarqueAgendadoDoc | null>(null);
  const [data, setData] = useState(new Date());
  const [quantidade, setQuantidade] = useState("");
  const [observacao, setObservacao] = useState("");
  const [agendamentos, setAgendamentos] = useState<EmbarqueAgendadoDoc[]>([]);
  const [loadingLista, setLoadingLista] = useState(false);
  const progressoLista = useProgresso();
  const [saving, setSaving] = useState(false);

  const carregarAgendamentos = useCallback(async (loteId: string) => {
    setLoadingLista(true);
    progressoLista.iniciar(1);
    try {
      const lista = await progressoLista.rastrear(listarEmbarquesAgendados(loteId));
      setAgendamentos(lista);
      return lista;
    } finally {
      progressoLista.concluir();
      setLoadingLista(false);
    }
  }, []);

  const loteId = lote?.id;
  const qtdAtual = lote?.qtdAtual ?? 0;

  useEffect(() => {
    if (!loteId) return;
    let ativo = true;
    setModo("lista");
    setEditando(null);
    setAgendamentos([]);
    setData(new Date());
    setQuantidade(qtdAtual > 0 ? String(qtdAtual) : "");
    setObservacao("");
    carregarAgendamentos(loteId)
      .then((lista) => {
        // Sem nada agendado, abre direto no formulário
        if (ativo && lista.length === 0) setModo("form");
      })
      .catch((error) => {
        console.error("Erro ao carregar embarques agendados:", error);
        if (ativo) avisar("Erro", "Não foi possível carregar os embarques agendados.");
      });
    return () => {
      ativo = false;
    };
  }, [loteId, carregarAgendamentos]);

  if (!lote) return null;

  const qtdNum = parseInt(quantidade, 10);
  const ehTotal = !isNaN(qtdNum) && qtdNum >= lote.qtdAtual;

  function voltarParaLista() {
    setModo("lista");
    setEditando(null);
  }

  function novoAgendamento() {
    setEditando(null);
    setData(new Date());
    setQuantidade(qtdAtual > 0 ? String(qtdAtual) : "");
    setObservacao("");
    setModo("form");
  }

  function editarAgendamento(a: EmbarqueAgendadoDoc) {
    setEditando(a);
    setData(isoToDate(a.data));
    setQuantidade(String(a.quantidade));
    setObservacao(a.observacao ?? "");
    setModo("form");
  }

  async function handleConfirmar() {
    if (!loteId) return;
    const qtd = parseInt(quantidade, 10);
    if (isNaN(qtd) || qtd <= 0) {
      avisar("Atenção", "Quantidade deve ser um número inteiro positivo.");
      return;
    }
    if (qtd > qtdAtual) {
      avisar("Atenção", `Quantidade maior que o saldo do lote (${qtdAtual} animais).`);
      return;
    }
    setSaving(true);
    try {
      const dados = { data: dateToISO(data), quantidade: qtd, observacao };
      if (editando) await atualizarEmbarqueAgendado(loteId, editando.id, dados);
      else await agendarEmbarque(loteId, dados);
      await carregarAgendamentos(loteId);
      voltarParaLista();
    } catch (error) {
      console.error("Erro ao salvar embarque agendado:", error);
      avisar("Erro", "Não foi possível salvar o agendamento.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelar(embarqueId: string) {
    if (!loteId) return;
    try {
      await cancelarEmbarqueAgendado(loteId, embarqueId);
      await carregarAgendamentos(loteId);
    } catch (error) {
      console.error("Erro ao cancelar embarque agendado:", error);
      avisar("Erro", "Não foi possível cancelar o agendamento.");
    }
  }

  function confirmarCancelamento(a: EmbarqueAgendadoDoc) {
    confirmar(
      "Cancelar agendamento",
      `Cancelar o embarque de ${formatDataBr(a.data)} (${a.quantidade} animal(is))?`,
      [
        { text: "Voltar", style: "cancel" },
        { text: "Cancelar agendamento", style: "destructive", onPress: () => handleCancelar(a.id) },
      ]
    );
  }

  function renderLista() {
    return (
      <>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Saldo Atual</Text>
            <Text style={styles.statValue}>{qtdAtual}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Agendamentos</Text>
            <Text style={styles.statValue}>{loadingLista ? "-" : agendamentos.length}</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.addButton} activeOpacity={0.8} onPress={novoAgendamento}>
          <Feather name="plus" size={18} color="#FFF" />
          <Text style={styles.addButtonLabel}>Novo Agendamento</Text>
        </TouchableOpacity>

        <Text style={styles.agendListTitle}>Agendamentos pendentes</Text>

        {loadingLista ? (
          <LoadingIndicator color={primaryColor} style={{ marginVertical: 8 }} progresso={progressoLista} />
        ) : agendamentos.length === 0 ? (
          <Text style={styles.emptyText}>Nenhum embarque agendado.</Text>
        ) : (
          <View style={styles.agendList}>
            {agendamentos.map((a) => (
              <View key={a.id} style={styles.agendItem}>
                <View style={styles.agendIcone}>
                  <Feather name="truck" size={15} color="#E65100" />
                </View>
                <View style={styles.agendItemContent}>
                  <Text style={styles.agendItemData}>{formatDataBr(a.data)}</Text>
                  <Text style={styles.agendItemDetalhe}>
                    {a.quantidade} animal(is){a.quantidade >= qtdAtual ? " — lote inteiro" : ""}
                  </Text>
                  {!!a.observacao && <Text style={styles.agendItemObs}>{a.observacao}</Text>}
                </View>
                <View style={styles.agendAcoes}>
                  <TouchableOpacity
                    style={styles.agendAcaoBtn}
                    activeOpacity={0.7}
                    accessibilityLabel="Editar agendamento"
                    onPress={() => editarAgendamento(a)}
                  >
                    <Feather name="edit-2" size={15} color="#2E7D32" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.agendAcaoBtn}
                    activeOpacity={0.7}
                    accessibilityLabel="Cancelar agendamento"
                    onPress={() => confirmarCancelamento(a)}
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
        <Text style={styles.label}>Data do Embarque</Text>
        <DatePickerInput value={data} onChange={(d) => setData(d || new Date())} />

        <Text style={styles.label}>Quantidade de Animais</Text>
        <Input
          placeholder={`Ex: ${qtdAtual}`}
          value={quantidade}
          onChangeText={setQuantidade}
          keyboardType="numeric"
        />

        <Text style={styles.label}>Observação</Text>
        <Input
          placeholder="Observação (opcional)"
          value={observacao}
          onChangeText={setObservacao}
        />

        {ehTotal && (
          <View style={styles.warningBox}>
            <Feather name="alert-triangle" size={16} color="#E65100" />
            <Text style={styles.warningText}>
              Este agendamento é de todo o lote — ele sairá do roteiro (mapa de
              trato) na data marcada.
            </Text>
          </View>
        )}

        <View style={styles.buttonWrapper}>
          <TouchableOpacity
            style={[styles.addButton, saving && styles.disabled]}
            activeOpacity={0.8}
            onPress={handleConfirmar}
            disabled={saving}
          >
            <Feather name={editando ? "check" : "truck"} size={18} color="#FFF" />
            <Text style={styles.addButtonLabel}>{editando ? "Salvar Alterações" : "Agendar"}</Text>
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
      ? `Agendar Embarque — Lote ${lote.numero}`
      : editando
        ? `Editar agendamento — Lote ${lote.numero}`
        : `Novo agendamento — Lote ${lote.numero}`;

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
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  agendListTitle: {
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
  agendList: {
    gap: 6,
    marginBottom: 8,
  },
  agendItem: {
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  agendIcone: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#FFF3E0",
    alignItems: "center",
    justifyContent: "center",
  },
  agendItemContent: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  agendItemData: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  agendItemDetalhe: {
    fontSize: 12,
    color: "#888",
  },
  agendItemObs: {
    fontSize: 12,
    color: "#666",
    fontStyle: "italic",
  },
  agendAcoes: {
    width: 68,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 4,
  },
  agendAcaoBtn: {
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
  warningBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF3E0",
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: "#E65100",
    fontWeight: "600",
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
