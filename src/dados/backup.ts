/**
 * Formato do backup (um arquivo .json com TODOS os dados) e restauração (portado de backup.py).
 *
 * - O backup é gerado depois de cada gravação e gravado na pasta de trabalho (ver pasta/sincronizar.ts),
 *   guardando os 30 automáticos mais recentes.
 * - Restaurar confere se o arquivo é mesmo um backup válido antes de trocar qualquer coisa.
 * - A "lembrança" da pasta (permissão do navegador) não vai no backup: é deste computador.
 */

import { cnpjValido } from "../regras/validacao";
import { type BancoClinica, type Empresa, type Importacao, type LancamentoExtrato, type Nota, type Preferencia,
  VERSAO_ESQUEMA } from "./db";

export const APP_BACKUP = "clinica-digital";
/** 1: empresas, extrato, notas, preferencias. 2: + importacoes e importacaoId. Backups do formato 1 continuam aceitos. */
export const FORMATO_BACKUP = 2;
export const MANTER_AUTOMATICOS = 30;
/** Preferências que são deste computador e nunca entram no backup nem são trocadas ao restaurar. */
export const PREFERENCIAS_LOCAIS = new Set(["pasta"]);

export type TipoBackup = "auto" | "manual" | "antes-de-restaurar";

export interface ArquivoBackup {
  app: typeof APP_BACKUP;
  formato: number;
  esquema: number;
  criadoEm: string;
  empresas: Empresa[];
  extrato: LancamentoExtrato[];
  notas: Nota[];
  preferencias: Preferencia[];
  importacoes: Importacao[];
}

export class BackupInvalido extends Error {}

export async function exportarBackup(db: BancoClinica): Promise<ArquivoBackup> {
  return db.transaction("r", [db.empresas, db.extrato, db.notas, db.preferencias, db.importacoes], async () => ({
    app: APP_BACKUP,
    formato: FORMATO_BACKUP,
    esquema: VERSAO_ESQUEMA,
    criadoEm: new Date().toISOString(),
    empresas: await db.empresas.toArray(),
    extrato: await db.extrato.toArray(),
    notas: await db.notas.toArray(),
    preferencias: (await db.preferencias.toArray()).filter((p) => !PREFERENCIAS_LOCAIS.has(p.chave)),
    importacoes: await db.importacoes.toArray(),
  }));
}

export function backupParaTexto(b: ArquivoBackup): string {
  return JSON.stringify(b);
}

const lista = (v: unknown): v is unknown[] => Array.isArray(v);
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Confere o conteúdo e devolve o backup tipado. Mensagens prontas para o usuário. */
export function validarBackup(dados: unknown): ArquivoBackup {
  const invalido = "Este arquivo não é um backup da Clínica Digital.";
  if (!obj(dados) || dados.app !== APP_BACKUP) throw new BackupInvalido(invalido);
  if (typeof dados.formato !== "number" || dados.formato > FORMATO_BACKUP
    || typeof dados.esquema !== "number" || dados.esquema > VERSAO_ESQUEMA) {
    throw new BackupInvalido("Este backup foi feito por uma versão mais nova da Clínica Digital. Atualize o app.");
  }
  if (!lista(dados.empresas) || !lista(dados.extrato) || !lista(dados.notas) || !lista(dados.preferencias)) {
    throw new BackupInvalido(invalido);
  }
  const empresas = dados.empresas;
  if (empresas.length !== 2 || !empresas.every((e) => obj(e) && typeof e.id === "number"
    && (e.posicao === 1 || e.posicao === 2) && typeof e.nome === "string" && cnpjValido(e.cnpj))) {
    throw new BackupInvalido("Este backup está danificado (empresas inválidas) e não pode ser usado.");
  }
  const ids = new Set(empresas.map((e) => (e as Empresa).id));
  const registroOk = (r: unknown) => obj(r) && typeof r.id === "number" && ids.has(r.empresaId as number)
    && typeof r.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.data) && typeof r.competencia === "string"
    && Number.isInteger(r.valorCentavos);
  if (!dados.extrato.every((l) => registroOk(l) && typeof (l as LancamentoExtrato).chaveDedup === "string")
    || !dados.notas.every(registroOk)) {
    throw new BackupInvalido("Este backup está danificado (lançamentos ou notas inválidos) e não pode ser usado.");
  }
  if (!dados.preferencias.every((p) => obj(p) && typeof p.chave === "string")) throw new BackupInvalido(invalido);
  // formato 1 não tinha importações: completa com o que falta
  const importacoes = dados.importacoes === undefined ? [] : dados.importacoes;
  if (!lista(importacoes) || !importacoes.every((i) => obj(i) && typeof i.id === "number" && ids.has(i.empresaId as number))) {
    throw new BackupInvalido("Este backup está danificado (importações inválidas) e não pode ser usado.");
  }
  const comImportacao = <T>(r: unknown) => ({ importacaoId: null, ...(r as object) }) as T;
  return {
    ...(dados as unknown as ArquivoBackup),
    extrato: dados.extrato.map((l) => comImportacao<LancamentoExtrato>(l)),
    notas: dados.notas.map((n) => comImportacao<Nota>(n)),
    importacoes: importacoes as Importacao[],
  };
}

