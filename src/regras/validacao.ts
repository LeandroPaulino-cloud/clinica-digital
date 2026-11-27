/**
 * Validação e padronização: CPF, CNPJ, datas, dinheiro, nomes e forma de pagamento.
 * Portado de normalizador/validacao.py (branch fase1-desktop).
 *
 * Regra de ouro: quando algo não é reconhecido, o valor original é MANTIDO
 * (para o funcionário ver e corrigir) e um aviso é devolvido junto.
 *
 * Diferenças de propósito em relação ao Python:
 * - Datas são texto ISO "AAAA-MM-DD" (nunca Date do JavaScript, que troca o dia por causa do fuso).
 * - Dinheiro vira centavos inteiros direto do texto, sem passar por número decimal.
 */

/** Data no formato "AAAA-MM-DD". */
export type DataISO = string;

// --------------------------------------------------------------------------- texto
const ACENTOS: Record<string, string> = {
  á: "a", à: "a", â: "a", ã: "a", ä: "a",
  é: "e", è: "e", ê: "e", ë: "e",
  í: "i", ì: "i", î: "i", ï: "i",
  ó: "o", ò: "o", ô: "o", õ: "o", ö: "o",
  ú: "u", ù: "u", û: "u", ü: "u",
  ç: "c", ñ: "n", º: "o", ª: "a",
};
for (const [k, v] of Object.entries({ ...ACENTOS })) {
  if (k !== "º" && k !== "ª") ACENTOS[k.toUpperCase()] = v.toUpperCase();
}

const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e", "d'", "di", "du", "van", "von"]);

/** Remove acentos trocando 1 caractere por 1 (as posições no texto se mantêm). */
export function semAcento(s: string): string {
  let r = "";
  for (const c of String(s)) r += ACENTOS[c] ?? c;
  return r;
}

/** Converte qualquer valor em texto (1234.0 -> "1234"). */
export function textoDe(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (v instanceof Date) {
    const d = String(v.getDate()).padStart(2, "0");
    const m = String(v.getMonth() + 1).padStart(2, "0");
    return `${d}/${m}/${v.getFullYear()}`;
  }
  return String(v).trim();
}

/** Forma "comparável" de um texto: minúsculo, sem acento e sem pontuação. */
export function chave(s: unknown): string {
  if (s === null || s === undefined) return "";
  return semAcento(textoDe(s)).toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();
}

export function vazio(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && !v.trim());
}

export function soDigitos(v: unknown): string {
  return textoDe(v).replace(/\D/g, "");
}

export function soAlfanum(v: unknown): string {
  return textoDe(v).replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

const CONFUSOES_OCR: Record<string, string> = {
  O: "0", o: "0", D: "0", Q: "0", I: "1", l: "1", "|": "1", "]": "1", "[": "1", "!": "1", i: "1",
  S: "5", s: "5", B: "8", Z: "2", z: "2", G: "6", b: "6", g: "9", q: "9",
};

/** Corrige confusões típicas da leitura de imagem em campos numéricos ("432]" -> "4321", "12/O3" -> "12/03").
 *  Só mexe em pedaços de texto que são quase todos números. */
export function corrigirDigitos<T>(s: T): T | string {
  if (typeof s !== "string") return s;
  return s.replace(/\S+/g, (t) => {
    const relevantes = [...t].filter((c) => /[\p{L}\p{N}]/u.test(c) || "|[]!".includes(c));
    const digitos = [...t].filter((c) => /\d/.test(c)).length;
    if (relevantes.length && digitos / relevantes.length >= 0.6) {
      return [...t].map((c) => CONFUSOES_OCR[c] ?? c).join("");
    }
    return t;
  });
}

const eMaiuscula = (c: string) => c === c.toUpperCase() && c !== c.toLowerCase();
const eMinuscula = (c: string) => c === c.toLowerCase() && c !== c.toUpperCase();

/** "MARIA DOS SANTOS" -> "Maria dos Santos". Nomes já com maiúsculas/minúsculas mistas ficam como estão. */
export function normalizarNome(nome: unknown): string {
  const s = textoDe(nome).replace(/\s+/g, " ").replace(/^[ .,;:\-|]+|[ .,;:\-|]+$/g, "");
  if (!s) return s;
  const letras = [...s].filter((c) => /\p{L}/u.test(c));
  if (letras.length && !(letras.every(eMaiuscula) || letras.every(eMinuscula))) return s;
  return s.toLowerCase().split(" ")
    // maiúscula na primeira LETRA da palavra: "(menor)" -> "(Menor)"
    .map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.replace(/\p{L}/u, (c) => c.toUpperCase())))
    .join(" ");
}

