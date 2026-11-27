// Importar nota fiscal no Edge: print colado (Ctrl+V) lido pelo OCR, PDF de texto, XML com duas notas, nota da outra
// empresa, nota repetida, pular, desfazer e a aba Notas da planilha. DANFSe FICTÍCIO (ver tests/danfse.ts).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import { DANFSE_PADRAO, type DadosDanfse, htmlDanfse } from "../tests/danfse";
import { abrir, apagarPerfil, configurar, linhasDaPlanilha } from "./ajuda";

const NOTA_NORTE: DadosDanfse = {
  ...DANFSE_PADRAO, numero: "981", emissao: "14/11/2026 16:02:10",
  prestador: { cnpj: "45.287.196/0001-85", nome: "CONSULTORIO EXEMPLO NORTE LTDA" },
  tomador: { documento: "529.982.247-25", nome: "JOANA TESTE DA SILVA" },
  valorServico: "R$ 1.250,00", valorLiquido: "R$ 1.250,00", descricao: "Tratamento de canal - dente 36",
};

const LOTE_XML = `<?xml version="1.0" encoding="UTF-8"?><ConsultarNfseResposta><ListaNfse>${[
  ["124", "2026-11-03", "200.00", "52998224725", "ANA TESTE"], ["125", "2026-11-04", "80.00", "41832976050", "BRUNO TESTE"],
].map(([n, d, v, cpf, nome]) => `<CompNfse><Nfse><InfNfse><Numero>${n}</Numero><DataEmissao>${d}T09:00:00</DataEmissao>
  <PrestadorServico><IdentificacaoPrestador><CpfCnpj><Cnpj>45287196000185</Cnpj></CpfCnpj></IdentificacaoPrestador>
  </PrestadorServico><TomadorServico><IdentificacaoTomador><CpfCnpj><Cpf>${cpf}</Cpf></CpfCnpj></IdentificacaoTomador>
  <RazaoSocial>${nome}</RazaoSocial></TomadorServico><Servico><Valores><ValorServicos>${v}</ValorServicos></Valores>
  </Servico></InfNfse></Nfse></CompNfse>`).join("")}</ListaNfse></ConsultarNfseResposta>`;

/** O DANFSe fictício como print (PNG) e como PDF de texto, feitos pelo próprio Edge. */
async function arquivosDaNota(contexto: BrowserContext, dados: DadosDanfse) {
  const p = await contexto.newPage();
  await p.setContent(htmlDanfse(dados, 1.5));
  const png = await p.locator("#nota").screenshot();
  await p.setContent(htmlDanfse(dados, 4 / 3));
  const pdf = await p.pdf({ format: "A4", printBackground: true });
  await p.close();
  return { png, pdf };
}

/** Cola uma imagem como se fosse Ctrl+V de um print. */
async function colarPrint(pagina: Page, png: Buffer) {
  await pagina.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "image.png", { type: "image/png" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt }));
  }, png.toString("base64"));
}

