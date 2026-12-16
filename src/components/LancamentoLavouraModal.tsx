import { DatePickerInput } from "@/components/DatePickerInput";
import { Input } from "@/components/Input";
import { Select } from "@/components/Select";
import { avisar, confirmar } from "@/services/alerta";
import {
  dataParaISO,
  dosePorHectare,
  faltaEmEstoque,
  formatarQuantidade,
  InsumoLavoura,
  isoParaData,
  LancamentoLavoura,
  MOTIVOS_ENTRADA_LAVOURA,
  MOTIVOS_SAIDA_LAVOURA,
  MovimentacaoLavoura,
  numeroParaTexto,
  parseNumero,
  POSICAO_VAZIA,
  PosicaoEstoque,
  sugestoesDeCampo,
  TipoMovimentacaoLavoura,
  validarLancamento,
} from "@/utils/estoqueLavoura";
import { formatarReais } from "@/utils/insumoMovimentacoes";
import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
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

type LancamentoLavouraModalProps = {
  visible: boolean;
  tipo: TipoMovimentacaoLavoura;
  insumos: InsumoLavoura[];
  posicoes: Map<string, PosicaoEstoque>;
  /** Lançamentos anteriores, de onde saem as sugestões de talhão, cultura e fornecedor. */
  movimentacoes: MovimentacaoLavoura[];
  /** Movimentação em edição (um produto só). */
  editando?: MovimentacaoLavoura | null;
  /** Produto já escolhido ao abrir um lançamento novo. */
  insumoInicialId?: string | null;
  onSalvar: (lancamento: LancamentoLavoura) => Promise<void>;
  onClose: () => void;
};

type ItemForm = {
  chave: number;
  insumoId: string;
  quantidade: string;
  valorUnitario: string;
};

type LancamentoForm = {
  data: Date;
  itens: ItemForm[];
  motivo: string;
  fornecedor: string;
  notaFiscal: string;
  talhao: string;
  cultura: string;
  areaHa: string;
  observacao: string;
};

const APARENCIA: Record<
  TipoMovimentacaoLavoura,
  { titulo: string; tituloEdicao: string; cor: string; botao: string }
> = {
  entrada: { titulo: "Nova Entrada", tituloEdicao: "Editar Entrada", cor: "#2E7D32", botao: "Lançar Entrada" },
  aplicacao: { titulo: "Nova Aplicação", tituloEdicao: "Editar Aplicação", cor: "#1565C0", botao: "Lançar Aplicação" },
  saida: { titulo: "Nova Saída", tituloEdicao: "Editar Saída", cor: "#E65100", botao: "Lançar Saída" },
};

let proximaChave = 1;
function novoItem(insumoId = ""): ItemForm {
  return { chave: proximaChave++, insumoId, quantidade: "", valorUnitario: "" };
}

/** Texto do campo → número; vazio vira null e texto inválido vira NaN (barrado na validação). */
function numeroOpcional(texto: string): number | null {
  return texto.trim() ? parseNumero(texto) : null;
}

