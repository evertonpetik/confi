import { CardLista } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";

export type Produtor = {
  id: string;
  nome: string;
  abreviacao: string;
  fazenda: string;
  cidade: string;
  uf: string;
  inscricaoEstadual: string;
  telefone: string;
  email: string;
  cpfCnpj: string;
};

type ProdutorCardProps = {
  produtor: Produtor;
  /** Layout em uma linha só, para quando a lista tem largura sobrando. */
  largo?: boolean;
  onEdit: (produtor: Produtor) => void;
  onDelete: (produtor: Produtor) => void;
};

export function ProdutorCard({ produtor, largo = false, onEdit, onDelete }: ProdutorCardProps) {
  const { primaryColor } = useTheme();
  return (
    <CardLista
      titulo={produtor.nome || produtor.id}
      detalhes={[
        produtor.fazenda,
        [produtor.cidade, produtor.uf].filter(Boolean).join(" - "),
        produtor.telefone,
      ]}
      largo={largo}
      acoes={[
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar produtor", onPress: () => onEdit(produtor) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir produtor", onPress: () => onDelete(produtor) },
      ]}
    />
  );
}