// --------------------------------------------------------------------------- CPF / CNPJ
export function cpfValido(v: unknown): boolean {
  const d = soDigitos(v);
  if (d.length !== 11 || d === d.charAt(0).repeat(11)) return false;
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(d[n])) return false;
  }
  return true;
}

export function formatarCpf(v: unknown): string {
  let d = soDigitos(v);
  if (typeof v === "number" && d.length < 11) d = d.padStart(11, "0"); // planilhas perdem o zero da frente
  if (d.length !== 11) return textoDe(v);
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

function dvCnpj(base: string, pesos: number[]): number {
  let soma = 0;
  for (let i = 0; i < base.length; i++) soma += (base.charCodeAt(i) - 48) * (pesos[i] ?? 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Valida CNPJ numérico e também o CNPJ alfanumérico (em vigor desde julho/2026). */
export function cnpjValido(v: unknown): boolean {
  const s = soAlfanum(v);
  if (s.length !== 14 || !/^[0-9A-Z]{12}[0-9]{2}$/.test(s) || s === s.charAt(0).repeat(14)) return false;
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const p2 = [6, ...p1];
  return dvCnpj(s.slice(0, 12), p1) === Number(s[12]) && dvCnpj(s.slice(0, 13), p2) === Number(s[13]);
}

export function formatarCnpj(v: unknown): string {
  let s = soAlfanum(v);
  if (typeof v === "number" && s.length < 14) s = s.padStart(14, "0");
  if (s.length !== 14) return textoDe(v);
  return `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}`;
}

// --------------------------------------------------------------------------- datas
const MESES: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4,
  maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8,
  setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
};

export const RE_DATA = /(?<!\d)(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4}|\d{2})(?!\d)/;

function ano(a: string, hoje = new Date()): number {
  let n = Number(a);
  if (a.length === 2) {
    const limite = (hoje.getFullYear() % 100) + 1;
    n += n <= limite ? 2000 : 1900;
  }
  return n;
}

/** Monta "AAAA-MM-DD" só se a data existir de verdade (31/02 não existe). */
export function dataISO(a: number, m: number, d: number): DataISO | null {
  if (!Number.isInteger(a) || !Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1) return null;
  const t = new Date(Date.UTC(a, m - 1, d));
  if (t.getUTCFullYear() !== a || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${String(a).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseData(v: unknown): DataISO | null {
  if (vazio(v) || typeof v === "boolean") return null;
  if (v instanceof Date) return dataISO(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === "number") {
    if (v > 20000 && v < 80000) { // número de série do Excel
      const t = new Date(Date.UTC(1899, 11, 30) + Math.trunc(v) * 86400000);
      return dataISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
    }
    return null;
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return dataISO(Number(m[1]), Number(m[2]), Number(m[3]));
  m = RE_DATA.exec(s);
  if (m) return dataISO(ano(m[3]!), Number(m[2]), Number(m[1]));
  m = /(\d{1,2})\s*(?:de\s+)?([a-z]{3,9})\.?\s*(?:de\s+)?(\d{4})/.exec(chave(s));
  if (m && MESES[m[2]!]) return dataISO(Number(m[3]), MESES[m[2]!]!, Number(m[1]));
  return null;
}

/** "2026-11-05" -> "05/11/2026". Texto que não é data volta como está. */
export function formatarData(d: unknown): string {
  const s = textoDe(d);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

/** Mês de referência "AAAA-MM" (ex.: "2026-11"). Aceita data ISO ou texto de data. */
export function competencia(d: unknown): string | null {
  const iso = parseData(d);
  return iso ? iso.slice(0, 7) : null;
}

// --------------------------------------------------------------------------- dinheiro
/** Lê um valor em reais e devolve CENTAVOS inteiros ("R$ 1.234,50" -> 123450). */
export function parseValor(v: unknown): number | null {
  if (vazio(v) || typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(Number((v * 100).toFixed(6))) : null;
  let s = String(v).trim().replace(/r\s*\$|brl|reais/gi, "").trim();
  const negativo = s.startsWith("-") || (s.startsWith("(") && s.endsWith(")"));
  s = s.replace(/[^\d,.]/g, "");
  if (!/\d/.test(s)) return null;
  if (s.includes(",") && s.includes(".")) {
    s = s.lastIndexOf(",") > s.lastIndexOf(".")
      ? s.replace(/\./g, "").replace(",", ".") // 1.234,50
      : s.replace(/,/g, ""); // 1,234.50
  } else if (s.includes(",")) {
    s = (s.match(/,/g) ?? []).length === 1 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(".")) {
    const partes = s.split(".");
    if (partes.length > 2 || partes[1]?.length === 3) s = s.replace(/\./g, ""); // 1.500 = mil e quinhentos
  }
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const frac = (m[2] ?? "").padEnd(3, "0");
  let centavos = Number(m[1] || "0") * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) centavos += 1; // arredonda a terceira casa
  return negativo ? -centavos : centavos;
}

/** 123450 -> "1.234,50" (padrão brasileiro). */
export function formatarValor(centavos: number): string {
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(Math.round(centavos));
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sinal}${reais},${String(abs % 100).padStart(2, "0")}`;
}

/** 123450 -> "R$ 1.234,50". */
export function formatarDinheiro(centavos: number): string {
  return centavos < 0 ? `-R$ ${formatarValor(-centavos)}` : `R$ ${formatarValor(centavos)}`;
}

// --------------------------------------------------------------------------- pagamento
export function formaPagamento(v: unknown): string {
  const k = chave(v);
  const regras: [string, string][] = [
    ["pix", "Pix"], ["dinheiro", "Dinheiro"], ["especie", "Dinheiro"],
    ["credito", "Cartão de crédito"], ["debito", "Cartão de débito"], ["cartao", "Cartão"],
    ["boleto", "Boleto"], ["convenio", "Convênio"], ["plano", "Convênio"],
    ["transfer", "Transferência"], ["ted", "Transferência"], ["cheque", "Cheque"],
  ];
  for (const [termo, nome] of regras) {
    if (new RegExp(`\\b${termo}`).test(k)) return nome;
  }
  return textoDe(v);
}

// --------------------------------------------------------------------------- nota
export interface CamposNota {
  nome?: unknown;
  cpf?: unknown;
  data?: unknown;
  formaPagamento?: unknown;
  valor?: unknown;
}

export interface NotaNormalizada {
  nome: string | null;
  cpf: string | null;
  /** "AAAA-MM-DD" quando reconhecida; senão, o texto original (com um problema na lista). */
  data: string | null;
  formaPagamento: string | null;
  /** Centavos quando reconhecido; senão, o texto original (com um problema na lista). */
  valor: number | string | null;
}

/** Padroniza os campos de uma nota (Nome, CPF, Data, Forma de pagamento, Valor total). */
export function normalizarNota(campos: CamposNota): { nota: NotaNormalizada; problemas: string[] } {
  const nota: NotaNormalizada = { nome: null, cpf: null, data: null, formaPagamento: null, valor: null };
  const problemas: string[] = [];

  if (!vazio(campos.nome)) nota.nome = normalizarNome(campos.nome);
  if (!vazio(campos.cpf)) {
    nota.cpf = formatarCpf(corrigirDigitos(campos.cpf));
    if (!cpfValido(nota.cpf)) problemas.push(`CPF inválido (${textoDe(campos.cpf)})`);
  }
  if (!vazio(campos.data)) {
    const d = parseData(corrigirDigitos(campos.data));
    nota.data = d ?? textoDe(campos.data);
    if (!d) problemas.push(`Data não reconhecida (${textoDe(campos.data)})`);
  }
  if (!vazio(campos.formaPagamento)) nota.formaPagamento = formaPagamento(campos.formaPagamento);
  if (!vazio(campos.valor)) {
    const c = parseValor(corrigirDigitos(campos.valor));
    nota.valor = c !== null ? Math.abs(c) : textoDe(campos.valor);
    if (c === null) problemas.push(`Valor não reconhecido (${textoDe(campos.valor)})`);
  }
  if (vazio(nota.data)) problemas.push("Falta a data");
  if (vazio(nota.valor)) problemas.push("Falta o valor total");
  return { nota, problemas };
}