test("importar nota: print, PDF, XML, outra empresa, repetida, pular e desfazer", async () => {
  test.setTimeout(300_000);
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  try {
    const { contexto, pagina, externos } = await abrir(perfil);
    await configurar(pagina);
    const centro = await arquivosDaNota(contexto, DANFSE_PADRAO);
    const norte = await arquivosDaNota(contexto, NOTA_NORTE);
    const pdfCentro = join(perfil, "DANFSe 457.pdf");
    const pdfNorte = join(perfil, "DANFSe 981.pdf");
    const xml = join(perfil, "lote-novembro.xml");
    const txt = join(perfil, "anotacoes.txt");
    writeFileSync(pdfCentro, centro.pdf);
    writeFileSync(pdfNorte, norte.pdf);
    writeFileSync(xml, LOTE_XML);
    writeFileSync(txt, "não é nota");
    const conferir = pagina.getByRole("heading", { name: "Confira a nota antes de gravar" });

    // ---------------------------------------------------------------- print colado (OCR)
    await pagina.getByRole("button", { name: "Importar nota fiscal (print, PDF ou XML)" }).click();
    await expect(pagina.getByRole("heading", { name: "Importar nota fiscal" })).toBeVisible();
    await colarPrint(pagina, centro.png);
    await expect(conferir).toBeVisible({ timeout: 120_000 });
    await expect(pagina.getByRole("img", { name: "Imagem da nota fiscal que foi lida" })).toBeVisible();
    await expect(pagina.getByLabel("Nome do paciente")).toHaveValue("Carlos Eduardo Lima");
    await expect(pagina.getByLabel("CPF do paciente")).toHaveValue("418.329.760-50");
    await expect(pagina.getByLabel("Data da nota")).toHaveValue("12/11/2026");
    await expect(pagina.getByLabel("Valor total (R$)")).toHaveValue("350,00");
    await expect(pagina.getByLabel("Número da nota (se tiver)")).toHaveValue("457");
    // sem a forma de pagamento não grava: o foco vai para a lista
    await pagina.getByRole("button", { name: "Gravar nota na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByText("Escolha a forma de pagamento.")).toBeVisible();
    await expect(pagina.getByRole("radio", { name: "Pix" })).toBeFocused();
    await pagina.getByRole("radio", { name: "Pix" }).check();
    await pagina.getByRole("button", { name: "Gravar nota na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Nota gravada" })).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Notas")).length,
      { timeout: 20_000 }).toBe(2);
    const notas = await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Notas");
    expect(notas[1]!.slice(2)).toEqual(["Carlos Eduardo Lima", "418.329.760-50", "Pix", 350, "Print", "457", "Sim"]);

    // ---------------------------------------------------------------- o PDF da mesma nota: repetida
    await pagina.getByRole("button", { name: "Importar mais notas" }).click();
    await pagina.locator('input[type="file"]').setInputFiles(pdfCentro);
    await expect(conferir).toBeVisible({ timeout: 60_000 });
    await expect(pagina.getByText("Esta nota parece já ter sido gravada:")).toBeVisible();
    await expect(pagina.getByText(/tem o mesmo número de nota/)).toBeVisible();
    await expect(pagina.getByLabel("CPF do paciente")).toHaveValue("418.329.760-50");
    await pagina.getByRole("button", { name: "Cancelar" }).click();
    await expect(pagina.getByRole("heading", { name: "Importar nota fiscal" })).toBeVisible();

    // ---------------------------------------------------------------- PDF da outra empresa
    await pagina.locator('input[type="file"]').setInputFiles(pdfNorte);
    await expect(conferir).toBeVisible({ timeout: 60_000 });
    await expect(pagina.getByRole("img", { name: "Imagem da nota fiscal que foi lida" })).toBeVisible();
    await expect(pagina.getByText(/o CNPJ de quem emitiu esta nota é da empresa/)).toBeVisible();
    await expect(pagina.getByLabel("Valor total (R$)")).toHaveValue("1.250,00");
    await pagina.getByRole("button", { name: "Gravar na empresa Consultório Exemplo Norte" }).click();
    await expect(pagina.getByRole("heading", { name: /Vai para a empresa: Consultório Exemplo Norte/ })).toBeVisible();
    await expect(pagina.getByText(/o CNPJ de quem emitiu esta nota é da empresa/)).toHaveCount(0);
    await pagina.getByRole("radio", { name: "Cartão de crédito" }).check();
    await pagina.getByRole("button", { name: "Gravar nota na empresa Consultório Exemplo Norte" }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Nota gravada" })).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Norte.xlsx", "Notas")).length,
      { timeout: 20_000 }).toBe(2);
    expect((await linhasDaPlanilha(pagina, "Consultório Exemplo Norte.xlsx", "Notas"))[1]!.slice(2)).toEqual(
      ["Joana Teste da Silva", "529.982.247-25", "Cartão de crédito", 1250, "PDF da nota", "981", "Sim"]);

    // ---------------------------------------------------------------- XML com duas notas (e um arquivo que não é nota)
    await pagina.getByRole("button", { name: "Importar mais notas" }).click();
    await pagina.locator('input[type="file"]').setInputFiles([xml, txt]);
    await expect(conferir).toBeVisible({ timeout: 30_000 });
    await expect(pagina.getByText(/nota 1 de 2 deste arquivo/)).toBeVisible();
    await expect(pagina.getByText("Dados lidos do XML da nota (sem leitura de imagem).")).toBeVisible();
    await expect(pagina.getByLabel("Nome do paciente")).toHaveValue("Ana Teste");
    await pagina.getByRole("radio", { name: "Dinheiro" }).check();
    await pagina.getByRole("button", { name: "Gravar nota na empresa Consultório Exemplo Norte" }).click();
    await expect(pagina.getByText(/nota 2 de 2 deste arquivo/)).toBeVisible();
    await expect(pagina.getByLabel("Nome do paciente")).toHaveValue("Bruno Teste");
    await pagina.getByRole("button", { name: "Pular esta nota" }).click();
    await expect(pagina.getByRole("heading", { name: "✓ Nota gravada" })).toBeVisible();
    await expect(pagina.getByText("1 nota gravada · 1 pulada.")).toBeVisible();

    // ---------------------------------------------------------------- desfazer
    await pagina.getByRole("button", { name: "Desfazer a nota de Ana Teste" }).click();
    await pagina.getByRole("dialog").getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(pagina.getByText("Removida (desfeita)")).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Norte.xlsx", "Notas")).length,
      { timeout: 20_000 }).toBe(2); // só a nota do PDF

    // nada saiu do computador
    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});
