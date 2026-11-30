import { DatePickerInput } from "@/components/DatePickerInput";
import { Input } from "@/components/Input";
import {
  calcularEstoque,
  calcularPrecoMedio,
  Compra,
  Insumo,
} from "@/components/InsumoCard";
import { avisar, confirmar } from "@/services/alerta";
import { calcularAutonomiaDias, calcularConsumoUltimoDia } from "@/utils/insumoAutonomia";
import {
  formatarKg,
  formatarReais,
  montarExtratoInsumo,
  MovimentacaoInsumo,
} from "@/utils/insumoMovimentacoes";
import { Feather } from "@expo/vector-icons";
import { useState } from "react";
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

export type CompraDados = Pick<Compra, "data" | "quantidade" | "precoKg">;

type CompraFormModalProps = {
  visible: boolean;
  insumo: Insumo | null;
  onAddCompra: (insumoId: string, compra: CompraDados) => void | Promise<void>;
  onUpdateCompra: (insumoId: string, compraId: string, compra: CompraDados) => void | Promise<void>;
  onDeleteCompra: (insumoId: string, compraId: string) => void;
  onClose: () => void;
};

type Modo = "lista" | "form";
type Filtro = "compras" | "saidas" | "todas";

type CompraForm = {
  data: Date;
  quantidade: string;
  precoKg: string;
};

/** Saídas do trato passam de uma centena por insumo: a lista abre em páginas. */
const TAMANHO_PAGINA = 30;

function getEmptyForm(): CompraForm {
  return { data: new Date(), quantidade: "", precoKg: "" };
}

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

function formatarData(iso: string): string {
  const partes = iso.split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : iso;
}

function parseNum(valor: string): number {
  return parseFloat(valor.replace(",", "."));
}

function numToStr(n: number): string {
  return String(n).replace(".", ",");
}

