/**
 * Leitor de extrato bancário OFX, tolerante às variações dos bancos brasileiros.
 *
 * Aceita:
 * - OFX 1.x (SGML, tags de valor sem fechamento) e OFX 2.x (XML);
 * - acentuação em UTF-8 ou Windows-1252 (o cabeçalho nem sempre diz a verdade);
 * - valor com ponto ou vírgula; datas com fuso ("20261103120000[-3:BRT]": só o dia é usado, sem converter);
 * - FITID vazio ou repetido (a deduplicação usa outra chave nesses casos);
 * - "&" sem escape, NAME e/ou MEMO, só DTUSER;
 * - fatura de cartão (CCSTMTRS) e mais de uma conta no mesmo arquivo;
 * - débito que vem sem o sinal de menos (corrigido pelo tipo do lançamento, com aviso).
 *
 * Nada é descartado em silêncio: lançamentos sem data ou valor válidos viram avisos.
 */

import { dataISO, parseValor, type DataISO } from "./validacao";

export interface LancamentoOfx {
  data: DataISO;
  valorCentavos: number; // negativo = saída
  descricao: string;
  fitid: string | null;
  tipo: string | null;
  documento: string | null;
}

export interface ContaOfx {
  banco: string | null; // código do banco, como veio (ex.: "0341")
  agencia: string | null;
  conta: string | null;
  tipoConta: string | null;
  cartao: boolean;
  moeda: string | null;
  inicio: DataISO | null;
  fim: DataISO | null;
  saldo: { valorCentavos: number; data: DataISO | null } | null;
  lancamentos: LancamentoOfx[];
}

export interface ResultadoOfx {
  contas: ContaOfx[];
  avisos: string[];
}

export class OfxInvalido extends Error {}

// --------------------------------------------------------------------------- texto do arquivo
/** UTF-8 quando o arquivo é UTF-8 válido; senão Windows-1252 (o cabeçalho CHARSET costuma mentir). */
export function decodificarOfx(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function desescapar(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteiro, nome: string) => {
    if (nome[0] === "#") {
      const n = nome[1]?.toLowerCase() === "x" ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : inteiro;
    }
    return ENTIDADES[nome.toLowerCase()] ?? inteiro;
  });
}

/** Valor de uma tag "folha" (<TAG>valor), com ou sem </TAG>. */
function valor(bloco: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(bloco);
  const v = m?.[1] ? desescapar(m[1]).replace(/\s+/g, " ").trim() : "";
  return v || null;
}

/** Blocos <TAG>...</TAG>. Se o banco esqueceu de fechar, corta no próximo <TAG> ou no fim. */
function blocos(texto: string, tag: string): string[] {
  const fechados = [...texto.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "gi"))].map((m) => m[1]!);
  if (fechados.length) return fechados;
  const partes = texto.split(new RegExp(`<${tag}>`, "i"));
  return partes.length > 1 ? partes.slice(1) : [];
}

// --------------------------------------------------------------------------- campos
/** "20261103120000[-3:BRT]" -> "2026-11-03" (só o dia; o fuso é ignorado de propósito). */
export function dataOfx(s: string | null): DataISO | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(s ?? "");
  return m ? dataISO(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** Valor do OFX em centavos. No OFX um único separador é sempre o decimal ("1.500" = 1,50). */
export function valorOfx(s: string | null): number | null {
  const t = (s ?? "").replace(/\s/g, "");
  const m = /^([+-])?(\d*)(?:[.,](\d+))?$/.exec(t);
  if (!m || (!m[2] && !m[3])) return t ? parseValor(t) : null;
  const frac = (m[3] ?? "").padEnd(3, "0");
  let centavos = Number(m[2] || "0") * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) centavos += 1;
  return m[1] === "-" ? -centavos : centavos;
}

const TIPOS_SAIDA = new Set(["DEBIT", "PAYMENT", "CHECK", "FEE", "SRVCHG", "ATM", "POS", "CASH", "DIRECTDEBIT",
  "REPEATPMT"]);

function descricao(nome: string | null, memo: string | null): string {
  if (nome && memo) {
    const a = nome.toLowerCase(), b = memo.toLowerCase();
    if (a.includes(b)) return nome;
    if (b.includes(a)) return memo;
    return `${nome} — ${memo}`;
  }
  return memo ?? nome ?? "";
}

