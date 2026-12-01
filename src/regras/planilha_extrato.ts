/**
 * Extrato do banco em planilha (.xlsx), lido de forma tolerante aos jeitos de cada banco:
 *
 * - acha a linha de títulos nas primeiras linhas (os bancos põem título, agência e conta antes da tabela);
 * - reconhece os títulos mais comuns: Data / Data do lançamento / Vencimento (só quando não há "Data");
 *   Histórico / Descrição / Lançamento (várias colunas de descrição são juntadas); Valor (com "Valor total" de
 *   reserva, para as linhas sem "Valor"); ou Crédito e Débito (Entrada e Saída) em colunas separadas; e a coluna que
 *   diz se é crédito ou débito (C/D, Tipo, Natureza, Deb/Cred, Entrada ou saída);
 * - valor como número ou texto ("1.234,56", "R$ -50,00", "150,00 D", "1.234,56-", "(80,00)");
 * - data como data do Excel ou como texto ("03/11/2026", "2026-11-03");
 * - descrição quebrada em duas linhas (a linha seguinte, só com texto, é juntada à anterior);
 * - linhas de saldo e de total são ignoradas;
 * - agência, conta e nome do banco escritos antes da tabela (o banco também pelo nome do arquivo);
 * - várias abas (por exemplo, uma por mês). Abas de notas ou atendimentos (com CPF ou paciente) ficam de fora.
 *
 * Nada é descartado em silêncio: linhas com data e sem valor (ou com valor e sem data) viram avisos.
 */

import type { CellValue } from "exceljs";

import type { ContaOfx, LancamentoOfx } from "./ofx";
import { chave, dataISO, type DataISO, parseData, parseValor, textoDe, vazio } from "./validacao";

export type Celula = string | number | boolean | Date | null;

export interface Aba {
  nome: string;
  linhas: Celula[][];
}

export interface ResultadoPlanilha {
  contas: ContaOfx[];
  avisos: string[];
  /** O que foi lido de cada aba, para a pessoa conferir as colunas usadas. */
  detalhes: string[];
}

export class PlanilhaInvalida extends Error {}

const BUSCA_CABECALHO = 50;
const LIMITE_LINHAS = 50_000;

// --------------------------------------------------------------------------- títulos das colunas
type Campo = "saldo" | "data" | "tipo" | "credito" | "debito" | "valor" | "documento" | "descricao";

/** Ordem importa: "Saldo do dia" é saldo (não data) e "Entrada ou saída" é a coluna C/D (não crédito). */
const CAMPOS: [Campo, RegExp][] = [
  ["saldo", /\bsaldos?\b/],
  ["data", /^(data|dt|dia|date|release date|vencimentos?|venc|vcto|vencto|due date)\b/],
  ["tipo", /^(tipo|natureza|sinal|d c|c d|deb cred|cred deb|debito credito|credito debito|entradas? (e |ou )?saidas?|e s)\b/],
  ["credito", /^(creditos?|entradas?|receitas?|recebimentos?|valor (de )?credito|credit)\b/],
  ["debito", /^(debitos?|saidas?|despesas?|pagamentos?|valor (de )?debito|debit)\b/],
  ["valor", /^(valor|valores|vlr|vl|montante|quantia|amount|transaction net amount|importe)\b/],
  ["documento", /^(documento|doc|docto|dcto|nr doc|n doc|n documento|num doc|numero( do)? documento|identificador|reference id|id)\b/],
  ["descricao", /^(descricao|historico|lancamentos?|detalhes?|detalhamento|complemento|memo|titulo|identificacao|estabelecimento|transaction type|favorecido|beneficiario|fornecedor|pagador|contraparte|nome|informacoes?|observacao)\b/],
];

/** Títulos que mostram que a aba é de notas ou atendimentos, não de extrato do banco. */
const PESSOA = /^(cpf|cpf (do )?(paciente|cliente)|pacientes?|nome do paciente|procedimentos?)$/;

type Classe = Campo | "pessoa";

function classificar(c: Celula): Classe | null {
  if (typeof c !== "string") return null;
  const k = chave(c);
  if (!k || k.length > 40) return null;
  if (PESSOA.test(k)) return "pessoa";
  for (const [campo, re] of CAMPOS) if (re.test(k)) return campo;
  return null;
}

