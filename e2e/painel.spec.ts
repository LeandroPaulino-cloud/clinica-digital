// Painel, histórico por mês e exportação no Edge: indicadores, leitura rápida, período, gráficos (escolher mês, estilo
// lembrado, tabela), simulador de compra, as duas empresas somadas, corrigir e excluir nota, exportar .xlsx e .ods,
// desfazer importação pelo histórico. Dados fictícios.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

import { NOMES_MESES, ultimosMeses } from "../src/regras/meses";
import { nomeDoPeriodo } from "../src/regras/painel";
import { abrir, apagarPerfil, bytesDoArquivo, configurar, linhasDaPlanilha, menu } from "./ajuda";

const h = new Date();
const comp = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
const atual = comp(h);
const anteriorData = new Date(h.getFullYear(), h.getMonth() - 1, 1);
const anterior = comp(anteriorData);
const nome = (d: Date) => `${NOMES_MESES[d.getMonth()]} de ${d.getFullYear()}`;
const titulo = (d: Date) => nome(d).charAt(0).toUpperCase() + nome(d).slice(1);
const iso = (c: string, dia: string) => `${c.slice(0, 4)}-${c.slice(4)}-${dia}`;
const br = (c: string, dia: string) => `${dia}/${c.slice(4)}/${c.slice(0, 4)}`;

const OFX = `<OFX><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>0341<BRANCHID>1234<ACCTID>12345-6</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${anterior}15<TRNAMT>3000.00<FITID>P1<MEMO>PIX RECEBIDO PACIENTE A</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${anterior}15<TRNAMT>-500.00<FITID>P2<MEMO>ALUGUEL EXEMPLO</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${atual}01<TRNAMT>1000.00<FITID>A1<MEMO>PIX RECEBIDO PACIENTE B</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${atual}01<TRNAMT>-200.00<FITID>A2<MEMO>MATERIAL EXEMPLO</STMTTRN>
</BANKTRANLIST></STMTRS></OFX>`;

const XML = `<ListaNfse>${[["301", "52998224725", "ANA TESTE", "200.00"], ["302", "41832976050", "BRUNO TESTE", "80.00"]]
  .map(([n, cpf, nomeT, v]) => `<CompNfse><Nfse><InfNfse><Numero>${n}</Numero><DataEmissao>${iso(atual, "01")}T09:00:00</DataEmissao>
  <PrestadorServico><IdentificacaoPrestador><Cnpj>11222333000181</Cnpj></IdentificacaoPrestador></PrestadorServico>
  <TomadorServico><IdentificacaoTomador><CpfCnpj><Cpf>${cpf}</Cpf></CpfCnpj></IdentificacaoTomador><RazaoSocial>${nomeT}</RazaoSocial>
  </TomadorServico><Servico><Valores><ValorServicos>${v}</ValorServicos></Valores></Servico></InfNfse></Nfse></CompNfse>`)
  .join("")}</ListaNfse>`;

