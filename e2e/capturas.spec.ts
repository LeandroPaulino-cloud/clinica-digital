// Capturas de tela para revisão visual (só roda com CAPTURAS=<pasta>; não faz parte da suíte normal).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { abrir, apagarPerfil, configurar } from "./ajuda";

const destino = process.env.CAPTURAS;

test.skip(!destino, "defina CAPTURAS=<pasta> para gerar as capturas");

test("capturas da importação de extrato", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const h = new Date();
    const mes = `${h.getFullYear()}${String(h.getMonth() + 1).padStart(2, "0")}`;
    const linhas = Array.from({ length: 12 }, (_, i) =>
      `<STMTTRN><TRNTYPE>${i % 3 ? "DEBIT" : "CREDIT"}<DTPOSTED>${mes}${String(i + 2).padStart(2, "0")}<TRNAMT>${i % 3 ? "-" : ""}${(i + 1) * 37}.90<FITID>K${i}<MEMO>${i % 3 ? "PAGAMENTO FORNECEDOR EXEMPLO" : "PIX RECEBIDO PACIENTE TESTE"} ${i + 1}</STMTTRN>`).join("\n");
    const arquivo = join(perfil, "extrato.ofx");
    writeFileSync(arquivo, `<OFX><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>0237<BRANCHID>0456<ACCTID>7788-9</BANKACCTFROM><BANKTRANLIST>${linhas}</BANKTRANLIST></STMTRS></OFX>`);
    const { contexto, pagina } = await abrir(perfil);
    await configurar(pagina);
    await pagina.screenshot({ path: join(destino!, "1-inicio.png") });
    await pagina.getByRole("button", { name: "Importar extrato (.ofx ou .xlsx)" }).click();
    await pagina.screenshot({ path: join(destino!, "2-escolher.png") });
    await pagina.locator('input[type="file"]').setInputFiles(arquivo);
    await expect(pagina.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
    await pagina.screenshot({ path: join(destino!, "3-previa.png"), fullPage: true });
    await pagina.getByRole("button", { name: /^Importar na empresa/ }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Extrato importado" })).toBeVisible();
    await pagina.screenshot({ path: join(destino!, "4-resultado.png") });
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

test("capturas da importação de planilha .xlsx", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const h = new Date();
    const d = (dia: number) => new Date(Date.UTC(h.getFullYear(), h.getMonth(), dia));
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Extrato").addRows([
      ["Bradesco - Extrato"], ["Agência: 0456", "Conta: 7788-9"],
      ["Data", "Lançamento", "Dcto.", "Crédito (R$)", "Débito (R$)", "Saldo (R$)"],
      [d(1), "SALDO ANTERIOR", null, null, null, 1000],
      [d(2), "TRANSFERENCIA PIX", "123", 1200, null, 2200], [null, "REM: PACIENTE TESTE", null, null, null, null],
      [d(3), "TARIFA BANCARIA", null, null, 12.9, 2187.1], [d(4), "PAGAMENTO FORNECEDOR EXEMPLO", null, null, 450, 1737.1],
    ]);
    const arquivo = join(perfil, "extrato.xlsx");
    writeFileSync(arquivo, new Uint8Array(await wb.xlsx.writeBuffer()));
    const { contexto, pagina } = await abrir(perfil);
    await configurar(pagina);
    await pagina.getByRole("button", { name: "Importar extrato (.ofx ou .xlsx)" }).click();
    const errado = join(perfil, "extrato.xls");
    writeFileSync(errado, "x");
    await pagina.locator('input[type="file"]').setInputFiles(errado);
    await expect(pagina.getByRole("alert")).toBeVisible();
    await pagina.screenshot({ path: join(destino!, "5-formato-xls.png") });
    await pagina.locator('input[type="file"]').setInputFiles(arquivo);
    await expect(pagina.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
    await pagina.screenshot({ path: join(destino!, "6-previa-xlsx.png"), fullPage: true });
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

test("capturas da importação de nota fiscal", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const { contexto, pagina } = await abrir(perfil);
    await configurar(pagina);
    const { DANFSE_PADRAO, htmlDanfse } = await import("../tests/danfse");
    const p = await contexto.newPage();
    await p.setContent(htmlDanfse({ ...DANFSE_PADRAO, valorServico: "R$ 400,00", descontoIncondicionado: "R$ 50,00" }, 1.5));
    const png = await p.locator("#nota").screenshot();
    await p.setContent(htmlDanfse({ ...DANFSE_PADRAO, numero: "981",
      prestador: { cnpj: "45.287.196/0001-85", nome: "CONSULTORIO EXEMPLO NORTE LTDA" } }, 4 / 3));
    const pdf = join(perfil, "DANFSe 981.pdf");
    writeFileSync(pdf, await p.pdf({ format: "A4", printBackground: true }));
    await p.close();

    await pagina.getByRole("button", { name: "Importar nota fiscal (print, PDF ou XML)" }).click();
    await pagina.screenshot({ path: join(destino!, "7-nota-escolher.png") });
    await pagina.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "image.png", { type: "image/png" }));
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt }));
    }, png.toString("base64"));
    await expect(pagina.getByRole("heading", { name: "Confira a nota antes de gravar" })).toBeVisible({ timeout: 120_000 });
    await pagina.screenshot({ path: join(destino!, "8-nota-conferir.png") });
    await pagina.getByRole("button", { name: /^Gravar nota/ }).click();
    await pagina.screenshot({ path: join(destino!, "9-nota-erro-forma.png"), fullPage: true });
    await pagina.getByRole("radio", { name: "Pix" }).check();
    await pagina.getByRole("button", { name: /^Gravar nota/ }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Nota gravada" })).toBeVisible();
    await pagina.screenshot({ path: join(destino!, "10-nota-fim.png") });
    await pagina.getByRole("button", { name: "Importar mais notas" }).click();
    await pagina.locator('input[type="file"]').setInputFiles(pdf);
    await expect(pagina.getByRole("heading", { name: "Confira a nota antes de gravar" })).toBeVisible({ timeout: 60_000 });
    await pagina.screenshot({ path: join(destino!, "11-nota-outra-empresa.png"), fullPage: true });
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

/** Extrato fictício com lançamentos nos últimos 7 meses (para o gráfico). */
function extratoVariosMeses(pasta: string): string {
  const h = new Date();
  const linhas: string[] = [];
  for (let k = 6; k >= 0; k--) {
    const d = new Date(h.getFullYear(), h.getMonth() - k, 1);
    const mes = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
    const ent = [1800, 2400, 2100, 3200, 2800, 3500, 1550][6 - k]!;
    const sai = [900, 1300, 2600, 1500, 1700, 1900, 190][6 - k]!;
    linhas.push(`<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${mes}05<TRNAMT>${ent}.00<FITID>E${k}<MEMO>PIX RECEBIDO PACIENTE TESTE</STMTTRN>`);
    linhas.push(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${mes}10<TRNAMT>-${sai}.90<FITID>S${k}<MEMO>PAGAMENTO FORNECEDOR EXEMPLO</STMTTRN>`);
  }
  const arquivo = join(pasta, "extrato-meses.ofx");
  writeFileSync(arquivo, `<OFX><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>0341<BRANCHID>1234<ACCTID>12345-6</BANKACCTFROM><BANKTRANLIST>${linhas.join("\n")}</BANKTRANLIST></STMTRS></OFX>`);
  return arquivo;
}

test("capturas do painel, histórico e exportação", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const { contexto, pagina } = await abrir(perfil);
    await configurar(pagina);
    await pagina.getByRole("button", { name: "Importar extrato (.ofx ou .xlsx)" }).click();
    await pagina.locator('input[type="file"]').setInputFiles(extratoVariosMeses(perfil));
    await pagina.getByRole("button", { name: /^Importar na empresa/ }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Extrato importado" })).toBeVisible();
    await pagina.getByRole("button", { name: "Voltar ao início" }).last().click();
    await pagina.locator(".notificacao button").evaluateAll((bs) => bs.forEach((b) => (b as HTMLButtonElement).click()));
    await pagina.getByRole("heading", { name: /Resumo de/ }).scrollIntoViewIfNeeded();
    await pagina.screenshot({ path: join(destino!, "12-painel.png"), fullPage: true });
    await pagina.locator("g.mes").nth(8).hover();
    await pagina.screenshot({ path: join(destino!, "13-painel-dica.png") });
    await pagina.getByRole("button", { name: "Ver como tabela" }).click();
    await pagina.screenshot({ path: join(destino!, "14-painel-tabela.png"), fullPage: true });
    await pagina.getByRole("button", { name: "Histórico de todos os meses" }).click();
    await pagina.screenshot({ path: join(destino!, "15-historico.png"), fullPage: true });
    await pagina.getByRole("button", { name: /^Ver / }).first().click();
    await pagina.screenshot({ path: join(destino!, "16-historico-mes.png"), fullPage: true });
    await pagina.getByRole("button", { name: "Voltar ao início" }).last().click();
    await pagina.getByRole("button", { name: "Exportar planilha (.xlsx ou .ods)" }).click();
    await pagina.getByRole("radio", { name: "Um mês só" }).check();
    await pagina.screenshot({ path: join(destino!, "17-exportar.png"), fullPage: true });
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

test("capturas do visual novo", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const { contexto, pagina } = await abrir(perfil);
    await configurar(pagina);
    const h = new Date();
    const dia = (d: number) => `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const notas = [["301", "52998224725", "ANA PAULA TESTE", "350.00", 1], ["302", "41832976050", "BRUNO EXEMPLO", "180.00", 1],
      ["303", "52998224725", "CARLA DE SOUZA TESTE", "1200.00", 1]];
    const xml = join(perfil, "notas.xml");
    writeFileSync(xml, `<ListaNfse>${notas.map(([n, cpf, nome, v, d]) => `<CompNfse><Nfse><InfNfse><Numero>${n}</Numero>
      <DataEmissao>${dia(Number(d))}T09:00:00</DataEmissao><PrestadorServico><IdentificacaoPrestador><Cnpj>11222333000181</Cnpj>
      </IdentificacaoPrestador></PrestadorServico><TomadorServico><IdentificacaoTomador><CpfCnpj><Cpf>${cpf}</Cpf></CpfCnpj>
      </IdentificacaoTomador><RazaoSocial>${nome}</RazaoSocial></TomadorServico><Servico><Valores><ValorServicos>${v}</ValorServicos>
      </Valores></Servico></InfNfse></Nfse></CompNfse>`).join("")}</ListaNfse>`);
    await pagina.getByRole("button", { name: "Importar extrato" }).first().click();
    await pagina.locator('input[type="file"]').setInputFiles(extratoVariosMeses(perfil));
    await pagina.getByRole("button", { name: /^Importar na empresa/ }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Extrato importado" })).toBeVisible();
    await pagina.getByRole("button", { name: "Importar notas" }).first().click();
    await pagina.locator('input[type="file"]').setInputFiles(xml);
    for (const forma of ["Pix", "Cartão de crédito", "Dinheiro"]) {
      await expect(pagina.getByRole("heading", { name: "Confira a nota antes de gravar" })).toBeVisible();
      await pagina.getByRole("radio", { name: forma }).check();
      await pagina.getByRole("button", { name: /^Gravar nota/ }).click();
    }
    await expect(pagina.getByRole("heading", { name: /notas gravadas/ })).toBeVisible();
    await pagina.getByRole("button", { name: "Painel" }).click();
    await pagina.locator(".notificacao button").evaluateAll((bs) => bs.forEach((b) => (b as HTMLButtonElement).click()));
    await pagina.setViewportSize({ width: 1440, height: 960 });
    await pagina.mouse.move(0, 0);
    await pagina.screenshot({ path: join(destino!, "20-painel.png") });
    await pagina.screenshot({ path: join(destino!, "21-painel-inteiro.png"), fullPage: true });
    await pagina.locator("g.mes").nth(9).hover();
    await pagina.screenshot({ path: join(destino!, "22-painel-dica.png") });
    await pagina.getByRole("button", { name: "Tabela", exact: true }).click();
    await pagina.locator(".cartao").nth(0).screenshot({ path: join(destino!, "23-painel-tabela.png") });
    await pagina.getByRole("button", { name: /Consultório Exemplo Norte, CNPJ/ }).click();
    await pagina.mouse.move(0, 0);
    await pagina.screenshot({ path: join(destino!, "24-outra-empresa.png") });
    await pagina.getByRole("button", { name: "Importar notas" }).first().click();
    await pagina.screenshot({ path: join(destino!, "25-importar-notas-antes.png") });
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});
