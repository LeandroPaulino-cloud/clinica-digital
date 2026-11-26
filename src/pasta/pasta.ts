/**
 * Pasta de trabalho escolhida pelo usuário (File System Access API, só Edge/Chrome).
 *
 * O "endereço" da pasta (o handle) fica guardado no IndexedDB, nas preferências locais.
 * O navegador pode pedir a permissão de novo depois de fechar; aí o app mostra "Reconectar pasta"
 * (requestPermission só funciona dentro de um clique do usuário).
 */

import type { Clinica } from "../dados/clinica";

export const PREF_PASTA = "pasta";
export const PREF_TIPO_PASTA = "tipoPasta";
export const SUBPASTA_BACKUPS = "Backups";

export type TipoPasta = "onedrive" | "local";
export type EstadoPasta = "sem-pasta" | "sem-permissao" | "ok";

export class PastaIndisponivel extends Error {}
export class ArquivoOcupado extends Error {
  constructor(readonly arquivo: string) {
    super(`O arquivo "${arquivo}" está aberto em outro programa (Excel ou Calc).`);
  }
}

export async function escolherPasta(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await window.showDirectoryPicker({ id: "clinica-digital", mode: "readwrite", startIn: "documents" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return null; // a pessoa cancelou
    throw e;
  }
}

export async function guardarPasta(clinica: Clinica, pasta: FileSystemDirectoryHandle, tipo: TipoPasta): Promise<void> {
  await clinica.definirPreferencia(PREF_PASTA, pasta);
  await clinica.definirPreferencia(PREF_TIPO_PASTA, tipo);
}

export async function pastaGuardada(clinica: Clinica): Promise<FileSystemDirectoryHandle | null> {
  return (await clinica.preferencia<FileSystemDirectoryHandle>(PREF_PASTA)) ?? null;
}

export async function estadoDaPasta(pasta: FileSystemDirectoryHandle | null): Promise<EstadoPasta> {
  if (!pasta) return "sem-pasta";
  try {
    return (await pasta.queryPermission({ mode: "readwrite" })) === "granted" ? "ok" : "sem-permissao";
  } catch {
    return "sem-permissao";
  }
}

/** Pede a permissão de novo. Precisa ser chamado dentro de um clique. */
export async function reconectarPasta(pasta: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    return (await pasta.requestPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

async function subpasta(pasta: FileSystemDirectoryHandle, nome: string | null, criar: boolean) {
  return nome ? pasta.getDirectoryHandle(nome, { create: criar }) : pasta;
}

/** Escreve um arquivo inteiro. O navegador grava num arquivo temporário e só troca no fim,
 *  então um erro no meio não estraga o arquivo antigo. */
export async function escreverArquivo(pasta: FileSystemDirectoryHandle, nome: string, dados: Blob | ArrayBuffer | string,
  dentroDe: string | null = null): Promise<void> {
  const dir = await subpasta(pasta, dentroDe, true);
  const arquivo = await dir.getFileHandle(nome, { create: true });
  let escritor: FileSystemWritableFileStream;
  try {
    escritor = await arquivo.createWritable();
  } catch (e) {
    throw ocupadoOuErro(e, nome);
  }
  try {
    await escritor.write(dados);
    await escritor.close();
  } catch (e) {
    await escritor.abort().catch(() => undefined);
    throw ocupadoOuErro(e, nome);
  }
}

function ocupadoOuErro(e: unknown, nome: string): Error {
  // No Windows, um arquivo aberto no Excel fica travado: o navegador não consegue substituí-lo.
  if (e instanceof DOMException && ["NoModificationAllowedError", "InvalidStateError", "InvalidModificationError"]
    .includes(e.name)) {
    return new ArquivoOcupado(nome);
  }
  return e instanceof Error ? e : new Error(String(e));
}

export async function lerArquivo(pasta: FileSystemDirectoryHandle, nome: string, dentroDe: string | null = null)
  : Promise<string> {
  const dir = await subpasta(pasta, dentroDe, false);
  return (await (await dir.getFileHandle(nome)).getFile()).text();
}

export async function listarArquivos(pasta: FileSystemDirectoryHandle, dentroDe: string | null = null): Promise<string[]> {
  let dir: FileSystemDirectoryHandle;
  try {
    dir = await subpasta(pasta, dentroDe, false);
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") return [];
    throw e;
  }
  const nomes: string[] = [];
  for await (const item of dir.values()) if (item.kind === "file") nomes.push(item.name);
  return nomes;
}

export async function apagarArquivo(pasta: FileSystemDirectoryHandle, nome: string, dentroDe: string | null = null)
  : Promise<void> {
  const dir = await subpasta(pasta, dentroDe, false);
  await dir.removeEntry(nome);
}
