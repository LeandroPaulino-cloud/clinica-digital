// Planilha .xlsx: estrutura (lida de volta com o ExcelJS) e abertura de verdade no LibreOffice Calc.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import type { Empresa, LancamentoExtrato, Nota } from "../src/dados/db";
import { gerarOds } from "../src/pasta/ods";
import { ABA_EXTRATO, ABA_NOTAS, abasDaEmpresa, gerarPlanilhaEmpresa, nomeArquivoPlanilha } from "../src/pasta/planilhas";

const empresa: Empresa = { id: 1, posicao: 1, nome: "Consultório Exemplo Centro", cnpj: "11222333000181",
  criadoEm: "", atualizadoEm: "" };

const extrato: LancamentoExtrato[] = [
  { id: 2, empresaId: 1, competencia: "2026-11", data: "2026-11-05", descricao: "PAG BOLETO ENERGIA", valorCentavos: -18990,
    tipo: "DEBIT", fitid: "F2", banco: "341", conta: "12345-6", chaveDedup: "b", posicaoNoArquivo: 1,
    arquivoOrigem: "extrato.ofx", hashArquivo: null, importadoEm: "", importacaoId: null },
  { id: 1, empresaId: 1, competencia: "2026-11", data: "2026-11-03", descricao: "PIX RECEBIDO ANA TESTE", valorCentavos: 35000,
    tipo: "CREDIT", fitid: "F1", banco: "341", conta: "12345-6", chaveDedup: "a", posicaoNoArquivo: 0,
    arquivoOrigem: "extrato.ofx", hashArquivo: null, importadoEm: "", importacaoId: null },
];

const notas: Nota[] = [
  { id: 1, empresaId: 1, competencia: "2026-11", nome: "Joana Teste da Silva", cpf: "529.982.247-25", data: "2026-11-12",
    formaPagamento: "Pix", valorCentavos: 123450, origem: "print", numeroNota: "457", arquivoOrigem: null,
    hashArquivo: null, confiancaOcr: 95, conferido: true, criadoEm: "", atualizadoEm: "", importacaoId: null,
    recebimento: "recebido", situacao: "autorizada", descricao: "Limpeza" },
];

async function abrir(buffer: ArrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

describe("planilha .xlsx", () => {
  it("tem as abas Extrato e Notas, em ordem de data e com valores certos", async () => {
    const wb = await abrir(await gerarPlanilhaEmpresa(empresa, extrato, notas));
    expect(wb.worksheets.map((w) => w.name)).toEqual([ABA_EXTRATO, ABA_NOTAS]);
    const e = wb.getWorksheet(ABA_EXTRATO)!;
    expect(e.getRow(1).values).toEqual([undefined, "Data", "Mês", "Descrição", "Valor", "Entrada ou saída", "Banco",
      "Conta", "Arquivo de origem"]);
    expect(e.getCell("C2").value).toBe("PIX RECEBIDO ANA TESTE"); // ordenado pela data
    expect(e.getCell("D2").value).toBe(350);
    expect(e.getCell("D3").value).toBe(-189.9);
    expect(e.getCell("E3").value).toBe("Saída");
    expect((e.getCell("A2").value as Date).toISOString().slice(0, 10)).toBe("2026-11-03");
    const n = wb.getWorksheet(ABA_NOTAS)!;
    expect(n.getRow(1).values).toEqual([undefined, "Data", "Mês", "Nome", "CPF", "Forma de pagamento", "Valor total",
      "Recebimento", "Situação", "Descrição", "Origem", "Nº da nota", "Conferida"]);
    expect(n.getRow(2).values).toEqual([undefined, new Date(Date.UTC(2026, 10, 12)), new Date(Date.UTC(2026, 10, 1)),
      "Joana Teste da Silva", "529.982.247-25", "Pix", 1234.5, "Recebido", "Autorizada", "Limpeza", "Print", "457", "Sim"]);
    expect(n.getCell("F2").value).toBe(1234.5);
    expect(n.getCell("D2").value).toBe("529.982.247-25");
  });

  it("planilha sem dados ainda tem os cabeçalhos", async () => {
    const wb = await abrir(await gerarPlanilhaEmpresa(empresa, [], []));
    expect(wb.getWorksheet(ABA_NOTAS)!.rowCount).toBe(1);
  });

  it("nome do arquivo seguro para o Windows", () => {
    expect(nomeArquivoPlanilha({ nome: "Clínica: Sorriso/Centro?", posicao: 1 })).toBe("Clínica- Sorriso-Centro-.xlsx");
    expect(nomeArquivoPlanilha({ nome: "CON", posicao: 1 })).toBe("CON_.xlsx");
    const todas = [{ nome: "Sorriso", posicao: 1 as const }, { nome: "sorriso ", posicao: 2 as const }];
    expect(nomeArquivoPlanilha(todas[1]!, todas)).toBe("sorriso (2).xlsx");
  });
});

// ------------------------------------------------------------------ LibreOffice Calc
const SOFFICE = ["C:\\Program Files\\LibreOffice\\program\\soffice.exe", "/usr/bin/soffice", "/usr/bin/libreoffice"]
  .find((p) => existsSync(p));

describe.skipIf(!SOFFICE)("abre no LibreOffice Calc", () => {
  it.each(["xlsx", "ods"])("as duas abas do .%s abrem e mostram os dados", async (formato) => {
    const pasta = mkdtempSync(join(tmpdir(), "clinica-lo-"));
    const xlsx = join(pasta, `Consultorio.${formato}`);
    writeFileSync(xlsx, formato === "xlsx" ? Buffer.from(await gerarPlanilhaEmpresa(empresa, extrato, notas))
      : gerarOds(abasDaEmpresa(extrato, notas), "Consultório Exemplo Centro"));
    const perfil = `file:///${join(pasta, "perfil").replace(/\\/g, "/")}`;
    // CSV de TODAS as abas (último parâmetro -1), em UTF-8 (76), valores como aparecem na tela
    const filtro = "csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,true,false,false,-1";
    execFileSync(SOFFICE!, [`-env:UserInstallation=${perfil}`, "--headless", "--convert-to", filtro, "--outdir", pasta, xlsx],
      { timeout: 120_000, stdio: "ignore" });
    const csvs = readdirSync(pasta).filter((f) => f.endsWith(".csv")).sort();
    expect(csvs).toEqual(["Consultorio-Extrato.csv", "Consultorio-Notas.csv"]);
    const ext = readFileSync(join(pasta, "Consultorio-Extrato.csv"), "utf-8").split(/\r?\n/);
    const not = readFileSync(join(pasta, "Consultorio-Notas.csv"), "utf-8").split(/\r?\n/);
    expect(ext[0]).toBe("Data,Mês,Descrição,Valor,Entrada ou saída,Banco,Conta,Arquivo de origem");
    expect(ext[1]).toMatch(/^03\/11\/2026,11\/2026,PIX RECEBIDO ANA TESTE,"?R\$ ?350[.,]00"?,Entrada,341,12345-6,extrato\.ofx$/);
    expect(ext[2]).toMatch(/^05\/11\/2026,.*PAG BOLETO ENERGIA,"?-R\$ ?189[.,]90"?,Saída/);
    expect(not[1]).toMatch(/^12\/11\/2026,11\/2026,Joana Teste da Silva,529\.982\.247-25,Pix,"?R\$ ?1[.,]234[.,]50"?,Recebido,Autorizada,Limpeza,Print,457,Sim$/);
  }, 150_000);
});