interface Mapa {
  linha: number;
  data: number;
  descricao: number[];
  valor: number | null;
  /** "Valor total" quando também há "Valor": usado só nas linhas em que "Valor" está vazio. */
  valorReserva: number | null;
  credito: number | null;
  debito: number | null;
  tipo: number | null;
  documento: number | null;
  pessoa: boolean;
  titulos: string[];
}

const ehVencimento = (c: Celula | undefined) => /^(data (de |do )?)?(vencimentos?|venc|vcto|vencto|due date)\b/.test(chave(c));
const ehTotal = (c: Celula | undefined) => /\btotal\b/.test(chave(c));

function acharCabecalho(linhas: Celula[][]): Mapa | null {
  let melhor: Mapa | null = null;
  let melhorPontos = 0;
  for (let i = 0; i < Math.min(linhas.length, BUSCA_CABECALHO); i++) {
    const linha = linhas[i] ?? [];
    const cols: Partial<Record<Campo, number[]>> = {};
    let pessoa = false, pontos = 0;
    linha.forEach((c, j) => {
      const classe = classificar(c);
      if (!classe) return;
      pontos++;
      if (classe === "pessoa") pessoa = true;
      else (cols[classe] ??= []).push(j);
    });
    if (!cols.data || !(cols.valor || cols.credito || cols.debito) || pontos <= melhorPontos) continue;
    const titulos = linha.map((c) => textoDe(c).trim());
    // "Data" sozinha vence "Dia" ou "Data contábil"; o vencimento só é usado quando não há outra data
    const data = cols.data.find((j) => chave(linha[j]) === "data")
      ?? cols.data.find((j) => !ehVencimento(linha[j])) ?? cols.data[0]!;
    // "Valor" vence "Valor total" (o total fica de reserva para as linhas sem "Valor")
    const valores = cols.valor ?? [];
    const valor = valores.find((j) => !ehTotal(linha[j])) ?? valores[0] ?? null;
    const valorReserva = valores.find((j) => j !== valor) ?? null;
    melhor = {
      linha: i, data, descricao: cols.descricao ?? [], valor, valorReserva,
      credito: cols.credito?.[0] ?? null, debito: cols.debito?.[0] ?? null, tipo: cols.tipo?.[0] ?? null,
      documento: cols.documento?.[0] ?? null, pessoa, titulos,
    };
    melhorPontos = pontos;
  }
  return melhor;
}

// --------------------------------------------------------------------------- células
function dataCelula(c: Celula | undefined): DataISO | null {
  if (c instanceof Date) {
    // o Excel guarda a data sem fuso; o ExcelJS a entrega em UTC
    return Number.isNaN(c.getTime()) ? null : dataISO(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate());
  }
  if (typeof c === "number" || typeof c === "string") return parseData(c);
  return null;
}

/** Valor em centavos. Aceita "150,00 D", "150,00C", "1.234,56-" e "(80,00)". Zero ou vazio = null. */
export function centavosCelula(c: Celula | undefined): number | null {
  if (c === null || c === undefined || typeof c === "boolean" || c instanceof Date) return null;
  let v: number | null;
  if (typeof c === "number") v = parseValor(c);
  else {
    let s = c.trim();
    let sinal = 0;
    const cd = /^(.*\d)\s*\(?([CD])\)?$/i.exec(s);
    if (cd) { s = cd[1]!; sinal = cd[2]!.toUpperCase() === "D" ? -1 : 1; }
    else if (/\d\s*-$/.test(s)) { s = s.replace(/-\s*$/, ""); sinal = -1; }
    v = parseValor(s);
    if (v !== null && sinal) v = sinal * Math.abs(v);
  }
  return v ? v : null;
}

/** Coluna C/D: -1 = débito (saída), 1 = crédito (entrada), 0 = não diz. */
function sinalDoTipo(c: Celula | undefined): -1 | 0 | 1 {
  if (typeof c !== "string") return 0;
  const t = c.trim();
  if (t === "-") return -1;
  if (t === "+") return 1;
  const k = chave(t);
  if (/^(d|db|dr|deb|debito|debitos|saida|saidas|s|despesa|pagamento)$/.test(k)) return -1;
  if (/^(c|cr|cred|credito|creditos|entrada|entradas|e|receita|recebimento)$/.test(k)) return 1;
  return 0;
}

