/**
 * Regras para achar dados em texto corrido (por exemplo, o texto lido de um print de nota fiscal).
 * Tudo local: palavras-chave e expressões regulares. Portado de normalizador/regras_texto.py.
 * A montagem da nota a partir destas regras entra na fase do "Importar print de nota".
 */

import { chave, cnpjValido, cpfValido, formatarCnpj, parseValor, RE_DATA, semAcento } from "./validacao";

type Campo = "nome" | "cpf" | "valor" | "formaPagamento" | "data";

const ROTULOS: Record<Campo, string[]> = {
  nome: ["nome do tomador", "nome / razao social", "nome/razao social", "razao social", "nome do cliente",
    "nome do paciente", "nome completo", "tomador", "paciente", "cliente", "nome"],
  cpf: ["cpf/cnpj", "cpf / cnpj", "cpf do tomador", "cpf do paciente", "cpf"],
  valor: ["valor total do servico", "valor total da nota", "valor dos servicos", "valor total",
    "valor liquido", "valor pago", "total a pagar", "valor", "total"],
  formaPagamento: ["forma de pagamento", "meio de pagamento", "pagamento"],
  data: ["data e hora de emissao", "data de emissao", "data da emissao", "emissao", "data"],
};

const ROTULO_PARA_CAMPO = new Map<string, Campo>();
for (const [campo, lista] of Object.entries(ROTULOS) as [Campo, string[]][]) {
  for (const r of lista) ROTULO_PARA_CAMPO.set(semAcento(r).toLowerCase(), campo);
}
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const RE_ROTULO = new RegExp(
  `(?<![a-z0-9])(${[...ROTULO_PARA_CAMPO.keys()].sort((a, b) => b.length - a.length).map(escapar).join("|")})\\s*:`,
  "gi",
);

export const RE_CPF = /(?<![\d.])(\d{3}[.\s]?\d{3}[.\s]?\d{3}\s?[-–]?\s?\d{2})(?!\d)/g;
export const RE_CNPJ = /(?<![\w.])([0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}\/?[0-9A-Z]{4}-?\d{2})(?!\d)/g;
export const RE_VALOR = /R\s?\$\s*(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2}|-?\d+(?:\.\d{2})?)/g;

const TERMOS_NOTA_FISCAL = ["nota fiscal", "nfs e", "nfse", "danfse", "danfe", "nfc e", "cupom fiscal"];

export function pareceNotaFiscal(texto: string): boolean {
  const k = chave(texto);
  return TERMOS_NOTA_FISCAL.some((t) => new RegExp(`\\b${escapar(t)}\\b`).test(k));
}

/** Lê linhas do tipo "Nome: Maria ... CPF: 123..." (vários rótulos na mesma linha).
 *  Fica com a primeira ocorrência de cada campo. */
export function camposRotulados(texto: string): Partial<Record<Campo, string>> {
  const achados: Partial<Record<Campo, string>> = {};
  for (const linha of texto.split(/\r?\n/)) {
    const normal = semAcento(linha).toLowerCase(); // mesma posição de cada letra da linha original
    const marcas = [...normal.matchAll(RE_ROTULO)];
    marcas.forEach((m, i) => {
      const fimRotulo = (m.index ?? 0) + m[0].length;
      const fim = i + 1 < marcas.length ? (marcas[i + 1]!.index ?? linha.length) : linha.length;
      const valor = linha.slice(fimRotulo, fim).replace(/^[ \t\-–;|_]+|[ \t\-–;|_]+$/g, "");
      const campo = ROTULO_PARA_CAMPO.get(m[1]!.toLowerCase());
      if (campo && valor && !(campo in achados)) achados[campo] = valor;
    });
  }
  return achados;
}

export function primeiroCpf(texto: string): string | null {
  for (const m of texto.matchAll(RE_CPF)) if (cpfValido(m[1])) return m[1]!;
  return null;
}

export function cnpjsNoTexto(texto: string): string[] {
  return [...texto.toUpperCase().matchAll(RE_CNPJ)].filter((m) => cnpjValido(m[1])).map((m) => formatarCnpj(m[1]));
}

/** Prefere o valor da linha com "total"/"quantia"; senão, o maior valor em R$. Devolve o texto do valor. */
export function valorPrincipal(texto: string): string | null {
  const candidatos: [number, number, string][] = [];
  for (const linha of texto.split(/\r?\n/)) {
    for (const m of linha.matchAll(RE_VALOR)) {
      const c = parseValor(m[1]);
      if (c !== null) {
        const peso = /total|quantia|importancia|pagar/.test(chave(linha)) ? 1 : 0;
        candidatos.push([peso, c, m[1]!]);
      }
    }
  }
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  return candidatos[0]![2];
}

export function formaPagamentoNoTexto(texto: string): string | null {
  const k = chave(texto);
  for (const termo of ["pix", "dinheiro", "cartao de credito", "cartao de debito", "credito", "debito", "boleto",
    "convenio", "transferencia"]) {
    if (new RegExp(`\\b${termo}\\b`).test(k)) return termo;
  }
  return null;
}

export function datas(texto: string): string[] {
  return [...texto.matchAll(new RegExp(RE_DATA.source, "g"))].map((m) => m[0]);
}
