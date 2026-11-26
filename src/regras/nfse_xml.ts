/**
 * Leitura do XML de NFS-e (padrão nacional e ABRASF) — entrada alternativa para a aba Notas.
 * Portado de normalizador/nfse_xml.py. Usa o leitor de XML do próprio navegador (DOMParser).
 */

import { parseData, parseValor, soAlfanum, soDigitos, type DataISO } from "./validacao";

export interface NfseLida {
  numero: string;
  cnpjPrestador: string | null;
  cpfTomador: string | null;
  nomeTomador: string | null;
  valorCentavos: number | null;
  dataEmissao: DataISO | null;
  competencia: DataISO | null;
  descricao: string | null;
}

export class XmlNaoENfse extends Error {}

const nomeLocal = (el: Element) => el.localName;

function* elementos(raiz: Element): Generator<Element> {
  yield raiz;
  for (const el of Array.from(raiz.getElementsByTagName("*"))) yield el;
}

/** Procura uma tag pelo nome (ignora namespace), opcionalmente só dentro de certos blocos. */
function achar(raiz: Element, nomes: string[], dentroDe: string[] = []): string | null {
  const blocos = dentroDe.length ? [...elementos(raiz)].filter((el) => dentroDe.includes(nomeLocal(el))) : [raiz];
  for (const bloco of blocos) {
    for (const el of elementos(bloco)) {
      const texto = el.children.length === 0 ? el.textContent?.trim() : "";
      if (nomes.includes(nomeLocal(el)) && texto) return texto;
    }
  }
  return null;
}

export function lerNfseXml(xml: string): NfseLida {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const raiz = doc.documentElement;
  if (!raiz || doc.getElementsByTagName("parsererror").length) {
    throw new XmlNaoENfse("Este arquivo não é um XML válido.");
  }
  const prest = ["prest", "emit", "Prestador", "PrestadorServico", "IdentificacaoPrestador"];
  const toma = ["toma", "Tomador", "TomadorServico", "IdentificacaoTomador", "CpfCnpj"];
  const numero = achar(raiz, ["nNFSe", "Numero", "NumeroNfse"]);
  const cnpjPrest = achar(raiz, ["CNPJ", "Cnpj"], prest);
  const cpfToma = achar(raiz, ["CPF", "Cpf"], toma) ?? achar(raiz, ["CNPJ", "Cnpj"], ["toma", "Tomador", "TomadorServico"]);
  const nomeToma = achar(raiz, ["xNome", "RazaoSocial", "Nome"], ["toma", "Tomador", "TomadorServico"]);
  const valor = achar(raiz, ["vServ", "ValorServicos", "vLiq", "ValorLiquidoNfse"]);
  const emissao = achar(raiz, ["dhEmi", "dhProc", "DataEmissao", "DataEmissaoNfse"]);
  const compet = achar(raiz, ["dCompet", "Competencia"]);
  const descricao = achar(raiz, ["xDescServ", "Discriminacao"]);
  if (!numero || !valor) {
    throw new XmlNaoENfse("O XML não parece ser de uma NFS-e (não achei número e valor da nota).");
  }
  return {
    numero: numero.replace(/^0+/, "") || numero,
    cnpjPrestador: cnpjPrest ? soAlfanum(cnpjPrest) : null,
    cpfTomador: cpfToma ? soDigitos(cpfToma) : null,
    nomeTomador: nomeToma,
    valorCentavos: parseValor(valor),
    dataEmissao: emissao ? parseData(emissao.slice(0, 10)) : null,
    competencia: compet ? parseData(compet.slice(0, 10)) : null,
    descricao: descricao ? descricao.replace(/\s+/g, " ") : null,
  };
}
