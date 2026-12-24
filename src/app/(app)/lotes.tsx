import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DrawerSceneWrapper } from "@/components/drawe-scene-wrapper";
import { DrawerToggleButton } from "@/components/DrawerToggleButton";
import { FaturamentoModal, LancamentoFinanceiro } from "@/components/FaturamentoModal";
import { AgendarEmbarqueModal } from "@/components/AgendarEmbarqueModal";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { calcularQuantidadeAtual, Lote, LoteCard, Movimentacao } from "@/components/LoteCard";
import { LoteFormModal } from "@/components/LoteFormModal";
import { MovimentacaoFormModal } from "@/components/MovimentacaoFormModal";
import { Produtor } from "@/components/ProdutorCard";
import { ProdutorFormModal } from "@/components/ProdutorFormModal";
import { SelectOption } from "@/components/Select";
import { useTheme } from "@/contexts/ThemeContext";
import { useProgresso } from "@/hooks/useProgresso";
import { useCardLargo } from "@/hooks/useCardLargo";
import { useResponsive } from "@/hooks/useResponsive";
import { avisar } from "@/services/alerta";
import { excluirDadosBoitel } from "@/services/boitel";
import { proximoEmbarqueAgendado } from "@/services/embarqueAgendado";
import {
  addDocument,
  deleteDocument,
  getCollection,
  updateDocument,
} from "@/services/firestoreService";
import { transferirEntreLotes } from "@/services/transferenciaLote";
import { localizarParTransferencia } from "@/utils/loteMovimentacoes";
import { modalidadeDoLote } from "@/utils/cobrancaBoitel";
import { getHojeStr } from "@/utils/mapaTratoCalc";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type FiltroStatus = "ativos" | "inativos";

