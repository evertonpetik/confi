import { useCallback, useState } from "react";
import { LayoutChangeEvent } from "react-native";

/** A partir desta largura o card da lista cabe em uma linha: nome | indicadores | ações. */
export const LARGURA_MIN_CARD_LARGO = 760;

/**
 * Decide entre o card em uma linha e o empilhado pela largura útil da lista.
 * O `onLayout` vai no cabeçalho da tela, que tem a mesma largura da lista e já
 * está montado durante o carregamento.
 */
export function useCardLargo(larguraMinima = LARGURA_MIN_CARD_LARGO) {
  const [largura, setLargura] = useState(0);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => setLargura(e.nativeEvent.layout.width),
    []
  );
  return { largo: largura >= larguraMinima, onLayout };
}
