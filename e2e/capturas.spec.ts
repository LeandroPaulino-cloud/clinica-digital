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
