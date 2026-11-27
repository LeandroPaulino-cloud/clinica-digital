// Importar extrato (.ofx e planilha .xlsx) no Edge: prévia, gravação, planilha, repetidos, desfazer e proteção de empresa errada.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { abrir, apagarPerfil, configurar, linhasDaPlanilha } from "./ajuda";

// Extrato fictício com datas do mês atual (para aparecer no resumo do mês da tela inicial).
function extratoDoMes(pasta: string): string {
  const h = new Date();
  const mes = `${h.getFullYear()}${String(h.getMonth() + 1).padStart(2, "0")}`;
  const ofx = `OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nCHARSET:1252\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>BRL<BANKACCTFROM><BANKID>0341<BRANCHID>1234<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>${mes}01<DTEND>${mes}28
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${mes}02<TRNAMT>350.00<FITID>E1<MEMO>PIX RECEBIDO ANA TESTE</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${mes}03<TRNAMT>-189.90<FITID>E2<MEMO>PAG BOLETO ENERGIA</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${mes}04<TRNAMT>1200.00<FITID>E3<MEMO>TED RECEBIDA JOAO EXEMPLO</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const arquivo = join(pasta, "extrato-teste.ofx");
  writeFileSync(arquivo, ofx, "latin1");
  return arquivo;
}

test("importar extrato: prévia, planilha, repetidos, desfazer e empresa errada", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  const arquivo = extratoDoMes(perfil);
  try {
    const { contexto, pagina, externos } = await abrir(perfil);
    await configurar(pagina);
    const importarArquivo = async () => {
      await pagina.locator('input[type="file"]').setInputFiles(arquivo);
      await expect(pagina.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
    };

    // ---------------------------------------------------------------- prévia e importação
    await pagina.getByRole("button", { name: "Importar extrato (.ofx ou .xlsx)" }).click();
    await importarArquivo();
    await expect(pagina.getByRole("heading", { name: /Vai para a empresa: Consultório Exemplo Centro/ })).toBeVisible();
    await expect(pagina.getByRole("heading", { name: "Itaú (341) · Agência 1234 · Conta 12345-6" })).toBeVisible();
    await expect(pagina.getByText("R$ 1.550,00")).toBeVisible(); // entradas
    await expect(pagina.getByText("-R$ 189,90").first()).toBeVisible(); // saídas
    await pagina.getByRole("button", { name: "Importar na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Extrato importado" })).toBeVisible();
    await expect(pagina.getByText("3 lançamentos novos, 0 já existiam.")).toBeVisible();

    // a planilha da empresa na pasta recebeu os lançamentos
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Extrato")).length,
      { timeout: 20_000 }).toBe(4); // cabeçalho + 3
    const linhas = await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Extrato");
    expect(linhas.slice(1).map((l) => [l[2], l[3], l[4]])).toEqual([
      ["PIX RECEBIDO ANA TESTE", 350, "Entrada"], ["PAG BOLETO ENERGIA", -189.9, "Saída"],
      ["TED RECEBIDA JOAO EXEMPLO", 1200, "Entrada"],
    ]);

    // ---------------------------------------------------------------- desfazer
    await pagina.getByRole("button", { name: "Desfazer esta importação" }).click();
    await pagina.getByRole("dialog").getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(pagina.getByText(/Importação desfeita: 3 lançamentos removidos/)).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Extrato")).length,
      { timeout: 20_000 }).toBe(1);

    // ---------------------------------------------------------------- importar de novo e repetir (nada entra duas vezes)
    await importarArquivo();
    await pagina.getByRole("button", { name: "Importar na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByText("3 lançamentos novos, 0 já existiam.")).toBeVisible();
    await pagina.getByRole("button", { name: "Importar outro extrato" }).click();
    await importarArquivo();
    await expect(pagina.getByText(/Este mesmo arquivo já foi importado em/)).toBeVisible();
    await pagina.getByRole("button", { name: "Importar na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByText("0 lançamentos novos, 3 já existiam.")).toBeVisible();

    // o resumo do mês na tela inicial mostra os valores
    await pagina.getByRole("button", { name: "Voltar ao início" }).first().click();
    await expect(pagina.locator(".indicador").filter({ hasText: "Entradas no extrato" })).toContainText("R$ 1.550,00");
    await expect(pagina.locator(".indicador").filter({ hasText: "Saldo do mês" })).toContainText("R$ 1.360,10");

    // ---------------------------------------------------------------- proteção: mesma conta na outra empresa
    await pagina.getByRole("button", { name: /Consultório Exemplo Norte, CNPJ/ }).click();
    await pagina.getByRole("button", { name: "Importar extrato (.ofx ou .xlsx)" }).click();
    await importarArquivo();
    await expect(pagina.getByText(/esta conta já foi importada na empresa/)).toBeVisible();
    const botao = pagina.getByRole("button", { name: "Importar na empresa Consultório Exemplo Norte" });
    await expect(botao).toBeDisabled();
    await pagina.getByLabel("Confirmo que esta conta é da empresa Consultório Exemplo Norte").check();
    await expect(botao).toBeEnabled();
    // trocar o destino para a empresa certa ali mesmo: o aviso some
    await pagina.getByRole("region", { name: /Vai para a empresa/ }).getByRole("button", { name: /Consultório Exemplo Centro, CNPJ/ }).click();
    await expect(pagina.getByText(/esta conta já foi importada na empresa/)).toHaveCount(0);
    await expect(pagina.locator(".faixa")).toContainText("Consultório Exemplo Centro");

    // arquivo errado
    await pagina.getByRole("button", { name: "Cancelar" }).click();
    const errado = join(perfil, "planilha.csv");
    writeFileSync(errado, "Data;Valor\n01/11/2026;10,00");
    await pagina.locator('input[type="file"]').setInputFiles(errado);
    await expect(pagina.getByRole("alert")).toContainText("Este arquivo é .csv");

    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

// Planilha .xlsx fictícia no jeito de um banco (título, agência e conta antes da tabela), com datas do mês atual.
async function planilhaDoMes(pasta: string): Promise<string> {
  const h = new Date();
  const d = (dia: number) => new Date(Date.UTC(h.getFullYear(), h.getMonth(), dia));
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Extrato");
  ws.addRows([
    ["Itaú Unibanco - Extrato de conta corrente"], ["Agência: 1234", "Conta: 12345-6"], [],
    ["Data", "Lançamento", "Valor (R$)", "Saldo (R$)"],
    [d(1), "SALDO ANTERIOR", null, 1000],
    [d(2), "PIX RECEBIDO ANA TESTE", 350, 1350],
    [d(3), "PAG BOLETO ENERGIA", -189.9, 1160.1],
    [d(4), "TED RECEBIDA JOAO EXEMPLO", 1200, 2360.1],
  ]);
  const arquivo = join(pasta, "extrato-teste.xlsx");
  writeFileSync(arquivo, new Uint8Array(await wb.xlsx.writeBuffer()));
  return arquivo;
}

test("importar extrato em planilha .xlsx e avisar quando o mesmo extrato vem depois em .ofx", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  try {
    const xlsx = await planilhaDoMes(perfil);
    const ofx = extratoDoMes(perfil);
    const { contexto, pagina, externos } = await abrir(perfil);
    await configurar(pagina);

    await pagina.getByRole("button", { name: "Importar extrato (.ofx ou .xlsx)" }).click();
    await pagina.locator('input[type="file"]').setInputFiles(xlsx);
    await expect(pagina.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
    await expect(pagina.getByText("Como a planilha foi lida")).toBeVisible();
    await expect(pagina.getByText(/Aba “Extrato”: 3 lançamentos\. Colunas usadas: data “Data”, descrição “Lançamento”, valor “Valor \(R\$\)”/))
      .toBeVisible();
    await expect(pagina.getByRole("heading", { name: "Itaú (341) · Agência 1234 · Conta 12345-6" })).toBeVisible();
    await expect(pagina.getByText("R$ 1.550,00")).toBeVisible();
    await pagina.getByRole("button", { name: "Importar na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByText("3 lançamentos novos, 0 já existiam.")).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Extrato")).length,
      { timeout: 20_000 }).toBe(4);

    // o mesmo extrato em .ofx: não tem como saber que são os mesmos lançamentos, então avisa
    await pagina.getByRole("button", { name: "Importar outro extrato" }).click();
    await pagina.locator('input[type="file"]').setInputFiles(ofx);
    await expect(pagina.getByText(/3 lançamentos deste arquivo têm a mesma data e o mesmo valor/)).toBeVisible();

    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});
