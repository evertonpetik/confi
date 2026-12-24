import { DatePickerInput } from "@/components/DatePickerInput";
import { DrawerSceneWrapper } from "@/components/drawe-scene-wrapper";
import { DrawerToggleButton } from "@/components/DrawerToggleButton";
import { Input } from "@/components/Input";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MultiSelect } from "@/components/MultiSelect";
import { Select } from "@/components/Select";
import { useTheme } from "@/contexts/ThemeContext";
import { useProgresso } from "@/hooks/useProgresso";
import { useResponsive } from "@/hooks/useResponsive";
import Aviso from "@/services/alerta";
import { salvarArquivo } from "@/services/downloadArquivo";
import {
  buscarDadosResultadoLotes,
  DadosResultadoLotes,
  gerarXlsxResultadoLotes,
  montarLinhasResultado,
  ResultadoLoteRow,
} from "@/services/resultadoLote";
import { getHojeStr } from "@/utils/loteCalcCore";
import {
  consolidarResultados,
  origemDoDado,
  RENDIMENTO_ENTRADA_PADRAO,
  RENDIMENTO_SAIDA_FEMEAS_PADRAO,
  RENDIMENTO_SAIDA_MACHOS_PADRAO,
} from "@/utils/resultadoLote";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type ColumnKey = keyof ResultadoLoteRow;

type Column = {
  key: ColumnKey;
  label: string;
  width: number;
  format: (row: ResultadoLoteRow) => string;
};

type Indicador = {
  rotulo: string;
  valor: string;
  cor?: string;
};

const COR_POSITIVO = "#2E7D32";
const COR_NEGATIVO = "#C62828";

function formatDataBr(data: string): string {
  const [y, m, d] = data.split("-");
  return y && m && d ? `${d}/${m}/${y}` : "-";
}

