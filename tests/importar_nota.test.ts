// @vitest-environment happy-dom
// Importar nota: XML -> conferência -> gravação, nota repetida, empresa da nota e desfazer. Dados fictícios.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { empresaDaNota, formularioDaNota, type FormularioNota, gravarNota, lerArquivoDeNota, mensagemFormato, tipoDoArquivo,
  validarFormulario } from "../src/importar/nota";
import { extrairNota } from "../src/regras/nota_texto";
import { linhasDeTexto } from "../src/regras/linhas";
import { clinicaConfigurada } from "./ajuda";

const XML = readFileSync(join(import.meta.dirname, "amostras", "nfse_ficticia.xml"), "utf-8");
const CNPJS = ["11222333000181", "45287196000185"];
const lote = `<ListaNfse>${["124", "125"].map((n) => `<CompNfse><Nfse><InfNfse><Numero>${n}</Numero>
  <DataEmissao>2026-11-0${n.slice(2)}T09:00:00</DataEmissao>
  <PrestadorServico><IdentificacaoPrestador><Cnpj>45287196000185</Cnpj></IdentificacaoPrestador></PrestadorServico>
  <TomadorServico><IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
  <RazaoSocial>JOANA TESTE</RazaoSocial></TomadorServico><Servico><Valores><ValorServicos>${n}.00</ValorServicos>
  </Valores></Servico></InfNfse></Nfse></CompNfse>`).join("")}</ListaNfse>`;

const form = (extra: Partial<FormularioNota> = {}): FormularioNota => ({
  nome: "Carlos Eduardo Lima", cpf: "418.329.760-50", data: "12/11/2026", valor: "350,00", forma: "Pix",
  numero: "457", recebimento: "", situacao: "", descricao: "", ...extra });
const HOJE = new Date(2026, 10, 26);

describe("arquivo da nota", () => {
  it("tipo pelo nome ou pelo tipo do print colado", () => {
    expect(tipoDoArquivo("nota.XML")).toBe("xml");
    expect(tipoDoArquivo("DANFSe 457.pdf")).toBe("pdf");
    expect(tipoDoArquivo("print.JPEG")).toBe("print");
    expect(tipoDoArquivo("image.png", "image/png")).toBe("print");
    expect(tipoDoArquivo("colado", "image/png")).toBe("print");
    expect(tipoDoArquivo("nota.docx")).toBeNull();
    expect(mensagemFormato("IMG_0001.HEIC")).toMatch(/HEIC/);
    expect(mensagemFormato("notas.zip")).toMatch(/Extrair tudo/);
    expect(mensagemFormato("nota.txt")).toBe("Escolha a nota como imagem (.png ou .jpg), PDF ou XML.");
  });

  it("XML da nota: campos prontos para conferir", async () => {
    const [n, ...resto] = await lerArquivoDeNota(new Blob([XML], { type: "text/xml" }), "nota-457.xml", CNPJS);
    expect(resto).toEqual([]);
    expect(n).toMatchObject({ tipo: "xml", arquivo: "nota-457.xml", imagens: [], parte: null });
    expect(n!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(n!.extraida).toMatchObject({ nome: "Carlos Eduardo Lima", cpf: "418.329.760-50", data: "2026-11-12",
      valorCentavos: 35000, numero: "457", cnpjPrestador: "11222333000181", confira: {} });
    expect(formularioDaNota(n!.extraida)).toEqual({ nome: "Carlos Eduardo Lima", cpf: "418.329.760-50",
      data: "12/11/2026", valor: "350,00", forma: "", numero: "457", recebimento: "", situacao: "autorizada",
      descricao: "Restauracao em resina - dente 26" });
  });

  it("lote com duas notas: uma impressão digital para cada", async () => {
    const notas = await lerArquivoDeNota(new Blob([lote]), "lote.xml", CNPJS);
    expect(notas.map((n) => [n.extraida.numero, n.extraida.valorCentavos, n.parte])).toEqual([
      ["124", 12400, { numero: 1, total: 2 }], ["125", 12500, { numero: 2, total: 2 }]]);
    expect(notas[0]!.hash.endsWith(":1") && notas[1]!.hash.endsWith(":2")).toBe(true);
  });
});

describe("empresa da nota", () => {
  it("pelo CNPJ do emitente; CNPJ de fora; empresa como cliente", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    const nota = (cnpjPrestador: string | null, cnpjs: string[] = []) =>
      ({ ...extrairNota([]), cnpjPrestador, cnpjs });
    expect(empresaDaNota(nota("45287196000185"), "", [e1!, e2!]).empresa?.id).toBe(e2!.id);
    expect(empresaDaNota(nota("12345678000195"), "", [e1!, e2!])).toMatchObject({ empresa: null,
      cnpjDeFora: "12345678000195" });
    expect(empresaDaNota(nota(null, ["11222333000181"]), "", [e1!, e2!]).empresa?.id).toBe(e1!.id);
    // nota de fornecedor: a clínica é a cliente
    const fornecedor = empresaDaNota(nota("12345678000195"), "11.222.333/0001-81", [e1!, e2!]);
    expect(fornecedor.tomadora?.id).toBe(e1!.id);
  });

  it("recibo sem quadros: acha a empresa pelo CNPJ no texto", async () => {
    const c = await clinicaConfigurada();
    const empresas = await c.empresas();
    const n = extrairNota(linhasDeTexto("Recibo\nConsultório Exemplo Norte - CNPJ 45.287.196/0001-85\nValor R$ 10,00"));
    expect(empresaDaNota(n, "", empresas).empresa?.posicao).toBe(2);
  });
});

