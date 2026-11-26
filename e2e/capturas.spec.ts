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
    await pagina.getByRole("button", { name: "Importar extrato (.ofx)" }).click();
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
