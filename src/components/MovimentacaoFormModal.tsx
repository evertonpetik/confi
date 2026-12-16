import { DatePickerInput } from "@/components/DatePickerInput";
import { Input } from "@/components/Input";
import {
  calcularPesoMedio,
  calcularQuantidadeAtual,
  Lote,
  Movimentacao,
} from "@/components/LoteCard";
import { Select, SelectOption } from "@/components/Select";
import { useTheme } from "@/contexts/ThemeContext";
import { avisar, confirmar } from "@/services/alerta";
import {
  ehTransferencia,
  localizarParTransferencia,
  loteDaTransferencia,
  montarExtratoLote,
  MovimentacaoLoteExtrato,
} from "@/utils/loteMovimentacoes";
import {
  ehVenda,
  KG_POR_ARROBA,
  RENDIMENTO_CARCACA_MAXIMO,
  RENDIMENTO_CARCACA_MINIMO,
} from "@/utils/resultadoLote";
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

export type LoteDestinoOption = {
  id: string;
  numero: number;
  piqueteNome: string;
  produtor: string;
};

export type MovimentacaoDados = Omit<Movimentacao, "id">;

/** Os handlers devolvem `false` quando a gravação falha, para o formulário continuar aberto. */
type Resultado = void | boolean | Promise<void | boolean>;

type MovimentacaoFormModalProps = {
  visible: boolean;
  lote: Lote | null;
  movimentacaoOptions: { descricao: string; tipo: string }[];
  lotesAtivos: LoteDestinoOption[];
  /** Todos os lotes, para localizar a outra ponta das transferências. */
  lotes: Lote[];
  onAddMovimentacao: (loteId: string, mov: MovimentacaoDados) => Resultado;
  onUpdateMovimentacao: (loteId: string, movId: string, mov: MovimentacaoDados) => Resultado;
  onDeleteMovimentacao: (loteId: string, movId: string) => Resultado;
  onTransferir: (
    loteOrigemId: string,
    loteDestinoId: string,
    mov: { data: string; quantidade: number; pesoMedio: number; observacao: string }
  ) => Resultado;
  onClose: () => void;
};

type Modo = "lista" | "form";
type Filtro = "todas" | "entradas" | "saidas";

type MovForm = {
  evento: "Entrada" | "Saida";
  movimentacao: string;
  data: Date;
  quantidade: string;
  pesoMedio: string;
  observacao: string;
  /** Só na saída "Venda", opcionais. */
  pesoCarcaca: string;
  valorArroba: string;
};

const TAMANHO_PAGINA = 30;

