/**
 * Importação de extrato (.ofx ou planilha .xlsx) em duas etapas, para a pessoa conferir antes de gravar:
 *   1. prepararExtrato: lê o arquivo, calcula totais e verifica se já foi importado, se a conta é da outra empresa
 *      e se há lançamentos parecidos vindos de outro arquivo (o mesmo extrato em outro formato);
 *   2. confirmarExtrato: grava na empresa escolhida e devolve "X novos, Y já existiam" de cada conta.
 */

import { type Clinica, mensagemImportacao, type ResumoImportacao } from "../dados/clinica";
import type { Empresa, Importacao } from "../dados/db";
import { calcularChavesDedup } from "../dados/dedup";
import { type ContaOfx, decodificarOfx, lerOfx } from "../regras/ofx";
import { lerPlanilhaExtrato } from "../regras/planilha_extrato";

export type FormatoExtrato = "ofx" | "xlsx";

export interface ContaPreparada extends ContaOfx {
  entradasCentavos: number;
  saidasCentavos: number;
  /** Outra empresa que já recebeu lançamentos desta conta (proteção contra importar na empresa errada). */
  outraEmpresa: Empresa | null;
  /** Lançamentos com a mesma data e valor de outros que já estão na empresa (talvez o mesmo extrato em outro formato). */
  parecidos: number;
}

export interface ExtratoPreparado {
  arquivo: string;
  formato: FormatoExtrato;
  hash: string;
  contas: ContaPreparada[];
  avisos: string[];
  /** O que foi lido da planilha (abas e colunas usadas). Vazio no .ofx. */
  detalhes: string[];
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

/** Formato pelo nome do arquivo; null se não for um dos aceitos. */
export function formatoDoArquivo(nome: string): FormatoExtrato | null {
  if (/\.ofx$/i.test(nome)) return "ofx";
  if (/\.xlsx$/i.test(nome)) return "xlsx";
  return null;
}

export async function impressaoDigital(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function prepararExtrato(clinica: Clinica, empresaId: number, arquivo: string, bytes: Uint8Array)
  : Promise<ExtratoPreparado> {
  const formato = formatoDoArquivo(arquivo) ?? "ofx";
  const { contas, avisos, detalhes } = formato === "xlsx"
    ? await lerPlanilhaExtrato(bytes, arquivo)
    : { ...lerOfx(decodificarOfx(bytes)), detalhes: [] };
  const hash = await impressaoDigital(bytes);
  const preparadas = contas.filter((c) => c.lancamentos.length).map((c) => ({
    ...c,
    entradasCentavos: c.lancamentos.reduce((s, l) => s + Math.max(l.valorCentavos, 0), 0),
    saidasCentavos: c.lancamentos.reduce((s, l) => s + Math.min(l.valorCentavos, 0), 0),
    outraEmpresa: null as Empresa | null,
    parecidos: 0,
  }));
  const prep = { arquivo, formato, hash, contas: preparadas, avisos, detalhes,
    jaImportado: await clinica.importacoesDoArquivo(hash) };
  await verificarContas(clinica, empresaId, prep);
  return prep;
}

/** Refaz as verificações que dependem da empresa de destino (chame de novo se a pessoa trocar a empresa). */
export async function verificarContas(clinica: Clinica, empresaId: number, prep: ExtratoPreparado): Promise<void> {
  for (const c of prep.contas) {
    c.outraEmpresa = await clinica.empresaQueUsaConta(empresaId, c.banco, c.conta);
    const chaves = await calcularChavesDedup(c.lancamentos, c.banco, c.conta, prep.formato === "xlsx" ? "planilha" : "ofx");
    c.parecidos = await clinica.lancamentosParecidos(empresaId,
      c.lancamentos.map((l, i) => ({ data: l.data, valorCentavos: l.valorCentavos, chaveDedup: chaves[i]! })), c.banco, c.conta);
  }
}

export async function confirmarExtrato(clinica: Clinica, empresaId: number, prep: ExtratoPreparado)
  : Promise<ResultadoExtrato> {
  const resultados: ResultadoConta[] = [];
  for (const c of prep.contas) {
    const r = await clinica.inserirExtrato(empresaId, c.lancamentos.map((l) => ({
      data: l.data, valorCentavos: l.valorCentavos, descricao: l.descricao, fitid: l.fitid, tipo: l.tipo,
    })), { tipo: prep.formato, banco: c.banco, conta: c.conta, arquivo: prep.arquivo, hash: prep.hash, inicio: c.inicio,
      fim: c.fim });
    resultados.push({ ...r, conta: c });
  }
  const novos = resultados.reduce((s, r) => s + r.novos, 0);
  const jaExistiam = resultados.reduce((s, r) => s + r.jaExistiam, 0);
  return { contas: resultados, novos, jaExistiam, mensagem: mensagemImportacao(novos, jaExistiam) };
}

/** "Itaú (341) · Agência 1234 · Conta 12345-6", "Cartão de crédito 5555****1234" ou, numa planilha sem esses dados,
 *  "Banco e conta não informados no arquivo". */
export function descreverConta(c: Pick<ContaOfx, "cartao" | "agencia" | "conta"> & { banco?: string | null },
  nomeBanco: string): string {
  if (c.cartao) return `Cartão de crédito ${c.conta ?? ""}`.trim();
  if (c.banco === null && !c.agencia && !c.conta) return "Banco e conta não informados no arquivo";
  return [nomeBanco, c.agencia ? `Agência ${c.agencia}` : null, c.conta ? `Conta ${c.conta}` : null]
    .filter(Boolean).join(" · ");
}
