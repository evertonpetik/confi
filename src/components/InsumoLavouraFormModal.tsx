import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Select } from "@/components/Select";
import { useTheme } from "@/contexts/ThemeContext";
import { avisar } from "@/services/alerta";
import type { InsumoLavouraDados } from "@/services/estoqueLavoura";
import {
  CATEGORIAS_INSUMO_LAVOURA,
  InsumoLavoura,
  normalizarTexto,
  numeroParaTexto,
  parseNumero,
  UNIDADES_INSUMO_LAVOURA,
} from "@/utils/estoqueLavoura";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

/** O que fazer com a foto da embalagem ao salvar. */
export type FotoAlteracao =
  | { tipo: "manter" }
  | { tipo: "nova"; uri: string }
  | { tipo: "remover" };

type InsumoLavouraFormModalProps = {
  visible: boolean;
  insumo?: InsumoLavoura | null;
  /** Insumos já cadastrados, para não deixar repetir o nome. */
  insumos: InsumoLavoura[];
  /** Com movimentações lançadas a unidade não pode mais mudar (as quantidades perderiam o sentido). */
  temMovimentacoes?: boolean;
  onSave: (dados: InsumoLavouraDados, foto: FotoAlteracao) => Promise<void>;
  onClose: () => void;
};

type InsumoForm = {
  nome: string;
  categoria: string;
  unidade: string;
  fabricante: string;
  principioAtivo: string;
  estoqueMinimo: string;
  observacao: string;
};

const emptyForm: InsumoForm = {
  nome: "",
  categoria: "",
  unidade: "",
  fabricante: "",
  principioAtivo: "",
  estoqueMinimo: "",
  observacao: "",
};

const OPCOES_CATEGORIA = CATEGORIAS_INSUMO_LAVOURA.map((c) => ({ label: c, value: c }));

