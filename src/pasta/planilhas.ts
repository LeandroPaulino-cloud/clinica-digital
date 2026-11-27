/**
 * Planilha .xlsx de cada empresa, com as abas "Extrato" e "Notas" (ExcelJS).
 * Compatível com o LibreOffice Calc (testado em tests/planilhas.test.ts).
 *
 * O ExcelJS é grande, então é carregado só quando a primeira planilha é gerada.
 */

import type { Empresa, LancamentoExtrato, Nota } from "../dados/db";
import { formatarCnpj } from "../regras/validacao";

export const ABA_EXTRATO = "Extrato";
export const ABA_NOTAS = "Notas";

const FORMATO_DINHEIRO = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
const FORMATO_DATA = "dd/mm/yyyy";
const FORMATO_MES = "mm/yyyy";

const NOMES_ORIGEM: Record<Nota["origem"], string> = { print: "Print", pdf: "PDF da nota", xml: "XML da nota",
  manual: "Digitada" };

/** "2026-11-05" -> data do Excel (sem fuso: o ExcelJS trata a data como UTC). */
function data(iso: string): Date {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a!, (m ?? 1) - 1, d ?? 1));
}

const mes = (competencia: string) => data(`${competencia}-01`);

/** Nome do arquivo seguro para o Windows: "Consultório Centro" -> "Consultório Centro.xlsx". */
export function nomeArquivoPlanilha(empresa: Pick<Empresa, "nome" | "posicao">, todas?: Pick<Empresa, "nome" | "posicao">[]): string {
  const limpar = (s: string) => {
    let n = s.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
    if (!n) n = "Empresa";
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) n += "_";
    return n.slice(0, 100);
  };
  const nome = limpar(empresa.nome);
  const repetido = (todas ?? []).some((o) => o.posicao !== empresa.posicao && limpar(o.nome).toLowerCase() === nome.toLowerCase());
  return `${repetido ? `${nome} (${empresa.posicao})` : nome}.xlsx`;
}

export async function gerarPlanilhaEmpresa(empresa: Empresa, extrato: LancamentoExtrato[], notas: Nota[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Clínica Digital";
  wb.created = new Date();
  wb.title = `${empresa.nome} — CNPJ ${formatarCnpj(empresa.cnpj)}`;

  const cabecalho = (ws: import("exceljs").Worksheet) => {
    const linha = ws.getRow(1);
    linha.font = { bold: true };
    linha.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECF2" } };
    linha.alignment = { vertical: "middle" };
    linha.height = 22;
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
  };

  // ---------------------------------------------------------------- Extrato
  const wsE = wb.addWorksheet(ABA_EXTRATO);
  wsE.columns = [
    { header: "Data", key: "data", width: 12, style: { numFmt: FORMATO_DATA } },
    { header: "Mês", key: "mes", width: 10, style: { numFmt: FORMATO_MES } },
    { header: "Descrição", key: "descricao", width: 48 },
    { header: "Valor", key: "valor", width: 16, style: { numFmt: FORMATO_DINHEIRO } },
    { header: "Entrada ou saída", key: "sentido", width: 16 },
    { header: "Banco", key: "banco", width: 10 },
    { header: "Conta", key: "conta", width: 16 },
    { header: "Arquivo de origem", key: "arquivo", width: 30 },
  ];
  for (const l of [...extrato].sort((a, b) => a.data.localeCompare(b.data) || a.posicaoNoArquivo - b.posicaoNoArquivo)) {
    wsE.addRow({
      data: data(l.data), mes: mes(l.competencia), descricao: l.descricao ?? "", valor: l.valorCentavos / 100,
      sentido: l.valorCentavos >= 0 ? "Entrada" : "Saída", banco: l.banco ?? "", conta: l.conta ?? "",
      arquivo: l.arquivoOrigem ?? "",
    });
  }
  cabecalho(wsE);

  // ---------------------------------------------------------------- Notas
  const wsN = wb.addWorksheet(ABA_NOTAS);
  wsN.columns = [
    { header: "Data", key: "data", width: 12, style: { numFmt: FORMATO_DATA } },
    { header: "Mês", key: "mes", width: 10, style: { numFmt: FORMATO_MES } },
    { header: "Nome", key: "nome", width: 34 },
    { header: "CPF", key: "cpf", width: 16 },
    { header: "Forma de pagamento", key: "forma", width: 20 },
    { header: "Valor total", key: "valor", width: 16, style: { numFmt: FORMATO_DINHEIRO } },
    { header: "Origem", key: "origem", width: 14 },
    { header: "Nº da nota", key: "numero", width: 12 },
    { header: "Conferida", key: "conferida", width: 11 },
  ];
  for (const n of [...notas].sort((a, b) => a.data.localeCompare(b.data) || (a.id ?? 0) - (b.id ?? 0))) {
    wsN.addRow({
      data: data(n.data), mes: mes(n.competencia), nome: n.nome ?? "", cpf: n.cpf ?? "",
      forma: n.formaPagamento ?? "", valor: n.valorCentavos / 100, origem: NOMES_ORIGEM[n.origem],
      numero: n.numeroNota ?? "", conferida: n.conferido ? "Sim" : "Não",
    });
  }
  cabecalho(wsN);

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