function getEmptyMovForm(): MovForm {
  return {
    evento: "Entrada",
    movimentacao: "",
    data: new Date(),
    quantidade: "",
    pesoMedio: "",
    observacao: "",
    pesoCarcaca: "",
    valorArroba: "",
  };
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

function formatarPeso(kg: number): string {
  return `${kg.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`;
}

function parseNum(valor: string): number {
  return parseFloat(valor.replace(",", "."));
}

function numToStr(n: number): string {
  return String(n).replace(".", ",");
}

function formatarNumero(valor: number, casas: number): string {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

/** Carcaça e valor da arroba de um embarque, para o extrato; "" se a venda não tem nenhum dos dois. */
function descreverVenda(m: Pick<Movimentacao, "pesoMedio" | "pesoCarcaca" | "valorArroba">): string {
  const partes: string[] = [];
  if (m.pesoCarcaca != null && m.pesoCarcaca > 0) {
    const rendimento = m.pesoMedio > 0 ? ` (${formatarNumero((m.pesoCarcaca / m.pesoMedio) * 100, 1)}%)` : "";
    partes.push(`Carcaça ${formatarPeso(m.pesoCarcaca)}${rendimento}`);
  }
  if (m.valorArroba != null && m.valorArroba > 0) partes.push(`R$ ${formatarNumero(m.valorArroba, 2)}/@`);
  return partes.join(" · ");
}

export function MovimentacaoFormModal({
  visible,
  lote,
  movimentacaoOptions,
  lotesAtivos,
  lotes,
  onAddMovimentacao,
  onUpdateMovimentacao,
  onDeleteMovimentacao,
  onTransferir,
  onClose,
}: MovimentacaoFormModalProps) {
  const [modo, setModo] = useState<Modo>("lista");
  const [editando, setEditando] = useState<Movimentacao | null>(null);
  const [movForm, setMovForm] = useState<MovForm>(getEmptyMovForm);
  const [destinoLoteId, setDestinoLoteId] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [recentesPrimeiro, setRecentesPrimeiro] = useState(true);
  const [limite, setLimite] = useState(TAMANHO_PAGINA);
  const [salvando, setSalvando] = useState(false);
  const { primaryColor } = useTheme();

  // Ao trocar de lote (ou fechar) o modal volta para a lista com os filtros
  // padrão — a tela pode fechar o modal por conta própria, como na transferência.
  const loteAbertoId = lote?.id;
  useEffect(() => {
    setModo("lista");
    setEditando(null);
    setMovForm(getEmptyMovForm());
    setDestinoLoteId("");
    setFiltro("todas");
    setRecentesPrimeiro(true);
    setLimite(TAMANHO_PAGINA);
  }, [loteAbertoId]);

  if (!lote) return null;

  // Captura em consts: o estreitamento de `lote` não sobrevive dentro dos
  // handlers (o TS não garante que a prop siga não-nula).
  const loteId = lote.id;
  const loteNumero = lote.numero;
  const qtdAtual = calcularQuantidadeAtual(lote.movimentacoes);
  const pesoMedioAtual = calcularPesoMedio(lote.movimentacoes, lote.gmdEstimado);

  const extrato = montarExtratoLote(lote.movimentacoes);
  const totalEntradas = extrato.filter((m) => m.evento === "Entrada").length;
  const filtradas = extrato.filter(
    (m) => filtro === "todas" || (filtro === "entradas" ? m.evento === "Entrada" : m.evento === "Saida")
  );
  const ordenadas = recentesPrimeiro ? [...filtradas].reverse() : filtradas;
  const visiveis = ordenadas.slice(0, limite);
  const restantes = ordenadas.length - visiveis.length;

  // ---- Edição de transferência entre lotes ----
  // Só data, quantidade e peso mudam, e a outra ponta acompanha: o tipo, o
  // lote de destino e a observação são o que amarra as duas movimentações.
  const loteOutroNumero = editando ? loteDaTransferencia(editando) : null;
  const editandoTransferencia = editando !== null && loteOutroNumero !== null;
  const par =
    editando && editandoTransferencia
      ? localizarParTransferencia(editando, loteId, loteNumero, lotes)
      : null;

  const eventoForm = editando && editandoTransferencia ? editando.evento : movForm.evento;

  // Embarque para abate: a saída "Venda" aceita peso de carcaça e valor da arroba
  const vendaForm = !editandoTransferencia && ehVenda(movForm);
  const carcacaDigitada = parseNum(movForm.pesoCarcaca);
  const valorDigitado = parseNum(movForm.valorArroba);
  const pesoDigitado = parseNum(movForm.pesoMedio);
  const rendimentoDigitado =
    carcacaDigitada > 0 && pesoDigitado > 0 ? carcacaDigitada / pesoDigitado : null;

  // Nova transferência: saída com tipo de transferência gera a entrada no destino
  const isTransferencia =
    !editando && movForm.evento === "Saida" && ehTransferencia(movForm.movimentacao);

  const movimentacaoFilteredOptions: SelectOption[] = movimentacaoOptions
    .filter((m) => m.tipo === movForm.evento)
    // Uma movimentação comum não vira transferência na edição (faltaria a outra ponta)
    .filter((m) => !editando || movForm.evento !== "Saida" || !ehTransferencia(m.descricao))
    .map((m) => ({ label: m.descricao, value: m.descricao }));

  // Garante a opcao de transferencia nas saidas mesmo sem cadastro na colecao
  if (
    !editando &&
    movForm.evento === "Saida" &&
    !movimentacaoFilteredOptions.some((o) => ehTransferencia(o.value))
  ) {
    movimentacaoFilteredOptions.push({ label: "Transferência", value: "Transferência" });
  }
  // Na edição o tipo já gravado aparece mesmo se saiu do cadastro
  if (
    editando &&
    movForm.movimentacao &&
    !movimentacaoFilteredOptions.some((o) => o.value === movForm.movimentacao)
  ) {
    movimentacaoFilteredOptions.push({ label: movForm.movimentacao, value: movForm.movimentacao });
  }

  const destinoOptions: SelectOption[] = lotesAtivos
    .filter((l) => l.id !== loteId)
    .map((l) => ({
      label: `Lote ${l.numero} — ${l.piqueteNome || "Sem piquete"} — ${l.produtor || "-"}`,
      value: l.id,
    }));

  // Saldo do lote depois de gravar o formulário (na edição, sem a movimentação antiga)
  const sinal = (evento: "Entrada" | "Saida") => (evento === "Entrada" ? 1 : -1);
  const qtdDigitada = parseInt(movForm.quantidade, 10);
  const saldoSemEditada = qtdAtual - (editando ? sinal(editando.evento) * editando.quantidade : 0);
  const saldoApos =
    !isNaN(qtdDigitada) && qtdDigitada > 0 ? saldoSemEditada + sinal(eventoForm) * qtdDigitada : null;
  const zeraLote = lote.ativo && saldoApos !== null && saldoApos <= 0;

  // ---- Navegação interna ----

  function voltarParaLista() {
    setModo("lista");
    setEditando(null);
    setMovForm(getEmptyMovForm());
    setDestinoLoteId("");
  }

  function novaMovimentacao() {
    setEditando(null);
    setMovForm(getEmptyMovForm());
    setDestinoLoteId("");
    setModo("form");
  }

  function editarMovimentacao(m: Movimentacao) {
    setEditando(m);
    setMovForm({
      evento: m.evento,
      movimentacao: m.movimentacao,
      data: isoToDate(m.data),
      quantidade: String(m.quantidade),
      pesoMedio: numToStr(m.pesoMedio),
      observacao: m.observacao ?? "",
      pesoCarcaca: m.pesoCarcaca != null && m.pesoCarcaca > 0 ? numToStr(m.pesoCarcaca) : "",
      valorArroba: m.valorArroba != null && m.valorArroba > 0 ? numToStr(m.valorArroba) : "",
    });
    setDestinoLoteId("");
    setModo("form");
  }

  function selecionarFiltro(novo: Filtro) {
    setFiltro(novo);
    setLimite(TAMANHO_PAGINA);
  }

  // ---- Gravação ----

  async function salvar() {
    if (
      (!editandoTransferencia && !movForm.movimentacao) ||
      !movForm.quantidade ||
      !movForm.pesoMedio
    ) {
      avisar("Atenção", "Preencha todos os campos da movimentação.");
      return;
    }
    const qtd = parseInt(movForm.quantidade, 10);
    const peso = parseNum(movForm.pesoMedio);
    if (isNaN(qtd) || qtd <= 0) {
      avisar("Atenção", "Quantidade deve ser um número inteiro positivo.");
      return;
    }
    if (isNaN(peso) || peso <= 0) {
      avisar("Atenção", "Peso médio deve ser um número positivo.");
      return;
    }
    const data = dateToISO(movForm.data);

    // Carcaça e valor da arroba: opcionais, só no embarque. Vazio na edição
    // grava null para apagar o que estava informado; no lançamento novo o campo
    // nem é gravado.
    const carcaca = vendaForm && movForm.pesoCarcaca.trim() ? carcacaDigitada : null;
    const valorArroba = vendaForm && movForm.valorArroba.trim() ? valorDigitado : null;
    if (carcaca !== null) {
      const rendimento = carcaca / peso;
      if (!(rendimento >= RENDIMENTO_CARCACA_MINIMO && rendimento <= RENDIMENTO_CARCACA_MAXIMO)) {
        avisar(
          "Atenção",
          `Peso de carcaça deve ser a média por cabeça, em kg: entre ${formatarNumero(peso * RENDIMENTO_CARCACA_MINIMO, 0)} e ${formatarNumero(peso * RENDIMENTO_CARCACA_MAXIMO, 0)} kg para o peso médio informado (rendimento de ${formatarNumero(RENDIMENTO_CARCACA_MINIMO * 100, 0)}% a ${formatarNumero(RENDIMENTO_CARCACA_MAXIMO * 100, 0)}%).`
        );
        return;
      }
    }
    if (valorArroba !== null && !(valorArroba > 0)) {
      avisar("Atenção", "Valor da @ deve ser um número positivo.");
      return;
    }
    const dadosVenda: Pick<MovimentacaoDados, "pesoCarcaca" | "valorArroba"> = {};
    if (carcaca !== null || editando?.pesoCarcaca != null) dadosVenda.pesoCarcaca = carcaca;
    if (valorArroba !== null || editando?.valorArroba != null) dadosVenda.valorArroba = valorArroba;

    if (isTransferencia) {
      if (!destinoLoteId) {
        avisar("Atenção", "Selecione o lote de destino da transferência.");
        return;
      }
      if (qtd > qtdAtual) {
        avisar("Atenção", `Quantidade maior que o saldo do lote (${qtdAtual} animais).`);
        return;
      }
    }

    if (editando && editandoTransferencia) {
      // A quantidade transferida não pode passar do que o lote de origem tinha
      const loteOrigem =
        editando.evento === "Saida" ? lote : par ? lotes.find((l) => l.id === par.loteId) : undefined;
      if (loteOrigem) {
        const disponivel = calcularQuantidadeAtual(loteOrigem.movimentacoes) + editando.quantidade;
        if (qtd > disponivel) {
          avisar(
            "Atenção",
            `Quantidade maior que o saldo do Lote ${loteOrigem.numero} (${disponivel} animais).`
          );
          return;
        }
      }
    }

    setSalvando(true);
    try {
      let ok: void | boolean;
      if (editando && editandoTransferencia) {
        ok = await onUpdateMovimentacao(loteId, editando.id, {
          evento: editando.evento,
          movimentacao: editando.movimentacao,
          data,
          quantidade: qtd,
          pesoMedio: peso,
          observacao: editando.observacao,
        });
      } else if (editando) {
        ok = await onUpdateMovimentacao(loteId, editando.id, {
          evento: movForm.evento,
          movimentacao: movForm.movimentacao,
          data,
          quantidade: qtd,
          pesoMedio: peso,
          observacao: movForm.observacao,
          ...dadosVenda,
        });
      } else if (isTransferencia) {
        ok = await onTransferir(loteId, destinoLoteId, {
          data,
          quantidade: qtd,
          pesoMedio: peso,
          observacao: movForm.observacao,
        });
      } else {
        ok = await onAddMovimentacao(loteId, {
          evento: movForm.evento,
          movimentacao: movForm.movimentacao,
          data,
          quantidade: qtd,
          pesoMedio: peso,
          observacao: movForm.observacao,
          ...dadosVenda,
        });
      }
      if (ok !== false) voltarParaLista();
    } finally {
      setSalvando(false);
    }
  }

  function confirmarExclusao(m: Movimentacao) {
    const parDaExcluida = localizarParTransferencia(m, loteId, loteNumero, lotes);
    const descricao = `${m.evento === "Entrada" ? "entrada" : "saída"} de ${formatarData(m.data)} (${m.quantidade} cab.)`;
    confirmar(
      "Excluir movimentação",
      parDaExcluida
        ? `Excluir a ${descricao}? É uma transferência: a movimentação correspondente no Lote ${parDaExcluida.loteNumero} também será excluída.`
        : `Excluir a ${descricao}?`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir", style: "destructive", onPress: () => onDeleteMovimentacao(loteId, m.id) },
      ]
    );
  }

  // ---- Render ----

  function renderMovimentacao(m: MovimentacaoLoteExtrato) {
    const entrada = m.evento === "Entrada";
    const venda = ehVenda(m) ? descreverVenda(m) : "";
    return (
      <View key={m.id} style={styles.movItem}>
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
                {m.movimentacao || (entrada ? "Entrada" : "Saída")}
              </Text>
            </Text>
            <Text style={[styles.movQtd, entrada ? styles.movQtdEntrada : styles.movQtdSaida]}>
              {entrada ? "+" : "−"}
              {m.quantidade} cab.
            </Text>
          </View>
          <View style={styles.movLinha}>
            <Text style={styles.movDetalhe}>Peso médio {formatarPeso(m.pesoMedio)}</Text>
            <Text style={[styles.movDetalhe, m.saldo < 0 && styles.movSaldoNegativo]}>
              Saldo {m.saldo} cab.
            </Text>
          </View>
          {venda ? <Text style={styles.movDetalhe}>{venda}</Text> : null}
          {m.observacao ? <Text style={styles.movObs}>{m.observacao}</Text> : null}
        </View>

        <View style={styles.movAcoes}>
          <TouchableOpacity
            style={styles.movAcaoBtn}
            activeOpacity={0.7}
            accessibilityLabel="Editar movimentação"
            onPress={() => editarMovimentacao(m)}
          >
            <Feather name="edit-2" size={15} color="#2E7D32" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.movAcaoBtn}
            activeOpacity={0.7}
            accessibilityLabel="Excluir movimentação"
            onPress={() => confirmarExclusao(m)}
          >
            <Feather name="trash-2" size={15} color="#E53935" />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function renderLista() {
    const filtros: { valor: Filtro; rotulo: string }[] = [
      { valor: "todas", rotulo: `Todas (${extrato.length})` },
      { valor: "entradas", rotulo: `Entradas (${totalEntradas})` },
      { valor: "saidas", rotulo: `Saídas (${extrato.length - totalEntradas})` },
    ];

    return (
      <>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Qtd. Atual</Text>
            <Text style={styles.statValue}>{qtdAtual}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>KG Previsto Hoje</Text>
            <Text style={styles.statValue}>
              {pesoMedioAtual > 0 ? `${pesoMedioAtual.toFixed(1)} kg` : "-"}
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.addButton} activeOpacity={0.8} onPress={novaMovimentacao}>
          <Feather name="plus" size={18} color="#FFF" />
          <Text style={styles.addButtonLabel}>Nova Movimentação</Text>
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

        {visiveis.length === 0 ? (
          <Text style={styles.emptyText}>
            {filtro === "entradas"
              ? "Nenhuma entrada lançada."
              : filtro === "saidas"
                ? "Nenhuma saída lançada."
                : "Nenhuma movimentação lançada."}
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
        {editando && editandoTransferencia ? (
          <View style={styles.infoBox}>
            <Feather name="repeat" size={16} color="#1565C0" />
            <Text style={styles.infoText}>
              {editando.evento === "Saida"
                ? `Transferência para o Lote ${loteOutroNumero}.`
                : `Transferência recebida do Lote ${loteOutroNumero}.`}{" "}
              {par
                ? `A alteração de data, quantidade e peso também vale para a movimentação correspondente no Lote ${par.loteNumero}.`
                : `A movimentação correspondente no Lote ${loteOutroNumero} não foi encontrada: a alteração vale só para este lote.`}
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.label}>Evento</Text>
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[
                  styles.toggleButton,
                  movForm.evento === "Entrada" && { backgroundColor: primaryColor, borderColor: primaryColor },
                ]}
                activeOpacity={0.8}
                onPress={() => {
                  if (movForm.evento === "Entrada") return;
                  setMovForm((p) => ({ ...p, evento: "Entrada", movimentacao: "" }));
                  setDestinoLoteId("");
                }}
              >
                <Text style={[styles.toggleText, movForm.evento === "Entrada" && styles.toggleTextActive]}>
                  Entrada
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleButton, movForm.evento === "Saida" && styles.toggleSaida]}
                activeOpacity={0.8}
                onPress={() => {
                  if (movForm.evento === "Saida") return;
                  setMovForm((p) => ({ ...p, evento: "Saida", movimentacao: "" }));
                  setDestinoLoteId("");
                }}
              >
                <Text style={[styles.toggleText, movForm.evento === "Saida" && styles.toggleTextActive]}>
                  Saída
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Movimentação</Text>
            <Select
              placeholder="Selecione a movimentação"
              value={movForm.movimentacao}
              options={movimentacaoFilteredOptions}
              onSelect={(v) => {
                const transf = !editando && movForm.evento === "Saida" && ehTransferencia(v);
                setMovForm((p) => ({
                  ...p,
                  movimentacao: v,
                  // Transferencia: traz preenchido o peso previsto hoje
                  pesoMedio:
                    transf && pesoMedioAtual > 0 ? pesoMedioAtual.toFixed(1) : p.pesoMedio,
                }));
                if (!transf) setDestinoLoteId("");
              }}
            />

            {isTransferencia && (
              <>
                <Text style={styles.label}>Lote de Destino</Text>
                <Select
                  placeholder="Selecione o lote de destino"
                  value={destinoLoteId}
                  options={destinoOptions}
                  onSelect={setDestinoLoteId}
                />
              </>
            )}
          </>
        )}

        <Text style={styles.label}>Data</Text>
        <DatePickerInput
          value={movForm.data}
          onChange={(date) => setMovForm((p) => ({ ...p, data: date || new Date() }))}
        />

        <View style={styles.row}>
          <View style={styles.col}>
            <Text style={styles.label}>Quantidade de Animais</Text>
            <Input
              placeholder="Ex: 50"
              value={movForm.quantidade}
              onChangeText={(v) => setMovForm((p) => ({ ...p, quantidade: v }))}
              keyboardType="numeric"
            />
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Peso Médio (kg)</Text>
            <Input
              placeholder="Ex: 350"
              value={movForm.pesoMedio}
              onChangeText={(v) => setMovForm((p) => ({ ...p, pesoMedio: v }))}
              keyboardType="decimal-pad"
            />
          </View>
        </View>

        {vendaForm && (
          <>
            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>Peso de Carcaça (kg/cab)</Text>
                <Input
                  placeholder="Opcional"
                  value={movForm.pesoCarcaca}
                  onChangeText={(v) => setMovForm((p) => ({ ...p, pesoCarcaca: v }))}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.label}>Valor da @ (R$)</Text>
                <Input
                  placeholder="Opcional"
                  value={movForm.valorArroba}
                  onChangeText={(v) => setMovForm((p) => ({ ...p, valorArroba: v }))}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
            <Text style={styles.dicaVenda}>
              {rendimentoDigitado !== null
                ? `Rendimento de carcaça de ${formatarNumero(rendimentoDigitado * 100, 1)}% · ${formatarNumero(carcacaDigitada / KG_POR_ARROBA, 2)} @ por cabeça` +
                  (valorDigitado > 0
                    ? ` · R$ ${formatarNumero((carcacaDigitada / KG_POR_ARROBA) * valorDigitado, 2)} por cabeça`
                    : "")
                : "Sem o peso de carcaça ou o valor da @, o Resultado Lote estima a carcaça pelo rendimento e usa o preço informado na própria tela."}
            </Text>
          </>
        )}

        {!editandoTransferencia && (
          <>
            <Text style={styles.label}>Observação</Text>
            <Input
              placeholder="Observação (opcional)"
              value={movForm.observacao}
              onChangeText={(v) => setMovForm((p) => ({ ...p, observacao: v }))}
            />
          </>
        )}

        {zeraLote && (
          <View style={styles.warningBox}>
            <Feather name="alert-triangle" size={16} color="#E65100" />
            <Text style={styles.warningText}>
              {isTransferencia
                ? "Ao transferir todo o saldo, este lote será inativado e removido do roteiro."
                : "Com esta movimentação o saldo do lote chega a zero: ele será inativado e removido do roteiro."}
            </Text>
          </View>
        )}

        <View style={styles.buttonWrapper}>
          <TouchableOpacity
            style={[styles.addButton, salvando && styles.disabled]}
            activeOpacity={0.8}
            disabled={salvando}
            onPress={salvar}
          >
            <Feather name={editando ? "check" : "plus"} size={18} color="#FFF" />
            <Text style={styles.addButtonLabel}>
              {editando ? "Salvar Alterações" : "Adicionar Movimentação"}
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
      ? `Movimentações - Lote ${lote.numero}`
      : editando
        ? `Editar movimentação - Lote ${lote.numero}`
        : `Nova movimentação - Lote ${lote.numero}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
  dicaVenda: {
    fontSize: 12,
    color: "#888",
    marginTop: 4,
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
  toggleSaida: {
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
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#E3F2FD",
    borderRadius: 8,
    padding: 10,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: "#1565C0",
    fontWeight: "600",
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
