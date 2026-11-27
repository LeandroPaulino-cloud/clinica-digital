/**
 * Meses de referência ("competência", no formato "AAAA-MM"): nomes por extenso, nomes curtos para o gráfico e a
 * sequência dos últimos meses. Sem Date do JavaScript nas contas (fuso não troca o mês).
 */

export const NOMES_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro",
  "outubro", "novembro", "dezembro"];

const partes = (competencia: string) => {
  const [a, m] = competencia.split("-").map(Number);
  return { ano: a ?? 2000, mes: m ?? 1 };
};

const montar = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, "0")}`;

/** Mês de hoje no relógio do computador. */
export function mesAtual(hoje = new Date()): string {
  return montar(hoje.getFullYear(), hoje.getMonth() + 1);
}

/** Soma (ou subtrai) meses: somarMeses("2026-01", -1) = "2025-12". */
export function somarMeses(competencia: string, quantos: number): string {
  const { ano, mes } = partes(competencia);
  const total = ano * 12 + (mes - 1) + quantos;
  return montar(Math.floor(total / 12), (total % 12) + 1);
}

/** Os últimos `quantos` meses terminando em `ate`, do mais antigo para o mais novo. */
export function ultimosMeses(ate: string, quantos = 12): string[] {
  return Array.from({ length: quantos }, (_, i) => somarMeses(ate, i - quantos + 1));
}

/** "2026-11" -> "novembro de 2026". */
export function nomeDoMes(competencia: string): string {
  const { ano, mes } = partes(competencia);
  return `${NOMES_MESES[mes - 1]} de ${ano}`;
}

/** "2026-11" -> "Novembro de 2026" (começo de frase ou título). */
export function nomeDoMesTitulo(competencia: string): string {
  const n = nomeDoMes(competencia);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** "2026-11" -> "nov/26" (eixo do gráfico). */
export function mesCurto(competencia: string): string {
  const { ano, mes } = partes(competencia);
  return `${NOMES_MESES[mes - 1]!.slice(0, 3)}/${String(ano).slice(2)}`;
}