describe("conferência", () => {
  it("campos certos viram a nota a gravar", () => {
    expect(validarFormulario(form({ numero: "000457", nome: "  Carlos   Lima " }), HOJE)).toEqual({ erros: {},
      campos: { nome: "Carlos Lima", cpf: "418.329.760-50", data: "2026-11-12", valorCentavos: 35000,
        formaPagamento: "Pix", numero: "457", recebimento: null, situacao: null, descricao: null } });
    expect(validarFormulario(form({ recebimento: "a-receber", situacao: "processando", descricao: " Canal  36 " }), HOJE)
      .campos).toMatchObject({ recebimento: "a-receber", situacao: "processando", descricao: "Canal 36" });
    expect(validarFormulario(form({ cpf: "45287196000185", nome: "", numero: "" }), HOJE).campos)
      .toMatchObject({ cpf: "45.287.196/0001-85", nome: null, numero: null });
    expect(validarFormulario(form({ cpf: "" }), HOJE).campos?.cpf).toBeNull(); // nota sem CPF é aceita
  });

  it("explica o que falta ou está errado", () => {
    const { campos, erros } = validarFormulario(form({ data: "12/12/2026", valor: "abc", cpf: "418.329.760-51",
      forma: "" }), HOJE);
    expect(campos).toBeNull();
    expect(erros).toEqual({
      data: "Esta data ainda não chegou. Confira o dia, o mês e o ano.",
      valor: "Valor não reconhecido. Escreva assim: 350,00.",
      cpf: "Este CPF não é válido. Confira os números com a nota.",
      formaPagamento: "Escolha a forma de pagamento.",
    });
    expect(validarFormulario(form({ data: "", valor: "0,00" }), HOJE).erros).toMatchObject({
      data: "Escreva a data da nota (por exemplo, 12/11/2026).", valor: "Valor não reconhecido. Escreva assim: 350,00." });
  });
});

describe("gravar, repetida e desfazer", () => {
  it("grava com o registro da importação e acha a nota repetida", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    const [n] = await lerArquivoDeNota(new Blob([XML]), "nota-457.xml", CNPJS);
    const campos = validarFormulario(form(), HOJE).campos!;
    const { notaId, importacaoId } = await gravarNota(c, e1!.id!, n!, campos);

    expect(await c.db.notas.get(notaId)).toMatchObject({ empresaId: e1!.id, competencia: "2026-11", origem: "xml",
      nome: "Carlos Eduardo Lima", cpf: "418.329.760-50", formaPagamento: "Pix", valorCentavos: 35000,
      numeroNota: "457", arquivoOrigem: "nota-457.xml", hashArquivo: n!.hash, conferido: true, importacaoId });
    expect(await c.db.importacoes.get(importacaoId)).toMatchObject({ tipo: "xml", novos: 1, inicio: "2026-11-12",
      desfeitaEm: null });

    // o mesmo arquivo, em qualquer empresa
    expect((await c.notasParecidas(e2!.id!, { hash: n!.hash })).map((p) => p.motivo)).toEqual(["é o mesmo arquivo"]);
    // o mesmo número na mesma empresa (o print da mesma nota)
    expect((await c.notasParecidas(e1!.id!, { hash: "outro", numeroNota: "0457" })).map((p) => p.motivo))
      .toEqual(["tem o mesmo número de nota"]);
    // o mesmo número na outra empresa é outra nota
    expect(await c.notasParecidas(e2!.id!, { hash: "outro", numeroNota: "457" })).toEqual([]);
    // mesma data, valor e paciente (sem número)
    expect((await c.notasParecidas(e1!.id!, { data: "2026-11-12", valorCentavos: 35000, cpf: "41832976050" }))
      .map((p) => p.motivo)).toEqual(["tem a mesma data, o mesmo valor e o mesmo paciente"]);
    expect(await c.notasParecidas(e1!.id!, { data: "2026-11-12", valorCentavos: 35000, cpf: "52998224725" })).toEqual([]);

    // desfazer: a nota sai e a importação fica marcada
    expect(await c.desfazerImportacao(importacaoId)).toEqual({ lancamentos: 0, mantidos: 0, notas: 1 });
    expect(await c.db.notas.count()).toBe(0);
    expect((await c.db.importacoes.get(importacaoId))?.desfeitaEm).toBeTruthy();
    expect(await c.notasParecidas(e1!.id!, { hash: n!.hash })).toEqual([]);
  });

  it("sem data ou valor não grava", async () => {
    const c = await clinicaConfigurada();
    const [e1] = await c.empresas();
    await expect(c.gravarNotaImportada(e1!.id!, { data: "", valorCentavos: 100 }, { tipo: "print" })).rejects.toThrow();
    expect(await c.db.importacoes.count()).toBe(0);
  });
});
