// Leitor de OFX com amostras fictícias que imitam as variações reais dos bancos (tests/amostras/ofx).
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { dataOfx, decodificarOfx, lerOfx, nomeBanco, OfxInvalido, valorOfx } from "../src/regras/ofx";

const amostra = (nome: string) => lerOfx(decodificarOfx(new Uint8Array(readFileSync(join(import.meta.dirname, "amostras", "ofx", nome)))));

describe("campos do OFX", () => {
  it.each<[string | null, number | null]>([
    ["350.00", 35000], ["-189.90", -18990], ["150,00", 15000], ["+12.5", 1250], ["1.500", 150], ["-0.01", -1],
    ["1234", 123400], ["10.005", 1001], ["1.234,56", 123456], ["abc", null], ["", null], [null, null],
  ])("valorOfx(%s) = %s", (entrada, esperado) => expect(valorOfx(entrada)).toBe(esperado));

  it.each<[string | null, string | null]>([
    ["20261103120000[-3:BRT]", "2026-11-03"], ["20261103", "2026-11-03"], ["20261131", null], ["2026-11-03", null],
    [null, null],
  ])("dataOfx(%s) = %s", (entrada, esperado) => expect(dataOfx(entrada)).toBe(esperado));

  it("nome do banco", () => {
    expect(nomeBanco("0341")).toBe("Itaú (341)");
    expect(nomeBanco("104")).toBe("Caixa (104)");
    expect(nomeBanco("0260")).toBe("Nubank (260)");
    expect(nomeBanco("999")).toBe("Banco 999");
    expect(nomeBanco(null)).toBe("Banco não informado");
  });
});

describe("arquivos de bancos", () => {
  it("SGML com acentos em Windows-1252 e fuso horário", () => {
    const { contas, avisos } = amostra("banco_sgml_1252.ofx");
    expect(avisos).toEqual([]);
    expect(contas).toHaveLength(1);
    const c = contas[0]!;
    expect(c).toMatchObject({ banco: "0341", agencia: "1234", conta: "12345-6", tipoConta: "CHECKING", cartao: false,
      moeda: "BRL", inicio: "2026-11-01", fim: "2026-11-25", saldo: { valorCentavos: 131510, data: "2026-11-25" } });
    expect(c.lancamentos.map((l) => [l.data, l.valorCentavos, l.descricao])).toEqual([
      ["2026-11-03", 35000, "PIX RECEBIDO ANA TESTE SOUZA"],
      ["2026-11-05", -18990, "PAG BOLETO ENERGIA ELÉTRICA"],
      ["2026-11-10", 120000, "TED RECEBIDA JOÃO EXEMPLO"],
      ["2026-11-12", -4500, "TARIFA PACOTE SERVIÇOS"],
    ]);
    expect(c.lancamentos[0]).toMatchObject({ fitid: "20261103001", tipo: "CREDIT", documento: "001" });
  });

  it("XML (OFX 2.x) em UTF-8, com NAME e MEMO", () => {
    const { contas, avisos } = amostra("banco_digital_xml.ofx");
    expect(avisos).toEqual([]);
    const c = contas[0]!;
    expect([c.banco, c.conta, c.inicio, c.fim]).toEqual(["0260", "98765432-1", "2026-11-01", "2026-11-30"]);
    expect(c.lancamentos[0]!.descricao).toBe("Transferência recebida pelo Pix — MARIA TESTE DA SILVA - •••.123.456-•• - BANCO EXEMPLO");
    expect(c.lancamentos[1]).toMatchObject({ valorCentavos: -12050, descricao: "Compra no débito - Dental Materiais Exemplo" });
  });

  it("arquivo com problemas: avisa e não descarta nada em silêncio", () => {
    const { contas, avisos } = amostra("banco_problemas.ofx");
    const c = contas[0]!;
    expect(c.banco).toBe("104");
    expect(c.lancamentos.map((l) => [l.data, l.valorCentavos, l.descricao, l.fitid])).toEqual([
      ["2026-11-02", 15000, "DEP DINHEIRO", "0"],
      ["2026-11-02", -1250, "TARIFA DOC/TED", "0"], // débito sem sinal corrigido
      ["2026-11-07", -8990, "PAGTO ÁGUA & ESGOTO", null], // só DTUSER, FITID vazio, & solto
    ]);
    expect(c.inicio).toBe("2026-11-02"); // sem DTSTART: usa as datas dos lançamentos
    expect(c.fim).toBe("2026-11-07");
    expect(avisos).toEqual([
      "1 lançamento foi ignorado por não ter uma data válida.",
      "1 lançamento foi ignorado por não ter um valor válido.",
      "1 débito veio sem o sinal de menos e foi tratado como saída.",
    ]);
  });

  it("fatura de cartão de crédito", () => {
    const c = amostra("cartao.ofx").contas[0]!;
    expect(c).toMatchObject({ cartao: true, conta: "5555********1234", banco: null, inicio: "2026-10-20", fim: "2026-11-19" });
    expect(c.lancamentos.map((l) => l.valorCentavos)).toEqual([-23000, 50000]);
  });

  it("duas contas no mesmo arquivo", () => {
    const { contas } = amostra("duas_contas.ofx");
    expect(contas.map((c) => [c.conta, c.lancamentos.length, c.lancamentos[0]!.valorCentavos])).toEqual([
      ["11111-1", 1, 10000], ["22222-2", 1, 20000],
    ]);
  });

  it("entidades HTML e tags em minúsculas", () => {
    const { contas } = lerOfx("<ofx><stmtrs><banktranlist><stmttrn><trntype>CREDIT<dtposted>20261101"
      + "<trnamt>1.00<fitid>z<memo>A &amp; B &#233; &lt;ok&gt;</stmttrn></banktranlist></stmtrs></ofx>");
    expect(contas[0]!.lancamentos[0]!.descricao).toBe("A & B é <ok>");
  });
});

describe("arquivos que não são extrato", () => {
  it("recusa com explicação", () => {
    expect(() => lerOfx("Data;Descrição;Valor\n01/11/2026;PIX;10,00")).toThrow(OfxInvalido);
    expect(() => lerOfx("<html><body>erro</body></html>")).toThrow("formato OFX");
  });

  it("OFX sem lançamentos avisa", () => {
    expect(lerOfx("<OFX><BANKMSGSRSV1></BANKMSGSRSV1></OFX>").avisos).toContain("O arquivo não tem nenhum lançamento.");
  });

  it("decodifica UTF-8 com BOM e Windows-1252", () => {
    expect(decodificarOfx(new Uint8Array([0xef, 0xbb, 0xbf, 0x41, 0xc3, 0xa7]))).toBe("Aç");
    expect(decodificarOfx(new Uint8Array([0x41, 0xe7, 0xe3]))).toBe("Açã");
  });
});
