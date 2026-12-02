import { CardLista, CardSelo } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";
import { StyleSheet, Text, View } from "react-native";

export type Tanque = {
  id: string;
  nome: string;
  tipoCombustivel: string;
  capacidadeLitros: number;
  localizacao: "fixo" | "movel";
  nivelAtual: number;
  alertaNivelMinimo: number;
  ativo: boolean;
};

type TanqueCardProps = {
  tanque: Tanque;
  /** Layout em uma linha só, para quando a lista tem largura sobrando. */
  largo?: boolean;
  onEdit: (tanque: Tanque) => void;
  onDelete: (tanque: Tanque) => void;
};

export function TanqueCard({ tanque, largo = false, onEdit, onDelete }: TanqueCardProps) {
  const { primaryColor } = useTheme();
  const percentual =
    tanque.capacidadeLitros > 0
      ? (tanque.nivelAtual / tanque.capacidadeLitros) * 100
      : 0;
  const alertaBaixo = tanque.nivelAtual <= tanque.alertaNivelMinimo;

  const selos: CardSelo[] = [
    tanque.localizacao === "movel"
      ? { texto: "Movel", cor: "#E65100", fundo: "#FFF3E0" }
      : { texto: "Fixo", cor: "#1565C0", fundo: "#E3F2FD" },
  ];
  if (!tanque.ativo) {
    selos.push({ texto: "Inativo", cor: "#999", fundo: "#F5F5F5", borda: "#DCDCDC" });
  }
  if (alertaBaixo) {
    selos.push({
      texto: "Nivel abaixo do minimo!",
      cor: "#E53935",
      fundo: "#FFEBEE",
      icone: "alert-triangle",
    });
  }

  return (
    <CardLista
      titulo={tanque.nome}
      selos={selos}
      detalhes={[tanque.tipoCombustivel]}
      largo={largo}
      corDestaque={alertaBaixo ? "#E53935" : undefined}
      larguraExtra={240}
      extra={
        <View>
          <View style={styles.nivelBar}>
            <View
              style={[
                styles.nivelFill,
                {
                  width: `${Math.max(0, Math.min(percentual, 100))}%`,
                  backgroundColor: alertaBaixo ? "#E53935" : "#2E7D32",
                },
              ]}
            />
          </View>
          <Text style={[styles.nivelText, alertaBaixo && { color: "#E53935" }]} numberOfLines={1}>
            {tanque.nivelAtual.toLocaleString("pt-BR")} /{" "}
            {tanque.capacidadeLitros.toLocaleString("pt-BR")} L (
            {percentual.toFixed(0)}%)
          </Text>
        </View>
      }
      acoes={[
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar tanque", onPress: () => onEdit(tanque) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir tanque", onPress: () => onDelete(tanque) },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  nivelBar: {
    height: 8,
    backgroundColor: "#E0E0E0",
    borderRadius: 4,
    overflow: "hidden",
  },
  nivelFill: {
    height: "100%",
    borderRadius: 4,
  },
  nivelText: {
    fontSize: 12,
    color: "#666",
    marginTop: 4,
  },
});
