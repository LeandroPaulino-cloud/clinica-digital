/**
 * Importação de extrato OFX em duas etapas, para a pessoa conferir antes de gravar:
 *   1. prepararExtrato: lê o arquivo, calcula totais e verifica se já foi importado e se a conta é da outra empresa;
 *   2. confirmarExtrato: grava na empresa escolhida e devolve "X novos, Y já existiam" de cada conta.
 */

import { type Clinica, mensagemImportacao, type ResumoImportacao } from "../dados/clinica";
import type { Empresa, Importacao } from "../dados/db";
import { type ContaOfx, decodificarOfx, lerOfx } from "../regras/ofx";

export interface ContaPreparada extends ContaOfx {
  entradasCentavos: number;
  saidasCentavos: number;
  /** Outra empresa que já recebeu lançamentos desta conta (proteção contra importar na empresa errada). */
  outraEmpresa: Empresa | null;
}

export interface ExtratoPreparado {
  arquivo: string;
  hash: string;
  contas: ContaPreparada[];
  avisos: string[];
  /** Vezes em que este mesmo arquivo já foi importado. */
  jaImportado: Importacao[];
}

export interface ResultadoConta extends ResumoImportacao {
  conta: ContaPreparada;
}

export interface ResultadoExtrato {
  contas: ResultadoConta[];
  novos: number;
  jaExistiam: number;
  mensagem: string;
}

export async function impressaoDigital(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function prepararExtrato(clinica: Clinica, empresaId: number, arquivo: string, bytes: Uint8Array)
  : Promise<ExtratoPreparado> {
  const { contas, avisos } = lerOfx(decodificarOfx(bytes));
  const hash = await impressaoDigital(bytes);
  const preparadas = contas.filter((c) => c.lancamentos.length).map((c) => ({
    ...c,
    entradasCentavos: c.lancamentos.reduce((s, l) => s + Math.max(l.valorCentavos, 0), 0),
    saidasCentavos: c.lancamentos.reduce((s, l) => s + Math.min(l.valorCentavos, 0), 0),
    outraEmpresa: null as Empresa | null,
  }));
  const prep = { arquivo, hash, contas: preparadas, avisos, jaImportado: await clinica.importacoesDoArquivo(hash) };
  await verificarContas(clinica, empresaId, prep);
  return prep;
}

/** Refaz a verificação "esta conta é da outra empresa?" (chame de novo se a pessoa trocar a empresa de destino). */
export async function verificarContas(clinica: Clinica, empresaId: number, prep: ExtratoPreparado): Promise<void> {
  for (const c of prep.contas) c.outraEmpresa = await clinica.empresaQueUsaConta(empresaId, c.banco, c.conta);
}

export async function confirmarExtrato(clinica: Clinica, empresaId: number, prep: ExtratoPreparado)
  : Promise<ResultadoExtrato> {
  const resultados: ResultadoConta[] = [];
  for (const c of prep.contas) {
    const r = await clinica.inserirExtrato(empresaId, c.lancamentos.map((l) => ({
      data: l.data, valorCentavos: l.valorCentavos, descricao: l.descricao, fitid: l.fitid, tipo: l.tipo,
    })), { banco: c.banco, conta: c.conta, arquivo: prep.arquivo, hash: prep.hash, inicio: c.inicio, fim: c.fim });
    resultados.push({ ...r, conta: c });
  }
  const novos = resultados.reduce((s, r) => s + r.novos, 0);
  const jaExistiam = resultados.reduce((s, r) => s + r.jaExistiam, 0);
  return { contas: resultados, novos, jaExistiam, mensagem: mensagemImportacao(novos, jaExistiam) };
}

/** "Itaú (341) · Agência 1234 · Conta 12345-6" ou "Cartão 5555********1234". */
export function descreverConta(c: Pick<ContaOfx, "cartao" | "agencia" | "conta">, nomeBanco: string): string {
  if (c.cartao) return `Cartão de crédito ${c.conta ?? ""}`.trim();
  return [nomeBanco, c.agencia ? `Agência ${c.agencia}` : null, c.conta ? `Conta ${c.conta}` : null]
    .filter(Boolean).join(" · ");
}
