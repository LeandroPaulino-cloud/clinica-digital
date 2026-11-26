// @vitest-environment happy-dom
// Portado de tests/test_nfse_xml.py (branch fase1-desktop). Amostra fictícia.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { lerNfseXml, XmlNaoENfse } from "../src/regras/nfse_xml";

const amostra = readFileSync(join(import.meta.dirname, "amostras", "nfse_ficticia.xml"), "utf-8");

describe("XML de NFS-e", () => {
  it("lê o padrão nacional", () => {
    const nf = lerNfseXml(amostra);
    expect(nf.numero).toBe("457");
    expect(nf.cnpjPrestador).toBe("11222333000181");
    expect(nf.cpfTomador).toBe("41832976050");
    expect(nf.nomeTomador).toBe("CARLOS EDUARDO LIMA");
    expect(nf.valorCentavos).toBe(35000);
    expect(nf.dataEmissao).toBe("2026-11-12");
    expect(nf.competencia).toBe("2026-11-10");
  });

  it("lê o padrão ABRASF", () => {
    const xml = `<?xml version="1.0"?><CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd"><Nfse><InfNfse>
      <Numero>000123</Numero><DataEmissao>2026-10-05T09:00:00</DataEmissao><Competencia>2026-10-01</Competencia>
      <PrestadorServico><IdentificacaoPrestador><CpfCnpj><Cnpj>45287196000185</Cnpj></CpfCnpj></IdentificacaoPrestador></PrestadorServico>
      <TomadorServico><IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
      <RazaoSocial>Joana Teste</RazaoSocial></TomadorServico>
      <Servico><Valores><ValorServicos>1200.50</ValorServicos></Valores><Discriminacao>Limpeza   e
      profilaxia</Discriminacao></Servico></InfNfse></Nfse></CompNfse>`;
    const nf = lerNfseXml(xml);
    expect(nf).toEqual({ numero: "123", cnpjPrestador: "45287196000185", cpfTomador: "52998224725",
      nomeTomador: "Joana Teste", valorCentavos: 120050, dataEmissao: "2026-10-05", competencia: "2026-10-01",
      descricao: "Limpeza e profilaxia" });
  });

  it("XML que não é nota", () => {
    expect(() => lerNfseXml("<raiz><coisa>1</coisa></raiz>")).toThrow(XmlNaoENfse);
    expect(() => lerNfseXml("isto não é xml")).toThrow(XmlNaoENfse);
  });
});
