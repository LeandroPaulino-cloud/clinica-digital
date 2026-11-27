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

/** Notas fictícias gravadas direto no banco do navegador (sem passar pela leitura), em vários meses. */
async function notasNoBanco(pagina: import("@playwright/test").Page): Promise<void> {
  await pagina.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, erro) => {
      const r = indexedDB.open("clinica-digital");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    });
    const empresas = await new Promise<{ id: number; posicao: number }[]>((ok) => {
      const r = db.transaction("empresas").objectStore("empresas").getAll();
      r.onsuccess = () => ok(r.result);
    });
    const id = (pos: number) => empresas.find((e) => e.posicao === pos)!.id;
    const h = new Date();
    const formas = ["Pix", "Cartão de crédito", "Cartão de crédito", "Pix", "Dinheiro", "Cartão de débito", "Convênio", "Pix"];
    const nomes = ["Ana Exemplo", "Bruno Teste", "Carla Fictícia", "Diego Exemplo", "Elisa Teste", "Fábio Fictício",
      "Gina Exemplo", "Hugo Teste", "Iara Fictícia", "João Exemplo"];
    const notas: Record<string, unknown>[] = [];
    let semente = 7;
    const sorteio = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
    for (let k = 6; k >= 0; k--) {
      const d = new Date(h.getFullYear(), h.getMonth() - k, 1);
      const comp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const quantas = 5 + Math.floor(sorteio() * 4);
      for (let j = 0; j < quantas; j++) {
        const dia = String(2 + j * 3).padStart(2, "0");
        const atual = k === 0;
        notas.push({ empresaId: id(1), competencia: comp, nome: nomes[(j + k) % nomes.length], cpf: null,
          data: `${comp}-${dia}`, formaPagamento: formas[(j + k) % formas.length],
          valorCentavos: Math.round((180 + sorteio() * 1400) * 100 / 10) * 10, origem: "print", numeroNota: null,
          arquivoOrigem: "lista.png", hashArquivo: null, confiancaOcr: 90, conferido: true, criadoEm: new Date().toISOString(),
          atualizadoEm: new Date().toISOString(), importacaoId: null,
          recebimento: atual && j % 2 === 0 ? "a-receber" : "recebido",
          situacao: atual && j >= quantas - 2 ? "processando" : atual && j === 1 ? "cancelada" : "autorizada",
          descricao: "Tratamento Odontológico" });
      }
      notas.push({ empresaId: id(2), competencia: comp, nome: "Lia Exemplo", cpf: null, data: `${comp}-15`,
        formaPagamento: "Pix", valorCentavos: 45000, origem: "xml", numeroNota: null, arquivoOrigem: null, hashArquivo: null,
        confiancaOcr: null, conferido: true, criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString(),
        importacaoId: null, recebimento: null, situacao: "autorizada", descricao: null });
    }
    await new Promise<void>((ok) => {
      const tx = db.transaction("notas", "readwrite");
      for (const n of notas) tx.objectStore("notas").add(n);
      tx.oncomplete = () => ok();
    });
    db.close();
  });
  await pagina.reload();
}

test("capturas do painel", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-cap-"));
  try {
    const { contexto, pagina } = await abrir(perfil);
    await configurar(pagina);
    await menu(pagina, "Importar extrato");
    await pagina.locator('input[type="file"]').setInputFiles(extratoVariosMeses(perfil));
    await pagina.getByRole("button", { name: /^Importar na empresa/ }).click();
    await expect(pagina.getByRole("heading", { name: "Extrato importado" })).toBeVisible();
    await notasNoBanco(pagina);
    await pagina.setViewportSize({ width: 1440, height: 960 });
    const foto = async (nome: string, inteira = false) => {
      await pagina.locator(".notificacao button").evaluateAll((bs) => bs.forEach((b) => (b as HTMLButtonElement).click()));
      await pagina.mouse.move(0, 0);
      await pagina.screenshot({ path: join(destino!, nome), fullPage: inteira });
    };
    await expect(pagina.getByRole("heading", { name: /^Resumo de/ })).toBeVisible();
    await foto("20-painel.png");
    await foto("21-painel-inteiro.png", true);
    await pagina.getByLabel("Valor da compra (R$)").fill("18.000,00");
    await pagina.getByLabel("Parcelas").fill("12");
    await pagina.getByLabel("Juros ao mês (%)").fill("1,5");
    await pagina.locator("#titulo-simulador").scrollIntoViewIfNeeded();
    await foto("22-simulador.png");
    await pagina.getByRole("group", { name: "Estilo do gráfico de faturamento e resultado" }).getByRole("button", { name: "Linhas" }).click();
    await pagina.getByRole("group", { name: "Estilo do gráfico de entradas e saídas" }).getByRole("button", { name: "Área" }).click();
    await pagina.getByRole("group", { name: "Estilo do gráfico de formas de pagamento" }).getByRole("button", { name: "Rosca" }).click();
    await pagina.getByRole("group", { name: "Estilo do gráfico de recebimento" }).getByRole("button", { name: "Rosca" }).click();
    await pagina.locator("#titulo-g-faturamento").scrollIntoViewIfNeeded();
    await foto("23-estilos.png");
    await pagina.locator("section").filter({ has: pagina.locator("#titulo-g-faturamento") }).locator("g.mes").nth(4).hover();
    await pagina.locator("section").filter({ has: pagina.locator("#titulo-g-faturamento") })
      .screenshot({ path: join(destino!, "24-dica.png") });
    await pagina.getByRole("group", { name: "Período" }).getByRole("button", { name: "6 meses" }).click();
    await pagina.getByRole("group", { name: "Empresa do painel" }).getByRole("button", { name: "As duas somadas" }).click();
    await pagina.evaluate(() => window.scrollTo(0, 0));
    await foto("25-duas-6-meses.png", true);
    await pagina.setViewportSize({ width: 1280, height: 900 });
    await foto("26-painel-1280.png", true);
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