export default function Lotes() {
  const { primaryColor } = useTheme();
  const { isTablet, isDesktop, maxWidthContent, containerPadding, titleFontSize, headerPaddingTop } = useResponsive();
  const cardLargo = useCardLargo(1080);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [loading, setLoading] = useState(true);
  const progresso = useProgresso();
  const [filtro, setFiltro] = useState<FiltroStatus>("ativos");

  const [modalVisible, setModalVisible] = useState(false);
  const [editingLote, setEditingLote] = useState<Lote | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lote | null>(null);

  const [movVisible, setMovVisible] = useState(false);
  const [movLote, setMovLote] = useState<Lote | null>(null);

  const [fatVisible, setFatVisible] = useState(false);
  const [fatLote, setFatLote] = useState<Lote | null>(null);
  const [embarqueLote, setEmbarqueLote] = useState<Lote | null>(null);
  const [embarquesAgendadosMap, setEmbarquesAgendadosMap] = useState<
    Map<string, { data: string; quantidade: number }>
  >(new Map());
  const [lancamentosMap, setLancamentosMap] = useState<Map<string, LancamentoFinanceiro[]>>(new Map());
  const [gmdRealMap, setGmdRealMap] = useState<Map<string, { data: string; gmdReal: number }[]>>(new Map());

  // Opcoes dos selects
  const [racaOptions, setRacaOptions] = useState<SelectOption[]>([]);
  const [categoriaOptions, setCategoriaOptions] = useState<SelectOption[]>([]);
  const [compensatorioOptions, setCompensatorioOptions] = useState<SelectOption[]>([]);
  const [implanteOptions, setImplanteOptions] = useState<SelectOption[]>([]);
  const [tamanhoCorporalOptions, setTamanhoCorporalOptions] = useState<SelectOption[]>([]);
  const [produtorOptions, setProdutorOptions] = useState<SelectOption[]>([]);
  const [movimentacaoOptions, setMovimentacaoOptions] = useState<{ descricao: string; tipo: string }[]>([]);
  const [allPiqueteOptions, setAllPiqueteOptions] = useState<SelectOption[]>([]);
  // Parâmetro custo_operacional da fazenda: padrão do campo no cadastro do lote
  const [custoOperacionalPadrao, setCustoOperacionalPadrao] = useState(0);

  // Modais inline para cadastro rápido
  const [inlineProdutorVisible, setInlineProdutorVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      fetchLotes();
      fetchOptions();
      fetchFinanceiro();
    }, [])
  );

  async function fetchOptions() {
    try {
      const [racaSnap, catSnap, compSnap, impSnap, tamSnap, prodSnap, movSnap, piqueteSnap, parametrosSnap] =
        await Promise.all([
          getCollection("raca"),
          getCollection("categoria"),
          getCollection("compensatorio"),
          getCollection("implante"),
          getCollection("tamanhoCorporal"),
          getCollection("produtores"),
          getCollection("movimentacao"),
          getCollection("piquetes"),
          getCollection("parametros"),
        ]);

      const custoOpDoc = parametrosSnap.docs.find((d) => d.data().descricao === "custo_operacional");
      const custoOp = custoOpDoc ? Number(custoOpDoc.data().valor) : 0;
      setCustoOperacionalPadrao(custoOp > 0 ? custoOp : 0);

      setRacaOptions(
        racaSnap.docs.map((d) => ({
          label: d.data().descricao,
          value: d.data().descricao,
        })).sort((a, b) => a.label.localeCompare(b.label))
      );
      setCategoriaOptions(
        catSnap.docs.map((d) => ({
          label: d.data().descricao,
          value: d.data().descricao,
        })).sort((a, b) => a.label.localeCompare(b.label))
      );
      setCompensatorioOptions(
        compSnap.docs.map((d) => ({
          label: d.data().descricao,
          value: d.data().descricao,
        })).sort((a, b) => a.label.localeCompare(b.label))
      );
      setImplanteOptions(
        impSnap.docs.map((d) => ({
          label: d.data().descricao,
          value: d.data().descricao,
        })).sort((a, b) => a.label.localeCompare(b.label))
      );
      setTamanhoCorporalOptions(
        tamSnap.docs.map((d) => ({
          label: d.data().descricao,
          value: d.data().descricao,
        })).sort((a, b) => a.label.localeCompare(b.label))
      );
      setProdutorOptions(
        prodSnap.docs.map((d) => ({
          label: d.data().nome,
          value: d.id,
        })).sort((a, b) => a.label.localeCompare(b.label))
      );
      setMovimentacaoOptions(
        movSnap.docs.map((d) => ({
          descricao: d.data().descricao as string,
          tipo: d.data().tipo as string,
        })).sort((a, b) => a.descricao.localeCompare(b.descricao))
      );
      setAllPiqueteOptions(
        piqueteSnap.docs
          .map((d) => ({
            label: d.data().descricao as string,
            value: d.id,
          }))
          .sort((a, b) => {
            const numA = parseInt(a.label.replace(/\D/g, "")) || 0;
            const numB = parseInt(b.label.replace(/\D/g, "")) || 0;
            return numA - numB;
          })
      );
    } catch (error) {
      console.error("Erro ao buscar opções:", error);
    }
  }

  async function fetchLotes() {
    try {
      setLoading(true);
      progresso.iniciar(1);
      const lotesSnap = await progresso.rastrear(getCollection("lotes"));

      // 2 sub-consultas por lote (movimentacoes, embarquesAgendados)
      progresso.adicionarEtapas(lotesSnap.docs.length * 2);
      const [movSnaps, embarqueSnaps] = await Promise.all([
        Promise.all(
          lotesSnap.docs.map((loteDoc) =>
            progresso.rastrear(getCollection("lotes", loteDoc.id, "movimentacoes"))
          )
        ),
        Promise.all(
          lotesSnap.docs.map((loteDoc) =>
            progresso.rastrear(getCollection("lotes", loteDoc.id, "embarquesAgendados"))
          )
        ),
      ]);

      const hojeStr = getHojeStr();
      const embarqueMap = new Map<string, { data: string; quantidade: number }>();
      lotesSnap.docs.forEach((loteDoc, idx) => {
        const docs = embarqueSnaps[idx].docs.map((e) => ({
          data: e.data().data as string,
          quantidade: e.data().quantidade as number,
          status: e.data().status as "agendado" | "cancelado",
        }));
        const proximo = proximoEmbarqueAgendado(docs, hojeStr);
        if (proximo) embarqueMap.set(loteDoc.id, proximo);
      });
      setEmbarquesAgendadosMap(embarqueMap);

      const data: Lote[] = lotesSnap.docs.map((loteDoc, idx) => {
        const loteData = loteDoc.data();
        const movSnap = movSnaps[idx];
        const movimentacoes: Movimentacao[] = movSnap.docs.map((mDoc) => ({
          id: mDoc.id,
          ...mDoc.data(),
        })) as Movimentacao[];

        return {
          id: loteDoc.id,
          numero: loteData.numero ?? 0,
          raca: loteData.raca ?? "",
          categoria: loteData.categoria ?? "",
          compensatorio: loteData.compensatorio ?? "",
          implante: loteData.implante ?? "",
          tamanhoCorporal: loteData.tamanhoCorporal ?? "",
          produtor: loteData.produtor ?? "",
          produtorId: loteData.produtorId ?? "",
          gmdEstimado: loteData.gmdEstimado ?? 0,
          ativo: loteData.ativo ?? true,
          piqueteId: loteData.piqueteId ?? "",
          piqueteNome: loteData.piqueteNome ?? "",
          pesoAbate: typeof loteData.pesoAbate === "number" ? loteData.pesoAbate : undefined,
          modalidade: modalidadeDoLote(loteData.modalidade),
          custoOperacional: typeof loteData.custoOperacional === "number" ? loteData.custoOperacional : null,
          movimentacoes,
        };
      });

      data.sort((a, b) => a.numero - b.numero);
      setLotes(data);
    } catch (error) {
      console.error("Erro ao buscar lotes:", error);
    } finally {
      progresso.concluir();
      setLoading(false);
    }
  }

  async function fetchFinanceiro() {
    try {
      const histSnap = await getCollection("historicoMapaTrato");
      const map = new Map<string, LancamentoFinanceiro[]>();
      const gmdMap = new Map<string, { data: string; gmdReal: number }[]>();
      for (const hDoc of histSnap.docs) {
        const h = hDoc.data();
        const custoPorLote = h.custoPorLote as { loteId: string; custo: number }[] | undefined;
        if (!custoPorLote || !h.data) continue;

        // Build msPorLote lookup if available (real MS from descarga + percentualMSFinal)
        const msPorLoteData = h.msPorLote as { loteId: string; totalMS: number; gmdReal?: number }[] | undefined;
        const msLookup = new Map<string, number>();
        if (msPorLoteData) {
          for (const ml of msPorLoteData) {
            msLookup.set(ml.loteId, ml.totalMS);
            // Extract gmdReal per lote per day
            if (ml.gmdReal != null && ml.gmdReal > 0) {
              const prev = gmdMap.get(ml.loteId) ?? [];
              prev.push({ data: h.data as string, gmdReal: ml.gmdReal });
              gmdMap.set(ml.loteId, prev);
            }
          }
        }

        for (const cl of custoPorLote) {
          if (!cl.loteId || cl.custo <= 0) continue;
          const prev = map.get(cl.loteId) ?? [];

          // Use real MS per lot if available, otherwise fallback to proportional estimate
          let kgMS: number;
          if (msLookup.has(cl.loteId)) {
            kgMS = msLookup.get(cl.loteId)!;
          } else {
            const totalMS = (h.totalMS as number) ?? 0;
            const custoTotal = (h.custoTotal as number) ?? 0;
            const numLotes = custoPorLote.length;
            const proporcao = custoTotal > 0 ? cl.custo / custoTotal : (numLotes > 0 ? 1 / numLotes : 0);
            kgMS = totalMS * proporcao;
          }

          prev.push({
            data: h.data as string,
            kgMS,
            custoTotal: cl.custo,
          });
          map.set(cl.loteId, prev);
        }
      }
      setLancamentosMap(map);
      setGmdRealMap(gmdMap);
    } catch (error) {
      console.error("Erro ao buscar financeiro:", error);
    }
  }

  function getNextNumero(): number {
    // Menor número livre (preenche lacunas na numeração)
    const usados = new Set(lotes.map((l) => l.numero));
    let numero = 1;
    while (usados.has(numero)) numero++;
    return numero;
  }

  function handleNew() {
    setEditingLote(null);
    setModalVisible(true);
  }

  function handleEdit(lote: Lote) {
    setEditingLote(lote);
    setModalVisible(true);
  }

  function handleDeleteRequest(lote: Lote) {
    setDeleteTarget(lote);
  }

  function handleMovimentacoes(lote: Lote) {
    setMovLote(lote);
    setMovVisible(true);
  }

  function handleFaturamento(lote: Lote) {
    setFatLote(lote);
    setFatVisible(true);
  }

  function handleAgendarEmbarque(lote: Lote) {
    setEmbarqueLote(lote);
  }

  async function handleInlineProdutorSave(data: Omit<Produtor, "id">) {
    try {
      const docRef = await addDocument(["produtores"], data);
      setProdutorOptions((prev) =>
        [...prev, { label: data.nome, value: docRef.id }].sort((a, b) =>
          a.label.localeCompare(b.label)
        )
      );
      setInlineProdutorVisible(false);
    } catch (error) {
      console.error("Erro ao salvar produtor:", error);
      avisar("Erro", "Não foi possível salvar o produtor.");
    }
  }

  async function handleSave(data: Omit<Lote, "id" | "movimentacoes">) {
    try {
      const isInativando =
        editingLote && editingLote.ativo && !data.ativo;

      const saveData = isInativando
        ? { ...data, piqueteId: "", piqueteNome: "" }
        : data;

      if (editingLote) {
        await updateDocument(["lotes"], editingLote.id, { ...saveData });

        // Se inativou, remover piquete dos roteiros que o contenham
        if (isInativando && editingLote.piqueteId) {
          const piqIdToRemove = editingLote.piqueteId;
          const rotSnap = await getCollection("roteiros");
          for (const rDoc of rotSnap.docs) {
            const piquetes = (rDoc.data().piquetes ?? []) as {
              piqueteId: string;
              piqueteNome: string;
            }[];
            const filtered = piquetes.filter(
              (p) => p.piqueteId !== piqIdToRemove
            );
            if (filtered.length !== piquetes.length) {
              await updateDocument(["roteiros"], rDoc.id, {
                piquetes: filtered,
              });
            }
          }
        }

        // Se piquete mudou em lote ativo, atualizar roteiros
        const piqueteMudou = !isInativando
          && editingLote.piqueteId
          && editingLote.piqueteId !== data.piqueteId;

        if (piqueteMudou) {
          const rotSnap = await getCollection("roteiros");
          for (const rDoc of rotSnap.docs) {
            const piquetes = (rDoc.data().piquetes ?? []) as {
              piqueteId: string;
              piqueteNome: string;
            }[];
            const changed = piquetes.some(
              (p) => p.piqueteId === editingLote.piqueteId
            );
            if (changed) {
              const updated = piquetes.map((p) =>
                p.piqueteId === editingLote.piqueteId
                  ? { piqueteId: data.piqueteId, piqueteNome: data.piqueteNome }
                  : p
              );
              await updateDocument(["roteiros"], rDoc.id, { piquetes: updated });
            }
          }
        }

        setLotes((prev) =>
          prev.map((l) =>
            l.id === editingLote.id
              ? { ...l, ...saveData }
              : l
          )
        );
      } else {
        const docRef = await addDocument(["lotes"], saveData);
        setLotes((prev) =>
          [...prev, { id: docRef.id, ...saveData, movimentacoes: [] }].sort(
            (a, b) => a.numero - b.numero
          )
        );
      }
      setModalVisible(false);
      setEditingLote(null);
    } catch (error) {
      console.error("Erro ao salvar lote:", error);
      avisar("Erro", "Não foi possível salvar o lote.");
    }
  }

  /** Tira o piquete de todos os roteiros que o contenham. */
  async function removerPiqueteDosRoteiros(piqueteId: string) {
    const rotSnap = await getCollection("roteiros");
    for (const rDoc of rotSnap.docs) {
      const piquetes = (rDoc.data().piquetes ?? []) as {
        piqueteId: string;
        piqueteNome: string;
      }[];
      const filtered = piquetes.filter((p) => p.piqueteId !== piqueteId);
      if (filtered.length !== piquetes.length) {
        await updateDocument(["roteiros"], rDoc.id, { piquetes: filtered });
      }
    }
  }

  /**
   * Leva para a tela as movimentações alteradas (loteId → lista nova). Com
   * `inativarZerados`, o lote ativo cujo saldo chegou a zero é inativado e sai
   * do roteiro. Devolve os lotes inativados.
   */
  async function aplicarMovimentacoes(
    alteradas: Map<string, Movimentacao[]>,
    inativarZerados: boolean
  ): Promise<Lote[]> {
    const comMovimentacoes = (l: Lote): Lote => {
      const movs = alteradas.get(l.id);
      return movs ? { ...l, movimentacoes: movs } : l;
    };
    setLotes((prev) => prev.map(comMovimentacoes));
    setMovLote((prev) => (prev ? comMovimentacoes(prev) : prev));

    const inativados: Lote[] = [];
    if (!inativarZerados) return inativados;

    for (const [loteId, movs] of Array.from(alteradas)) {
      const lote = lotes.find((l) => l.id === loteId);
      if (!lote || !lote.ativo || calcularQuantidadeAtual(movs) > 0) continue;

      await updateDocument(["lotes"], loteId, { ativo: false, piqueteId: "", piqueteNome: "" });
      if (lote.piqueteId) await removerPiqueteDosRoteiros(lote.piqueteId);

      const inativar = (l: Lote): Lote =>
        l.id === loteId ? { ...l, ativo: false, piqueteId: "", piqueteNome: "" } : l;
      setLotes((prev) => prev.map(inativar));
      setMovLote((prev) => (prev ? inativar(prev) : prev));
      inativados.push(lote);
    }
    return inativados;
  }

  function avisarInativados(inativados: Lote[]) {
    if (inativados.length === 0) return;
    avisar(
      "Lote Inativado",
      inativados.length === 1
        ? `O Lote ${inativados[0].numero} foi inativado automaticamente pois a quantidade de animais chegou a zero.`
        : `Os lotes ${inativados.map((l) => l.numero).join(" e ")} foram inativados automaticamente pois a quantidade de animais chegou a zero.`
    );
  }

  async function handleAddMovimentacao(
    loteId: string,
    movData: Omit<Movimentacao, "id">
  ): Promise<boolean> {
    try {
      const docRef = await addDocument(
        ["lotes", loteId, "movimentacoes"],
        movData
      );
      const newMov: Movimentacao = { id: docRef.id, ...movData };

      const lote = lotes.find((l) => l.id === loteId);
      const allMovs = lote ? [...lote.movimentacoes, newMov] : [newMov];

      // Se quantidade chegou a zero ou menos, inativar lote automaticamente
      avisarInativados(await aplicarMovimentacoes(new Map([[loteId, allMovs]]), true));
      return true;
    } catch (error) {
      console.error("Erro ao adicionar movimentação:", error);
      avisar("Erro", "Não foi possível adicionar a movimentação.");
      return false;
    }
  }

  async function handleUpdateMovimentacao(
    loteId: string,
    movId: string,
    movData: Omit<Movimentacao, "id">
  ): Promise<boolean> {
    const lote = lotes.find((l) => l.id === loteId);
    const antiga = lote?.movimentacoes.find((m) => m.id === movId);
    if (!lote || !antiga) return false;

    // Transferência entre lotes: a outra ponta acompanha data, quantidade e peso
    const par = localizarParTransferencia(antiga, lote.id, lote.numero, lotes);
    const lotePar = par ? lotes.find((l) => l.id === par.loteId) : undefined;
    const espelho = {
      data: movData.data,
      quantidade: movData.quantidade,
      pesoMedio: movData.pesoMedio,
    };

    try {
      await Promise.all([
        updateDocument(["lotes", loteId, "movimentacoes"], movId, { ...movData }),
        par
          ? updateDocument(["lotes", par.loteId, "movimentacoes"], par.mov.id, espelho)
          : Promise.resolve(),
      ]);

      const alteradas = new Map<string, Movimentacao[]>();
      alteradas.set(
        loteId,
        lote.movimentacoes.map((m) => (m.id === movId ? { ...m, ...movData } : m))
      );
      if (par && lotePar) {
        alteradas.set(
          par.loteId,
          lotePar.movimentacoes.map((m) => (m.id === par.mov.id ? { ...m, ...espelho } : m))
        );
      }

      avisarInativados(await aplicarMovimentacoes(alteradas, true));
      return true;
    } catch (error) {
      console.error("Erro ao alterar movimentação:", error);
      avisar("Erro", "Não foi possível alterar a movimentação.");
      return false;
    }
  }

  async function handleTransferir(
    origemId: string,
    destinoId: string,
    mov: { data: string; quantidade: number; pesoMedio: number; observacao: string }
  ): Promise<boolean> {
    const origem = lotes.find((l) => l.id === origemId);
    const destino = lotes.find((l) => l.id === destinoId);
    if (!origem || !destino) return false;
    try {
      const qtdAtualOrigem = calcularQuantidadeAtual(origem.movimentacoes);
      const { origemInativado } = await transferirEntreLotes({
        origemId,
        origemNumero: origem.numero,
        origemPiqueteId: origem.piqueteId,
        destinoId,
        destinoNumero: destino.numero,
        quantidade: mov.quantidade,
        pesoMedio: mov.pesoMedio,
        data: mov.data,
        observacao: mov.observacao,
        qtdAtualOrigem,
      });
      setMovVisible(false);
      setMovLote(null);
      await fetchLotes();
      avisar(
        "Transferência realizada",
        origemInativado
          ? `${mov.quantidade} animais transferidos para o Lote ${destino.numero}. O Lote ${origem.numero} foi inativado pois o saldo chegou a zero.`
          : `${mov.quantidade} animais transferidos para o Lote ${destino.numero}.`
      );
      return true;
    } catch (error) {
      console.error("Erro ao transferir entre lotes:", error);
      avisar("Erro", "Não foi possível realizar a transferência.");
      return false;
    }
  }

  async function handleDeleteMovimentacao(loteId: string, movId: string) {
    const lote = lotes.find((l) => l.id === loteId);
    const mov = lote?.movimentacoes.find((m) => m.id === movId);
    if (!lote || !mov) return;

    // Transferência entre lotes: a outra ponta sai junto
    const par = localizarParTransferencia(mov, lote.id, lote.numero, lotes);
    const lotePar = par ? lotes.find((l) => l.id === par.loteId) : undefined;

    try {
      await Promise.all([
        deleteDocument(["lotes", loteId, "movimentacoes"], movId),
        par
          ? deleteDocument(["lotes", par.loteId, "movimentacoes"], par.mov.id)
          : Promise.resolve(),
      ]);

      const alteradas = new Map<string, Movimentacao[]>();
      alteradas.set(loteId, lote.movimentacoes.filter((m) => m.id !== movId));
      if (par && lotePar) {
        alteradas.set(par.loteId, lotePar.movimentacoes.filter((m) => m.id !== par.mov.id));
      }
      await aplicarMovimentacoes(alteradas, false);
    } catch (error) {
      console.error("Erro ao excluir movimentação:", error);
      avisar("Erro", "Não foi possível excluir a movimentação.");
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      // Remover piquete dos roteiros antes de excluir
      if (deleteTarget.piqueteId) {
        const rotSnap = await getCollection("roteiros");
        for (const rDoc of rotSnap.docs) {
          const piquetes = (rDoc.data().piquetes ?? []) as {
            piqueteId: string;
            piqueteNome: string;
          }[];
          const filtered = piquetes.filter(
            (p) => p.piqueteId !== deleteTarget.piqueteId
          );
          if (filtered.length !== piquetes.length) {
            await updateDocument(["roteiros"], rDoc.id, {
              piquetes: filtered,
            });
          }
        }
      }

      const movSnap = await getCollection(
        "lotes", deleteTarget.id, "movimentacoes"
      );
      for (const movDoc of movSnap.docs) {
        await deleteDocument(
          ["lotes", deleteTarget.id, "movimentacoes"], movDoc.id
        );
      }
      // Custos e recebimentos do boitel ficam fora do lote (coleção `boitel`)
      await excluirDadosBoitel(deleteTarget.id);
      await deleteDocument(["lotes"], deleteTarget.id);
      setLotes((prev) => prev.filter((l) => l.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (error) {
      console.error("Erro ao excluir lote:", error);
      avisar("Erro", "Não foi possível excluir o lote.");
    }
  }

  const lotesFiltrados = lotes.filter((l) =>
    filtro === "ativos" ? l.ativo : !l.ativo
  );

  // Piquetes ocupados por outros lotes (excluindo o lote em edição)
  const occupiedPiqueteIds = new Set(
    lotes
      .filter((l) => l.piqueteId && l.id !== editingLote?.id)
      .map((l) => l.piqueteId)
  );
  const availablePiqueteOptions = allPiqueteOptions.filter(
    (p) => !occupiedPiqueteIds.has(p.value)
  );

  return (
    <DrawerSceneWrapper>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.select({ ios: "padding", android: "height" })}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.container, { padding: containerPadding }, isTablet && !isDesktop && { maxWidth: maxWidthContent, alignSelf: "center" as const, width: "100%" }]}>
            <View style={[styles.header, { paddingTop: headerPaddingTop }]} onLayout={cardLargo.onLayout}>
              <Text style={[styles.title, { fontSize: titleFontSize, flex: 1 }]} numberOfLines={1}>Lotes</Text>
              {!isDesktop && <DrawerToggleButton tintColor="#000000" />}
            </View>

            <Text style={styles.subtitle}>
              Gerencie seus lotes de animais.
            </Text>

            {/* Filtro Ativos / Inativos */}
            <View style={styles.filterRow}>
              <TouchableOpacity
                style={[
                  styles.filterButton,
                  filtro === "ativos" && [styles.filterActive, { backgroundColor: primaryColor, borderColor: primaryColor }],
                ]}
                activeOpacity={0.8}
                onPress={() => setFiltro("ativos")}
              >
                <Text
                  style={[
                    styles.filterText,
                    filtro === "ativos" && styles.filterTextActive,
                  ]}
                >
                  Ativos
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.filterButton,
                  filtro === "inativos" && [styles.filterActive, { backgroundColor: primaryColor, borderColor: primaryColor }],
                ]}
                activeOpacity={0.8}
                onPress={() => setFiltro("inativos")}
              >
                <Text
                  style={[
                    styles.filterText,
                    filtro === "inativos" && styles.filterTextActive,
                  ]}
                >
                  Inativos
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.addButton, { backgroundColor: primaryColor }]}
              activeOpacity={0.8}
              onPress={handleNew}
            >
              <Feather name="plus" size={20} color="#FFF" />
              <Text style={styles.addButtonLabel}>Novo Lote</Text>
            </TouchableOpacity>

            {loading ? (
              <LoadingIndicator
                size="large"
                color={primaryColor}
                style={{ marginTop: 32 }}
                progresso={progresso}
              />
            ) : lotesFiltrados.length === 0 ? (
              <Text style={styles.emptyText}>
                Nenhum lote {filtro === "ativos" ? "ativo" : "inativo"} encontrado.
              </Text>
            ) : (
              <View style={styles.list}>
                {lotesFiltrados.map((lote) => (
                  <LoteCard
                    key={lote.id}
                    largo={cardLargo.largo}
                    lote={lote}
                    gmdRealDiario={gmdRealMap.get(lote.id) ?? []}
                    embarqueAgendado={embarquesAgendadosMap.get(lote.id) ?? null}
                    onEdit={handleEdit}
                    onDelete={handleDeleteRequest}
                    onMovimentacoes={handleMovimentacoes}
                    onFaturamento={handleFaturamento}
                    onAgendarEmbarque={handleAgendarEmbarque}
                  />
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LoteFormModal
        visible={modalVisible && !inlineProdutorVisible}
        lote={editingLote}
        nextNumero={getNextNumero()}
        racaOptions={racaOptions}
        categoriaOptions={categoriaOptions}
        compensatorioOptions={compensatorioOptions}
        implanteOptions={implanteOptions}
        tamanhoCorporalOptions={tamanhoCorporalOptions}
        produtorOptions={produtorOptions}
        piqueteOptions={availablePiqueteOptions}
        custoOperacionalPadrao={custoOperacionalPadrao}
        onSave={handleSave}
        onClose={() => {
          setModalVisible(false);
          setEditingLote(null);
        }}
        onAddProdutor={() => setInlineProdutorVisible(true)}
      />

      <ProdutorFormModal
        visible={inlineProdutorVisible}
        onSave={handleInlineProdutorSave}
        onClose={() => setInlineProdutorVisible(false)}
      />

      <MovimentacaoFormModal
        visible={movVisible}
        lote={movLote}
        movimentacaoOptions={movimentacaoOptions}
        lotesAtivos={lotes
          .filter((l) => l.ativo)
          .map((l) => ({
            id: l.id,
            numero: l.numero,
            piqueteNome: l.piqueteNome,
            produtor: l.produtor,
          }))}
        lotes={lotes}
        onAddMovimentacao={handleAddMovimentacao}
        onUpdateMovimentacao={handleUpdateMovimentacao}
        onDeleteMovimentacao={handleDeleteMovimentacao}
        onTransferir={handleTransferir}
        onClose={() => {
          setMovVisible(false);
          setMovLote(null);
        }}
      />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Excluir Lote"
        message={`Deseja realmente excluir o Lote ${deleteTarget?.numero ?? ""}? Esta ação não pode ser desfeita.`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <FaturamentoModal
        visible={fatVisible}
        loteNumero={fatLote?.numero ?? 0}
        lancamentos={fatLote ? lancamentosMap.get(fatLote.id) ?? [] : []}
        onClose={() => {
          setFatVisible(false);
          setFatLote(null);
        }}
      />

      <AgendarEmbarqueModal
        visible={!!embarqueLote}
        lote={
          embarqueLote
            ? {
                id: embarqueLote.id,
                numero: embarqueLote.numero,
                qtdAtual: calcularQuantidadeAtual(embarqueLote.movimentacoes),
              }
            : null
        }
        onClose={() => {
          setEmbarqueLote(null);
          fetchLotes();
        }}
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
  filterActive: {
  },
  filterText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#666",
  },
  filterTextActive: {
    color: "#FFF",
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    height: 48,
    gap: 8,
    marginTop: 16,
  },
  addButtonLabel: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },
  emptyText: {
    textAlign: "center",
    marginTop: 32,
    fontSize: 16,
    color: "#999",
  },
  list: {
    marginTop: 24,
    gap: 8,
  },
});