test("painel, histórico (corrigir, excluir, desfazer) e exportar .xlsx e .ods", async () => {
  test.setTimeout(180_000);
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  try {
    const { contexto, pagina, externos } = await abrir(perfil);
    await configurar(pagina);
    const ofx = join(perfil, "extrato.ofx");
    const xml = join(perfil, "notas.xml");
    writeFileSync(ofx, OFX);
    writeFileSync(xml, XML);
    const indicador = (id: string) => pagina.locator(`[data-indicador="${id}"]`);
    const estilo = (grafico: string) => pagina.getByRole("group", { name: `Estilo do gráfico de ${grafico}` });

    // ---------------------------------------------------------------- dados: extrato de 2 meses e 2 notas
    await menu(pagina, "Importar extrato");
    await pagina.locator('input[type="file"]').setInputFiles(ofx);
    await pagina.getByRole("button", { name: /^Importar na empresa/ }).click();
    await expect(pagina.getByRole("heading", { name: "Extrato importado" })).toBeVisible();
    await menu(pagina, "Painel");
    await menu(pagina, "Importar notas");
    await pagina.locator('input[type="file"]').setInputFiles(xml);
    for (const forma of ["Pix", "Dinheiro"]) {
      await expect(pagina.getByRole("heading", { name: "Confira a nota antes de gravar" })).toBeVisible();
      await pagina.getByRole("radio", { name: forma }).check();
      await pagina.getByRole("button", { name: /^Gravar nota/ }).click();
    }
    await expect(pagina.getByRole("heading", { name: "2 notas gravadas" })).toBeVisible();
    await menu(pagina, "Painel");

    // ---------------------------------------------------------------- painel: indicadores e leitura rápida
    await expect(pagina.getByRole("heading", { name: `Resumo de ${nome(h)}` })).toBeVisible();
    await expect(indicador("faturamento")).toContainText("R$ 280,00");
    await expect(indicador("faturamento")).toContainText("2 notas");
    await expect(indicador("recebido")).toContainText("R$ 280,00 sem informação"); // notas do XML não dizem
    await expect(indicador("resultado")).toContainText("R$ 800,00");
    await expect(indicador("resultado")).toContainText("Margem de 80% sobre as entradas");
    await expect(indicador("resultado")).toContainText(new RegExp(`−68%\\s*vs\\. ${NOMES_MESES[anteriorData.getMonth()]}`));
    await expect(indicador("ticket")).toContainText("R$ 140,00");
    await expect(indicador("pacientes")).toContainText("2");
    await expect(pagina.getByText(`Faturamento de R$ 280,00 em ${nome(h)}.`)).toBeVisible();
    await expect(pagina.getByText("Pix respondeu por 71% do faturamento.")).toBeVisible();

    // ---------------------------------------------------------------- gráfico: escolher o mês, período de 3 meses
    await pagina.getByRole("button", { name: new RegExp(`^${titulo(anteriorData)}: entradas R\\$ 3\\.000,00, saídas R\\$ 500,00`) })
      .click();
    await expect(pagina.getByRole("heading", { name: `Resumo de ${nome(anteriorData)}` })).toBeVisible();
    await expect(indicador("resultado")).toContainText("R$ 2.500,00");
    await pagina.getByRole("button", { name: /^Próximo mês/ }).click();
    await expect(pagina.getByRole("heading", { name: `Resumo de ${nome(h)}` })).toBeVisible();
    await pagina.getByRole("group", { name: "Período" }).getByRole("button", { name: "3 meses" }).click();
    const tres = ultimosMeses(`${atual.slice(0, 4)}-${atual.slice(4)}`, 3);
    await expect(pagina.getByRole("heading", { name: `Resumo de ${nomeDoPeriodo(tres)}` })).toBeVisible();
    await expect(indicador("resultado")).toContainText("R$ 3.300,00");
    await pagina.getByRole("group", { name: "Período" }).getByRole("button", { name: "Mês" }).click();

    // ---------------------------------------------------------------- estilo do gráfico (lembrado) e tabela
    await estilo("entradas e saídas").getByRole("button", { name: "Tabela" }).click();
    await expect(pagina.getByRole("row", { name: new RegExp(`${titulo(anteriorData)} R\\$ 3\\.000,00 R\\$ 500,00`) }))
      .toBeVisible();
    await estilo("formas de pagamento").getByRole("button", { name: "Rosca" }).click();
    await expect(pagina.getByRole("img", { name: /^Faturamento por forma de pagamento: Pix R\$ 200,00 \(71%\)/ }))
      .toBeVisible();
    await pagina.reload();
    await expect(estilo("entradas e saídas").getByRole("button", { name: "Tabela" })).toHaveAttribute("aria-pressed", "true");
    await expect(estilo("formas de pagamento").getByRole("button", { name: "Rosca" })).toHaveAttribute("aria-pressed", "true");
    await expect(estilo("faturamento e resultado").getByRole("button", { name: "Colunas" }))
      .toHaveAttribute("aria-pressed", "true");

    // ---------------------------------------------------------------- simulador de compra
    await expect(pagina.getByText(/Base: resultado médio de R\$ 1\.650,00 por mês/)).toBeVisible();
    await pagina.getByLabel("Valor da compra (R$)").fill("1.000,00");
    await pagina.getByLabel("Parcelas").fill("2");
    await expect(pagina.getByText("Cabe, mas pesa")).toBeVisible();
    await expect(pagina.locator(".veredito")).toContainText("Cabe, mas pesa: a parcela consome 30% do resultado médio de um mês.");
    await pagina.getByLabel("Juros ao mês (%)").fill("2");
    await expect(pagina.locator(".numeros")).toContainText("R$ 1.030,10"); // 2 x 515,05 (tabela Price)
    await pagina.getByRole("group", { name: "Pagamento" }).getByRole("button", { name: "À vista" }).click();
    await expect(pagina.getByText("Aperta: consome quase todo o resultado")).toBeVisible();

    // ---------------------------------------------------------------- as duas empresas somadas
    await pagina.getByRole("group", { name: "Empresa do painel" }).getByRole("button", { name: "As duas somadas" }).click();
    await expect(pagina.locator(".contexto")).toContainText("As duas empresas somadas");
    await expect(indicador("faturamento")).toContainText("R$ 280,00");
    await pagina.getByRole("button", { name: /Consultório Exemplo Centro, CNPJ/ }).click(); // a barra lateral volta para uma
    await expect(pagina.locator(".contexto")).toContainText("Consultório Exemplo Centro · CNPJ");

    // ---------------------------------------------------------------- histórico: corrigir e excluir nota
    await pagina.getByRole("button", { name: `Ver ${NOMES_MESES[h.getMonth()]} em detalhes` }).click();
    await expect(pagina.getByRole("heading", { name: titulo(h), level: 1 })).toBeVisible();
    await expect(pagina.getByRole("heading", { name: "Notas do mês (2)" })).toBeVisible();
    await pagina.getByRole("button", { name: "Corrigir a nota de Ana Teste" }).click();
    const dialogo = pagina.getByRole("dialog");
    await dialogo.getByLabel("Data da nota").fill(br(anterior, "20"));
    await dialogo.getByLabel("Valor total (R$)").fill("210");
    await dialogo.getByRole("button", { name: "Gravar a correção" }).click();
    await expect(pagina.getByText(`Nota corrigida. Ela passou para ${nome(anteriorData)}.`)).toBeVisible();
    await expect(pagina.getByRole("heading", { name: "Notas do mês (1)" })).toBeVisible();
    await pagina.getByRole("button", { name: "Excluir a nota de Bruno Teste" }).click();
    await pagina.getByRole("dialog").getByRole("button", { name: "Sim, excluir" }).click();
    await expect(pagina.getByText("Nenhuma nota neste mês.")).toBeVisible();
    await pagina.getByRole("button", { name: titulo(anteriorData) }).click(); // mês anterior
    await expect(pagina.getByRole("heading", { name: "Notas do mês (1)" })).toBeVisible();
    await expect(pagina.getByRole("cell", { name: "R$ 210,00" })).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Notas"))
      .slice(1).map((l) => [l[2], l[5]]), { timeout: 20_000 }).toEqual([["Ana Teste", 210]]);

    // ---------------------------------------------------------------- exportar .xlsx (todos os meses) e .ods (um mês)
    await menu(pagina, "Painel");
    await menu(pagina, "Exportar");
    await expect(pagina.getByRole("heading", { name: "Exportar planilha" })).toBeVisible();
    await pagina.getByRole("radio", { name: "Todos os meses" }).check();
    await expect(pagina.getByText("A planilha vai ter 4 lançamentos do extrato e 1 nota.")).toBeVisible();
    await pagina.getByRole("button", { name: "Salvar a planilha" }).click();
    const xlsx = "Consultório Exemplo Centro - todos os meses.xlsx";
    await expect(pagina.getByText(`✓ Planilha salva: ${xlsx}`)).toBeVisible();
    expect((await linhasDaPlanilha(pagina, xlsx, "Extrato", "Exportados")).length).toBe(5);
    expect((await linhasDaPlanilha(pagina, xlsx, "Notas", "Exportados"))[1]!.slice(2, 6))
      .toEqual(["Ana Teste", "529.982.247-25", "Pix", 210]);

    await pagina.getByRole("radio", { name: /LibreOffice \(\.ods\)/ }).check();
    await pagina.getByRole("radio", { name: "Um mês só" }).check();
    await pagina.getByLabel("Qual mês?").selectOption({ label: titulo(anteriorData) });
    await expect(pagina.getByText("A planilha vai ter 2 lançamentos do extrato e 1 nota.")).toBeVisible();
    await pagina.getByRole("button", { name: "Salvar a planilha" }).click();
    const ods = `Consultório Exemplo Centro - ${nome(anteriorData)}.ods`;
    await expect(pagina.getByText(`✓ Planilha salva: ${ods}`)).toBeVisible();
    const arquivos = unzipSync(new Uint8Array(await bytesDoArquivo(pagina, ods, "Exportados")));
    expect(strFromU8(arquivos.mimetype!)).toBe("application/vnd.oasis.opendocument.spreadsheet");
    const conteudo = strFromU8(arquivos["content.xml"]!);
    expect(conteudo).toContain("<text:p>Ana Teste</text:p>");
    expect(conteudo).toContain("<text:p>ALUGUEL EXEMPLO</text:p>");
    expect(conteudo).not.toContain("MATERIAL EXEMPLO"); // é do mês atual

    // ---------------------------------------------------------------- desfazer a importação do extrato pelo histórico
    await menu(pagina, "Painel");
    await pagina.getByRole("button", { name: "Histórico de todos os meses" }).click();
    await pagina.getByRole("button", { name: `Ver ${nome(h)}` }).click();
    await pagina.getByRole("tab", { name: /Importações/ }).click();
    await pagina.getByRole("button", { name: "Desfazer a importação de extrato.ofx" }).click();
    await expect(pagina.getByRole("dialog")).toContainText("4 lançamentos");
    await pagina.getByRole("dialog").getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(pagina.getByText(/Importação desfeita: 4 lançamentos removidos/)).toBeVisible();
    await pagina.getByRole("tab", { name: /Extrato/ }).click();
    await expect(pagina.getByText("Nenhum lançamento do extrato neste mês.")).toBeVisible();
    await expect.poll(async () => (await linhasDaPlanilha(pagina, "Consultório Exemplo Centro.xlsx", "Extrato")).length,
      { timeout: 20_000 }).toBe(1);

    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});
