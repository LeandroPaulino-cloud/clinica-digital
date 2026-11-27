// Preparo da imagem antes da leitura: escala e contraste.
import { describe, expect, it } from "vitest";

import { cinzaComContraste, escalaDaLeitura } from "../src/ocr/imagem";

describe("preparo da imagem", () => {
  it("amplia prints pequenos (até 3x), reduz fotos enormes e limita prints muito compridos", () => {
    expect(escalaDaLeitura(800, 1100)).toBe(3);
    expect(escalaDaLeitura(1200, 1600)).toBe(2);
    expect(escalaDaLeitura(2400, 3000)).toBe(1);
    expect(escalaDaLeitura(7200, 4000)).toBeCloseTo(0.5, 5);
    const comprido = escalaDaLeitura(800, 9000);
    expect(800 * comprido * 9000 * comprido).toBeLessThanOrEqual(14_000_000 + 1);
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
    expect([px[0], px[12]]).toEqual([255, 0]);
  });
});
