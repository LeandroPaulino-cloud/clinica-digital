/**
 * Cores dos gráficos do painel. Paleta categórica em ordem fixa (cada categoria tem sempre a mesma cor, não importa o
 * tamanho), validada para daltonismo no fundo branco (diferença mínima entre vizinhas: ΔE 9,1). Três delas (verde-água,
 * amarelo e rosa) ficam abaixo de 3:1 de contraste: por isso os gráficos de partes sempre mostram o nome e o valor ao
 * lado e têm a opção "Tabela".
 */
export const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"] as const;

/** Para o que não foi informado ("sem forma", "sem informação"). */
export const CINZA = "#a3a9b3";

/** Entradas x saídas (par azul x vermelho, validado). */
export const ENTRADA = "#2a78d6";
export const SAIDA = "#e34948";

export const corDaParte = (cor: number | null) => (cor === null ? CINZA : SERIES[cor % SERIES.length]!);
