/**
 * Chave para não importar o mesmo lançamento do extrato duas vezes (portado de banco.py).
 *
 * - Usa o FITID quando ele existe e é único dentro do arquivo (junto com banco e conta,
 *   porque o FITID só é único dentro de uma conta).
 * - Se não houver FITID, ou se ele se repetir no arquivo, usa um hash de
 *   data + valor + descrição + posição no arquivo (+ banco e conta).
 *
 * Nada é descartado em silêncio: a importação sempre informa "X novos, Y já existiam".
 */

import { chave } from "../regras/validacao";

export interface LancamentoParaChave {
  data: string; // AAAA-MM-DD
  valorCentavos: number;
  descricao?: string | null;
  fitid?: string | null;
}

async function sha256(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function calcularChavesDedup(lancamentos: LancamentoParaChave[], banco?: string | null,
  conta?: string | null): Promise<string[]> {
  const bancoK = (banco ?? "").trim();
  const contaK = (conta ?? "").trim();
  const contagem = new Map<string, number>();
  for (const l of lancamentos) {
    const f = (l.fitid ?? "").trim();
    contagem.set(f, (contagem.get(f) ?? 0) + 1);
  }
  return Promise.all(lancamentos.map(async (l, posicao) => {
    const fitid = (l.fitid ?? "").trim();
    if (fitid && contagem.get(fitid) === 1) return `fitid|${bancoK}|${contaK}|${fitid}`;
    const base = [l.data, String(Math.trunc(l.valorCentavos)), chave(l.descricao), String(posicao), bancoK, contaK]
      .join("|");
    return `hash|${(await sha256(base)).slice(0, 32)}`;
  }));
}
