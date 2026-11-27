/**
 * Pedaços de texto do pdf.js -> palavras com posição na página (x para a direita, y para baixo), na mesma escala
 * da imagem desenhada da página. Separado do resto para ser testado sem navegador.
 */

import type { Palavra } from "../regras/linhas";

/** O que interessa de um item de getTextContent() do pdf.js. */
export interface ItemTextoPdf {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

/** Multiplica duas matrizes de transformação do PDF [a b c d e f] (igual a pdfjs.Util.transform). */
export function multiplicar(m1: number[], m2: number[]): number[] {
  const [a1 = 1, b1 = 0, c1 = 0, d1 = 1, e1 = 0, f1 = 0] = m1;
  const [a2 = 1, b2 = 0, c2 = 0, d2 = 1, e2 = 0, f2 = 0] = m2;
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1];
}

const ehItem = (i: unknown): i is ItemTextoPdf =>
  typeof (i as ItemTextoPdf)?.str === "string" && Array.isArray((i as ItemTextoPdf).transform);

/**
 * @param itens `textContent.items` da página.
 * @param transformVista `viewport.transform` (já inclui a escala e a virada do eixo y).
 * @param escala `viewport.scale`.
 */
export function palavrasDoPdf(itens: unknown[], transformVista: number[], escala: number): Palavra[] {
  const palavras: Palavra[] = [];
  for (const item of itens) {
    if (!ehItem(item) || !item.str.trim()) continue;
    const m = multiplicar(transformVista, item.transform);
    const altura = Math.hypot(m[2]!, m[3]!) || item.height * escala;
    const x = m[4]!;
    const base = m[5]!;
    palavras.push({ texto: item.str, x0: x, x1: x + item.width * escala, y0: base - altura * 0.8, y1: base + altura * 0.2,
      conf: 100 });
  }
  return palavras;
}
