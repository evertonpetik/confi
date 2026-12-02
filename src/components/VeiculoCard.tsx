import { CardLista, CardSelo } from "@/components/CardLista";
import { useTheme } from "@/contexts/ThemeContext";

export type Veiculo = {
  id: string;
  nome: string;
  placa: string;
  tipo: "veiculo" | "maquina" | "equipamento";
  tipoMarcador: "km" | "horimetro" | "nenhum";
  tipoCombustivel: string;
  marcadorAtual: number;
  ativo: boolean;
};

type VeiculoCardProps = {
  veiculo: Veiculo;
  /** Layout em uma linha só, para quando a lista tem largura sobrando. */
  largo?: boolean;
  onEdit: (veiculo: Veiculo) => void;
  onDelete: (veiculo: Veiculo) => void;
  onQRCode: (veiculo: Veiculo) => void;
};

const TIPO_LABELS: Record<string, string> = {
  veiculo: "Veiculo",
  maquina: "Maquina",
  equipamento: "Equipamento",
};

const MARCADOR_UNITS: Record<string, string> = {
  km: "km",
  horimetro: "h",
  nenhum: "",
};

export function VeiculoCard({
  veiculo,
  largo = false,
  onEdit,
  onDelete,
  onQRCode,
}: VeiculoCardProps) {
  const { primaryColor } = useTheme();

  const selos: CardSelo[] = [
    { texto: TIPO_LABELS[veiculo.tipo] ?? veiculo.tipo, cor: "#2E7D32", fundo: "#E8F5E9" },
  ];
  if (!veiculo.ativo) {
    selos.push({ texto: "Inativo", cor: "#999", fundo: "#F5F5F5", borda: "#DCDCDC" });
  }

  return (
    <CardLista
      titulo={veiculo.nome}
      selos={selos}
      detalhes={[!!veiculo.placa && `Placa: ${veiculo.placa}`, veiculo.tipoCombustivel]}
      indicadores={
        veiculo.tipoMarcador !== "nenhum"
          ? [
              {
                rotulo: veiculo.tipoMarcador === "km" ? "Hodometro" : "Horimetro",
                valor: `${veiculo.marcadorAtual.toLocaleString("pt-BR")} ${MARCADOR_UNITS[veiculo.tipoMarcador]}`,
                largura: 110,
              },
            ]
          : []
      }
      largo={largo}
      acoes={[
        { icone: "maximize", cor: "#2E7D32", rotulo: "QR Code", onPress: () => onQRCode(veiculo) },
        { icone: "edit-2", cor: primaryColor, rotulo: "Editar veiculo", onPress: () => onEdit(veiculo) },
        { icone: "trash-2", cor: "#E53935", rotulo: "Excluir veiculo", onPress: () => onDelete(veiculo) },
      ]}
    />
  );
}
