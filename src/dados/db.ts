/**
 * Banco interno no navegador (IndexedDB via Dexie) — a fonte da verdade.
 * As planilhas e os backups na pasta de trabalho são gerados a partir dele.
 *
 * Regras (as mesmas da Fase 1):
 * - valores em centavos inteiros; datas "AAAA-MM-DD"; competência "AAAA-MM";
 * - exatamente 2 empresas (posições 1 e 2), CNPJ válido e diferente;
 * - extrato com chave_dedup única por empresa (ver dedup.ts).
 *
 * Para mudar o esquema: crie this.version(2) com a migração e aumente VERSAO_ESQUEMA.
 */

import Dexie, { type Table } from "dexie";

export const NOME_BANCO = "clinica-digital";
export const VERSAO_ESQUEMA = 1;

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
}

export type OrigemNota = "print" | "xml" | "manual";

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

  constructor(nome = NOME_BANCO) {
    super(nome);
    this.version(1).stores({
      empresas: "++id, &posicao, &cnpj",
      extrato: "++id, empresaId, [empresaId+competencia], &[empresaId+chaveDedup]",
      notas: "++id, empresaId, [empresaId+competencia]",
      preferencias: "chave",
    });
  }
}
