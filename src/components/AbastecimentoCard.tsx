import { CardIndicador, CardLista } from "@/components/CardLista";

export type AbastecimentoItem = {
  id: string;
  data: string;
  hora: string;
  veiculoId: string;
  veiculoNome: string;
  veiculoTipo: string;
  tanqueId: string;
  tanqueNome: string;
  litros: number;
  marcadorAnterior: number;
  marcadorAtual: number;
  consumo: number | null;
  fotoBomba: string;
  fotoPainel: string | null;
  observacao: string;
  criadoOffline: boolean;
  criadoEm: string;
};

type AbastecimentoCardProps = {
  item: AbastecimentoItem;
  /** Layout em uma linha só, para quando a lista tem largura sobrando. */
  largo?: boolean;
};

const TIPO_MARCADOR: Record<string, string> = {
  veiculo: "km",
  maquina: "h",
  equipamento: "",
};

export function AbastecimentoCard({ item, largo = false }: AbastecimentoCardProps) {
  const unit = TIPO_MARCADOR[item.veiculoTipo] ?? "";
  const consumoUnit = item.veiculoTipo === "veiculo" ? "L/km" : "L/h";

  // Format date dd/mm/yyyy
  const [year, month, day] = (item.data ?? "").split("-");
  const dataFormatada = day && month && year ? `${day}/${month}/${year}` : item.data;

  const temMarcador = item.veiculoTipo !== "equipamento" && item.marcadorAtual > 0;
  const temConsumo = item.consumo !== null && item.consumo > 0;

  const indicadores: CardIndicador[] = [
    { rotulo: "Litros", valor: `${item.litros.toLocaleString("pt-BR")} L`, largura: 80 },
  ];
  // No layout largo as colunas aparecem sempre, para alinharem entre os cards.
  if (largo || temMarcador) {
    indicadores.push({
      rotulo: item.veiculoTipo === "veiculo" ? "Hodometro" : "Horimetro",
      valor: temMarcador
        ? `${item.marcadorAnterior.toLocaleString("pt-BR")} -> ${item.marcadorAtual.toLocaleString("pt-BR")} ${unit}`
        : "-",
      largura: 170,
    });
  }
  if (largo || temConsumo) {
    indicadores.push({
      rotulo: "Consumo",
      valor: temConsumo ? `${(item.consumo as number).toFixed(2)} ${consumoUnit}` : "-",
      largura: 90,
    });
  }

  return (
    <CardLista
      titulo={item.veiculoNome}
      selos={
        item.criadoOffline
          ? [{ texto: "Offline", cor: "#E65100", fundo: "#FFF3E0", icone: "wifi-off" }]
          : []
      }
      detalhes={[`${dataFormatada} as ${item.hora} - ${item.tanqueNome}`]}
      nota={item.observacao}
      indicadores={indicadores}
      largo={largo}
    />
  );
}
