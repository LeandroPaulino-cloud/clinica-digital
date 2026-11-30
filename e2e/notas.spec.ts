// Importar nota fiscal no Edge: print colado (Ctrl+V) lido pelo OCR, PDF de texto, XML com duas notas, nota da outra
// empresa, nota repetida, pular, desfazer e a aba Notas da planilha. DANFSe FICTÍCIO (ver tests/danfse.ts).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import { DANFSE_PADRAO, type DadosDanfse, htmlDanfse } from "../tests/danfse";
import { htmlLista, LISTA_SEIS } from "../tests/lista_ficticia";
import { abrir, apagarPerfil, configurar, linhasDaPlanilha, menu } from "./ajuda";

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
    await menu(pagina, "Importar notas");
    await expect(pagina.getByRole("heading", { name: "Importar notas" })).toBeVisible();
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
    await expect(pagina.getByRole("heading", { name: "Nota gravada" })).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Notas")).length,
      { timeout: 20_000 }).toBe(2);
    const notas = await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Notas");
    expect(notas[1]!.slice(2)).toEqual(["Carlos Eduardo Lima", "418.329.760-50", "Pix", 350, "", "Autorizada", "", "Print",
      "457", "Sim"]);

    // ---------------------------------------------------------------- o PDF da mesma nota: repetida
    await pagina.getByRole("button", { name: "Importar mais notas" }).click();
    await pagina.locator('input[type="file"]').setInputFiles(pdfCentro);
    await expect(conferir).toBeVisible({ timeout: 60_000 });
    await expect(pagina.getByText("Esta nota parece já ter sido gravada:")).toBeVisible();
    await expect(pagina.getByText(/tem o mesmo número de nota/)).toBeVisible();
    await expect(pagina.getByLabel("CPF do paciente")).toHaveValue("418.329.760-50");
    await pagina.getByRole("button", { name: "Cancelar" }).click();
    await expect(pagina.getByRole("heading", { name: "Importar notas" })).toBeVisible();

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
    await expect(pagina.getByRole("heading", { name: "Nota gravada" })).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Norte.xlsx", "Notas")).length,
      { timeout: 20_000 }).toBe(2);
    expect((await linhasDaPlanilha(pagina, "Consultório Exemplo Norte.xlsx", "Notas"))[1]!.slice(2)).toEqual(
      ["Joana Teste da Silva", "529.982.247-25", "Cartão de crédito", 1250, "", "Autorizada", "", "PDF da nota", "981", "Sim"]);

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
    await expect(pagina.getByRole("heading", { name: "Nota gravada" })).toBeVisible();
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

