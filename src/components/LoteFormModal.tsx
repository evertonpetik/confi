import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Lote } from "@/components/LoteCard";
import { Select, SelectOption } from "@/components/Select";
import { useTheme } from "@/contexts/ThemeContext";
import { avisar } from "@/services/alerta";
import {
  formatarMoeda,
  lerValorDigitado,
  MODALIDADE_LABEL,
  ModalidadeLote,
  modalidadeDoLote,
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

type LoteFormModalProps = {
  visible: boolean;
  lote?: Lote | null;
  nextNumero: number;
  racaOptions: SelectOption[];
  categoriaOptions: SelectOption[];
  compensatorioOptions: SelectOption[];
  implanteOptions: SelectOption[];
  tamanhoCorporalOptions: SelectOption[];
  produtorOptions: SelectOption[];
  piqueteOptions: SelectOption[];
  /** Parâmetro `custo_operacional` da fazenda (R$/cab/dia); 0 se não cadastrado. */
  custoOperacionalPadrao: number;
  onSave: (data: Omit<Lote, "id" | "movimentacoes">) => void;
  onClose: () => void;
  onAddProdutor?: () => void;
};

type LoteForm = {
  raca: string;
  categoria: string;
  compensatorio: string;
  implante: string;
  tamanhoCorporal: string;
  produtor: string;
  produtorId: string;
  gmdEstimado: string;
  pesoAbate: string;
  modalidade: ModalidadeLote;
  custoOperacional: string;
  ativo: boolean;
  piqueteId: string;
  piqueteNome: string;
};

const emptyForm: LoteForm = {
  raca: "",
  categoria: "",
  compensatorio: "",
  implante: "",
  tamanhoCorporal: "",
  produtor: "",
  produtorId: "",
  gmdEstimado: "",
  pesoAbate: "",
  modalidade: "proprio",
  custoOperacional: "",
  ativo: true,
  piqueteId: "",
  piqueteNome: "",
};

export function LoteFormModal({
  visible,
  lote,
  nextNumero,
  racaOptions,
  categoriaOptions,
  compensatorioOptions,
  implanteOptions,
  tamanhoCorporalOptions,
  produtorOptions,
  piqueteOptions,
  custoOperacionalPadrao,
  onSave,
  onClose,
  onAddProdutor,
}: LoteFormModalProps) {
  const [form, setForm] = useState<LoteForm>(emptyForm);
  const { primaryColor } = useTheme();
  const isEditing = !!lote;

  useEffect(() => {
    if (visible) {
      if (lote) {
        setForm({
          raca: lote.raca ?? "",
          categoria: lote.categoria ?? "",
          compensatorio: lote.compensatorio ?? "",
          implante: lote.implante ?? "",
          tamanhoCorporal: lote.tamanhoCorporal ?? "",
          produtor: lote.produtor ?? "",
          produtorId: lote.produtorId ?? "",
          gmdEstimado: lote.gmdEstimado?.toString() ?? "",
          pesoAbate: lote.pesoAbate?.toString() ?? "",
          modalidade: modalidadeDoLote(lote.modalidade),
          // Lote sem custo próprio fica em branco: segue o padrão da fazenda
          custoOperacional: valorParaCampo(lote.custoOperacional),
          ativo: lote.ativo ?? true,
          piqueteId: lote.piqueteId ?? "",
          piqueteNome: lote.piqueteNome ?? "",
        });
      } else {
        // Lote novo já nasce com o custo operacional padrão da fazenda
        setForm({
          ...emptyForm,
          custoOperacional: custoOperacionalPadrao > 0 ? valorParaCampo(custoOperacionalPadrao) : "",
        });
      }
    }
  }, [visible, lote]);

  function handleProdutorSelect(value: string) {
    const selected = produtorOptions.find((p) => p.value === value);
    setForm((prev) => ({
      ...prev,
      produtorId: value,
      produtor: selected?.label ?? "",
    }));
  }

  function handlePiqueteSelect(value: string) {
    const selected = piqueteOptions.find((p) => p.value === value);
    setForm((prev) => ({
      ...prev,
      piqueteId: value,
      piqueteNome: selected?.label ?? "",
    }));
  }

  function handleSave() {
    if (!form.raca || !form.categoria || !form.produtorId || !form.gmdEstimado) {
      avisar("Atenção", "Preencha os campos obrigatórios: Raça, Categoria, Produtor e GMD Estimado.");
      return;
    }
    const gmd = parseFloat(form.gmdEstimado.replace(",", "."));
    if (isNaN(gmd)) {
      avisar("Atenção", "GMD Estimado deve ser um número válido.");
      return;
    }
    const pesoAbate = form.pesoAbate ? parseFloat(form.pesoAbate.replace(",", ".")) : undefined;
    if (form.pesoAbate && (isNaN(pesoAbate!) || pesoAbate! <= 0)) {
      avisar("Atenção", "Peso Previsto Abate deve ser um número válido.");
      return;
    }
    // Em branco = null: o lote segue o custo operacional padrão da fazenda
    const custoOperacional = lerValorDigitado(form.custoOperacional);
    if (custoOperacional !== null && !(custoOperacional >= 0)) {
      avisar("Atenção", "Custo Operacional deve ser um número válido.");
      return;
    }
    onSave({
      numero: lote?.numero ?? nextNumero,
      raca: form.raca,
      categoria: form.categoria,
      compensatorio: form.compensatorio,
      implante: form.implante,
      tamanhoCorporal: form.tamanhoCorporal,
      produtor: form.produtor,
      produtorId: form.produtorId,
      gmdEstimado: gmd,
      pesoAbate: pesoAbate || undefined,
      modalidade: form.modalidade,
      custoOperacional,
      ativo: form.ativo,
      piqueteId: form.piqueteId,
      piqueteNome: form.piqueteNome,
    });
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.keyboardView}>
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title}>
                {isEditing ? `Editar Lote ${lote.numero}` : "Novo Lote"}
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
              <View style={styles.form}>
                {/* Numero do Lote */}
                <Text style={styles.label}>Número do Lote</Text>
                <View style={styles.readonlyField}>
                  <Text style={styles.readonlyText}>
                    {lote?.numero ?? nextNumero}
                  </Text>
                </View>

                {/* Modalidade */}
                <Text style={styles.label}>Modalidade</Text>
                <View style={styles.toggleRow}>
                  {(["proprio", "boitel"] as ModalidadeLote[]).map((modalidade) => {
                    const ativa = form.modalidade === modalidade;
                    return (
                      <TouchableOpacity
                        key={modalidade}
                        style={[
                          styles.toggleButton,
                          ativa && { backgroundColor: primaryColor, borderColor: primaryColor },
                        ]}
                        activeOpacity={0.8}
                        onPress={() => setForm((p) => ({ ...p, modalidade }))}
                      >
                        <Text style={[styles.toggleText, ativa && styles.toggleTextActive]}>
                          {MODALIDADE_LABEL[modalidade]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Raca */}
                <Text style={styles.label}>Raça *</Text>
                <Select
                  placeholder="Selecione a raça"
                  value={form.raca}
                  options={racaOptions}
                  onSelect={(v) => setForm((p) => ({ ...p, raca: v }))}
                />

                {/* Categoria */}
                <Text style={styles.label}>Categoria *</Text>
                <Select
                  placeholder="Selecione a categoria"
                  value={form.categoria}
                  options={categoriaOptions}
                  onSelect={(v) => setForm((p) => ({ ...p, categoria: v }))}
                />

                {/* Compensatorio */}
                <Text style={styles.label}>Compensatório</Text>
                <Select
                  placeholder="Selecione o compensatório"
                  value={form.compensatorio}
                  options={compensatorioOptions}
                  onSelect={(v) =>
                    setForm((p) => ({ ...p, compensatorio: v }))
                  }
                />

                {/* Implante */}
                <Text style={styles.label}>Implante</Text>
                <Select
                  placeholder="Selecione o implante"
                  value={form.implante}
                  options={implanteOptions}
                  onSelect={(v) => setForm((p) => ({ ...p, implante: v }))}
                />

                {/* Tamanho Corporal */}
                <Text style={styles.label}>Tamanho Corporal</Text>
                <Select
                  placeholder="Selecione o tamanho corporal"
                  value={form.tamanhoCorporal}
                  options={tamanhoCorporalOptions}
                  onSelect={(v) =>
                    setForm((p) => ({ ...p, tamanhoCorporal: v }))
                  }
                />

                {/* Produtor */}
                <Text style={styles.label}>Produtor *</Text>
                <Select
                  placeholder="Selecione o produtor"
                  value={form.produtorId}
                  options={produtorOptions}
                  onSelect={handleProdutorSelect}
                  onAdd={onAddProdutor}
                />

                {/* Piquete */}
                <Text style={styles.label}>Piquete</Text>
                <Select
                  placeholder="Selecione o piquete"
                  value={form.piqueteId}
                  options={piqueteOptions}
                  onSelect={handlePiqueteSelect}
                />

                {/* GMD Estimado */}
                <Text style={styles.label}>GMD Estimado (kg) *</Text>
                <Input
                  placeholder="Ex: 1,8"
                  value={form.gmdEstimado}
                  onChangeText={(v) =>
                    setForm((p) => ({ ...p, gmdEstimado: v }))
                  }
                  keyboardType="decimal-pad"
                />

                {/* Peso Previsto Abate */}
                <Text style={styles.label}>Peso Previsto Abate (kg)</Text>
                <Input
                  placeholder="Ex: 900"
                  value={form.pesoAbate}
                  onChangeText={(v) =>
                    setForm((p) => ({ ...p, pesoAbate: v }))
                  }
                  keyboardType="decimal-pad"
                />

                {/* Custo Operacional */}
                <Text style={styles.label}>Custo Operacional (R$/cab/dia)</Text>
                <Input
                  placeholder={
                    custoOperacionalPadrao > 0
                      ? `Padrão da fazenda: ${formatarMoeda(custoOperacionalPadrao)}`
                      : "Ex: 2,00"
                  }
                  value={form.custoOperacional}
                  onChangeText={(v) =>
                    setForm((p) => ({ ...p, custoOperacional: v }))
                  }
                  keyboardType="decimal-pad"
                />
                <Text style={styles.hint}>
                  Em branco, vale o padrão da fazenda.
                </Text>

                {/* Toggle Ativo */}
                <Text style={styles.label}>Status</Text>
                <View style={styles.toggleRow}>
                  <TouchableOpacity
                    style={[
                      styles.toggleButton,
                      form.ativo && { backgroundColor: primaryColor, borderColor: primaryColor },
                    ]}
                    activeOpacity={0.8}
                    onPress={() => setForm((p) => ({ ...p, ativo: true }))}
                  >
                    <Text
                      style={[
                        styles.toggleText,
                        form.ativo && styles.toggleTextActive,
                      ]}
                    >
                      Ativo
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.toggleButton,
                      !form.ativo && styles.toggleInactive,
                    ]}
                    activeOpacity={0.8}
                    onPress={() => setForm((p) => ({ ...p, ativo: false }))}
                  >
                    <Text
                      style={[
                        styles.toggleText,
                        !form.ativo && styles.toggleTextInactive,
                      ]}
                    >
                      Inativo
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.buttonWrapper}>
                  <Button
                    label={isEditing ? "Salvar Lote" : "Cadastrar Lote"}
                    onPress={handleSave}
                  />
                </View>
              </View>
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
    maxHeight: "90%",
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
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  scrollContent: {
    flexGrow: 0,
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
  hint: {
    fontSize: 12,
    color: "#888",
  },
  readonlyField: {
    width: "100%",
    height: 48,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    borderRadius: 8,
    paddingHorizontal: 12,
    justifyContent: "center",
    backgroundColor: "#F0F0F0",
  },
  readonlyText: {
    fontSize: 16,
    color: "#666",
  },
  toggleRow: {
    flexDirection: "row",
    gap: 8,
  },
  toggleButton: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF",
  },
  toggleActive: {
  },
  toggleInactive: {
    backgroundColor: "#E53935",
    borderColor: "#E53935",
  },
  toggleText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#666",
  },
  toggleTextActive: {
    color: "#FFF",
  },
  toggleTextInactive: {
    color: "#FFF",
  },
  buttonWrapper: {
    marginTop: 16,
  },
});
