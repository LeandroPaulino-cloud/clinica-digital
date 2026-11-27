/**
 * Leitura do XML de NFS-e (padrão nacional e ABRASF, usado por muitas prefeituras) — a forma mais segura de trazer
 * uma nota, porque os dados vêm prontos, sem leitura de imagem. Um arquivo pode ter várias notas (lote da prefeitura).
 * Portado de normalizador/nfse_xml.py. Usa o leitor de XML do próprio navegador (DOMParser).
 */

import { parseData, parseValor, soAlfanum, type DataISO } from "./validacao";

export interface NfseLida {
  numero: string;
  cnpjPrestador: string | null;
  /** CPF do tomador (só números) ou, se o tomador for empresa, o CNPJ. */
  cpfTomador: string | null;
  nomeTomador: string | null;
  /** Valor da nota: o líquido (o que foi pago) e, se não houver, o do serviço. */
  valorCentavos: number | null;
  valorServicoCentavos: number | null;
  valorLiquidoCentavos: number | null;
  dataEmissao: DataISO | null;
  competencia: DataISO | null;
  descricao: string | null;
  /** O lote da prefeitura marca a nota como cancelada. */
  cancelada: boolean;
}

export class XmlNaoENfse extends Error {}

const nomeLocal = (el: Element) => el.localName;

function* elementos(raiz: Element): Generator<Element> {
  yield raiz;
  for (const el of Array.from(raiz.getElementsByTagName("*"))) yield el;
}

const textoFolha = (el: Element) => (el.children.length === 0 ? el.textContent?.trim() || null : null);

/** Procura a primeira tag com um dos nomes (ignora namespace), na ordem de prioridade dos nomes,
 *  opcionalmente só dentro de certos blocos. */
function achar(raiz: Element, nomes: string[], dentroDe: string[] = []): string | null {
  const blocos = dentroDe.length ? [...elementos(raiz)].filter((el) => dentroDe.includes(nomeLocal(el))) : [raiz];
  for (const nome of nomes) {
    for (const bloco of blocos) {
      for (const el of elementos(bloco)) {
        const texto = nomeLocal(el) === nome ? textoFolha(el) : null;
        if (texto) return texto;
      }
    }
  }
  return null;
}

/** Filho direto com o nome (o <Numero> da nota fica direto em <InfNfse>; os outros são do RPS ou do endereço). */
function filho(raiz: Element, nome: string): string | null {
  for (const el of Array.from(raiz.children)) if (nomeLocal(el) === nome) return textoFolha(el);
  return null;
}

/** Decodifica o arquivo respeitando a codificação declarada (algumas prefeituras usam ISO-8859-1). */
export function decodificarXml(bytes: Uint8Array): string {
  const inicio = new TextDecoder("latin1").decode(bytes.slice(0, 200));
  const declarada = /encoding\s*=\s*["']([\w-]+)["']/i.exec(inicio)?.[1]?.toLowerCase();
  const codificacao = declarada && /^(iso-8859-1|latin1|windows-1252|cp1252)$/.test(declarada) ? "windows-1252" : "utf-8";
  return new TextDecoder(codificacao).decode(bytes).replace(/^﻿/, "");
}

function lerUma(raiz: Element): NfseLida | null {
  const prest = ["prest", "emit", "Prestador", "PrestadorServico", "IdentificacaoPrestador"];
  const toma = ["toma", "Tomador", "TomadorServico", "IdentificacaoTomador"];
  const numero = achar(raiz, ["nNFSe"]) ?? filho(raiz, "Numero") ?? achar(raiz, ["NumeroNfse"]);
  const cnpjPrest = achar(raiz, ["CNPJ", "Cnpj"], prest);
  const docToma = achar(raiz, ["CPF", "Cpf"], toma) ?? achar(raiz, ["CNPJ", "Cnpj"], toma);
  const nomeToma = achar(raiz, ["xNome", "RazaoSocial", "Nome"], toma);
  const servico = achar(raiz, ["vServ", "ValorServicos"]);
  const liquido = achar(raiz, ["vLiq", "ValorLiquidoNfse"]);
  const emissao = achar(raiz, ["dhProc", "dhEmi", "DataEmissao", "DataEmissaoNfse"]);
  const compet = achar(raiz, ["dCompet", "Competencia"]);
  const descricao = achar(raiz, ["xDescServ", "Discriminacao"]);
  if (!numero || (!servico && !liquido)) return null;
  const valorServicoCentavos = servico ? parseValor(servico) : null;
  const valorLiquidoCentavos = liquido ? parseValor(liquido) : null;
  // ABRASF: <CompNfse><Nfse>...</Nfse><NfseCancelamento>...</NfseCancelamento></CompNfse>
  let comp: Element | null = raiz;
  while (comp && nomeLocal(comp) !== "CompNfse") comp = comp.parentElement;
  const cancelada = !!comp && Array.from(comp.children).some((el) => nomeLocal(el) === "NfseCancelamento");
  return {
    numero: numero.replace(/^0+(?=\d)/, ""),
    cnpjPrestador: cnpjPrest ? soAlfanum(cnpjPrest) : null,
    cpfTomador: docToma ? soAlfanum(docToma) : null,
    nomeTomador: nomeToma,
    valorCentavos: valorLiquidoCentavos ?? valorServicoCentavos,
    valorServicoCentavos,
    valorLiquidoCentavos,
    dataEmissao: emissao ? parseData(emissao.slice(0, 10)) : null,
    competencia: compet ? parseData(compet.slice(0, 10)) : null,
    descricao: descricao ? descricao.replace(/\s+/g, " ") : null,
    cancelada,
  };
}

/** Todas as notas do arquivo (um XML da nota, ou um lote com várias). */
export function lerNfsesXml(xml: string): NfseLida[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const raiz = doc.documentElement;
  if (!raiz || doc.getElementsByTagName("parsererror").length) {
    throw new XmlNaoENfse("Este arquivo não é um XML válido. Ele pode estar incompleto ou danificado.");
  }
  // cada nota: <infNFSe> (nacional) ou <InfNfse> (ABRASF); se não houver, o documento todo
  const blocos = [...elementos(raiz)].filter((el) => ["infNFSe", "InfNfse"].includes(nomeLocal(el)));
  const notas = (blocos.length ? blocos : [raiz]).map(lerUma).filter((n): n is NfseLida => n !== null);
  if (!notas.length) {
    throw new XmlNaoENfse("Este XML não parece ser de uma nota fiscal de serviço (NFS-e): não achei o número e o "
      + "valor da nota. Confira se escolheu o XML da nota, e não o de outro documento.");
  }
  return notas;
}

/** A primeira nota do arquivo. */
export function lerNfseXml(xml: string): NfseLida {
  return lerNfsesXml(xml)[0]!;
}

