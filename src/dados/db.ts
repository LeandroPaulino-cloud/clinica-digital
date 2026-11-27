/**
 * Banco interno no navegador (IndexedDB via Dexie) — a fonte da verdade.
 * As planilhas e os backups na pasta de trabalho são gerados a partir dele.
 *
 * Regras (as mesmas da Fase 1):
 * - valores em centavos inteiros; datas "AAAA-MM-DD"; competência "AAAA-MM";
 * - exatamente 2 empresas (posições 1 e 2), CNPJ válido e diferente;
 * - extrato com chave_dedup única por empresa (ver dedup.ts).
 *
 * Para mudar o esquema: crie this.version(N) com a migração e aumente VERSAO_ESQUEMA.
 *
 * Histórico do esquema:
 * - v1: empresas, extrato, notas, preferencias.
 * - v2: tabela importacoes; extrato e notas guardam importacaoId (para desfazer uma importação).
 */

import Dexie, { type Table } from "dexie";

export const NOME_BANCO = "clinica-digital";
export const VERSAO_ESQUEMA = 2;

export type Posicao = 1 | 2;

export interface Empresa {
  id?: number;
  posicao: Posicao;
  nome: string;
  /** Só letras e números, sem pontuação (formatar com formatarCnpj). */
  cnpj: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface LancamentoExtrato {
  id?: number;
  empresaId: number;
  competencia: string; // AAAA-MM
  data: string; // AAAA-MM-DD
  descricao: string | null;
  valorCentavos: number; // negativo = saída
  tipo: string | null; // tipo informado pelo banco (CREDIT, DEBIT...)
  fitid: string | null; // id da transação no banco (pode faltar ou se repetir)
  banco: string | null;
  conta: string | null;
  chaveDedup: string;
  posicaoNoArquivo: number;
  arquivoOrigem: string | null;
  hashArquivo: string | null;
  importadoEm: string;
  /** Importação de onde veio (null para dados de antes da v2). */
  importacaoId: number | null;
}

export type OrigemNota = "print" | "pdf" | "xml" | "manual";

/** Se o valor da nota já entrou (a lista de notas do sistema da clínica mostra "A receber" ou "Recebido"). */
export type Recebimento = "a-receber" | "recebido";
export const NOMES_RECEBIMENTO: Record<Recebimento, string> = { "a-receber": "A receber", recebido: "Recebido" };

/** Situação da nota fiscal (autorizada pela prefeitura, ainda processando, ou cancelada). */
export type SituacaoNota = "autorizada" | "processando" | "cancelada";
export const NOMES_SITUACAO: Record<SituacaoNota, string> = { autorizada: "Autorizada", processando: "Processando",
  cancelada: "Cancelada" };

export interface Nota {
  id?: number;
  empresaId: number;
  competencia: string;
  nome: string | null;
  cpf: string | null;
  data: string;
  formaPagamento: string | null;
  valorCentavos: number;
  origem: OrigemNota;
  numeroNota: string | null;
  arquivoOrigem: string | null;
  hashArquivo: string | null;
  confiancaOcr: number | null;
  conferido: boolean;
  criadoEm: string;
  atualizadoEm: string;
  importacaoId: number | null;
  /** Desde a versão 0.7 (notas antigas não têm): recebimento, situação e descrição do serviço. */
  recebimento?: Recebimento | null;
  situacao?: SituacaoNota | null;
  descricao?: string | null;
}

export type TipoImportacao = "ofx" | "xlsx" | "print" | "pdf" | "xml";

/** Importações que trazem lançamentos do extrato do banco. */
export const TIPOS_EXTRATO: readonly TipoImportacao[] = ["ofx", "xlsx"];

/** Importações de nota fiscal (uma nota por importação, para poder desfazer cada uma). */
export const TIPOS_NOTA: readonly TipoImportacao[] = ["print", "pdf", "xml"];

/** Uma importação (um arquivo de extrato, um print ou um XML), para mostrar o histórico e poder desfazer. */
export interface Importacao {
  id?: number;
  empresaId: number;
  tipo: TipoImportacao;
  arquivo: string | null;
  hashArquivo: string | null;
  banco: string | null;
  conta: string | null;
  /** Período coberto (AAAA-MM-DD), quando o arquivo informa. */
  inicio: string | null;
  fim: string | null;
  novos: number;
  jaExistiam: number;
  /** Chaves dos lançamentos que já existiam (para desfazer outra importação sem apagar o que também veio nesta).
   *  Importações antigas não têm este campo. */
  repetidas?: string[];
  criadoEm: string;
  desfeitaEm: string | null;
}

export interface Preferencia {
  chave: string;
  valor: unknown;
}

export class BancoClinica extends Dexie {
  empresas!: Table<Empresa, number>;
  extrato!: Table<LancamentoExtrato, number>;
  notas!: Table<Nota, number>;
  preferencias!: Table<Preferencia, string>;
  importacoes!: Table<Importacao, number>;

  constructor(nome = NOME_BANCO) {
    super(nome);
    this.version(1).stores({
      empresas: "++id, &posicao, &cnpj",
      extrato: "++id, empresaId, [empresaId+competencia], &[empresaId+chaveDedup]",
      notas: "++id, empresaId, [empresaId+competencia]",
      preferencias: "chave",
    });
    this.version(2).stores({
      extrato: "++id, empresaId, [empresaId+competencia], &[empresaId+chaveDedup], importacaoId",
      notas: "++id, empresaId, [empresaId+competencia], importacaoId",
      importacoes: "++id, empresaId, hashArquivo",
    }).upgrade(async (tx) => {
      await tx.table("extrato").toCollection().modify((l: LancamentoExtrato) => { l.importacaoId ??= null; });
      await tx.table("notas").toCollection().modify((n: Nota) => { n.importacaoId ??= null; });
    });
  }
}