test("print da lista do sistema: várias notas num print só, conferidas juntas", async () => {
  test.setTimeout(240_000);
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  try {
    const { contexto, pagina, externos } = await abrir(perfil);
    await configurar(pagina);
    const p = await contexto.newPage();
    await p.setViewportSize({ width: 1700, height: 500 });
    await p.setContent(htmlLista());
    const png = await p.locator("#lista").screenshot();
    if (process.env.CAPTURAS) writeFileSync(join(process.env.CAPTURAS, "lista-e2e.png"), png);
    await p.close();

    await menu(pagina, "Importar notas");
    await colarPrint(pagina, png);
    await expect(pagina.getByRole("heading", { name: "Confira as notas antes de gravar" })).toBeVisible({ timeout: 120_000 });
    await expect(pagina.getByText(/Encontrei 3 notas neste print/)).toBeVisible();
    const nota = (i: number) => pagina.getByRole("article", { name: `Nota ${i} de 3` });
    await expect(nota(1).getByLabel("Paciente")).toHaveValue("Marina Exemplo Duarte");
    await expect(nota(1).getByLabel("Valor (R$)")).toHaveValue("6.230,00");
    await expect(nota(1).getByLabel("Data")).toHaveValue("20/11/2026");
    await expect(nota(1).getByLabel("Forma de pagamento")).toHaveValue("Cartão de crédito");
    await expect(nota(1).getByLabel("Recebimento")).toHaveValue("a-receber");
    await expect(nota(1).getByLabel("Situação da nota")).toHaveValue("autorizada");
    await expect(nota(2).getByLabel("Paciente")).toHaveValue("Otávio Teste Ramos");
    await expect(nota(3).getByLabel("Paciente")).toHaveValue("Paula Fictícia Nunes");
    await expect(nota(3).getByLabel("Valor (R$)")).toHaveValue("1.400,00");
    await expect(nota(3).getByLabel("Recebimento")).toHaveValue("recebido");
    await expect(nota(3).getByLabel("Situação da nota")).toHaveValue("processando");
    await expect(nota(3).locator("header").getByText("Processando", { exact: true })).toBeVisible();
    await expect(nota(1).getByRole("img", { name: "Linha 1 do print" })).toBeVisible();

    // tira a 2ª nota e grava as outras duas
    await nota(2).getByRole("checkbox", { name: "Nota 2 de 3" }).uncheck();
    await pagina.getByRole("button", { name: "Gravar 2 notas na empresa Consultório Exemplo Centro" }).click();
    await expect(pagina.getByRole("heading", { name: "2 notas gravadas" })).toBeVisible();
    await expect(pagina.getByText("2 notas gravadas · 1 pulada.")).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Notas"))
      .slice(1).map((l) => [l[2], l[4], l[5], l[6], l[7], l[8]]), { timeout: 20_000 }).toEqual([
      ["Paula Fictícia Nunes", "Pix", 1400, "Recebido", "Processando", "Tratamento Odontológico"],
      ["Marina Exemplo Duarte", "Cartão de crédito", 6230, "A receber", "Autorizada", "Tratamento Odontológico"],
    ]);

    // o mesmo print de novo: as duas gravadas aparecem como repetidas
    await pagina.getByRole("button", { name: "Importar mais notas" }).click();
    await colarPrint(pagina, png);
    await expect(pagina.getByRole("heading", { name: "Confira as notas antes de gravar" })).toBeVisible({ timeout: 120_000 });
    await expect(nota(1).getByText(/Parece já ter sido gravada/)).toBeVisible();
    await expect(nota(2).getByText(/Parece já ter sido gravada/)).toHaveCount(0);
    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

test("print reduzido da lista com 6 notas (nomes com acento): lido pelo OCRia-nano-1, sem nada sair do site", async () => {
  test.setTimeout(240_000);
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  try {
    const { contexto, pagina, externos } = await abrir(perfil);
    await configurar(pagina);
    const p = await contexto.newPage();
    await p.setViewportSize({ width: 1700, height: 600 });
    // 60% do tamanho: letra pequena, como o print de uma tela menor
    await p.setContent(htmlLista(LISTA_SEIS).replace('<table id="lista" style="', '<table id="lista" style="zoom:0.6;'));
    const png = await p.locator("#lista").screenshot();
    await p.close();

    await menu(pagina, "Importar notas");
    const inicio = Date.now();
    await colarPrint(pagina, png);
    await expect(pagina.getByRole("heading", { name: "Confira as notas antes de gravar" })).toBeVisible({ timeout: 120_000 });
    console.log(`print reduzido lido em ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
    await expect(pagina.getByText(/Encontrei 6 notas neste print/)).toBeVisible();
    const nota = (i: number) => pagina.getByRole("article", { name: `Nota ${i} de 6` });
    const esperado = [
      ["20/11/2026", "Marina Exemplo Duarte", "6.230,00", "Cartão de crédito", "a-receber", "autorizada"],
      ["20/11/2026", "Otávio Teste Ramos", "840,00", "Cartão de crédito", "a-receber", "autorizada"],
      ["18/11/2026", "João Antônio da Conceição", "12.480,50", "Pix", "recebido", "autorizada"],
      ["14/11/2026", "Lúcia Gonçalves Araújo", "395,90", "Cartão de débito", "a-receber", "processando"],
      ["10/11/2026", "Paula Fictícia Nunes", "1.400,00", "Pix", "recebido", "processando"],
      ["03/11/2026", "Inês Brandão Simões", "2.075,00", "Dinheiro", "recebido", "autorizada"],
    ];
    for (const [i, [data, nome, valor, forma, recebimento, situacao]] of esperado.entries()) {
      const n = nota(i + 1);
      await expect(n.getByLabel("Data")).toHaveValue(data!);
      await expect(n.getByLabel("Paciente")).toHaveValue(nome!);
      await expect(n.getByLabel("Valor (R$)")).toHaveValue(valor!);
      await expect(n.getByLabel("Forma de pagamento")).toHaveValue(forma!);
      await expect(n.getByLabel("Recebimento")).toHaveValue(recebimento!);
      await expect(n.getByLabel("Situação da nota")).toHaveValue(situacao!);
    }
    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});