export function lerBackupDeTexto(texto: string): ArquivoBackup {
  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new BackupInvalido("Este arquivo não é um backup da Clínica Digital (ou está danificado).");
  }
  return validarBackup(dados);
}

/** Troca TODOS os dados pelos do backup (numa única transação: ou troca tudo, ou nada). */
export async function restaurarBackup(db: BancoClinica, backup: ArquivoBackup): Promise<void> {
  const b = validarBackup(backup);
  await db.transaction("rw", [db.empresas, db.extrato, db.notas, db.preferencias, db.importacoes], async () => {
    const locais = (await db.preferencias.toArray()).filter((p) => PREFERENCIAS_LOCAIS.has(p.chave));
    await Promise.all([db.empresas.clear(), db.extrato.clear(), db.notas.clear(), db.preferencias.clear(),
      db.importacoes.clear()]);
    await db.empresas.bulkAdd(b.empresas);
    await db.extrato.bulkAdd(b.extrato);
    await db.notas.bulkAdd(b.notas);
    await db.importacoes.bulkAdd(b.importacoes);
    await db.preferencias.bulkPut([...b.preferencias.filter((p) => !PREFERENCIAS_LOCAIS.has(p.chave)), ...locais]);
  });
}

// --------------------------------------------------------------------------- nomes dos arquivos
const RE_NOME = /^clinica-backup_(auto|manual|antes-de-restaurar)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})-(\d{3})\.json$/;

const dois = (n: number) => String(n).padStart(2, "0");

export function nomeArquivoBackup(tipo: TipoBackup, quando = new Date()): string {
  const d = `${quando.getFullYear()}-${dois(quando.getMonth() + 1)}-${dois(quando.getDate())}`;
  const h = `${dois(quando.getHours())}${dois(quando.getMinutes())}${dois(quando.getSeconds())}`;
  return `clinica-backup_${tipo}_${d}_${h}-${String(quando.getMilliseconds()).padStart(3, "0")}.json`;
}

export interface InfoBackup {
  nome: string;
  tipo: TipoBackup;
  criadoEm: Date;
  descricao: string;
}

const DESCRICAO_TIPO: Record<TipoBackup, string> = {
  auto: "Automático", manual: "Feito por você", "antes-de-restaurar": "Antes de restaurar",
};

export function infoBackup(nome: string): InfoBackup | null {
  const m = RE_NOME.exec(nome);
  if (!m) return null;
  const [, tipo, a, mes, d, h, min, s, ms] = m;
  const criadoEm = new Date(Number(a), Number(mes) - 1, Number(d), Number(h), Number(min), Number(s), Number(ms));
  return {
    nome, tipo: tipo as TipoBackup, criadoEm,
    descricao: `${d}/${mes}/${a} às ${h}:${min}:${s} — ${DESCRICAO_TIPO[tipo as TipoBackup]}`,
  };
}

/** Do mais novo para o mais antigo (ignora arquivos que não são backups). */
export function ordenarBackups(nomes: string[]): InfoBackup[] {
  return nomes.map(infoBackup).filter((i): i is InfoBackup => i !== null)
    .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime() || b.nome.localeCompare(a.nome));
}

/** Nomes dos backups automáticos que devem ser apagados para sobrarem os 30 mais recentes. */
export function backupsParaApagar(nomes: string[]): string[] {
  return ordenarBackups(nomes).filter((i) => i.tipo === "auto").slice(MANTER_AUTOMATICOS).map((i) => i.nome);
}