export function InsumoLavouraFormModal({
  visible,
  insumo,
  insumos,
  temMovimentacoes = false,
  onSave,
  onClose,
}: InsumoLavouraFormModalProps) {
  const [form, setForm] = useState<InsumoForm>(emptyForm);
  const [foto, setFoto] = useState<FotoAlteracao>({ tipo: "manter" });
  const [salvando, setSalvando] = useState(false);
  const { primaryColor } = useTheme();
  const isEditing = !!insumo;

  useEffect(() => {
    if (!visible) return;
    setFoto({ tipo: "manter" });
    setSalvando(false);
    setForm(
      insumo
        ? {
            nome: insumo.nome ?? "",
            categoria: insumo.categoria ?? "",
            unidade: insumo.unidade ?? "",
            fabricante: insumo.fabricante ?? "",
            principioAtivo: insumo.principioAtivo ?? "",
            estoqueMinimo: numeroParaTexto(insumo.estoqueMinimo),
            observacao: insumo.observacao ?? "",
          }
        : emptyForm
    );
  }, [visible, insumo]);

  // Foto mostrada no formulário: a recém-escolhida, a já gravada ou nenhuma.
  const fotoAtual = foto.tipo === "nova" ? foto.uri : foto.tipo === "remover" ? null : insumo?.fotoUrl ?? null;

  async function escolherFoto(origem: "camera" | "galeria") {
    try {
      if (origem === "camera" && Platform.OS !== "web") {
        const permissao = await ImagePicker.requestCameraPermissionsAsync();
        if (!permissao.granted) {
          avisar("Câmera", "Permita o acesso à câmera para fotografar a embalagem.");
          return;
        }
      }
      const opcoes: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.7,
        allowsEditing: false,
      };
      const resultado =
        origem === "camera"
          ? await ImagePicker.launchCameraAsync(opcoes)
          : await ImagePicker.launchImageLibraryAsync(opcoes);
      if (resultado.canceled || !resultado.assets[0]) return;
      setFoto({ tipo: "nova", uri: resultado.assets[0].uri });
    } catch (error) {
      console.error("Erro ao escolher a foto:", error);
      avisar("Erro", "Não foi possível abrir a câmera ou a galeria.");
    }
  }

  function removerFoto() {
    setFoto(insumo?.fotoUrl ? { tipo: "remover" } : { tipo: "manter" });
  }

  async function handleSave() {
    const nome = form.nome.trim();
    if (!nome) {
      avisar("Atenção", "Preencha o nome do insumo.");
      return;
    }
    const repetido = insumos.some(
      (i) => i.id !== insumo?.id && normalizarTexto(i.nome) === normalizarTexto(nome)
    );
    if (repetido) {
      avisar("Atenção", `Já existe um insumo chamado "${nome}".`);
      return;
    }
    if (!form.categoria) {
      avisar("Atenção", "Selecione a categoria.");
      return;
    }
    if (!form.unidade) {
      avisar("Atenção", "Selecione a unidade em que o estoque é controlado.");
      return;
    }
    let estoqueMinimo: number | null = null;
    if (form.estoqueMinimo.trim()) {
      estoqueMinimo = parseNumero(form.estoqueMinimo);
      if (isNaN(estoqueMinimo) || estoqueMinimo < 0) {
        avisar("Atenção", "O estoque mínimo deve ser um número (ou fique em branco).");
        return;
      }
      if (estoqueMinimo === 0) estoqueMinimo = null;
    }

    setSalvando(true);
    try {
      await onSave(
        {
          nome,
          categoria: form.categoria,
          unidade: form.unidade,
          fabricante: form.fabricante.trim(),
          principioAtivo: form.principioAtivo.trim(),
          estoqueMinimo,
          observacao: form.observacao.trim(),
        },
        foto
      );
    } finally {
      setSalvando(false);
    }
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
              <Text style={styles.title}>{isEditing ? "Editar Insumo" : "Novo Insumo"}</Text>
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
                <Text style={styles.label}>Foto da embalagem</Text>
                <View style={styles.fotoSection}>
                  <View style={styles.fotoPreview}>
                    {fotoAtual ? (
                      <Image source={{ uri: fotoAtual }} style={styles.fotoImagem} resizeMode="cover" />
                    ) : (
                      <View style={styles.fotoPlaceholder}>
                        <Feather name="package" size={30} color="#DCDCDC" />
                        <Text style={styles.fotoPlaceholderText}>Sem foto</Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.fotoBotoes}>
                    <TouchableOpacity
                      style={[styles.fotoBotao, { backgroundColor: primaryColor }]}
                      activeOpacity={0.8}
                      onPress={() => escolherFoto("camera")}
                    >
                      <Feather name="camera" size={16} color="#FFF" />
                      <Text style={styles.fotoBotaoLabel}>Tirar foto</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.fotoBotao, styles.fotoBotaoSecundario]}
                      activeOpacity={0.8}
                      onPress={() => escolherFoto("galeria")}
                    >
                      <Feather name="image" size={16} color="#444" />
                      <Text style={[styles.fotoBotaoLabel, { color: "#444" }]}>Escolher da galeria</Text>
                    </TouchableOpacity>
                    {!!fotoAtual && (
                      <TouchableOpacity style={styles.fotoRemover} activeOpacity={0.7} onPress={removerFoto}>
                        <Feather name="trash-2" size={14} color="#E53935" />
                        <Text style={styles.fotoRemoverLabel}>Remover foto</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.label}>Nome *</Text>
                <Input
                  placeholder="Nome comercial do produto"
                  value={form.nome}
                  onChangeText={(v) => setForm((p) => ({ ...p, nome: v }))}
                />

                <View style={styles.row}>
                  <View style={styles.col}>
                    <Text style={styles.label}>Categoria *</Text>
                    <Select
                      placeholder="Selecione"
                      value={form.categoria}
                      options={OPCOES_CATEGORIA}
                      onSelect={(v) => setForm((p) => ({ ...p, categoria: v }))}
                    />
                  </View>
                  <View style={styles.col}>
                    <Text style={styles.label}>Unidade *</Text>
                    <Select
                      placeholder="Selecione"
                      value={form.unidade}
                      options={UNIDADES_INSUMO_LAVOURA}
                      onSelect={(v) => setForm((p) => ({ ...p, unidade: v }))}
                      disabled={temMovimentacoes}
                    />
                  </View>
                </View>
                {temMovimentacoes && (
                  <Text style={styles.dica}>
                    A unidade não pode ser alterada porque o insumo já tem movimentações lançadas.
                  </Text>
                )}

                <Text style={styles.label}>Fabricante</Text>
                <Input
                  placeholder="Opcional"
                  value={form.fabricante}
                  onChangeText={(v) => setForm((p) => ({ ...p, fabricante: v }))}
                />

                <Text style={styles.label}>Princípio ativo / composição</Text>
                <Input
                  placeholder="Opcional — ex: Glifosato 480 g/L"
                  value={form.principioAtivo}
                  onChangeText={(v) => setForm((p) => ({ ...p, principioAtivo: v }))}
                />

                <Text style={styles.label}>
                  Estoque mínimo{form.unidade ? ` (${form.unidade})` : ""}
                </Text>
                <Input
                  placeholder="Opcional — avisa quando o estoque chegar neste valor"
                  value={form.estoqueMinimo}
                  onChangeText={(v) => setForm((p) => ({ ...p, estoqueMinimo: v }))}
                  keyboardType="decimal-pad"
                />

                <Text style={styles.label}>Observação</Text>
                <Input
                  placeholder="Opcional"
                  value={form.observacao}
                  onChangeText={(v) => setForm((p) => ({ ...p, observacao: v }))}
                />

                <View style={styles.buttonWrapper}>
                  <Button
                    label={salvando ? "Salvando..." : isEditing ? "Salvar" : "Cadastrar"}
                    onPress={handleSave}
                    disabled={salvando}
                    style={salvando && styles.disabled}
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
  dica: {
    fontSize: 12,
    color: "#888",
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  col: {
    flex: 1,
    gap: 6,
  },
  fotoSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  fotoPreview: {
    width: 120,
    height: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    overflow: "hidden",
    backgroundColor: "#FAFAFA",
  },
  fotoImagem: {
    width: "100%",
    height: "100%",
  },
  fotoPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  fotoPlaceholderText: {
    fontSize: 12,
    color: "#BBB",
  },
  fotoBotoes: {
    flex: 1,
    gap: 8,
  },
  fotoBotao: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 40,
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  fotoBotaoSecundario: {
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#DCDCDC",
  },
  fotoBotaoLabel: {
    color: "#FFF",
    fontSize: 14,
    fontWeight: "600",
  },
  fotoRemover: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 28,
  },
  fotoRemoverLabel: {
    color: "#E53935",
    fontSize: 13,
    fontWeight: "600",
  },
  buttonWrapper: {
    marginTop: 16,
  },
  disabled: {
    opacity: 0.6,
  },
});
