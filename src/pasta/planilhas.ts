/**
 * Planilha de cada empresa, com as abas "Extrato" e "Notas".
 *
 * As colunas ficam num modelo só (abasDaEmpresa), usado pelos dois formatos:
 * - .xlsx (ExcelJS): a planilha da pasta de trabalho e a exportação;
 * - .ods (ods.ts): a exportação no formato do LibreOffice.
 * Os dois abrem no LibreOffice Calc (testado em tests/planilhas.test.ts).
 *
 * O ExcelJS é grande, então é carregado só quando a primeira planilha é gerada.
 */

import { type Empresa, type LancamentoExtrato, NOMES_RECEBIMENTO, NOMES_SITUACAO, type Nota } from "../dados/db";
import { formatarCnpj } from "../regras/validacao";

export const ABA_EXTRATO = "Extrato";
export const ABA_NOTAS = "Notas";

const FORMATO_DINHEIRO = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
const FORMATO_DATA = "dd/mm/yyyy";
const FORMATO_MES = "mm/yyyy";

const NOMES_ORIGEM: Record<Nota["origem"], string> = { print: "Print", pdf: "PDF da nota", xml: "XML da nota",
  manual: "Digitada" };

// --------------------------------------------------------------------------- modelo
export type TipoColuna = "data" | "mes" | "texto" | "dinheiro";

export interface ColunaPlanilha {
  titulo: string;
  /** Largura em caracteres (como no Excel). */
  largura: number;
  tipo: TipoColuna;
}

/** Valor de uma célula: data "AAAA-MM-DD", mês "AAAA-MM", dinheiro em centavos, texto. */
export type Celula = string | number | null;

export interface AbaPlanilha {
  nome: string;
  colunas: ColunaPlanilha[];
  linhas: Celula[][];
}

export function abasDaEmpresa(extrato: LancamentoExtrato[], notas: Nota[]): AbaPlanilha[] {
  return [
    {
      nome: ABA_EXTRATO,
      colunas: [
        { titulo: "Data", largura: 12, tipo: "data" }, { titulo: "Mês", largura: 10, tipo: "mes" },
        { titulo: "Descrição", largura: 48, tipo: "texto" }, { titulo: "Valor", largura: 16, tipo: "dinheiro" },
        { titulo: "Entrada ou saída", largura: 16, tipo: "texto" }, { titulo: "Banco", largura: 10, tipo: "texto" },
        { titulo: "Conta", largura: 16, tipo: "texto" }, { titulo: "Arquivo de origem", largura: 30, tipo: "texto" },
      ],
      linhas: [...extrato]
        .sort((a, b) => a.data.localeCompare(b.data) || (a.importacaoId ?? 0) - (b.importacaoId ?? 0)
          || a.posicaoNoArquivo - b.posicaoNoArquivo)
        .map((l) => [l.data, l.competencia, l.descricao ?? "", l.valorCentavos, l.valorCentavos >= 0 ? "Entrada" : "Saída",
          l.banco ?? "", l.conta ?? "", l.arquivoOrigem ?? ""]),
    },
    {
      nome: ABA_NOTAS,
      colunas: [
        { titulo: "Data", largura: 12, tipo: "data" }, { titulo: "Mês", largura: 10, tipo: "mes" },
        { titulo: "Nome", largura: 34, tipo: "texto" }, { titulo: "CPF", largura: 16, tipo: "texto" },
        { titulo: "Forma de pagamento", largura: 20, tipo: "texto" }, { titulo: "Valor total", largura: 16, tipo: "dinheiro" },
        { titulo: "Recebimento", largura: 13, tipo: "texto" }, { titulo: "Situação", largura: 13, tipo: "texto" },
        { titulo: "Descrição", largura: 30, tipo: "texto" }, { titulo: "Origem", largura: 14, tipo: "texto" }, { titulo: "Nº da nota", largura: 12, tipo: "texto" },
        { titulo: "Conferida", largura: 11, tipo: "texto" },
      ],
      linhas: [...notas]
        .sort((a, b) => a.data.localeCompare(b.data) || (a.id ?? 0) - (b.id ?? 0))
        .map((n) => [n.data, n.competencia, n.nome ?? "", n.cpf ?? "", n.formaPagamento ?? "", n.valorCentavos,
          n.recebimento ? NOMES_RECEBIMENTO[n.recebimento] : "", n.situacao ? NOMES_SITUACAO[n.situacao] : "",
          n.descricao ?? "", NOMES_ORIGEM[n.origem], n.numeroNota ?? "", n.conferido ? "Sim" : "Não"]),
    },
  ];
}

export const tituloDaPlanilha = (empresa: Empresa) => `${empresa.nome} — CNPJ ${formatarCnpj(empresa.cnpj)}`;

// --------------------------------------------------------------------------- nomes de arquivo
function limparNome(s: string): string {
  let n = s.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  if (!n) n = "Empresa";
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) n += "_";
  return n.slice(0, 100);
}

/** Nome do arquivo seguro para o Windows: "Consultório Centro" -> "Consultório Centro.xlsx". */
export function nomeArquivoPlanilha(empresa: Pick<Empresa, "nome" | "posicao">, todas?: Pick<Empresa, "nome" | "posicao">[]): string {
  const nome = limparNome(empresa.nome);
  const repetido = (todas ?? []).some((o) => o.posicao !== empresa.posicao
    && limparNome(o.nome).toLowerCase() === nome.toLowerCase());
  return `${repetido ? `${nome} (${empresa.posicao})` : nome}.xlsx`;
}

// --------------------------------------------------------------------------- .xlsx
/** "2026-11-05" -> data do Excel (sem fuso: o ExcelJS trata a data como UTC). */
function data(iso: string): Date {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a!, (m ?? 1) - 1, d ?? 1));
}

export async function gerarXlsx(abas: AbaPlanilha[], titulo: string): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Clínica Digital";
  wb.created = new Date();
  wb.title = titulo;
  const formatos: Record<TipoColuna, string | undefined> = { data: FORMATO_DATA, mes: FORMATO_MES,
    dinheiro: FORMATO_DINHEIRO, texto: undefined };
  for (const aba of abas) {
    const ws = wb.addWorksheet(aba.nome);
    ws.columns = aba.colunas.map((c) => ({ header: c.titulo, width: c.largura,
      style: formatos[c.tipo] ? { numFmt: formatos[c.tipo] } : {} }));
    for (const linha of aba.linhas) {
      ws.addRow(linha.map((v, i) => {
        const tipo = aba.colunas[i]!.tipo;
        if (v === null || v === "") return tipo === "texto" ? "" : null;
        if (tipo === "data") return data(String(v));
        if (tipo === "mes") return data(`${v}-01`);
        if (tipo === "dinheiro") return Number(v) / 100;
        return v;
      }));
    }
    const cabecalho = ws.getRow(1);
    cabecalho.font = { bold: true };
    cabecalho.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECF2" } };
    cabecalho.alignment = { vertical: "middle" };
    cabecalho.height = 22;
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: aba.colunas.length } };
  }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function gerarPlanilhaEmpresa(empresa: Empresa, extrato: LancamentoExtrato[], notas: Nota[]): Promise<ArrayBuffer> {
  return gerarXlsx(abasDaEmpresa(extrato, notas), tituloDaPlanilha(empresa));
}