function texto(c: Celula | undefined): string {
  if (c === null || c === undefined || c instanceof Date) return "";
  return textoDe(c).replace(/\s+/g, " ").trim();
}

function juntar(partes: string[]): string {
  const final: string[] = [];
  for (const p of partes) {
    if (!p) continue;
    const k = chave(p);
    if (final.some((f) => chave(f).includes(k))) continue; // já está escrito
    const contida = final.findIndex((f) => k.includes(chave(f)));
    if (contida >= 0) final[contida] = p; // a nova parte é a versão completa
    else final.push(p);
  }
  return final.join(" — ");
}

const LINHA_SALDO_TOTAL = /^(s a l d o|saldo|sdo|total|subtotal|totais)\b/;

// --------------------------------------------------------------------------- banco e conta (antes da tabela)
const NOMES_BANCOS: [RegExp, string][] = [
  [/\bbanco do brasil\b/, "001"], [/\bitau\b/, "341"], [/\bbradesco\b/, "237"], [/\bsantander\b/, "033"],
  [/\bcaixa economica\b|\bcef\b/, "104"], [/\bnubank\b|\bnu pagamentos\b/, "260"], [/\bbanco inter\b/, "077"],
  [/\bsicoob\b/, "756"], [/\bsicredi\b/, "748"], [/\bc6 bank\b|\bbanco c6\b/, "336"], [/\bmercado pago\b/, "323"],
  [/\bpagbank\b|\bpagseguro\b/, "290"], [/\bbanrisul\b/, "041"], [/\bbtg\b/, "208"], [/\bpicpay\b/, "380"],
  [/\bsafra\b/, "422"], [/\bbanco pan\b/, "623"], [/\bbanco original\b/, "212"], [/\bbanco do nordeste\b/, "004"],
];

interface ContaDoTopo {
  banco: string | null;
  agencia: string | null;
  conta: string | null;
}

function contaDoTopo(linhas: Celula[][], ate: number, arquivo: string): ContaDoTopo {
  const t = linhas.slice(0, ate).flat().map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : ""))
    .filter(Boolean).join(" ");
  const k = chave(`${t} ${arquivo}`);
  const banco = NOMES_BANCOS.find(([re]) => re.test(k))?.[1] ?? null;
  const juntas = /ag[eê]ncia\s*\/\s*conta(?:\s+corrente)?\s*[:\-]?\s*(\d[\d\-]*)\s*\/\s*(\d[\d.\-]*[\dxX]|\d)/i.exec(t);
  if (juntas) return { banco, agencia: juntas[1]!, conta: juntas[2]! };
  const agencia = /\bag(?:[eê]ncia|\.)?\s*(?:n[º°o.]*\s*)?[:\-]?\s*(\d{3,5}(?:-[\dxX])?)(?![\d])/i.exec(t)?.[1] ?? null;
  const conta = /\b(?:conta(?:\s+corrente|\s+poupan[cç]a)?|c\/c|cc)\s*(?:n[º°o.]*\s*)?[:\-]?\s*(\d[\d.\-]*[\dxX]|\d)(?![\d])/i
    .exec(t)?.[1] ?? null;
  return { banco, agencia, conta };
}