/** Número em pt-BR, com ponto de milhar; "-" para zero ou valor inválido. */
function num(value: number, casas: number): string {
  if (!Number.isFinite(value) || value === 0) return "-";
  const [inteiro, decimal] = Math.abs(value).toFixed(casas).split(".");
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${value < 0 ? "-" : ""}${comMilhar}${decimal ? `,${decimal}` : ""}`;
}

function moeda(value: number): string {
  const texto = num(value, 2);
  return texto === "-" ? texto : `R$ ${texto}`;
}

/** Fração (0,025) como percentual (2,50%). */
function pct(fracao: number, casas = 2): string {
  const texto = num(fracao * 100, casas);
  return texto === "-" ? texto : `${texto}%`;
}

function comSinal(value: number, casas: number): string {
  const texto = num(value, casas);
  return value > 0 ? `+${texto}` : texto;
}

function corDoSinal(value: number): string | undefined {
  return value > 0 ? COR_POSITIVO : value < 0 ? COR_NEGATIVO : undefined;
}

/** "54" ou "54,5" (%) como fração; `padrao` se vazio ou fora de 30–70 %. */
function lerRendimento(texto: string, padrao: number): number {
  const valor = parseFloat(texto.replace(",", "."));
  return valor >= 30 && valor <= 70 ? valor / 100 : padrao;
}

function lerPreco(texto: string): number {
  const valor = parseFloat(texto.replace(",", "."));
  return valor > 0 ? valor : 0;
}

/** De onde vem o peso de carcaça do lote: do embarque ou do rendimento dos parâmetros. */
const ORIGEM_CARCACA = {
  informado: { tabela: "Informada", grupo: "Carcaça (peso informado no embarque)", cartao: "carcaça informada" },
  estimado: { tabela: "Estimada", grupo: "Carcaça (estimada pelo rendimento)", cartao: "carcaça estimada" },
  parcial: { tabela: "Parte estimada", grupo: "Carcaça (parte informada, parte estimada)", cartao: "carcaça em parte estimada" },
};

const ORIGEM_PRECO = {
  informado: "informado no embarque",
  estimado: "dos parâmetros",
  parcial: "informado em parte dos embarques",
};

const COLUMNS: Column[] = [
  { key: "numero", label: "Lote", width: 70, format: (r) => `${r.numero}` },
  { key: "produtor", label: "Produtor", width: 150, format: (r) => r.produtor || "-" },
  { key: "categoria", label: "Categoria", width: 105, format: (r) => r.categoria || "-" },
  { key: "raca", label: "Raça", width: 90, format: (r) => r.raca || "-" },
  { key: "encerrado", label: "Situação", width: 85, format: (r) => (r.encerrado ? "Encerrado" : "Parcial") },
  { key: "dataInicial", label: "Data inicial", width: 85, format: (r) => formatDataBr(r.dataInicial) },
  { key: "dataFinal", label: "Data final", width: 85, format: (r) => formatDataBr(r.dataFinal) },
  { key: "diasCocho", label: "Dias de cocho", width: 70, format: (r) => num(r.diasCocho, 0) },
  { key: "qtdAbatida", label: "Abatidos", width: 75, format: (r) => `${r.qtdAbatida}` },
  { key: "mortalidade", label: "Mortalidade", width: 85, format: (r) => pct(r.mortalidade) },
  { key: "pesoEntrada", label: "Peso entrada", width: 75, format: (r) => num(r.pesoEntrada, 1) },
  { key: "pesoSaida", label: "Peso saída", width: 75, format: (r) => num(r.pesoSaida, 1) },
  { key: "gmd", label: "GMD real", width: 70, format: (r) => num(r.gmd, 3) },
  { key: "gmdConsumo", label: "GMD pelo consumo", width: 80, format: (r) => num(r.gmdConsumo, 3) },
  { key: "cmsKgCab", label: "CMS kg/cab/dia", width: 80, format: (r) => num(r.cmsKgCab, 2) },
  { key: "cmsPctPV", label: "CMS % PV", width: 70, format: (r) => pct(r.cmsPctPV) },
  { key: "conversaoAlimentar", label: "Conversão alimentar", width: 85, format: (r) => num(r.conversaoAlimentar, 2) },
  { key: "eficienciaAlimentar", label: "Eficiência alimentar", width: 85, format: (r) => pct(r.eficienciaAlimentar, 1) },
  { key: "custoDiaria", label: "Custo da diária", width: 85, format: (r) => moeda(r.custoDiaria) },
  { key: "custoCab", label: "Custo por cabeça", width: 100, format: (r) => moeda(r.custoCab) },
  { key: "custoKgGanho", label: "Custo por kg de ganho", width: 95, format: (r) => moeda(r.custoKgGanho) },
  { key: "arrobasProduzidas", label: "@ produzidas", width: 80, format: (r) => num(r.arrobasProduzidas, 2) },
  { key: "custoArrobaProduzida", label: "Custo da @ produzida", width: 95, format: (r) => moeda(r.custoArrobaProduzida) },
  { key: "fracaoCarcacaInformada", label: "Carcaça", width: 100, format: (r) => ORIGEM_CARCACA[origemDoDado(r.fracaoCarcacaInformada)].tabela },
];

const COLUNA_LUCRO: Column = {
  key: "lucroCab",
  label: "Lucro por cabeça",
  width: 100,
  format: (r) => moeda(r.lucroCab),
};

const SITUACAO_OPTIONS = [
  { label: "Todas as situações", value: "" },
  { label: "Encerrado", value: "encerrado" },
  { label: "Parcial (lote com saldo)", value: "parcial" },
];

function opcoesDe(valores: string[]): { label: string; value: string }[] {
  return Array.from(new Set(valores.filter(Boolean)))
    .sort((a, b) => a.localeCompare(b))
    .map((v) => ({ label: v, value: v }));
}

export default function ResultadoLote() {
  const { primaryColor } = useTheme();
  const { isDesktop, containerPadding, titleFontSize, headerPaddingTop, cardValueFontSize } = useResponsive();

  const [dados, setDados] = useState<DadosResultadoLotes | null>(null);
  const [loading, setLoading] = useState(true);
  const progresso = useProgresso();

  const [lotesFiltro, setLotesFiltro] = useState<string[]>([]);
  const [produtoresFiltro, setProdutoresFiltro] = useState<string[]>([]);
  const [categoriasFiltro, setCategoriasFiltro] = useState<string[]>([]);
  const [racasFiltro, setRacasFiltro] = useState<string[]>([]);
  const [situacaoFiltro, setSituacaoFiltro] = useState("");
  const [dataDe, setDataDe] = useState<Date | null>(null);
  const [dataAte, setDataAte] = useState<Date | null>(null);

  const [mostrarParametros, setMostrarParametros] = useState(false);
  const [rendEntrada, setRendEntrada] = useState(`${RENDIMENTO_ENTRADA_PADRAO * 100}`);
  const [rendMachos, setRendMachos] = useState(`${RENDIMENTO_SAIDA_MACHOS_PADRAO * 100}`);
  const [rendFemeas, setRendFemeas] = useState(`${RENDIMENTO_SAIDA_FEMEAS_PADRAO * 100}`);
  const [precoArroba, setPrecoArroba] = useState("");
  const preco = lerPreco(precoArroba);

  const [sortKey, setSortKey] = useState<ColumnKey>("dataFinal");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const progressoExportar = useProgresso();

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [])
  );

  async function fetchData() {
    try {
      setLoading(true);
      // etapas contadas dentro do serviço (lotes + historico + parametros + 1 por lote)
      setDados(await buscarDadosResultadoLotes(progresso));
    } catch (error) {
      console.error("Erro ao buscar resultado dos lotes:", error);
    } finally {
      progresso.concluir();
      setLoading(false);
    }
  }

  const rows = useMemo(() => {
    if (!dados) return [];
    return montarLinhasResultado(dados.lotes, {
      custoOperacional: dados.custoOperacional,
      perdasCocho: dados.perdasCocho,
      rendimentoEntrada: lerRendimento(rendEntrada, RENDIMENTO_ENTRADA_PADRAO),
      rendimentoSaidaMachos: lerRendimento(rendMachos, RENDIMENTO_SAIDA_MACHOS_PADRAO),
      rendimentoSaidaFemeas: lerRendimento(rendFemeas, RENDIMENTO_SAIDA_FEMEAS_PADRAO),
      precoArroba: preco,
      hoje: getHojeStr(),
    });
  }, [dados, rendEntrada, rendMachos, rendFemeas, preco]);

  const loteOptions = useMemo(
    () =>
      [...rows]
        .sort((a, b) => a.numero - b.numero)
        .map((r) => ({ label: `Lote ${r.numero}`, value: r.loteId })),
    [rows]
  );
  const produtorOptions = useMemo(() => opcoesDe(rows.map((r) => r.produtor)), [rows]);
  const categoriaOptions = useMemo(() => opcoesDe(rows.map((r) => r.categoria)), [rows]);
  const racaOptions = useMemo(() => opcoesDe(rows.map((r) => r.raca)), [rows]);

  const dataDeStr = dataDe ? getHojeStr(dataDe) : "";
  const dataAteStr = dataAte ? getHojeStr(dataAte) : "";
  const temFiltro =
    lotesFiltro.length > 0 ||
    produtoresFiltro.length > 0 ||
    categoriasFiltro.length > 0 ||
    racasFiltro.length > 0 ||
    !!situacaoFiltro ||
    !!dataDe ||
    !!dataAte;

  function limparFiltros() {
    setLotesFiltro([]);
    setProdutoresFiltro([]);
    setCategoriasFiltro([]);
    setRacasFiltro([]);
    setSituacaoFiltro("");
    setDataDe(null);
    setDataAte(null);
  }

  const visibleRows = useMemo(() => {
    const filtered = rows.filter(
      (r) =>
        (lotesFiltro.length === 0 || lotesFiltro.includes(r.loteId)) &&
        (produtoresFiltro.length === 0 || produtoresFiltro.includes(r.produtor)) &&
        (categoriasFiltro.length === 0 || categoriasFiltro.includes(r.categoria)) &&
        (racasFiltro.length === 0 || racasFiltro.includes(r.raca)) &&
        (!situacaoFiltro || (situacaoFiltro === "encerrado") === r.encerrado) &&
        (!dataDeStr || r.dataFinal >= dataDeStr) &&
        (!dataAteStr || r.dataFinal <= dataAteStr)
    );
    return filtered.sort((a, b) => {
      const valueA = a[sortKey];
      const valueB = b[sortKey];
      let comparison = 0;
      if (typeof valueA === "number" && typeof valueB === "number") {
        comparison = valueA - valueB;
      } else {
        comparison = String(valueA).localeCompare(String(valueB));
      }
      if (comparison === 0) comparison = a.numero - b.numero;
      return sortDir === "asc" ? comparison : -comparison;
    });
  }, [
    rows,
    lotesFiltro,
    produtoresFiltro,
    categoriasFiltro,
    racasFiltro,
    situacaoFiltro,
    dataDeStr,
    dataAteStr,
    sortKey,
    sortDir,
  ]);

  const resumo = useMemo(() => consolidarResultados(visibleRows), [visibleRows]);
  const selecionado = visibleRows.find((r) => r.loteId === selecionadoId) ?? null;

  // Financeiro aparece se algum lote tem valor da arroba: do embarque ou dos parâmetros
  const temFinanceiro = visibleRows.some((r) => r.precoArroba > 0);
  const columns = useMemo(() => (temFinanceiro ? [...COLUMNS, COLUNA_LUCRO] : COLUMNS), [temFinanceiro]);
  const tableWidth = columns.reduce((acc, c) => acc + c.width, 0);

  function handleSortPress(key: ColumnKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  async function exportarExcel() {
    if (visibleRows.length === 0) return;
    setExportando(true);
    progressoExportar.iniciar(1);
    try {
      const bytes = gerarXlsxResultadoLotes(visibleRows, temFinanceiro);
      await progressoExportar.rastrear(
        salvarArquivo(
          "resultado-lote.xlsx",
          bytes,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
      );
    } catch (e) {
      console.error(e);
      Aviso.alert("Erro", "Não foi possível gerar a planilha.");
    } finally {
      progressoExportar.concluir();
      setExportando(false);
    }
  }

  function renderFiltroData(rotulo: string, value: Date | null, onChange: (d: Date | null) => void) {
    return (
      <View>
        <Text style={styles.filtroLabel}>{rotulo}</Text>
        {value ? (
          <View style={styles.dataFiltroRow}>
            <View style={{ width: 140 }}>
              <DatePickerInput value={value} onChange={onChange} />
            </View>
            <TouchableOpacity
              style={styles.btnLimparData}
              onPress={() => onChange(null)}
              accessibilityLabel={`Limpar ${rotulo.toLowerCase()}`}
            >
              <Feather name="x" size={18} color="#666" />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.btnData} onPress={() => onChange(new Date())} disabled={loading}>
            <Feather name="calendar" size={16} color="#666" />
            <Text style={styles.btnDataTexto}>Selecionar data</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  function renderCartao(titulo: string, valor: string, unidade: string, detalhes: Indicador[]) {
    return (
      <View style={[styles.kpiCard, isDesktop ? { flex: 1, minWidth: 190 } : { width: "100%" }]}>
        <Text style={styles.kpiTitle}>{titulo}</Text>
        <Text
          style={[styles.kpiMainValue, { fontSize: cardValueFontSize }]}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {valor}
        </Text>
        <Text style={styles.kpiSubLabel}>{unidade}</Text>
        <View style={styles.kpiSubRow}>
          {detalhes.map((d) => (
            <View key={d.rotulo}>
              <Text style={[styles.kpiSubValue, d.cor ? { color: d.cor } : null]}>{d.valor}</Text>
              <Text style={styles.kpiSubLabel}>{d.rotulo}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  function renderGrupo(titulo: string, indicadores: Indicador[]) {
    return (
      <View style={[styles.grupo, isDesktop ? { flex: 1, minWidth: 280 } : { width: "100%" }]}>
        <Text style={[styles.grupoTitulo, { color: primaryColor }]}>{titulo}</Text>
        {indicadores.map((i) => (
          <View key={i.rotulo} style={styles.grupoLinha}>
            <Text style={styles.grupoRotulo}>{i.rotulo}</Text>
            <Text style={[styles.grupoValor, i.cor ? { color: i.cor } : null]}>{i.valor}</Text>
          </View>
        ))}
      </View>
    );
  }

  function renderDetalhe(r: ResultadoLoteRow) {
    return (
      <View style={styles.detalhe}>
        <View style={styles.detalheHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.detalheTitulo}>Lote {r.numero}</Text>
            <Text style={styles.detalheSubtitulo}>
              {[r.produtor, r.categoria, r.raca, r.encerrado ? "Encerrado" : "Parcial"].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setSelecionadoId(null)}
            accessibilityLabel="Fechar detalhe do lote"
            style={styles.btnFechar}
          >
            <Feather name="x" size={20} color="#666" />
          </TouchableOpacity>
        </View>

        <View style={styles.grupos}>
          {renderGrupo("Animais", [
            { rotulo: "Entrados", valor: `${r.qtdEntrada}` },
            { rotulo: "Abatidos (embarques)", valor: `${r.qtdAbatida}` },
            { rotulo: "Mortes", valor: r.qtdMortes > 0 ? `${r.qtdMortes} (${pct(r.mortalidade)})` : "0" },
            { rotulo: "Outras saídas", valor: `${r.qtdOutrasSaidas}` },
            { rotulo: "Saldo no lote", valor: `${r.saldo}` },
          ])}
          {renderGrupo("Período e peso", [
            { rotulo: "Data inicial (média das entradas)", valor: formatDataBr(r.dataInicial) },
            { rotulo: "Data final (média dos embarques)", valor: formatDataBr(r.dataFinal) },
            { rotulo: "Dias de cocho", valor: num(r.diasCocho, 1) },
            { rotulo: "Diárias (cabeças-dia)", valor: num(r.diarias, 0) },
            { rotulo: "Peso de entrada", valor: `${num(r.pesoEntrada, 1)} kg` },
            { rotulo: "Peso de saída", valor: `${num(r.pesoSaida, 1)} kg` },
            { rotulo: "Ganho de peso por cabeça", valor: `${num(r.ganhoPeso, 1)} kg` },
            { rotulo: "GMD real", valor: `${num(r.gmd, 3)} kg/dia` },
          ])}
          {renderGrupo("Consumo e eficiência", [
            { rotulo: "CMS médio", valor: `${num(r.cmsKgCab, 2)} kg MS/cab/dia` },
            { rotulo: "CMS % do peso vivo", valor: pct(r.cmsPctPV) },
            { rotulo: "Consumo de MO", valor: `${num(r.consumoMOKgCab, 2)} kg/cab/dia` },
            { rotulo: "Realizado ÷ previsto", valor: pct(r.realizadoPrevisto, 1) },
            { rotulo: "Perdas de cocho", valor: pct(r.perdas, 1) },
            { rotulo: "Conversão alimentar", valor: `${num(r.conversaoAlimentar, 2)} kg MS/kg` },
            { rotulo: "Eficiência alimentar", valor: pct(r.eficienciaAlimentar, 1) },
            { rotulo: "GMD pelo consumo", valor: `${num(r.gmdConsumo, 3)} kg/dia` },
            {
              rotulo: "Desvio (consumo − real)",
              valor: `${comSinal(r.desvioGmd, 3)} kg/dia`,
              cor: corDoSinal(-r.desvioGmd),
            },
            { rotulo: "Dias de trato considerados", valor: `${r.diasComConsumo}` },
          ])}
          {renderGrupo("Custos", [
            { rotulo: "Custo alimentar", valor: moeda(r.custoAlimentar) },
            { rotulo: "Custo operacional", valor: moeda(r.custoOperacional) },
            { rotulo: "Custo total do lote", valor: moeda(r.custoTotal) },
            { rotulo: "Custo da diária", valor: moeda(r.custoDiaria) },
            { rotulo: "Diária só de alimento", valor: moeda(r.custoDiariaAlimento) },
            { rotulo: "Custo por cabeça abatida", valor: moeda(r.custoCab) },
            { rotulo: "Custo por kg de ganho", valor: moeda(r.custoKgGanho) },
            { rotulo: "Custo do kg de MS", valor: moeda(r.custoKgMS) },
          ])}
          {renderGrupo(ORIGEM_CARCACA[origemDoDado(r.fracaoCarcacaInformada)].grupo, [
            { rotulo: "Rendimento na entrada (estimado)", valor: pct(r.rendimentoEntrada, 1) },
            { rotulo: "Rendimento no abate", valor: pct(r.rendimentoSaida, 1) },
            { rotulo: "Peso de carcaça", valor: `${num(r.pesoCarcaca, 1)} kg` },
            { rotulo: "Arrobas na entrada", valor: `${num(r.arrobasEntrada, 2)} @` },
            { rotulo: "Arrobas no abate", valor: `${num(r.arrobasSaida, 2)} @` },
            { rotulo: "Arrobas produzidas por cabeça", valor: `${num(r.arrobasProduzidas, 2)} @` },
            { rotulo: "Ganho de carcaça", valor: `${num(r.ganhoCarcacaDia, 3)} kg/dia` },
            { rotulo: "Rendimento do ganho", valor: pct(r.rendimentoGanho, 1) },
            { rotulo: "Conversão em carcaça", valor: `${num(r.conversaoMSArroba, 1)} kg MS/@` },
            { rotulo: "Custo da arroba produzida", valor: moeda(r.custoArrobaProduzida) },
          ])}
          {r.precoArroba > 0 &&
            renderGrupo(`Financeiro (valor da arroba ${ORIGEM_PRECO[origemDoDado(r.fracaoPrecoInformado)]})`, [
              { rotulo: "Valor da arroba", valor: moeda(r.precoArroba) },
              { rotulo: "Valor de venda por cabeça", valor: moeda(r.valorVendaCab) },
              { rotulo: "Receita do ganho por cabeça", valor: moeda(r.receitaCab) },
              { rotulo: "Lucro por cabeça", valor: moeda(r.lucroCab), cor: corDoSinal(r.lucroCab) },
              { rotulo: "Margem", valor: pct(r.margem, 1), cor: corDoSinal(r.margem) },
              { rotulo: "Margem ao mês", valor: pct(r.margemMes, 1), cor: corDoSinal(r.margemMes) },
            ])}
          {renderGrupo(
            "Embarques",
            r.embarques.flatMap((e, idx) => [
              {
                rotulo: `${idx + 1}. ${formatDataBr(e.data)}`,
                valor: `${e.quantidade} cab · ${num(e.pesoMedio, 1)} kg`,
              },
              {
                rotulo: `${idx + 1}. Carcaça${e.carcacaInformada ? "" : " (estimada)"}`,
                valor: `${num(e.pesoCarcaca, 1)} kg · ${pct(e.pesoCarcaca / e.pesoMedio, 1)}`,
              },
              ...(e.valorArroba > 0
                ? [
                    {
                      rotulo: `${idx + 1}. Valor da arroba${e.valorInformado ? "" : " (parâmetro)"}`,
                      valor: moeda(e.valorArroba),
                    },
                  ]
                : []),
            ])
          )}
        </View>
      </View>
    );
  }

  return (
    <DrawerSceneWrapper>
      <ScrollView
        style={{ flex: 1, backgroundColor: "#FDFDFD" }}
        contentContainerStyle={{ padding: containerPadding }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.header, { paddingTop: headerPaddingTop }]}>
          <Text style={[styles.title, { fontSize: titleFontSize, flex: 1 }]} numberOfLines={1}>
            Resultado Lote
          </Text>
          {!isDesktop && <DrawerToggleButton tintColor="#000000" />}
        </View>
        <Text style={styles.subtitle}>
          Fechamento dos lotes com embarque: ganho real, consumo, eficiência e custos.
        </Text>

        <View style={styles.toolbarRow}>
          <View style={styles.filtro}>
            <Text style={styles.filtroLabel}>Lote</Text>
            <MultiSelect
              placeholder="Todos os lotes"
              values={lotesFiltro}
              options={loteOptions}
              onSelect={setLotesFiltro}
            />
          </View>
          <View style={styles.filtro}>
            <Text style={styles.filtroLabel}>Produtor</Text>
            <MultiSelect
              placeholder="Todos os produtores"
              values={produtoresFiltro}
              options={produtorOptions}
              onSelect={setProdutoresFiltro}
            />
          </View>
          <View style={styles.filtro}>
            <Text style={styles.filtroLabel}>Categoria</Text>
            <MultiSelect
              placeholder="Todas as categorias"
              values={categoriasFiltro}
              options={categoriaOptions}
              onSelect={setCategoriasFiltro}
            />
          </View>
          <View style={styles.filtro}>
            <Text style={styles.filtroLabel}>Raça</Text>
            <MultiSelect
              placeholder="Todas as raças"
              values={racasFiltro}
              options={racaOptions}
              onSelect={setRacasFiltro}
            />
          </View>
          <View style={styles.filtro}>
            <Text style={styles.filtroLabel}>Situação</Text>
            <Select
              placeholder="Todas as situações"
              value={situacaoFiltro}
              options={SITUACAO_OPTIONS}
              onSelect={setSituacaoFiltro}
            />
          </View>
          {renderFiltroData("Embarque de", dataDe, setDataDe)}
          {renderFiltroData("Embarque até", dataAte, setDataAte)}
        </View>

        <View style={styles.toolbarRow}>
          <TouchableOpacity
            style={styles.btnSecundario}
            onPress={() => setMostrarParametros((prev) => !prev)}
          >
            <Feather name="sliders" size={16} color="#666" />
            <Text style={styles.btnSecundarioTexto}>Parâmetros</Text>
            <Feather name={mostrarParametros ? "chevron-up" : "chevron-down"} size={16} color="#666" />
          </TouchableOpacity>
          {temFiltro && (
            <TouchableOpacity style={styles.btnSecundario} onPress={limparFiltros}>
              <Feather name="x" size={16} color="#666" />
              <Text style={styles.btnSecundarioTexto}>Limpar filtros</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.btnExportar, { borderColor: primaryColor }]}
            onPress={exportarExcel}
            disabled={exportando || visibleRows.length === 0}
          >
            {exportando ? (
              <LoadingIndicator size="small" color={primaryColor} inline progresso={progressoExportar} />
            ) : (
              <Feather name="file-text" size={16} color={primaryColor} />
            )}
            <Text style={[styles.btnExportarTexto, { color: primaryColor }]}>Exportar Excel</Text>
          </TouchableOpacity>
        </View>

        {mostrarParametros && (
          <View style={styles.parametros}>
            <View style={styles.parametrosCampos}>
              <View style={styles.parametro}>
                <Text style={styles.filtroLabel}>Rendimento na entrada (%)</Text>
                <Input value={rendEntrada} onChangeText={setRendEntrada} keyboardType="decimal-pad" />
              </View>
              <View style={styles.parametro}>
                <Text style={styles.filtroLabel}>Rendimento no abate, machos (%)</Text>
                <Input value={rendMachos} onChangeText={setRendMachos} keyboardType="decimal-pad" />
              </View>
              <View style={styles.parametro}>
                <Text style={styles.filtroLabel}>Rendimento no abate, fêmeas (%)</Text>
                <Input value={rendFemeas} onChangeText={setRendFemeas} keyboardType="decimal-pad" />
              </View>
              <View style={styles.parametro}>
                <Text style={styles.filtroLabel}>Preço de venda da arroba (R$)</Text>
                <Input
                  value={precoArroba}
                  onChangeText={setPrecoArroba}
                  keyboardType="decimal-pad"
                  placeholder="Opcional"
                />
              </View>
            </View>
            <Text style={styles.parametrosNota}>
              Valem para o embarque lançado sem peso de carcaça ou sem valor da arroba: a carcaça é estimada
              por esses rendimentos, e o preço entra no cálculo de receita, lucro e margem. O embarque com
              esses dados informados na saída de Venda usa os valores reais.
            </Text>
            <Text style={styles.parametrosNota}>
              Do cadastro de parâmetros: custo operacional de {moeda(dados?.custoOperacional ?? 0)} por
              cabeça/dia e perdas de cocho de {pct(dados?.perdasCocho ?? 0, 1)}. O lote com custo
              operacional próprio no cadastro usa o dele.
            </Text>
          </View>
        )}

        {loading ? (
          <LoadingIndicator size="large" color={primaryColor} style={{ marginTop: 32 }} progresso={progresso} />
        ) : visibleRows.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="alert-circle" size={48} color="#DCDCDC" />
            <Text style={styles.emptyStateText}>
              {rows.length === 0 ? "Nenhum lote com embarque." : "Nenhum lote para o filtro selecionado."}
            </Text>
            {rows.length === 0 && (
              <Text style={styles.emptyStateSubtext}>
                O resultado aparece quando o lote tem uma saída do tipo Venda lançada nas movimentações.
              </Text>
            )}
          </View>
        ) : (
          <>
            <View style={[styles.kpiRow, isDesktop && styles.kpiRowDesktop]}>
              {renderCartao("Animais abatidos", num(resumo.qtdAbatida, 0), `em ${resumo.lotes} lote(s)`, [
                { rotulo: "Mortalidade", valor: pct(resumo.mortalidade) },
                { rotulo: "Dias de cocho", valor: num(resumo.diasCocho, 0) },
              ])}
              {renderCartao("GMD real", num(resumo.gmd, 3), "kg/cab/dia", [
                { rotulo: "Pelo consumo", valor: num(resumo.gmdConsumo, 3) },
                { rotulo: "Peso entrada", valor: num(resumo.pesoEntrada, 0) },
                { rotulo: "Peso saída", valor: num(resumo.pesoSaida, 0) },
              ])}
              {renderCartao("Consumo de MS", num(resumo.cmsKgCab, 2), "kg MS/cab/dia", [
                { rotulo: "% do peso vivo", valor: pct(resumo.cmsPctPV) },
              ])}
              {renderCartao("Conversão alimentar", num(resumo.conversaoAlimentar, 2), "kg MS/kg de ganho", [
                { rotulo: "Eficiência", valor: pct(resumo.eficienciaAlimentar, 1) },
              ])}
              {renderCartao("Custo da diária", moeda(resumo.custoDiaria), "por cabeça/dia", [
                { rotulo: "Por cabeça", valor: moeda(resumo.custoCab) },
                { rotulo: "Por kg de ganho", valor: moeda(resumo.custoKgGanho) },
              ])}
              {renderCartao(
                "Custo da @ produzida",
                moeda(resumo.custoArrobaProduzida),
                ORIGEM_CARCACA[origemDoDado(resumo.fracaoCarcacaInformada)].cartao,
                [
                  { rotulo: "@ por cabeça", valor: num(resumo.arrobasProduzidas, 2) },
                  ...(resumo.lotesComPreco > 0
                    ? [{ rotulo: "Lucro por cabeça", valor: moeda(resumo.lucroCab), cor: corDoSinal(resumo.lucroCab) }]
                    : [{ rotulo: "Carcaça kg/dia", valor: num(resumo.ganhoCarcacaDia, 3) }]),
                ]
              )}
            </View>

            <Text style={styles.dica}>Toque em um lote para ver todos os indicadores.</Text>
            <View style={styles.tableContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View>
                  <View style={[styles.tableHeaderRow, { backgroundColor: primaryColor, width: tableWidth }]}>
                    {columns.map((col) => (
                      <TouchableOpacity
                        key={col.key}
                        style={[styles.tableHeaderCell, { width: col.width }]}
                        onPress={() => handleSortPress(col.key)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.tableHeaderText} numberOfLines={2}>{col.label}</Text>
                        {sortKey === col.key && (
                          <Feather
                            name={sortDir === "asc" ? "chevron-up" : "chevron-down"}
                            size={12}
                            color="#FFF"
                          />
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                  <ScrollView style={{ maxHeight: 480 }} nestedScrollEnabled>
                    {visibleRows.map((item, index) => (
                      <TouchableOpacity
                        key={item.loteId}
                        activeOpacity={0.7}
                        onPress={() => setSelecionadoId(item.loteId === selecionadoId ? null : item.loteId)}
                        style={[
                          styles.tableDataRow,
                          { width: tableWidth },
                          index % 2 === 1 && styles.tableDataRowAlt,
                          item.loteId === selecionadoId && styles.tableDataRowSelecionada,
                        ]}
                      >
                        {columns.map((col) => (
                          <View key={col.key} style={[styles.tableDataCell, { width: col.width }]}>
                            <Text style={styles.tableDataText} numberOfLines={1}>
                              {col.format(item)}
                            </Text>
                          </View>
                        ))}
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              </ScrollView>
            </View>

            {selecionado && renderDetalhe(selecionado)}
          </>
        )}
      </ScrollView>
    </DrawerSceneWrapper>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 32,
    fontWeight: "900",
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
  },
  toolbarRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: 12,
    marginTop: 16,
  },
  filtro: {
    flex: 1,
    minWidth: 160,
    maxWidth: 260,
  },
  filtroLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
    marginBottom: 4,
  },
  dataFiltroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  btnLimparData: {
    height: 48,
    paddingHorizontal: 8,
    justifyContent: "center",
  },
  btnData: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 48,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    borderRadius: 8,
    paddingHorizontal: 12,
    backgroundColor: "#FFF",
  },
  btnDataTexto: {
    fontSize: 14,
    color: "#666",
  },
  btnSecundario: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: "#FFF",
  },
  btnSecundarioTexto: {
    fontSize: 13,
    fontWeight: "700",
    color: "#666",
  },
  btnExportar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  btnExportarTexto: {
    fontSize: 13,
    fontWeight: "700",
  },
  parametros: {
    marginTop: 12,
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  parametrosCampos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  parametro: {
    flex: 1,
    minWidth: 200,
    maxWidth: 260,
  },
  parametrosNota: {
    fontSize: 12,
    color: "#888",
  },
  kpiRow: {
    gap: 12,
    marginTop: 16,
  },
  kpiRowDesktop: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  kpiCard: {
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    padding: 16,
  },
  kpiTitle: {
    fontSize: 13,
    color: "#888",
    fontWeight: "600",
    marginBottom: 4,
  },
  kpiMainValue: {
    fontSize: 32,
    fontWeight: "900",
    color: "#1a1a1a",
  },
  kpiSubRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 8,
  },
  kpiSubValue: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  kpiSubLabel: {
    fontSize: 11,
    color: "#999",
  },
  dica: {
    fontSize: 12,
    color: "#999",
    marginTop: 16,
    marginBottom: 6,
  },
  tableContainer: {
    borderWidth: 1,
    borderColor: "#DCDCDC",
    borderRadius: 8,
    overflow: "hidden",
  },
  tableHeaderRow: {
    flexDirection: "row",
  },
  tableHeaderCell: {
    paddingHorizontal: 6,
    paddingVertical: 10,
    justifyContent: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  tableHeaderText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFF",
    flexShrink: 1,
  },
  tableDataRow: {
    flexDirection: "row",
    backgroundColor: "#FFF",
  },
  tableDataRowAlt: {
    backgroundColor: "#F5F7FA",
  },
  tableDataRowSelecionada: {
    backgroundColor: "#FFF3E0",
  },
  tableDataCell: {
    paddingHorizontal: 6,
    paddingVertical: 8,
    justifyContent: "center",
  },
  tableDataText: {
    fontSize: 11,
    color: "#1a1a1a",
  },
  detalhe: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    borderRadius: 12,
    padding: 16,
  },
  detalheHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  detalheTitulo: {
    fontSize: 20,
    fontWeight: "900",
    color: "#1a1a1a",
  },
  detalheSubtitulo: {
    fontSize: 13,
    color: "#666",
    marginTop: 2,
  },
  btnFechar: {
    padding: 4,
  },
  grupos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  grupo: {
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    padding: 14,
  },
  grupoTitulo: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  grupoLinha: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#DCDCDC",
  },
  grupoRotulo: {
    fontSize: 12,
    color: "#666",
    flexShrink: 1,
  },
  grupoValor: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1a1a1a",
    textAlign: "right",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 12,
  },
  emptyStateText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#888",
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: "#999",
    textAlign: "center",
  },
});
