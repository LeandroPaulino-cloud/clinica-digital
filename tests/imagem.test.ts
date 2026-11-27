// Preparo da imagem antes da leitura: escala e contraste.
import { describe, expect, it } from "vitest";

import { cinzaComContraste, escalaDaLeitura } from "../src/ocr/imagem";

describe("preparo da imagem", () => {
  it("leva a imagem para uns 6 milhões de pixels: amplia prints (até 3x) e reduz fotos enormes", () => {
    expect(escalaDaLeitura(1600, 217)).toBe(3); // lista de notas: larga, baixa e de letra pequena
    expect(escalaDaLeitura(800, 1100)).toBeCloseTo(2.61, 2);
    expect(escalaDaLeitura(1200, 1600)).toBeCloseTo(1.77, 2);
    expect(escalaDaLeitura(4000, 3000)).toBeCloseTo(0.71, 2); // foto do celular
    expect(escalaDaLeitura(3000, 100)).toBeCloseTo(1.6, 5); // muito larga: no máximo 4800 de largura
    const comprido = escalaDaLeitura(800, 9000);
    expect(800 * comprido * 9000 * comprido).toBeLessThanOrEqual(6_000_000 + 1);
  });

  it("tons de cinza com contraste esticado", () => {
    // fundo cinza-claro (200) e letra cinza-médio (120): vira branco e preto
    const px = new Uint8ClampedArray([200, 200, 200, 255, 120, 120, 120, 255, 200, 200, 200, 0, 160, 160, 160, 255]);
    cinzaComContraste(px);
    expect([px[0], px[4], px[12]]).toEqual([255, 0, 128]);
    expect(px[11]).toBe(255); // transparente vira opaco
  });

  it("modo escuro (letra clara no fundo escuro) é invertido", () => {
    const px = new Uint8ClampedArray([20, 20, 20, 255, 20, 20, 20, 255, 20, 20, 20, 255, 230, 230, 230, 255]);
    cinzaComContraste(px);
    expect([px[0], px[12]]).toEqual([235, 25]); // fundo claro, letra escura

    // print nítido (letra preta): só vira cinza, sem esticar (bordas claras continuam claras)
    const nitido = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 209, 213, 219, 255, 255, 255, 255, 255]);
    cinzaComContraste(nitido);
    expect([nitido[0], nitido[4], nitido[8]]).toEqual([255, 0, 212]);
  });
});

describe("cor das letras", () => {
  /** Imagem de 10 x 4: fundo `fundo` e, na faixa do meio, letras na cor `tinta`. */
  const imagem = (fundo: number[], tinta: number[]) => {
    const dados = new Uint8ClampedArray(10 * 4 * 4);
    for (let i = 0; i < 40; i++) {
      const cor = i >= 10 && i < 30 && i % 2 === 0 ? tinta : fundo;
      dados.set([cor[0]!, cor[1]!, cor[2]!, 255], i * 4);
    }
    return { dados, largura: 10, altura: 4 };
  };
  const caixa = { x0: 0, y0: 0, x1: 10, y1: 4 };

  it("acha a cor das letras e reconhece o laranja do nome", async () => {
    const { corDaTinta, ehLaranja } = await import("../src/ocr/imagem");
    const laranja = corDaTinta(imagem([255, 255, 255], [224, 94, 70]), caixa);
    expect(laranja).toEqual({ r: 224, g: 94, b: 70 });
    expect(ehLaranja(laranja)).toBe(true);
    expect(ehLaranja({ r: 233, g: 114, b: 40 })).toBe(true); // laranja mais puro
    expect(ehLaranja(corDaTinta(imagem([255, 255, 255], [30, 30, 30]), caixa))).toBe(false); // preto
    expect(ehLaranja(corDaTinta(imagem([255, 255, 255], [100, 116, 139]), caixa))).toBe(false); // cinza-azulado da data
    expect(ehLaranja(corDaTinta(imagem([219, 234, 254], [37, 99, 235]), caixa))).toBe(false); // azul do "A receber"
    expect(ehLaranja(corDaTinta(imagem([220, 252, 231], [21, 128, 61]), caixa))).toBe(false); // verde do "Recebido"
    expect(corDaTinta(imagem([255, 255, 255], [255, 255, 255]), caixa)).toBeNull(); // sem letras
  });

  it("trecho em laranja quando a maior parte das palavras é laranja", async () => {
    const { agruparLinhas } = await import("../src/regras/linhas");
    const p = (texto: string, x0: number, laranja: boolean) => ({ texto, x0, x1: x0 + 40, y0: 0, y1: 10, laranja });
    const [linha] = agruparLinhas([p("20/11/2026", 0, false), p("Gabriel", 200, true), p("Carrinho", 245, true),
      p("Pix", 600, false)]);
    expect(linha!.trechos.map((t) => [t.texto, !!t.laranja])).toEqual([["20/11/2026", false],
      ["Gabriel Carrinho", true], ["Pix", false]]);
  });
});
