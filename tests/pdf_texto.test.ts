// Leitura de um PDF de texto com o pdf.js (versão para Node) até os campos da nota. DANFSe fictício.
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

import { multiplicar, palavrasDoPdf } from "../src/leitura/pdf_texto";
import { agruparLinhas } from "../src/regras/linhas";
import { extrairNota } from "../src/regras/nota_texto";
import { DANFSE_PADRAO, itensDanfse } from "./danfse";
import { pdfDeTextos } from "./pdf_simples";

const FONTES = `${join(import.meta.dirname, "..", "node_modules", "pdfjs-dist", "standard_fonts")}/`;

async function linhasDoPdf(bytes: Uint8Array, escala: number) {
  const tarefa = getDocument({ data: bytes, standardFontDataUrl: FONTES, verbosity: 0 });
  const doc = await tarefa.promise;
  const pagina = await doc.getPage(1);
  const vista = pagina.getViewport({ scale: escala });
  const conteudo = await pagina.getTextContent();
  const linhas = agruparLinhas(palavrasDoPdf(conteudo.items, vista.transform, vista.scale), { fragmentos: true });
  await tarefa.destroy();
  return linhas;
}

describe("PDF de texto", () => {
  it("matriz do PDF", () => {
    expect(multiplicar([2, 0, 0, -2, 0, 1684], [8, 0, 0, 8, 20, 700])).toEqual([16, 0, 0, -16, 40, 284]);
  });

  it("DANFSe em PDF: posições na escala da imagem e campos certos", async () => {
    const linhas = await linhasDoPdf(pdfDeTextos(itensDanfse()), 2);
    const tomador = linhas.find((l) => l.trechos.some((t) => t.texto === "418.329.760-50"))!;
    const cpf = tomador.trechos.find((t) => t.texto === "418.329.760-50")!;
    expect(cpf.x0).toBeCloseTo(320, 0); // x = 160 pontos na escala 2
    expect(tomador.y1).toBeGreaterThan(575);
    expect(tomador.y1).toBeLessThan(595);
    expect(linhas.flatMap((l) => l.trechos.map((t) => t.texto))).toContain("Data e Hora da emissão da NFS-e");
    expect(extrairNota(linhas, ["11222333000181", "45287196000185"])).toMatchObject({
      nome: "Carlos Eduardo Lima", cpf: "418.329.760-50", data: "2026-11-12", valorCentavos: 35000, numero: "457",
      cnpjPrestador: "11222333000181", confira: {} });
  });

  it("outro emitente e outro paciente", async () => {
    const linhas = await linhasDoPdf(pdfDeTextos(itensDanfse({ ...DANFSE_PADRAO, numero: "0000981",
      prestador: { cnpj: "45.287.196/0001-85", nome: "CONSULTORIO EXEMPLO NORTE LTDA" },
      tomador: { documento: "529.982.247-25", nome: "JOANA TESTE (MENOR) - RESP. ANA" }, valorServico: "R$ 1.250,00",
      valorLiquido: "R$ 1.250,00" })), 1);
    expect(extrairNota(linhas)).toMatchObject({ numero: "981", cnpjPrestador: "45287196000185", cpf: "529.982.247-25",
      nome: "Joana Teste (Menor) - Resp. Ana", valorCentavos: 125000 });
  });
});