export function LancamentoLavouraModal({
  visible,
  tipo,
  insumos,
  posicoes,
  movimentacoes,
  editando,
  insumoInicialId,
  onSalvar,
  onClose,
}: LancamentoLavouraModalProps) {
  const [form, setForm] = useState<LancamentoForm>(() => formVazio());
  const [salvando, setSalvando] = useState(false);
  const aparencia = APARENCIA[tipo];
  const entrada = tipo === "entrada";
  const aplicacao = tipo === "aplicacao";

  function formVazio(): LancamentoForm {
    return {
      data: new Date(),
      itens: [novoItem(insumoInicialId ?? "")],
      motivo: tipo === "entrada" ? MOTIVOS_ENTRADA_LAVOURA[0] : "",
      fornecedor: "",
      notaFiscal: "",
      talhao: "",
      cultura: "",
      areaHa: "",
      observacao: "",
    };
  }

  useEffect(() => {
    if (!visible) return;
    setSalvando(false);
    if (!editando) {
      setForm(formVazio());
      return;
    }
    setForm({
      data: isoParaData(editando.data),
      itens: [
        {
          chave: proximaChave++,
          insumoId: editando.insumoId,
          quantidade: numeroParaTexto(editando.quantidade),
          valorUnitario: numeroParaTexto(editando.valorUnitario),
        },
      ],
      motivo: editando.motivo ?? "",
      fornecedor: editando.fornecedor ?? "",
      notaFiscal: editando.notaFiscal ?? "",
      talhao: editando.talhao ?? "",
      cultura: editando.cultura ?? "",
      areaHa: numeroParaTexto(editando.areaHa),
      observacao: editando.observacao ?? "",
    });
  }, [visible, editando, tipo, insumoInicialId]);

  const sugestoes = useMemo(
    () => ({
      talhao: sugestoesDeCampo(movimentacoes, "talhao"),
      cultura: sugestoesDeCampo(movimentacoes, "cultura"),
      fornecedor: sugestoesDeCampo(movimentacoes, "fornecedor"),
    }),
    [movimentacoes]
  );

  const insumoPorId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const saldoDe = (insumoId: string) => (posicoes.get(insumoId) ?? POSICAO_VAZIA).saldo;
  const areaDigitada = numeroOpcional(form.areaHa);

  function alterarItem(chave: number, campos: Partial<ItemForm>) {
    setForm((p) => ({
      ...p,
      itens: p.itens.map((item) => (item.chave === chave ? { ...item, ...campos } : item)),
    }));
  }

  function removerItem(chave: number) {
    setForm((p) => ({ ...p, itens: p.itens.filter((item) => item.chave !== chave) }));
  }

  /** Produtos ainda não escolhidos em outra linha, com o saldo no rótulo. */
  function opcoesDoItem(item: ItemForm) {
    const usados = new Set(form.itens.filter((i) => i.chave !== item.chave).map((i) => i.insumoId));
    return insumos
      .filter((i) => !usados.has(i.id))
      .map((i) => ({
        value: i.id,
        label: `${i.nome} · ${formatarQuantidade(saldoDe(i.id), i.unidade)}`,
      }));
  }

  const totalEntrada = form.itens.reduce((soma, item) => {
    const quantidade = parseNumero(item.quantidade);
    const valor = parseNumero(item.valorUnitario);
    return quantidade > 0 && valor > 0 ? soma + quantidade * valor : soma;
  }, 0);

  async function gravar(lancamento: LancamentoLavoura) {
    setSalvando(true);
    try {
      await onSalvar(lancamento);
    } finally {
      setSalvando(false);
    }
  }

  function salvar() {
    const lancamento: LancamentoLavoura = {
      tipo,
      data: dataParaISO(form.data),
      itens: form.itens.map((item) => ({
        insumoId: item.insumoId,
        quantidade: parseNumero(item.quantidade),
        valorUnitario: entrada ? numeroOpcional(item.valorUnitario) : null,
      })),
      motivo: form.motivo,
      fornecedor: form.fornecedor,
      notaFiscal: form.notaFiscal,
      talhao: form.talhao,
      cultura: form.cultura,
      areaHa: aplicacao ? areaDigitada : null,
      observacao: form.observacao,
    };

    const problema = validarLancamento(lancamento);
    if (problema) {
      avisar("Atenção", problema);
      return;
    }

    // Baixa maior que o saldo: avisa, mas deixa lançar — a entrada pode ainda
    // não ter sido registrada, e o estoque negativo fica sinalizado na tela.
    if (!entrada) {
      const faltas = lancamento.itens
        .map((item) => {
          const insumo = insumoPorId.get(item.insumoId);
          const jaLancada = editando && editando.insumoId === item.insumoId ? editando.quantidade : 0;
          const falta = faltaEmEstoque(saldoDe(item.insumoId), item.quantidade, jaLancada);
          return falta > 0 && insumo
            ? `${insumo.nome}: faltam ${formatarQuantidade(falta, insumo.unidade)}`
            : null;
        })
        .filter(Boolean);
      if (faltas.length > 0) {
        confirmar(
          "Estoque insuficiente",
          `A quantidade lançada é maior que o estoque:\n\n${faltas.join("\n")}\n\nO estoque ficará negativo até a entrada ser lançada.`,
          [
            { text: "Cancelar", style: "cancel" },
            { text: "Lançar mesmo assim", style: "destructive", onPress: () => gravar(lancamento) },
          ]
        );
        return;
      }
    }

    gravar(lancamento);
  }

  function renderSugestoes(campo: "talhao" | "cultura" | "fornecedor") {
    const lista = sugestoes[campo].filter((s) => s !== form[campo].trim());
    if (lista.length === 0) return null;
    return (
      <View style={styles.sugestoes}>
        {lista.map((s) => (
          <TouchableOpacity
            key={s}
            style={styles.sugestao}
            activeOpacity={0.7}
            onPress={() => setForm((p) => ({ ...p, [campo]: s }))}
          >
            <Text style={styles.sugestaoText}>{s}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  function renderItem(item: ItemForm, indice: number) {
    const insumo = insumoPorId.get(item.insumoId);
    const unidade = insumo?.unidade ?? "";
    const quantidade = parseNumero(item.quantidade);
    const dose = aplicacao ? dosePorHectare(quantidade, areaDigitada) : null;
    const saldo = saldoDe(item.insumoId);

    return (
      <View key={item.chave} style={styles.item}>
        <View style={styles.itemTopo}>
          <View style={{ flex: 1 }}>
            <Select
              placeholder={insumos.length === 0 ? "Nenhum insumo cadastrado" : "Selecione o produto"}
              value={item.insumoId}
              options={opcoesDoItem(item)}
              onSelect={(v) => alterarItem(item.chave, { insumoId: v })}
              disabled={insumos.length === 0}
            />
          </View>
          {form.itens.length > 1 && (
            <TouchableOpacity
              style={styles.itemRemover}
              activeOpacity={0.7}
              accessibilityLabel={`Remover produto ${indice + 1}`}
              onPress={() => removerItem(item.chave)}
            >
              <Feather name="trash-2" size={16} color="#E53935" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.row}>
          <View style={styles.col}>
            <Text style={styles.labelMenor}>Quantidade{unidade ? ` (${unidade})` : ""}</Text>
            <Input
              placeholder="Ex: 20"
              value={item.quantidade}
              onChangeText={(v) => alterarItem(item.chave, { quantidade: v })}
              keyboardType="decimal-pad"
              style={styles.inputBranco}
            />
          </View>
          {entrada && (
            <View style={styles.col}>
              <Text style={styles.labelMenor}>Valor unitário (R${unidade ? `/${unidade}` : ""})</Text>
              <Input
                placeholder="Opcional"
                value={item.valorUnitario}
                onChangeText={(v) => alterarItem(item.chave, { valorUnitario: v })}
                keyboardType="decimal-pad"
                style={styles.inputBranco}
              />
            </View>
          )}
        </View>

        {!!insumo && (
          <Text style={[styles.itemInfo, saldo < 0 && styles.itemInfoAlerta]}>
            Em estoque: {formatarQuantidade(saldo, unidade)}
            {dose !== null ? `  ·  Dose: ${formatarQuantidade(dose, `${unidade}/ha`)}` : ""}
          </Text>
        )}
      </View>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          style={styles.keyboardView}
          behavior={Platform.select({ ios: "padding", android: undefined })}
        >
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title} numberOfLines={1}>
                {editando ? aparencia.tituloEdicao : aparencia.titulo}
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
                <Text style={styles.label}>Data</Text>
                <DatePickerInput
                  value={form.data}
                  onChange={(date) => setForm((p) => ({ ...p, data: date || new Date() }))}
                />

                {aplicacao && (
                  <>
                    <Text style={styles.label}>Talhão / área *</Text>
                    <Input
                      placeholder="Onde o produto foi aplicado"
                      value={form.talhao}
                      onChangeText={(v) => setForm((p) => ({ ...p, talhao: v }))}
                    />
                    {renderSugestoes("talhao")}

                    <View style={styles.row}>
                      <View style={styles.col}>
                        <Text style={styles.label}>Cultura</Text>
                        <Input
                          placeholder="Ex: Soja"
                          value={form.cultura}
                          onChangeText={(v) => setForm((p) => ({ ...p, cultura: v }))}
                        />
                      </View>
                      <View style={styles.col}>
                        <Text style={styles.label}>Área aplicada (ha)</Text>
                        <Input
                          placeholder="Opcional"
                          value={form.areaHa}
                          onChangeText={(v) => setForm((p) => ({ ...p, areaHa: v }))}
                          keyboardType="decimal-pad"
                        />
                      </View>
                    </View>
                    {renderSugestoes("cultura")}
                  </>
                )}

                {entrada && (
                  <>
                    <Text style={styles.label}>Origem</Text>
                    <Select
                      value={form.motivo}
                      options={MOTIVOS_ENTRADA_LAVOURA.map((m) => ({ label: m, value: m }))}
                      onSelect={(v) => setForm((p) => ({ ...p, motivo: v }))}
                    />
                    <View style={styles.row}>
                      <View style={styles.col}>
                        <Text style={styles.label}>Fornecedor</Text>
                        <Input
                          placeholder="Opcional"
                          value={form.fornecedor}
                          onChangeText={(v) => setForm((p) => ({ ...p, fornecedor: v }))}
                        />
                      </View>
                      <View style={styles.col}>
                        <Text style={styles.label}>Nota fiscal</Text>
                        <Input
                          placeholder="Opcional"
                          value={form.notaFiscal}
                          onChangeText={(v) => setForm((p) => ({ ...p, notaFiscal: v }))}
                        />
                      </View>
                    </View>
                    {renderSugestoes("fornecedor")}
                  </>
                )}

                {tipo === "saida" && (
                  <>
                    <Text style={styles.label}>Motivo *</Text>
                    <Select
                      placeholder="Selecione o motivo"
                      value={form.motivo}
                      options={MOTIVOS_SAIDA_LAVOURA.map((m) => ({ label: m, value: m }))}
                      onSelect={(v) => setForm((p) => ({ ...p, motivo: v }))}
                    />
                  </>
                )}

                <Text style={styles.label}>{form.itens.length > 1 ? "Produtos *" : "Produto *"}</Text>
                {form.itens.map(renderItem)}

                {/* Na edição o lançamento é de um produto só: cada produto é uma movimentação. */}
                {!editando && form.itens.length < insumos.length && (
                  <TouchableOpacity
                    style={styles.adicionarItem}
                    activeOpacity={0.7}
                    onPress={() => setForm((p) => ({ ...p, itens: [...p.itens, novoItem()] }))}
                  >
                    <Feather name="plus" size={16} color={aparencia.cor} />
                    <Text style={[styles.adicionarItemLabel, { color: aparencia.cor }]}>
                      {aplicacao ? "Adicionar outro produto da calda" : "Adicionar outro produto"}
                    </Text>
                  </TouchableOpacity>
                )}

                {entrada && totalEntrada > 0 && (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoLabel}>Total da entrada</Text>
                    <Text style={styles.infoValue}>{formatarReais(totalEntrada)}</Text>
                  </View>
                )}

                <Text style={styles.label}>Observação</Text>
                <Input
                  placeholder="Opcional"
                  value={form.observacao}
                  onChangeText={(v) => setForm((p) => ({ ...p, observacao: v }))}
                />

                <View style={styles.buttonWrapper}>
                  <TouchableOpacity
                    style={[styles.salvarButton, { backgroundColor: aparencia.cor }, salvando && styles.disabled]}
                    activeOpacity={0.8}
                    disabled={salvando}
                    onPress={salvar}
                  >
                    <Feather name="check" size={18} color="#FFF" />
                    <Text style={styles.salvarLabel}>
                      {salvando ? "Salvando..." : editando ? "Salvar Alterações" : aparencia.botao}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.linkButton} activeOpacity={0.7} onPress={onClose}>
                    <Text style={styles.linkButtonLabel}>Cancelar</Text>
                  </TouchableOpacity>
                </View>
              </View>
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
  title: {
    fontSize: 22,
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
  row: {
    flexDirection: "row",
    gap: 12,
  },
  col: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#444",
    marginTop: 6,
  },
  labelMenor: {
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
  },
  sugestoes: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  sugestao: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: "#F0F0F0",
  },
  sugestaoText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
  },
  item: {
    backgroundColor: "#F5F5F5",
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  itemTopo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  itemRemover: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
  },
  inputBranco: {
    backgroundColor: "#FFF",
  },
  itemInfo: {
    fontSize: 12,
    color: "#666",
  },
  itemInfoAlerta: {
    color: "#C62828",
  },
  adicionarItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 40,
  },
  adicionarItemLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  infoBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
  salvarButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    height: 48,
    gap: 8,
  },
  salvarLabel: {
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
