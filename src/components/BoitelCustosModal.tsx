import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { useTheme } from "@/contexts/ThemeContext";
import { avisar } from "@/services/alerta";
import { cobrancaDoLote, ConfigBoitel, LoteBoitel } from "@/services/boitel";
import { formatarMoeda, lerValorDigitado, valorParaCampo } from "@/utils/cobrancaBoitel";
import { getHojeStr } from "@/utils/loteCalcCore";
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

type BoitelCustosModalProps = {
  visible: boolean;
  lote: LoteBoitel | null;
  /** Grava os custos; a tela fecha o modal quando der certo. */
  onSave: (config: ConfigBoitel) => Promise<void>;
  onClose: () => void;
};

type CustosForm = {
  custoBoitel: string;
  custoAdicionalDia: string;
  custoBoitelAcordado: string;
};

/** Em branco vale zero; `NaN` para valor inválido ou negativo. */
function lerCusto(texto: string): number {
  const valor = lerValorDigitado(texto);
  if (valor === null) return 0;
  return valor >= 0 ? valor : NaN;
}

export function BoitelCustosModal({ visible, lote, onSave, onClose }: BoitelCustosModalProps) {
  const { primaryColor } = useTheme();
  const [form, setForm] = useState<CustosForm>({ custoBoitel: "", custoAdicionalDia: "", custoBoitelAcordado: "" });
  const [saving, setSaving] = useState(false);

  const loteId = lote?.loteId;
  useEffect(() => {
    if (!visible || !lote) return;
    setForm({
      custoBoitel: lote.config.custoBoitel > 0 ? valorParaCampo(lote.config.custoBoitel) : "",
      custoAdicionalDia: lote.config.custoAdicionalDia > 0 ? valorParaCampo(lote.config.custoAdicionalDia) : "",
      custoBoitelAcordado: valorParaCampo(lote.config.custoBoitelAcordado),
    });
  }, [visible, loteId]);

  if (!lote) return null;

  const custoBoitel = lerCusto(form.custoBoitel);
  const custoAdicionalDia = lerCusto(form.custoAdicionalDia);
  const custoBoitelAcordado = lerCusto(form.custoBoitelAcordado);

  // Prévia com o que está digitado (valor inválido conta como zero)
  const previa = cobrancaDoLote(lote, getHojeStr(), {
    custoBoitel: custoBoitel || 0,
    custoAdicionalDia: custoAdicionalDia || 0,
    custoBoitelAcordado: custoBoitelAcordado || null,
  });

  async function handleSave() {
    if (Number.isNaN(custoBoitel)) {
      avisar("Atenção", "Custo Boitel deve ser um número válido.");
      return;
    }
    if (Number.isNaN(custoAdicionalDia)) {
      avisar("Atenção", "Custo Adicional do Lote deve ser um número válido.");
      return;
    }
    if (Number.isNaN(custoBoitelAcordado)) {
      avisar("Atenção", "Custo Boitel Acordado deve ser um número válido.");
      return;
    }
    setSaving(true);
    try {
      await onSave({
        custoBoitel,
        custoAdicionalDia,
        custoBoitelAcordado: custoBoitelAcordado > 0 ? custoBoitelAcordado : null,
      });
    } finally {
      setSaving(false);
    }
  }

  const linhasPrevia: { rotulo: string; valor: string; destaque?: boolean }[] = [
    { rotulo: "Comida (Faturamento)", valor: formatarMoeda(previa.alimentacao) },
    {
      rotulo: `Custo operacional (${previa.diarias} diárias × ${formatarMoeda(lote.custoOperacional)})`,
      valor: formatarMoeda(previa.operacional),
    },
    {
      rotulo: `Custo boitel (${previa.diarias} diárias × ${formatarMoeda(custoBoitel || 0)})`,
      valor: formatarMoeda(previa.boitel),
    },
    { rotulo: "Diária apurada (por cabeça/dia)", valor: formatarMoeda(previa.diariaApurada) },
  ];
  if (previa.adicional > 0) {
    linhasPrevia.push({
      rotulo: `Adicional do lote (${previa.diasComAnimais} dias × ${formatarMoeda(custoAdicionalDia || 0)})`,
      valor: formatarMoeda(previa.adicional),
    });
  }
  linhasPrevia.push({ rotulo: "Total devido até hoje", valor: formatarMoeda(previa.total), destaque: true });
  if (previa.boitelAcordado > 0) {
    linhasPrevia.push({
      rotulo: `Boitel acordado, já no total (${previa.diarias} diárias × ${formatarMoeda(custoBoitelAcordado || 0)})`,
      valor: formatarMoeda(previa.boitelAcordado),
    });
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.keyboardView}>
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title} numberOfLines={2}>
                Custos do boitel — Lote {lote.numero}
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
                <Text style={styles.label}>Custo Operacional (R$/cab/dia)</Text>
                <View style={styles.readonlyField}>
                  <Text style={styles.readonlyText}>{formatarMoeda(lote.custoOperacional)}</Text>
                </View>
                <Text style={styles.hint}>
                  {lote.custoOperacionalProprio
                    ? "Informado no cadastro do lote."
                    : "Padrão da fazenda (o lote não tem custo próprio)."}{" "}
                  Para mudar, edite o lote na tela Lotes.
                </Text>

                <Text style={styles.label}>Custo Boitel (R$/cab/dia)</Text>
                <Input
                  placeholder="Ex: 1,50"
                  value={form.custoBoitel}
                  onChangeText={(v) => setForm((p) => ({ ...p, custoBoitel: v }))}
                  keyboardType="decimal-pad"
                />
                <Text style={styles.hint}>Somado à diária, junto com a comida e o custo operacional.</Text>

                <Text style={styles.label}>Custo Adicional do Lote (R$/dia)</Text>
                <Input
                  placeholder="Ex: 50,00"
                  value={form.custoAdicionalDia}
                  onChangeText={(v) => setForm((p) => ({ ...p, custoAdicionalDia: v }))}
                  keyboardType="decimal-pad"
                />
                <Text style={styles.hint}>
                  Valor por dia do lote inteiro, qualquer que seja a quantidade de animais.
                </Text>

                <Text style={styles.label}>Custo Boitel Acordado (R$/cab/dia)</Text>
                <Input
                  placeholder="Ex: 3,00"
                  value={form.custoBoitelAcordado}
                  onChangeText={(v) => setForm((p) => ({ ...p, custoBoitelAcordado: v }))}
                  keyboardType="decimal-pad"
                />
                <Text style={styles.hint}>
                  Parcela do custo boitel combinada como diária do boitel. Só informação para o
                  dashboard: não muda o valor cobrado.
                </Text>

                <Text style={styles.previaTitulo}>Prévia da cobrança</Text>
                <View style={styles.previa}>
                  {linhasPrevia.map((linha) => (
                    <View key={linha.rotulo} style={styles.previaLinha}>
                      <Text style={[styles.previaRotulo, linha.destaque && styles.previaDestaque]}>
                        {linha.rotulo}
                      </Text>
                      <Text
                        style={[
                          styles.previaValor,
                          linha.destaque && [styles.previaDestaque, { color: primaryColor }],
                        ]}
                      >
                        {linha.valor}
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={styles.buttonWrapper}>
                  <Button
                    label={saving ? "Salvando..." : "Salvar Custos"}
                    onPress={handleSave}
                    disabled={saving}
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
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1a1a1a",
    flex: 1,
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
  previaTitulo: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
    marginTop: 16,
  },
  previa: {
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    padding: 12,
    gap: 6,
  },
  previaLinha: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  previaRotulo: {
    flex: 1,
    fontSize: 13,
    color: "#666",
  },
  previaValor: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1a1a1a",
  },
  previaDestaque: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  buttonWrapper: {
    marginTop: 16,
  },
});
