import { useAuth } from "@/contexts/AuthContext";
import { useProgresso } from "@/hooks/useProgresso";
import {
  atualizarMovimentacaoLavoura,
  carregarEstoqueLavoura,
  excluirMovimentacaoLavoura,
  lancarMovimentacoesLavoura,
} from "@/services/estoqueLavoura";
import {
  calcularPosicoes,
  camposDaMovimentacao,
  InsumoLavoura,
  LancamentoLavoura,
  montarMovimentacoesDoLancamento,
  MovimentacaoLavoura,
} from "@/utils/estoqueLavoura";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";

/**
 * Insumos da lavoura, movimentações e a posição de estoque calculada, comum às
 * telas do iAgri. Recarrega sempre que a tela ganha foco.
 */
export function useEstoqueLavoura() {
  const { userProfile } = useAuth();
  const [insumos, setInsumos] = useState<InsumoLavoura[]>([]);
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoLavoura[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const progresso = useProgresso();

  async function carregar() {
    try {
      setLoading(true);
      setErro(false);
      progresso.iniciar(2);
      const dados = await carregarEstoqueLavoura(progresso);
      setInsumos(dados.insumos);
      setMovimentacoes(dados.movimentacoes);
    } catch (error) {
      console.error("Erro ao carregar o estoque da lavoura:", error);
      setErro(true);
    } finally {
      progresso.concluir();
      setLoading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [])
  );

  const posicoes = useMemo(() => calcularPosicoes(movimentacoes), [movimentacoes]);

  /** Grava um lançamento novo: uma movimentação por produto. */
  async function lancar(lancamento: LancamentoLavoura) {
    const agora = new Date();
    const dados = montarMovimentacoesDoLancamento(lancamento, {
      criadoEm: agora.toISOString(),
      criadoPor: userProfile?.nome,
      lancamentoId: `${agora.getTime()}`,
    });
    const gravadas = await lancarMovimentacoesLavoura(dados);
    setMovimentacoes((prev) => [...prev, ...gravadas]);
  }

  /** Regrava uma movimentação existente com os dados do formulário (um produto só). */
  async function atualizar(id: string, lancamento: LancamentoLavoura) {
    const dados = camposDaMovimentacao(lancamento, lancamento.itens[0]);
    await atualizarMovimentacaoLavoura(id, dados);
    setMovimentacoes((prev) => prev.map((m) => (m.id === id ? { ...m, ...dados } : m)));
  }

  async function excluir(id: string) {
    await excluirMovimentacaoLavoura(id);
    setMovimentacoes((prev) => prev.filter((m) => m.id !== id));
  }

  return {
    insumos,
    setInsumos,
    movimentacoes,
    setMovimentacoes,
    posicoes,
    loading,
    erro,
    progresso,
    recarregar: carregar,
    lancar,
    atualizar,
    excluir,
  };
}
