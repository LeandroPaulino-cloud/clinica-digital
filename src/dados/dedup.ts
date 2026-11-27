/**
 * Chave para não importar o mesmo lançamento do extrato duas vezes (portado de banco.py).
 *
 * - Usa o FITID quando ele existe e é único dentro do arquivo (junto com banco e conta,
 *   porque o FITID só é único dentro de uma conta).
 * - Se não houver FITID, ou se ele se repetir no arquivo, usa um hash de
 *   data + valor + descrição + posição no arquivo (+ banco e conta).
 * - Planilha (.xlsx): não tem FITID. No lugar da posição no arquivo usa a ORDEM entre lançamentos iguais
 *   (mesma data, valor e descrição). Assim duas planilhas de períodos que se sobrepõem reconhecem os
 *   lançamentos em comum, e dois lançamentos iguais no mesmo dia continuam sendo dois.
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

export type ModoChave = "ofx" | "planilha";

export async function calcularChavesDedup(lancamentos: LancamentoParaChave[], banco?: string | null,
  conta?: string | null, modo: ModoChave = "ofx"): Promise<string[]> {
  const bancoK = (banco ?? "").trim();
  const contaK = (conta ?? "").trim();
  if (modo === "planilha") {
    const ordem = new Map<string, number>();
    return Promise.all(lancamentos.map(async (l) => {
      const igual = [l.data, String(Math.trunc(l.valorCentavos)), chave(l.descricao)].join("|");
      const n = ordem.get(igual) ?? 0;
      ordem.set(igual, n + 1);
      return `planilha|${(await sha256([igual, String(n), bancoK, contaK].join("|"))).slice(0, 32)}`;
    }));
  }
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
