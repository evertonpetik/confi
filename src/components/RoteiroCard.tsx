import { CardLista } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";

export type RoteiroPiquete = {
  piqueteId: string;
  piqueteNome: string;
};

export type Roteiro = {
  id: string;
  numero: number;
  dietaId: string;
  dietaNome: string;
  piquetes: RoteiroPiquete[];
  minTratos: number;
  ativo: boolean;
};

type RoteiroCardProps = {
  roteiro: Roteiro;
  /** Layout em uma linha só, para quando a lista tem largura sobrando. */
  largo?: boolean;
  onEdit: (roteiro: Roteiro) => void;
  onDelete: (roteiro: Roteiro) => void;
};

export function RoteiroCard({ roteiro, largo = false, onEdit, onDelete }: RoteiroCardProps) {
  const { primaryColor } = useTheme();
  return (
    <CardLista
      titulo={`Roteiro ${roteiro.numero}`}
      selos={[
        roteiro.ativo
          ? { texto: "Ativo", cor: "#2E7D32", fundo: "#E8F5E9" }
          : { texto: "Inativo", cor: "#C62828", fundo: "#FFEBEE" },
      ]}
      detalhes={[
        !!roteiro.dietaNome && `Dieta: ${roteiro.dietaNome}`,
        roteiro.piquetes.length > 0 &&
          `Piquetes: ${roteiro.piquetes.map((p) => p.piqueteNome).join(", ")}`,
      ]}
      indicadores={[
        { rotulo: "Piquetes", valor: String(roteiro.piquetes.length), largura: 64 },
        { rotulo: "Min. Tratos", valor: String(roteiro.minTratos ?? 1), largura: 76 },
      ]}
      largo={largo}
      acoes={[
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar roteiro", onPress: () => onEdit(roteiro) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir roteiro", onPress: () => onDelete(roteiro) },
      ]}
    />
  );
}
