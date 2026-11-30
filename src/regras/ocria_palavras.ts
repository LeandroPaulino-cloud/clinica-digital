/**
 * Converte o que o leitor OCRia-nano-1 devolve (frases com a caixa na "página", em pontos) em palavras com posição na
 * imagem ampliada do app (o mesmo espaço do outro leitor), para as regras de linhas e colunas (regras/linhas.ts).
 */

import type { Palavra } from "./linhas";

/** Um trecho lido pelo OCRia (o `textItems` da página do LiteParse). */
export interface ItemOcria {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** De 0 a 1. */
  confidence: number;
}

/**
 * @param pagina tamanho da página em que o LiteParse pôs a imagem (em pontos)
 * @param imagem tamanho da imagem original, em pixels
 * @param escala ampliação usada pelo app (as posições voltam multiplicadas por ela)
 */
export function palavrasDoOcria(itens: ItemOcria[], pagina: { width: number; height: number },
  imagem: { largura: number; altura: number }, escala: number): Palavra[] {
  const fx = (imagem.largura / pagina.width) * escala;
  const fy = (imagem.altura / pagina.height) * escala;
  const palavras: Palavra[] = [];
  for (const item of itens) {
    const texto = item.text.replace(/\s+/g, " ").trim();
    if (!texto) continue;
    const x0 = item.x * fx;
    const largura = item.width * fx;
    const y0 = item.y * fy;
    const y1 = (item.y + item.height) * fy;
    const conf = Math.round(item.confidence * 1000) / 10;
    // a frase vira palavras; a posição de cada uma é proporcional ao número de letras (como em regras/lista_notas.ts)
    let ini = 0;
    for (const p of texto.split(" ")) {
      const fim = ini + p.length;
      palavras.push({ texto: p, x0: x0 + (largura * ini) / texto.length, x1: x0 + (largura * fim) / texto.length, y0, y1,
        conf });
      ini = fim + 1;
    }
  }
  return palavras;
}