// --------------------------------------------------------------------------- leitura
interface AbaLida extends ContaDoTopo {
  lancamentos: LancamentoOfx[];
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function lerExtratoDeAbas(abas: Aba[], arquivo = ""): ResultadoPlanilha {
  const avisos: string[] = [];
  const detalhes: string[] = [];
  const lidas: AbaLida[] = [];
  const deNotas: string[] = [];
  let semData = 0, semValor = 0, achouTabela = false, soPositivos = true, temSinal = false;

  for (const aba of abas) {
    const mapa = acharCabecalho(aba.linhas);
    if (!mapa) continue;
    if (mapa.pessoa) { deNotas.push(aba.nome); continue; }
    achouTabela = true;
    const lancamentos: LancamentoOfx[] = [];
    let ultimo: LancamentoOfx | null = null;
    let saldoTotal = 0;
    if (mapa.tipo !== null || mapa.debito !== null) temSinal = true;
    const tituloData = chave(mapa.titulos[mapa.data]);

    for (let r = mapa.linha + 1; r < aba.linhas.length; r++) {
      const linha = aba.linhas[r] ?? [];
      if (linha.every((c) => vazio(c) || c === null)) { ultimo = null; continue; }
      if (chave(linha[mapa.data]) === tituloData) { ultimo = null; continue; } // títulos repetidos (nova página)
      const data = dataCelula(linha[mapa.data]);
      const descricao = juntar(mapa.descricao.map((j) => texto(linha[j])));
      const textoLinha = chave(linha.filter((c) => typeof c === "string").join(" "));
      if (LINHA_SALDO_TOTAL.test(chave(descricao)) || (!data && LINHA_SALDO_TOTAL.test(textoLinha))) {
        saldoTotal++; ultimo = null; continue;
      }

      let valor: number | null = null;
      if (mapa.valor !== null) {
        valor = centavosCelula(linha[mapa.valor]);
        if (valor === null && mapa.valorReserva !== null) valor = centavosCelula(linha[mapa.valorReserva]);
        const sinal = sinalDoTipo(mapa.tipo === null ? null : linha[mapa.tipo]);
        if (valor !== null && sinal) valor = sinal * Math.abs(valor);
      }
      if (valor === null && (mapa.credito !== null || mapa.debito !== null)) {
        const cr = mapa.credito === null ? null : centavosCelula(linha[mapa.credito]);
        const db = mapa.debito === null ? null : centavosCelula(linha[mapa.debito]);
        if (cr !== null || db !== null) valor = Math.abs(cr ?? 0) - Math.abs(db ?? 0) || null;
      }

      if (!data) {
        if (valor !== null) semData++;
        else if (descricao && ultimo && descricao.length <= 80) ultimo.descricao = juntar([ultimo.descricao, descricao]);
        continue;
      }
      if (valor === null) { semValor++; ultimo = null; continue; }
      if (valor < 0) soPositivos = false;
      ultimo = {
        data, valorCentavos: valor, descricao, fitid: null, tipo: null,
        documento: mapa.documento === null ? null : texto(linha[mapa.documento]) || null,
      };
      lancamentos.push(ultimo);
    }

    const usados = [`data “${mapa.titulos[mapa.data]}”`];
    if (mapa.descricao.length) usados.push(`descrição ${mapa.descricao.map((j) => `“${mapa.titulos[j]}”`).join(" + ")}`);
    if (mapa.valor !== null) usados.push(`valor “${mapa.titulos[mapa.valor]}”`
      + (mapa.valorReserva !== null ? ` (ou “${mapa.titulos[mapa.valorReserva]}” quando vazio)` : ""));
    if (mapa.credito !== null) usados.push(`crédito “${mapa.titulos[mapa.credito]}”`);
    if (mapa.debito !== null) usados.push(`débito “${mapa.titulos[mapa.debito]}”`);
    if (mapa.tipo !== null && mapa.valor !== null) usados.push(`crédito/débito “${mapa.titulos[mapa.tipo]}”`);
    detalhes.push(`Aba “${aba.nome}”: ${plural(lancamentos.length, "lançamento", "lançamentos")}. Colunas usadas: `
      + `${usados.join(", ")}.` + (saldoTotal ? ` ${plural(saldoTotal, "linha", "linhas")} de saldo ou total `
      + `${saldoTotal === 1 ? "ficou" : "ficaram"} de fora.` : ""));
    lidas.push({ ...contaDoTopo(aba.linhas, mapa.linha, arquivo), lancamentos });
  }

  if (!achouTabela) {
    let msg = "Não encontrei a tabela do extrato nesta planilha. Ela precisa ter uma linha de títulos com a coluna "
      + "“Data” e a coluna “Valor” (ou as colunas “Crédito” e “Débito”).";
    if (deNotas.length) msg += " Esta planilha parece ser de notas ou atendimentos (tem CPF ou paciente), não um extrato do banco.";
    const titulos = titulosVistos(abas);
    if (titulos.length) msg += ` Títulos encontrados: ${titulos.map((t) => `“${t}”`).join(", ")}.`;
    throw new PlanilhaInvalida(msg);
  }

  // abas da mesma conta (ou sem conta informada) viram uma conta só
  const contas = new Map<string, ContaOfx>();
  for (const a of lidas) {
    const id = [a.banco, a.agencia, a.conta].join("|");
    const c = contas.get(id) ?? { banco: a.banco, agencia: a.agencia, conta: a.conta, tipoConta: null, cartao: false,
      moeda: "BRL", inicio: null, fim: null, saldo: null, lancamentos: [] };
    c.lancamentos.push(...a.lancamentos);
    contas.set(id, c);
  }
  for (const c of contas.values()) {
    const datas = c.lancamentos.map((l) => l.data).sort();
    c.inicio = datas[0] ?? null;
    c.fim = datas[datas.length - 1] ?? null;
  }
  const todas = [...contas.values()];
  const total = todas.reduce((s, c) => s + c.lancamentos.length, 0);

  if (deNotas.length) avisos.push(`${deNotas.length === 1 ? "A aba" : "As abas"} ${deNotas.map((n) => `“${n}”`).join(", ")} `
    + `${deNotas.length === 1 ? "ficou" : "ficaram"} de fora: ${deNotas.length === 1 ? "parece" : "parecem"} ser de notas `
    + "ou atendimentos (tem CPF ou paciente), não de extrato do banco.");
  if (semData) avisos.push(`${plural(semData, "linha com valor mas sem data foi ignorada", "linhas com valor mas sem data foram ignoradas")}.`);
  if (semValor) avisos.push(`${plural(semValor, "linha com data mas sem valor foi ignorada", "linhas com data mas sem valor foram ignoradas")}.`);
  if (total >= 5 && soPositivos && !temSinal) avisos.push("Todos os valores desta planilha são positivos (entradas). "
    + "Se o extrato tem saídas, confira se a planilha tem uma coluna que diz se é crédito ou débito.");
  if (!total) avisos.push("O arquivo não tem nenhum lançamento.");
  return { contas: todas, avisos, detalhes };
}

/** Títulos da linha com mais textos no começo da primeira aba com conteúdo (para a mensagem de erro). */
function titulosVistos(abas: Aba[]): string[] {
  for (const aba of abas) {
    let melhor: string[] = [];
    for (const linha of aba.linhas.slice(0, BUSCA_CABECALHO)) {
      const textos = linha.filter((c): c is string => typeof c === "string" && !!c.trim()).map((c) => c.trim().slice(0, 30));
      if (textos.length > melhor.length) melhor = textos;
    }
    if (melhor.length >= 2) return melhor.slice(0, 8);
  }
  return [];
}

// --------------------------------------------------------------------------- arquivo .xlsx (ExcelJS)
function celula(v: CellValue | undefined): Celula {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v instanceof Date) return v;
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return celula(v.result as CellValue); // fórmula: o último valor calculado
    if ("text" in v) return textoDe(v.text); // link
  }
  return null; // erro (#N/D...) ou fórmula sem valor
}

