import { avisar } from "@/services/alerta";
import { ROTULO_TIPO_MOVIMENTACAO, TipoMovimentacaoLavoura } from "@/utils/estoqueLavoura";
import { Feather } from "@expo/vector-icons";
import { ComponentProps } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

export const APARENCIA_TIPO_MOVIMENTACAO: Record<
  TipoMovimentacaoLavoura,
  { icone: ComponentProps<typeof Feather>["name"]; cor: string; fundo: string }
> = {
  entrada: { icone: "arrow-down-left", cor: "#2E7D32", fundo: "#E8F5E9" },
  aplicacao: { icone: "droplet", cor: "#1565C0", fundo: "#E3F2FD" },
  saida: { icone: "arrow-up-right", cor: "#E65100", fundo: "#FFF3E0" },
};

export const TIPOS_MOVIMENTACAO_LAVOURA: TipoMovimentacaoLavoura[] = ["entrada", "aplicacao", "saida"];

type BotoesLancamentoLavouraProps = {
  /** Sem insumo cadastrado não há o que lançar: os botões só avisam. */
  temInsumos: boolean;
  onLancar: (tipo: TipoMovimentacaoLavoura) => void;
};

/** Atalhos de lançamento do estoque da lavoura: entrada, aplicação e saída. */
export function BotoesLancamentoLavoura({ temInsumos, onLancar }: BotoesLancamentoLavouraProps) {
  return (
    <View style={styles.linha}>
      {TIPOS_MOVIMENTACAO_LAVOURA.map((tipo) => {
        const aparencia = APARENCIA_TIPO_MOVIMENTACAO[tipo];
        return (
          <TouchableOpacity
            key={tipo}
            style={[styles.botao, { backgroundColor: aparencia.fundo }]}
            activeOpacity={0.7}
            onPress={() => {
              if (!temInsumos) {
                avisar("Atenção", "Cadastre um insumo antes de lançar movimentações.");
                return;
              }
              onLancar(tipo);
            }}
          >
            <Feather name={aparencia.icone} size={20} color={aparencia.cor} />
            <Text style={[styles.rotulo, { color: aparencia.cor }]}>{ROTULO_TIPO_MOVIMENTACAO[tipo]}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  linha: {
    flexDirection: "row",
    gap: 8,
    marginTop: 24,
  },
  botao: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 10,
    paddingVertical: 12,
  },
  rotulo: {
    fontSize: 14,
    fontWeight: "700",
  },
});
