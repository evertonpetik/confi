/**
 * Acesso ao Firestore/Storage do estoque de insumos da lavoura (módulo iAgri).
 *
 * Coleções (sob `fazendas/{fazendaId}`):
 *  - `insumosLavoura/{id}`        cadastro do produto, com a foto da embalagem
 *  - `movimentacoesLavoura/{id}`  entradas, aplicações e saídas de todos os produtos
 *
 * As movimentações ficam em uma coleção só (e não em subcoleções por insumo)
 * para a tela de estoque montar a posição de todos os produtos com duas
 * leituras. O nome não reutiliza `insumos`, que é o estoque de ração do iConfi.
 */
import type { RastreadorProgresso } from "@/hooks/useProgresso";
import {
  addDocument,
  deleteDocument,
  getCollection,
  getCurrentFazendaId,
  updateDocument,
} from "@/services/firestoreService";
import { deleteFile, uploadBlob } from "@/services/storageService";
import {
  InsumoLavoura,
  MovimentacaoLavoura,
  MovimentacaoLavouraDados,
  TipoMovimentacaoLavoura,
} from "@/utils/estoqueLavoura";

export const COLECAO_INSUMOS_LAVOURA = "insumosLavoura";
export const COLECAO_MOVIMENTACOES_LAVOURA = "movimentacoesLavoura";

export type InsumoLavouraDados = Omit<InsumoLavoura, "id" | "fotoUrl" | "fotoPath">;

/** Maior lado da foto enviada: suficiente para ler o rótulo sem pesar no 4G do campo. */
const LARGURA_MAXIMA_FOTO = 1280;

export async function carregarEstoqueLavoura(
  progresso?: RastreadorProgresso
): Promise<{ insumos: InsumoLavoura[]; movimentacoes: MovimentacaoLavoura[] }> {
  const consultas = [
    getCollection(COLECAO_INSUMOS_LAVOURA),
    getCollection(COLECAO_MOVIMENTACOES_LAVOURA),
  ] as const;
  const [insumosSnap, movimentacoesSnap] = progresso
    ? await progresso.todas([...consultas])
    : await Promise.all(consultas);

  const insumos: InsumoLavoura[] = insumosSnap.docs.map((d) => {
    const dados = d.data();
    return {
      id: d.id,
      nome: dados.nome ?? "",
      categoria: dados.categoria ?? "Outros",
      unidade: dados.unidade ?? "un",
      fabricante: dados.fabricante ?? "",
      principioAtivo: dados.principioAtivo ?? "",
      estoqueMinimo: dados.estoqueMinimo ?? null,
      observacao: dados.observacao ?? "",
      fotoUrl: dados.fotoUrl ?? null,
      fotoPath: dados.fotoPath ?? null,
    };
  });
  insumos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const movimentacoes: MovimentacaoLavoura[] = movimentacoesSnap.docs.map((d) => {
    const dados = d.data();
    return {
      ...dados,
      id: d.id,
      insumoId: dados.insumoId ?? "",
      tipo: (dados.tipo ?? "saida") as TipoMovimentacaoLavoura,
      data: dados.data ?? "",
      quantidade: Number(dados.quantidade) || 0,
    };
  });

  return { insumos, movimentacoes };
}

// ---- Insumos ----

export async function criarInsumoLavoura(dados: InsumoLavouraDados): Promise<InsumoLavoura> {
  const ref = await addDocument([COLECAO_INSUMOS_LAVOURA], {
    ...dados,
    fotoUrl: null,
    fotoPath: null,
    criadoEm: new Date().toISOString(),
  });
  return { id: ref.id, ...dados, fotoUrl: null, fotoPath: null };
}

export async function atualizarInsumoLavoura(id: string, dados: InsumoLavouraDados): Promise<void> {
  await updateDocument([COLECAO_INSUMOS_LAVOURA], id, dados);
}

/** Reduz a foto antes do envio. Se a redução falhar, segue com a imagem original. */
async function reduzirFoto(uri: string): Promise<string> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { manipulateAsync, SaveFormat } = require("expo-image-manipulator");
    const resultado = await manipulateAsync(uri, [{ resize: { width: LARGURA_MAXIMA_FOTO } }], {
      compress: 0.7,
      format: SaveFormat.JPEG,
    });
    return resultado.uri;
  } catch (erro) {
    console.warn("Não foi possível reduzir a foto; enviando a original.", erro);
    return uri;
  }
}

/** Apaga um arquivo do Storage sem interromper o fluxo: foto órfã não impede o cadastro. */
async function apagarFoto(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    await deleteFile(path);
  } catch (erro) {
    console.warn("Não foi possível apagar a foto antiga do Storage:", path, erro);
  }
}

/**
 * Envia a foto da embalagem e grava a URL no insumo. O nome do arquivo leva o
 * horário para a troca de foto não esbarrar no cache da imagem anterior.
 */
export async function enviarFotoInsumoLavoura(
  insumo: Pick<InsumoLavoura, "id" | "fotoPath">,
  uri: string
): Promise<{ fotoUrl: string; fotoPath: string }> {
  const fazendaId = getCurrentFazendaId();
  if (!fazendaId) throw new Error("Nenhuma fazenda selecionada.");

  const fotoPath = `fazendas/${fazendaId}/iagri/insumos/${insumo.id}/embalagem_${Date.now()}.jpg`;
  const fotoUrl = await uploadBlob(fotoPath, await reduzirFoto(uri), "image/jpeg");
  await updateDocument([COLECAO_INSUMOS_LAVOURA], insumo.id, { fotoUrl, fotoPath });
  await apagarFoto(insumo.fotoPath);
  return { fotoUrl, fotoPath };
}

export async function removerFotoInsumoLavoura(
  insumo: Pick<InsumoLavoura, "id" | "fotoPath">
): Promise<void> {
  await updateDocument([COLECAO_INSUMOS_LAVOURA], insumo.id, { fotoUrl: null, fotoPath: null });
  await apagarFoto(insumo.fotoPath);
}

/** Exclui o insumo, a foto e todas as movimentações dele. */
export async function excluirInsumoLavoura(
  insumo: InsumoLavoura,
  movimentacoes: MovimentacaoLavoura[]
): Promise<void> {
  for (const mov of movimentacoes.filter((m) => m.insumoId === insumo.id)) {
    await deleteDocument([COLECAO_MOVIMENTACOES_LAVOURA], mov.id);
  }
  await deleteDocument([COLECAO_INSUMOS_LAVOURA], insumo.id);
  await apagarFoto(insumo.fotoPath);
}

// ---- Movimentações ----

/** Grava as movimentações de um lançamento (um documento por produto). */
export async function lancarMovimentacoesLavoura(
  itens: MovimentacaoLavouraDados[]
): Promise<MovimentacaoLavoura[]> {
  const gravadas: MovimentacaoLavoura[] = [];
  for (const dados of itens) {
    const ref = await addDocument([COLECAO_MOVIMENTACOES_LAVOURA], dados);
    gravadas.push({ id: ref.id, ...dados });
  }
  return gravadas;
}

export async function atualizarMovimentacaoLavoura(
  id: string,
  dados: Partial<MovimentacaoLavouraDados>
): Promise<void> {
  await updateDocument([COLECAO_MOVIMENTACOES_LAVOURA], id, dados);
}

export async function excluirMovimentacaoLavoura(id: string): Promise<void> {
  await deleteDocument([COLECAO_MOVIMENTACOES_LAVOURA], id);
}
