import { CardLista } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";

export type DietaInsumo = {
  insumoId: string;
  insumoNome: string;
  percentual: number;
};

export type Dieta = {
  id: string;
  nome: string;
  insumos: DietaInsumo[];
  percentualMS: number;
  /**
   * "Manter MS da Dieta igual à dos insumos?" = Sim. A MS vigente é recalculada
   * a partir da MS atual dos insumos (ver utils/dietaCalc.ts::resolverMSDieta);
   * `percentualMS` guarda só o valor no momento do cadastro.
   */
  manterMS?: boolean;
  ndt: number;
  aditivoId: string;
  aditivoNome: string;
  ativo: boolean;
};

type DietaCardProps = {
  dieta: Dieta;
  custoKgMS: number;
  /** Layout em uma linha só, para quando a lista tem largura sobrando. */
  largo?: boolean;
  onEdit: (dieta: Dieta) => void;
  onDelete: (dieta: Dieta) => void;
};

export function DietaCard({
  dieta,
  custoKgMS,
  largo = false,
  onEdit,
  onDelete,
}: DietaCardProps) {
  const { primaryColor } = useTheme();
  return (
    <CardLista
      titulo={dieta.nome}
      selos={[
        dieta.ativo
          ? { texto: "Ativa", cor: "#2E7D32", fundo: "#E8F5E9" }
          : { texto: "Inativa", cor: "#C62828", fundo: "#FFEBEE" },
      ]}
      detalhes={[!!dieta.aditivoNome && `Aditivo: ${dieta.aditivoNome}`]}
      indicadores={[
        { rotulo: "NDT", valor: dieta.ndt > 0 ? `${dieta.ndt}%` : "-", largura: 64 },
        {
          rotulo: "Custo/kg MS",
          valor: custoKgMS > 0 ? `R$ ${custoKgMS.toFixed(2).replace(".", ",")}` : "-",
          largura: 92,
        },
        { rotulo: "Insumos", valor: String(dieta.insumos.length), largura: 60 },
      ]}
      largo={largo}
      acoes={[
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar dieta", onPress: () => onEdit(dieta) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir dieta", onPress: () => onDelete(dieta) },
      ]}
    />
  );
}
