// @vitest-environment happy-dom
// Portado de tests/test_nfse_xml.py (branch fase1-desktop). Amostras fictícias.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { decodificarXml, lerNfsesXml, lerNfseXml, XmlNaoENfse } from "../src/regras/nfse_xml";

const amostra = readFileSync(join(import.meta.dirname, "amostras", "nfse_ficticia.xml"), "utf-8");

const abrasf = (numero: string, valor: string, cpf: string, nome: string, extra = "") => `<CompNfse><Nfse><InfNfse>
  <Numero>${numero}</Numero><DataEmissao>2026-10-05T09:00:00</DataEmissao><Competencia>2026-10-01</Competencia>
  <IdentificacaoRps><Numero>99</Numero></IdentificacaoRps>
  <PrestadorServico><IdentificacaoPrestador><CpfCnpj><Cnpj>45287196000185</Cnpj></CpfCnpj></IdentificacaoPrestador>
  <Endereco><Numero>100</Numero></Endereco></PrestadorServico>
  <TomadorServico><IdentificacaoTomador><CpfCnpj><Cpf>${cpf}</Cpf></CpfCnpj></IdentificacaoTomador>
  <RazaoSocial>${nome}</RazaoSocial></TomadorServico>
  <Servico><Valores><ValorServicos>${valor}</ValorServicos></Valores><Discriminacao>Limpeza   e
  profilaxia</Discriminacao></Servico></InfNfse></Nfse>${extra}</CompNfse>`;

describe("XML de NFS-e", () => {
  it("lê o padrão nacional", () => {
    const nf = lerNfseXml(amostra);
    expect(nf).toMatchObject({ numero: "457", cnpjPrestador: "11222333000181", cpfTomador: "41832976050",
      nomeTomador: "CARLOS EDUARDO LIMA", valorCentavos: 35000, dataEmissao: "2026-11-12", competencia: "2026-11-10",
      cancelada: false });
  });

  it("padrão nacional com desconto: o valor é o líquido", () => {
    const xml = amostra.replace("<vLiq>350.00</vLiq>", "<vLiq>300.00</vLiq>").replace("<vServ>350.00</vServ>",
      "<vServ>350.00</vServ>");
    expect(lerNfseXml(xml)).toMatchObject({ valorCentavos: 30000, valorServicoCentavos: 35000, valorLiquidoCentavos: 30000 });
  });

  it("lê o padrão ABRASF (o número da nota, não o do RPS nem o do endereço)", () => {
    const nf = lerNfseXml(`<?xml version="1.0"?><x xmlns="http://www.abrasf.org.br/nfse.xsd">${
      abrasf("000123", "1200.50", "52998224725", "Joana Teste")}</x>`);
    expect(nf).toEqual({ numero: "123", cnpjPrestador: "45287196000185", cpfTomador: "52998224725",
      nomeTomador: "Joana Teste", valorCentavos: 120050, valorServicoCentavos: 120050, valorLiquidoCentavos: null,
      dataEmissao: "2026-10-05", competencia: "2026-10-01", descricao: "Limpeza e profilaxia", cancelada: false });
  });

  it("lote da prefeitura com várias notas, uma cancelada", () => {
    const notas = lerNfsesXml(`<ConsultarNfseResposta><ListaNfse>${abrasf("124", "200.00", "52998224725", "Joana Teste")}${
      abrasf("125", "80.00", "41832976050", "Carlos Teste", "<NfseCancelamento><Confirmacao/></NfseCancelamento>")
    }</ListaNfse></ConsultarNfseResposta>`);
    expect(notas.map((n) => [n.numero, n.valorCentavos, n.nomeTomador, n.cancelada])).toEqual([
      ["124", 20000, "Joana Teste", false], ["125", 8000, "Carlos Teste", true]]);
  });

  it("acentos em ISO-8859-1", () => {
    const xml = `<?xml version="1.0" encoding="ISO-8859-1"?><CompNfse><Nfse><InfNfse><Numero>7</Numero>
      <TomadorServico><RazaoSocial>José Conceição</RazaoSocial></TomadorServico>
      <Servico><Valores><ValorServicos>10.00</ValorServicos></Valores></Servico></InfNfse></Nfse></CompNfse>`;
    const bytes = Uint8Array.from([...xml].map((c) => c.charCodeAt(0)));
    expect(lerNfseXml(decodificarXml(bytes)).nomeTomador).toBe("José Conceição");
    expect(decodificarXml(new TextEncoder().encode("﻿<a>ção</a>"))).toBe("<a>ção</a>");
  });

  it("XML que não é nota", () => {
    expect(() => lerNfseXml("<raiz><coisa>1</coisa></raiz>")).toThrow(XmlNaoENfse);
    expect(() => lerNfseXml("isto não é xml")).toThrow(XmlNaoENfse);
  });
});
