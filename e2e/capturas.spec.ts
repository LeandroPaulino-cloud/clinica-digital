// Capturas de tela para revisão visual (só roda com CAPTURAS=<pasta>; não faz parte da suíte normal).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { abrir, apagarPerfil, configurar, menu } from "./ajuda";

const destino = process.env.CAPTURAS;

test.skip(!destino, "defina CAPTURAS=<pasta> para gerar as capturas");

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

test("capturas das telas refeitas", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const { contexto, pagina } = await abrir(perfil);
    await pagina.setViewportSize({ width: 1440, height: 960 });
    const foto = async (nome: string, inteira = false) => {
      await pagina.locator(".notificacao button").evaluateAll((bs) => bs.forEach((b) => (b as HTMLButtonElement).click()));
      await pagina.mouse.move(0, 0);
      await pagina.screenshot({ path: join(destino!, nome), fullPage: inteira });
    };
    await expect(pagina.getByRole("heading", { name: "Bem-vindo à Clínica Digital!" })).toBeVisible();
    await foto("30-primeiro-uso.png");
    await configurar(pagina);
    await menu(pagina, "Importar extrato");
    await foto("31-extrato-escolher.png");
    await pagina.locator('input[type="file"]').setInputFiles(extratoVariosMeses(perfil));
    await expect(pagina.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
    await foto("32-extrato-previa.png", true);
    await pagina.getByRole("button", { name: /^Importar na empresa/ }).click();
    await expect(pagina.getByRole("heading", { name: "Extrato importado" })).toBeVisible();
    await foto("33-extrato-resultado.png");

    const { DANFSE_PADRAO, htmlDanfse } = await import("../tests/danfse");
    const p = await contexto.newPage();
    await p.setContent(htmlDanfse({ ...DANFSE_PADRAO, valorServico: "R$ 400,00", descontoIncondicionado: "R$ 50,00" }, 1.5));
    const png = await p.locator("#nota").screenshot();
    await p.close();
    await menu(pagina, "Importar notas");
    await foto("34-notas-escolher.png");
    await pagina.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "image.png", { type: "image/png" }));
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt }));
    }, png.toString("base64"));
    await expect(pagina.getByRole("heading", { name: "Confira a nota antes de gravar" })).toBeVisible({ timeout: 120_000 });
    await foto("35-nota-conferir.png");
    await pagina.getByRole("radio", { name: "Pix" }).check();
    await pagina.getByRole("button", { name: /^Gravar nota/ }).click();
    await expect(pagina.getByRole("heading", { name: "Nota gravada" })).toBeVisible();
    await foto("36-nota-fim.png");

    await menu(pagina, "Histórico");
    await foto("37-historico.png");
    await pagina.getByRole("button", { name: /^Ver / }).first().click();
    await foto("38-historico-mes.png");
    await pagina.getByRole("button", { name: /^Corrigir a nota/ }).first().click();
    await foto("39-corrigir.png");
    await pagina.keyboard.press("Escape");
    await menu(pagina, "Exportar");
    await foto("40-exportar.png");
    await pagina.getByRole("button", { name: "Configurações" }).click();
    await foto("41-configuracoes.png", true);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

test("captura da conferência de várias notas", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const { contexto, pagina } = await abrir(perfil);
    await pagina.setViewportSize({ width: 1440, height: 960 });
    await configurar(pagina);
    const { htmlLista } = await import("../tests/lista_ficticia");
    const p = await contexto.newPage();
    await p.setViewportSize({ width: 1700, height: 500 });
    await p.setContent(htmlLista());
    const png = await p.locator("#lista").screenshot();
    await p.close();
    await menu(pagina, "Importar notas");
    await pagina.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "image.png", { type: "image/png" }));
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt }));
    }, png.toString("base64"));
    await expect(pagina.getByRole("heading", { name: "Confira as notas antes de gravar" })).toBeVisible({ timeout: 120_000 });
    await pagina.locator(".notificacao button").evaluateAll((bs) => bs.forEach((b) => (b as HTMLButtonElement).click()));
    await pagina.screenshot({ path: join(destino!, "50-lote.png"), fullPage: true });
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});