export function CompraFormModal({
  visible,
  insumo,
  onAddCompra,
  onUpdateCompra,
  onDeleteCompra,
  onClose,
}: CompraFormModalProps) {
  const [modo, setModo] = useState<Modo>("lista");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState<CompraForm>(getEmptyForm);
  const [filtro, setFiltro] = useState<Filtro>("compras");
  const [recentesPrimeiro, setRecentesPrimeiro] = useState(true);
  const [limite, setLimite] = useState(TAMANHO_PAGINA);
  const [salvando, setSalvando] = useState(false);

  if (!insumo) return null;

  // Captura o id num const: o estreitamento de `insumo` não sobrevive
  // dentro dos handlers (o TS não garante que a prop siga não-nula).
  const insumoId = insumo.id;
  const estoque = calcularEstoque(insumo.compras, insumo.saidas);
  const precoMedio = calcularPrecoMedio(insumo.compras, insumo.saidas);
  const autonomiaDias = calcularAutonomiaDias(
    estoque,
    calcularConsumoUltimoDia(insumo.saidas).quantidade
  );

  const extrato = montarExtratoInsumo(insumo.compras, insumo.saidas);
  const filtradas = extrato.filter(
    (m) => filtro === "todas" || (filtro === "compras" ? m.tipo === "entrada" : m.tipo === "saida")
  );
  const ordenadas = recentesPrimeiro ? [...filtradas].reverse() : filtradas;
  const visiveis = ordenadas.slice(0, limite);
  const restantes = ordenadas.length - visiveis.length;

  // ---- Navegação interna ----

  function voltarParaLista() {
    setModo("lista");
    setEditandoId(null);
    setForm(getEmptyForm());
  }

  function novaCompra() {
    setEditandoId(null);
    setForm(getEmptyForm());
    setModo("form");
  }

  function editarCompra(m: MovimentacaoInsumo) {
    setEditandoId(m.id);
    setForm({
      data: isoToDate(m.data),
      quantidade: numToStr(m.quantidade),
      precoKg: numToStr(m.precoKg),
    });
    setModo("form");
  }

  function selecionarFiltro(novo: Filtro) {
    setFiltro(novo);
    setLimite(TAMANHO_PAGINA);
  }

  function fechar() {
    voltarParaLista();
    setFiltro("compras");
    setRecentesPrimeiro(true);
    setLimite(TAMANHO_PAGINA);
    onClose();
  }

  // ---- Compra ----

  const qtdForm = parseNum(form.quantidade);
  const precoForm = parseNum(form.precoKg);
  const totalForm = qtdForm > 0 && precoForm > 0 ? qtdForm * precoForm : null;

  async function salvarCompra() {
    if (!form.quantidade || !form.precoKg) {
      avisar("Atenção", "Preencha todos os campos.");
      return;
    }
    if (isNaN(qtdForm) || qtdForm <= 0) {
      avisar("Atenção", "Quantidade deve ser um número positivo.");
      return;
    }
    if (isNaN(precoForm) || precoForm <= 0) {
      avisar("Atenção", "Preço/kg deve ser um número positivo.");
      return;
    }
    const dados: CompraDados = {
      data: dateToISO(form.data),
      quantidade: qtdForm,
      precoKg: precoForm,
    };
    setSalvando(true);
    try {
      if (editandoId) await onUpdateCompra(insumoId, editandoId, dados);
      else await onAddCompra(insumoId, dados);
      voltarParaLista();
    } finally {
      setSalvando(false);
    }
  }

  function confirmarExclusao(m: MovimentacaoInsumo) {
    confirmar(
      "Excluir compra",
      `Excluir a compra de ${formatarData(m.data)} (${formatarKg(m.quantidade)})?`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir", style: "destructive", onPress: () => onDeleteCompra(insumoId, m.id) },
      ]
    );
  }

  // ---- Render ----

  function renderMovimentacao(m: MovimentacaoInsumo) {
    const entrada = m.tipo === "entrada";
    return (
      <View key={m.chave} style={styles.movItem}>
        <View style={[styles.movIcone, entrada ? styles.movIconeEntrada : styles.movIconeSaida]}>
          <Feather
            name={entrada ? "arrow-down-left" : "arrow-up-right"}
            size={16}
            color={entrada ? "#2E7D32" : "#E65100"}
          />
        </View>

        <View style={styles.movConteudo}>
          <View style={styles.movLinha}>
            <Text style={styles.movData}>
              {formatarData(m.data)}
              <Text style={styles.movTipo}>
                {"  "}
                {entrada
                  ? "Compra"
                  : m.roteiroNumero != null
                    ? `Saída · Roteiro ${m.roteiroNumero}`
                    : "Saída"}
              </Text>
            </Text>
            <Text style={[styles.movQtd, entrada ? styles.movQtdEntrada : styles.movQtdSaida]}>
              {entrada ? "+" : "−"}
              {formatarKg(m.quantidade)}
            </Text>
          </View>
          <View style={styles.movLinha}>
            <Text style={styles.movDetalhe}>
              {formatarReais(m.precoKg, 4)}/kg · {formatarReais(m.quantidade * m.precoKg)}
            </Text>
            <Text style={[styles.movDetalhe, m.saldo < 0 && styles.movSaldoNegativo]}>
              Saldo {formatarKg(Math.round(m.saldo))}
            </Text>
          </View>
          {m.observacao ? <Text style={styles.movObs}>{m.observacao}</Text> : null}
        </View>

        {/* Largura fixa também nas saídas, para as quantidades alinharem em coluna */}
        <View style={styles.movAcoes}>
          {entrada && (
            <>
              <TouchableOpacity
                style={styles.movAcaoBtn}
                activeOpacity={0.7}
                accessibilityLabel="Editar compra"
                onPress={() => editarCompra(m)}
              >
                <Feather name="edit-2" size={15} color="#2E7D32" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.movAcaoBtn}
                activeOpacity={0.7}
                accessibilityLabel="Excluir compra"
                onPress={() => confirmarExclusao(m)}
              >
                <Feather name="trash-2" size={15} color="#E53935" />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  }

  function renderLista() {
    const filtros: { valor: Filtro; rotulo: string }[] = [
      { valor: "compras", rotulo: `Compras (${insumo!.compras.length})` },
      { valor: "saidas", rotulo: `Saídas (${insumo!.saidas.length})` },
      { valor: "todas", rotulo: "Todas" },
    ];

    return (
      <>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Estoque atual</Text>
            <Text style={styles.statValue}>{estoque > 0 ? formatarKg(Math.round(estoque)) : "-"}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Preço médio</Text>
            <Text style={styles.statValue}>{precoMedio > 0 ? formatarReais(precoMedio) : "-"}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Autonomia</Text>
            <Text style={styles.statValue}>
              {autonomiaDias !== null ? `${Math.floor(autonomiaDias)} dias` : "-"}
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.addButton} activeOpacity={0.8} onPress={novaCompra}>
          <Feather name="plus" size={18} color="#FFF" />
          <Text style={styles.addButtonLabel}>Nova Compra</Text>
        </TouchableOpacity>

        <View style={styles.filtrosRow}>
          <View style={styles.chips}>
            {filtros.map((f) => {
              const ativo = filtro === f.valor;
              return (
                <TouchableOpacity
                  key={f.valor}
                  style={[styles.chip, ativo && styles.chipAtivo]}
                  activeOpacity={0.7}
                  onPress={() => selecionarFiltro(f.valor)}
                >
                  <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>{f.rotulo}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            style={styles.ordemBtn}
            activeOpacity={0.7}
            onPress={() => setRecentesPrimeiro((v) => !v)}
          >
            <Feather name={recentesPrimeiro ? "arrow-down" : "arrow-up"} size={14} color="#666" />
            <Text style={styles.ordemText}>
              {recentesPrimeiro ? "Mais recentes" : "Mais antigas"}
            </Text>
          </TouchableOpacity>
        </View>

        {filtro !== "compras" && (
          <Text style={styles.hint}>
            As saídas são geradas pelo trato (mapa de trato / tratador) e não são alteradas aqui.
          </Text>
        )}

        {visiveis.length === 0 ? (
          <Text style={styles.emptyText}>
            {filtro === "compras"
              ? "Nenhuma compra lançada."
              : filtro === "saidas"
                ? "Nenhuma saída registrada."
                : "Nenhuma movimentação registrada."}
          </Text>
        ) : (
          <View style={styles.movList}>{visiveis.map(renderMovimentacao)}</View>
        )}

        {restantes > 0 && (
          <TouchableOpacity
            style={styles.linkButton}
            activeOpacity={0.7}
            onPress={() => setLimite((l) => l + TAMANHO_PAGINA)}
          >
            <Text style={styles.linkButtonLabel}>Mostrar mais ({restantes} restantes)</Text>
          </TouchableOpacity>
        )}
      </>
    );
  }

  function renderForm() {
    return (
      <View style={styles.form}>
        <Text style={styles.label}>Data</Text>
        <DatePickerInput
          value={form.data}
          onChange={(date) => setForm((p) => ({ ...p, data: date || new Date() }))}
        />

        <View style={styles.row}>
          <View style={styles.col}>
            <Text style={styles.label}>Quantidade (kg)</Text>
            <Input
              placeholder="Ex: 5000"
              value={form.quantidade}
              onChangeText={(v) => setForm((p) => ({ ...p, quantidade: v }))}
              keyboardType="decimal-pad"
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Preço/kg (R$)</Text>
            <Input
              placeholder="Ex: 1,50"
              value={form.precoKg}
              onChangeText={(v) => setForm((p) => ({ ...p, precoKg: v }))}
              keyboardType="decimal-pad"
            />
          </View>
        </View>

        {/* Mostra como os números foram entendidos antes de gravar */}
        <View style={styles.infoBox}>
          <Text style={styles.infoLabel}>
            {qtdForm > 0 ? formatarKg(qtdForm) : "- kg"} ×{" "}
            {precoForm > 0 ? `${formatarReais(precoForm, 4)}/kg` : "R$ -/kg"}
          </Text>
          <Text style={styles.infoValue}>{totalForm !== null ? formatarReais(totalForm) : "-"}</Text>
        </View>

        <View style={styles.buttonWrapper}>
          <TouchableOpacity
            style={[styles.addButton, salvando && styles.disabled]}
            activeOpacity={0.8}
            disabled={salvando}
            onPress={salvarCompra}
          >
            <Feather name={editandoId ? "check" : "plus"} size={18} color="#FFF" />
            <Text style={styles.addButtonLabel}>
              {editandoId ? "Salvar Alterações" : "Adicionar Compra"}
            </Text>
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
      ? `Movimentações - ${insumo.nome}`
      : editandoId
        ? `Editar compra - ${insumo.nome}`
        : `Nova compra - ${insumo.nome}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={fechar}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          style={styles.keyboardView}
          behavior={Platform.select({ ios: "padding", android: undefined })}
        >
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
              <TouchableOpacity onPress={fechar} activeOpacity={0.7}>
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
        </KeyboardAvoidingView>
      </View>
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
  filtrosRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 16,
    marginBottom: 8,
  },
  chips: {
    flexDirection: "row",
    gap: 6,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#F0F0F0",
  },
  chipAtivo: {
    backgroundColor: "#2E7D32",
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#666",
  },
  chipTextAtivo: {
    color: "#FFF",
  },
  ordemBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
  },
  ordemText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#666",
  },
  hint: {
    fontSize: 12,
    color: "#888",
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: "#999",
    textAlign: "center",
    paddingVertical: 16,
  },
  movList: {
    gap: 6,
    marginBottom: 8,
  },
  movItem: {
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  movIcone: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  movIconeEntrada: {
    backgroundColor: "#E8F5E9",
  },
  movIconeSaida: {
    backgroundColor: "#FFF3E0",
  },
  movConteudo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  movLinha: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 8,
  },
  movData: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  movTipo: {
    fontSize: 12,
    fontWeight: "600",
    color: "#888",
  },
  movQtd: {
    fontSize: 14,
    fontWeight: "700",
  },
  movQtdEntrada: {
    color: "#2E7D32",
  },
  movQtdSaida: {
    color: "#E65100",
  },
  movDetalhe: {
    fontSize: 12,
    color: "#888",
  },
  movSaldoNegativo: {
    color: "#E53935",
  },
  movObs: {
    fontSize: 12,
    color: "#666",
    fontStyle: "italic",
  },
  movAcoes: {
    width: 68,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 4,
  },
  movAcaoBtn: {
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
  row: {
    flexDirection: "row",
    gap: 12,
  },
  col: {
    flex: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#444",
    marginTop: 6,
  },
  infoBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
  },
  infoLabel: {
    fontSize: 13,
    color: "#666",
    fontWeight: "600",
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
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