// --------------------------------------------------------------------------- leitura
export function lerOfx(texto: string): ResultadoOfx {
  const inicioOfx = texto.search(/<OFX>/i);
  if (inicioOfx < 0) throw new OfxInvalido("Este arquivo não parece ser um extrato OFX. Baixe o extrato no site do banco "
    + "escolhendo o formato OFX (às vezes chamado de “Money” ou “OFX/Money”).");
  const corpo = texto.slice(inicioOfx);
  const avisos: string[] = [];

  const extratos = [
    ...blocos(corpo, "STMTRS").map((b) => ({ bloco: b, cartao: false })),
    ...blocos(corpo, "CCSTMTRS").map((b) => ({ bloco: b, cartao: true })),
  ];
  if (!extratos.length && /<STMTTRN>/i.test(corpo)) extratos.push({ bloco: corpo, cartao: false });

  let semData = 0, semValor = 0, semSinal = 0;
  const contas: ContaOfx[] = extratos.map(({ bloco, cartao }) => {
    const origem = blocos(bloco, cartao ? "CCACCTFROM" : "BANKACCTFROM")[0] ?? "";
    const lista = blocos(bloco, "BANKTRANLIST")[0] ?? bloco;
    const saldo = blocos(bloco, "LEDGERBAL")[0];

    const lancamentos: LancamentoOfx[] = [];
    for (const t of blocos(lista, "STMTTRN")) {
      const data = dataOfx(valor(t, "DTPOSTED")) ?? dataOfx(valor(t, "DTUSER"));
      let centavos = valorOfx(valor(t, "TRNAMT"));
      if (!data) { semData++; continue; }
      if (centavos === null) { semValor++; continue; }
      const tipo = valor(t, "TRNTYPE")?.toUpperCase() ?? null;
      if (tipo && TIPOS_SAIDA.has(tipo) && centavos > 0) { centavos = -centavos; semSinal++; }
      lancamentos.push({
        data, valorCentavos: centavos, descricao: descricao(valor(t, "NAME"), valor(t, "MEMO")),
        fitid: valor(t, "FITID"), tipo, documento: valor(t, "CHECKNUM") ?? valor(t, "REFNUM"),
      });
    }
    const datas = lancamentos.map((l) => l.data).sort();
    const saldoValor = saldo ? valorOfx(valor(saldo, "BALAMT")) : null;
    return {
      banco: valor(origem, "BANKID"), agencia: valor(origem, "BRANCHID"), conta: valor(origem, "ACCTID"),
      tipoConta: valor(origem, "ACCTTYPE"), cartao, moeda: valor(bloco, "CURDEF"),
      inicio: dataOfx(valor(lista, "DTSTART")) ?? datas[0] ?? null,
      fim: dataOfx(valor(lista, "DTEND")) ?? datas[datas.length - 1] ?? null,
      saldo: saldoValor === null ? null : { valorCentavos: saldoValor, data: dataOfx(valor(saldo!, "DTASOF")) },
      lancamentos,
    };
  });

  if (semData) avisos.push(`${semData} ${semData === 1 ? "lançamento foi ignorado por não ter" : "lançamentos foram ignorados por não terem"} uma data válida.`);
  if (semValor) avisos.push(`${semValor} ${semValor === 1 ? "lançamento foi ignorado por não ter" : "lançamentos foram ignorados por não terem"} um valor válido.`);
  if (semSinal) avisos.push(`${semSinal} ${semSinal === 1 ? "débito veio" : "débitos vieram"} sem o sinal de menos e ${semSinal === 1 ? "foi tratado" : "foram tratados"} como saída.`);
  if (contas.some((c) => c.moeda && c.moeda.toUpperCase() !== "BRL")) avisos.push("Este extrato não está em reais (BRL).");
  if (!contas.length || contas.every((c) => !c.lancamentos.length)) avisos.push("O arquivo não tem nenhum lançamento.");
  return { contas, avisos };
}

// --------------------------------------------------------------------------- nomes dos bancos
const BANCOS: Record<string, string> = {
  "001": "Banco do Brasil", "004": "Banco do Nordeste", "033": "Santander", "041": "Banrisul", "070": "BRB",
  "077": "Inter", "104": "Caixa", "208": "BTG Pactual", "212": "Banco Original", "237": "Bradesco",
  "260": "Nubank", "290": "PagBank", "323": "Mercado Pago", "336": "C6 Bank", "341": "Itaú", "380": "PicPay",
  "422": "Safra", "623": "Banco Pan", "655": "Banco Votorantim", "748": "Sicredi", "756": "Sicoob",
};

/** "0341" -> "Itaú (341)". Código desconhecido -> "Banco 999". */
export function nomeBanco(codigo: string | null): string {
  if (!codigo) return "Banco não informado";
  const c = codigo.replace(/\D/g, "").replace(/^0+(?=\d{3})/, "").padStart(3, "0");
  return BANCOS[c] ? `${BANCOS[c]} (${c})` : `Banco ${codigo}`;
}
