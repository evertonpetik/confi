import { BoitelCustosModal } from "@/components/BoitelCustosModal";
import { CardIndicador, CardLista, CardSelo } from "@/components/CardLista";
import { DrawerSceneWrapper } from "@/components/drawe-scene-wrapper";
import { DrawerToggleButton } from "@/components/DrawerToggleButton";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { RecebimentosModal } from "@/components/RecebimentosModal";
import { podeAcessar } from "@/constants/telas";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useCardLargo } from "@/hooks/useCardLargo";
import { useProgresso } from "@/hooks/useProgresso";
import { useResponsive } from "@/hooks/useResponsive";
import { avisar } from "@/services/alerta";
import {
  buscarDadosBoitel,
  cobrancaDoLote,
  ConfigBoitel,
  LoteBoitel,
  RecebimentoBoitel,
  salvarConfigBoitel,
} from "@/services/boitel";
import { CobrancaBoitel, estaQuitado, formatarMoeda } from "@/utils/cobrancaBoitel";
import { getHojeStr } from "@/utils/loteCalcCore";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

type FiltroStatus = "ativos" | "inativos";

export default function Boitel() {
  const { primaryColor } = useTheme();
  const { userProfile } = useAuth();
  const { isTablet, isDesktop, maxWidthContent, containerPadding, titleFontSize, headerPaddingTop } = useResponsive();
  const cardLargo = useCardLargo(940);
  const progresso = useProgresso();

  const [lotes, setLotes] = useState<LoteBoitel[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [filtro, setFiltro] = useState<FiltroStatus>("ativos");
  const [custosLoteId, setCustosLoteId] = useState<string | null>(null);
  const [recebimentosLoteId, setRecebimentosLoteId] = useState<string | null>(null);

  // A guarda de rota do layout redireciona depois de a tela montar: sem acesso,
  // a tela nem busca os dados.
  const liberado = podeAcessar(userProfile, "boitel");

  useFocusEffect(
    useCallback(() => {
      if (liberado) carregar();
    }, [liberado])
  );

  async function carregar() {
    try {
      setLoading(true);
      setErro(false);
      const dados = await buscarDadosBoitel(progresso);
      setLotes(dados.lotes);
    } catch (error) {
      console.error("Erro ao buscar dados do boitel:", error);
      setErro(true);
    } finally {
      progresso.concluir();
      setLoading(false);
    }
  }

  const hoje = getHojeStr();
  const cobrancas = useMemo(() => {
    const mapa = new Map<string, CobrancaBoitel>();
    for (const lote of lotes) mapa.set(lote.loteId, cobrancaDoLote(lote, hoje));
    return mapa;
  }, [lotes, hoje]);

  const lotesFiltrados = lotes.filter((l) => (filtro === "ativos" ? l.ativo : !l.ativo));
  const resumo = lotesFiltrados.reduce(
    (acc, l) => {
      const c = cobrancas.get(l.loteId);
      if (!c) return acc;
      return { total: acc.total + c.total, recebido: acc.recebido + c.recebido, saldo: acc.saldo + c.saldo };
    },
    { total: 0, recebido: 0, saldo: 0 }
  );

  const custosLote = lotes.find((l) => l.loteId === custosLoteId) ?? null;
  const recebimentosLote = lotes.find((l) => l.loteId === recebimentosLoteId) ?? null;

  async function handleSalvarCustos(config: ConfigBoitel) {
    if (!custosLoteId) return;
    const loteId = custosLoteId;
    try {
      await salvarConfigBoitel(loteId, config);
      setLotes((prev) => prev.map((l) => (l.loteId === loteId ? { ...l, config } : l)));
      setCustosLoteId(null);
    } catch (error) {
      console.error("Erro ao salvar custos do boitel:", error);
      avisar("Erro", "Não foi possível salvar os custos do boitel.");
    }
  }

  function handleRecebimentosAlterados(loteId: string, recebimentos: RecebimentoBoitel[]) {
    setLotes((prev) => prev.map((l) => (l.loteId === loteId ? { ...l, recebimentos } : l)));
  }

  function renderLote(lote: LoteBoitel) {
    const c = cobrancas.get(lote.loteId);
    if (!c) return null;
    const quitado = estaQuitado(c);

    const selos: CardSelo[] = [
      lote.ativo
        ? { texto: "Ativo", cor: "#2E7D32", fundo: "#E8F5E9" }
        : { texto: "Inativo", cor: "#C62828", fundo: "#FFEBEE" },
    ];
    if (c.acordada) selos.push({ texto: "Diária acordada", cor: "#1565C0", fundo: "#E3F2FD" });
    if (quitado) selos.push({ texto: "Quitado", cor: "#2E7D32", fundo: "#E8F5E9", icone: "check" });

    const indicadores: CardIndicador[] = [
      { rotulo: "Animais", valor: String(c.animais), largura: 60 },
      { rotulo: "Diárias", valor: String(c.diarias), largura: 64 },
      { rotulo: "Diária", valor: c.diarias > 0 ? formatarMoeda(c.diariaCobrada) : "-", largura: 84 },
      { rotulo: "Total devido", valor: formatarMoeda(c.total), largura: 112 },
      { rotulo: "Recebido", valor: formatarMoeda(c.recebido), largura: 112 },
      {
        rotulo: "Saldo",
        valor: formatarMoeda(c.saldo),
        largura: 112,
        cor: quitado ? "#2E7D32" : c.saldo >= 0.005 ? "#E65100" : undefined,
      },
    ];

    return (
      <CardLista
        key={lote.loteId}
        titulo={`Lote ${lote.numero}`}
        selos={selos}
        detalhes={[
          lote.produtor,
          !!lote.raca && `${lote.raca} - ${lote.categoria}`,
          !!lote.piqueteNome && `Piquete: ${lote.piqueteNome}`,
        ]}
        indicadores={indicadores}
        largo={cardLargo.largo}
        acoes={[
          {
            icone: "sliders",
            cor: primaryColor,
            rotulo: "Custos do boitel",
            onPress: () => setCustosLoteId(lote.loteId),
          },
          {
            icone: "dollar-sign",
            cor: "#2E7D32",
            rotulo: "Recebimentos",
            onPress: () => setRecebimentosLoteId(lote.loteId),
          },
        ]}
      />
    );
  }

  if (!liberado) return null;

  return (
    <DrawerSceneWrapper>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.container, { padding: containerPadding }, isTablet && !isDesktop && { maxWidth: maxWidthContent, alignSelf: "center" as const, width: "100%" }]}>
          <View style={[styles.header, { paddingTop: headerPaddingTop }]} onLayout={cardLargo.onLayout}>
            <Text style={[styles.title, { fontSize: titleFontSize, flex: 1 }]} numberOfLines={1}>Boitel</Text>
            {!isDesktop && <DrawerToggleButton tintColor="#000000" />}
          </View>

          <Text style={styles.subtitle}>
            Cobrança e recebimentos dos lotes de boitel.
          </Text>

          {/* Filtro Ativos / Inativos */}
          <View style={styles.filterRow}>
            {(["ativos", "inativos"] as FiltroStatus[]).map((opcao) => {
              const ativo = filtro === opcao;
              return (
                <TouchableOpacity
                  key={opcao}
                  style={[
                    styles.filterButton,
                    ativo && { backgroundColor: primaryColor, borderColor: primaryColor },
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setFiltro(opcao)}
                >
                  <Text style={[styles.filterText, ativo && styles.filterTextActive]}>
                    {opcao === "ativos" ? "Ativos" : "Inativos"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {loading ? (
            <LoadingIndicator
              size="large"
              color={primaryColor}
              style={{ marginTop: 32 }}
              progresso={progresso}
            />
          ) : erro ? (
            <Text style={styles.emptyText}>
              Não foi possível carregar os dados do boitel.
            </Text>
          ) : lotesFiltrados.length === 0 ? (
            <Text style={styles.emptyText}>
              Nenhum lote de boitel {filtro === "ativos" ? "ativo" : "inativo"}. A modalidade Boitel é
              marcada no cadastro do lote, na tela Lotes.
            </Text>
          ) : (
            <>
              <View style={styles.resumo}>
                <View style={styles.resumoItem}>
                  <Text style={styles.resumoRotulo}>Total devido</Text>
                  <Text style={styles.resumoValor}>{formatarMoeda(resumo.total)}</Text>
                </View>
                <View style={styles.resumoItem}>
                  <Text style={styles.resumoRotulo}>Recebido</Text>
                  <Text style={[styles.resumoValor, { color: "#2E7D32" }]}>{formatarMoeda(resumo.recebido)}</Text>
                </View>
                <View style={styles.resumoItem}>
                  <Text style={styles.resumoRotulo}>Saldo a receber</Text>
                  <Text style={[styles.resumoValor, resumo.saldo >= 0.005 && { color: "#E65100" }]}>
                    {formatarMoeda(resumo.saldo)}
                  </Text>
                </View>
              </View>
              <Text style={styles.nota}>
                Valores até ontem: cada animal conta do dia em que entra até a véspera do dia em que sai.
              </Text>

              <View style={styles.list}>{lotesFiltrados.map(renderLote)}</View>
            </>
          )}
        </View>
      </ScrollView>

      <BoitelCustosModal
        visible={!!custosLote}
        lote={custosLote}
        onSave={handleSalvarCustos}
        onClose={() => setCustosLoteId(null)}
      />

      <RecebimentosModal
        visible={!!recebimentosLote}
        lote={recebimentosLote}
        cobranca={recebimentosLote ? cobrancas.get(recebimentosLote.loteId) ?? null : null}
        onAlterado={handleRecebimentosAlterados}
        onClose={() => setRecebimentosLoteId(null)}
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
  filterRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 20,
  },
  filterButton: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DCDCDC",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF",
  },
  filterText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#666",
  },
  filterTextActive: {
    color: "#FFF",
  },
  resumo: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    backgroundColor: "#F5F5F5",
    borderRadius: 10,
    padding: 12,
  },
  resumoItem: {
    flex: 1,
    alignItems: "center",
  },
  resumoRotulo: {
    fontSize: 12,
    color: "#999",
  },
  resumoValor: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  nota: {
    fontSize: 12,
    color: "#888",
    marginTop: 8,
  },
  emptyText: {
    textAlign: "center",
    marginTop: 32,
    fontSize: 16,
    color: "#999",
  },
  list: {
    marginTop: 16,
    gap: 8,
  },
});