/** Lê as abas visíveis de um .xlsx como grades de células. O ExcelJS é carregado só aqui (é grande). */
export async function lerAbasXlsx(bytes: Uint8Array): Promise<{ abas: Aba[]; cortada: boolean }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes.slice().buffer);
  } catch {
    throw new PlanilhaInvalida("Não foi possível abrir esta planilha. Se ela tiver senha, tire a senha. Se o problema "
      + "continuar, abra o arquivo no Excel ou no LibreOffice e salve de novo como “Pasta de Trabalho do Excel (.xlsx)”.");
  }
  let cortada = false;
  const abas = wb.worksheets.filter((ws) => ws.state === "visible" || !ws.state).map((ws) => {
    if (ws.rowCount > LIMITE_LINHAS) cortada = true;
    const linhas: Celula[][] = [];
    for (let r = 1; r <= Math.min(ws.rowCount, LIMITE_LINHAS); r++) {
      const row = ws.getRow(r);
      const linha: Celula[] = [];
      for (let c = 1; c <= row.cellCount; c++) linha.push(celula(row.getCell(c).value));
      linhas.push(linha);
    }
    return { nome: ws.name, linhas };
  });
  return { abas, cortada };
}

export async function lerPlanilhaExtrato(bytes: Uint8Array, arquivo = ""): Promise<ResultadoPlanilha> {
  const { abas, cortada } = await lerAbasXlsx(bytes);
  const r = lerExtratoDeAbas(abas, arquivo);
  if (cortada) r.avisos.unshift(`A planilha é muito grande: só as primeiras ${LIMITE_LINHAS.toLocaleString("pt-BR")} linhas de cada aba foram lidas.`);
  return r;
}
