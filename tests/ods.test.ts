// @vitest-environment happy-dom
// Planilha .ods: estrutura do arquivo (zip com mimetype primeiro e sem compactação) e XML bem formado.
// A abertura de verdade no LibreOffice Calc está em tests/planilhas.test.ts.
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { LancamentoExtrato, Nota } from "../src/dados/db";
import { gerarOds, letraColuna } from "../src/pasta/ods";
import { abasDaEmpresa } from "../src/pasta/planilhas";

const extrato = [{ id: 1, empresaId: 1, competencia: "2026-11", data: "2026-11-03", descricao: "PIX <ANA> & CIA",
  valorCentavos: -18990, tipo: null, fitid: null, banco: "341", conta: "1", chaveDedup: "a", posicaoNoArquivo: 0,
  arquivoOrigem: null, hashArquivo: null, importadoEm: "", importacaoId: null }] as LancamentoExtrato[];
const notas = [{ id: 1, empresaId: 1, competencia: "2026-11", nome: "Joana \u0007Teste", cpf: null, data: "2026-11-12",
  formaPagamento: "Pix", valorCentavos: 123450, origem: "pdf", numeroNota: "457", arquivoOrigem: null, hashArquivo: null,
  confiancaOcr: null, conferido: true, criadoEm: "", atualizadoEm: "", importacaoId: null }] as Nota[];

describe("planilha .ods", () => {
  it("mimetype primeiro e sem compactação; todos os XML bem formados", () => {
    const ods = gerarOds(abasDaEmpresa(extrato, notas), "Consultório & Cia");
    expect([...ods.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(ods[8]! | (ods[9]! << 8)).toBe(0); // método 0 = sem compactação
    expect(strFromU8(ods.slice(30, 38))).toBe("mimetype");
    expect(strFromU8(ods.slice(38, 38 + 46))).toBe("application/vnd.oasis.opendocument.spreadsheet");
    const arquivos = unzipSync(ods);
    expect(Object.keys(arquivos)).toEqual(["mimetype", "content.xml", "styles.xml", "meta.xml", "settings.xml",
      "META-INF/manifest.xml"]);
    for (const nome of Object.keys(arquivos).filter((n) => n.endsWith(".xml"))) {
      const doc = new DOMParser().parseFromString(strFromU8(arquivos[nome]!), "application/xml");
      expect(doc.getElementsByTagName("parsererror").length, nome).toBe(0);
    }
  });

  it("abas, datas, mês e valores em reais", () => {
    const xml = strFromU8(unzipSync(gerarOds(abasDaEmpresa(extrato, notas), "x"))["content.xml"]!);
    expect(xml).toContain('<table:table table:name="Extrato">');
    expect(xml).toContain('<table:table table:name="Notas">');
    expect(xml).toContain('office:value-type="date" office:date-value="2026-11-03"><text:p>03/11/2026</text:p>');
    expect(xml).toContain('office:date-value="2026-11-01"><text:p>11/2026</text:p>');
    expect(xml).toContain('office:value-type="float" office:value="-189.9"><text:p>-R$ 189,90');
    expect(xml).toContain('office:value="1234.5"><text:p>R$ 1.234,50');
    expect(xml).toContain("PIX &lt;ANA&gt; &amp; CIA");
    expect(xml).toContain("<text:p>Joana Teste</text:p>"); // caractere de controle removido
    expect(xml).toContain('table:target-range-address="\'Extrato\'.A1:\'Extrato\'.H2"');
    expect(xml).toContain("<text:p>PDF da nota</text:p>");
  });

  it("letras das colunas", () => {
    expect([0, 7, 25, 26, 27, 51, 52].map(letraColuna)).toEqual(["A", "H", "Z", "AA", "AB", "AZ", "BA"]);
  });
});
