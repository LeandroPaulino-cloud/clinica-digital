// Funções de apoio dos testes de ponta a ponta (Edge instalado).
//
// A janela "Escolher pasta" do Windows não pode ser automatizada. No lugar dela, os testes usam
// uma pasta interna do navegador (OPFS), que tem a mesma API de arquivos que a pasta real.
import { rmSync } from "node:fs";

import { type BrowserContext, chromium, expect, type Page } from "@playwright/test";
import ExcelJS from "exceljs";

export const URL_APP = "http://localhost:4174/clinica-digital/";

function pastaFalsa() {
  window.showDirectoryPicker = async () => {
    const raiz = await navigator.storage.getDirectory();
    return raiz.getDirectoryHandle("Planilhas Clinica", { create: true });
  };
  // "Salvar como": grava na pasta interna "Exportados", com o nome sugerido
  window.showSaveFilePicker = async (opcoes) => {
    const raiz = await navigator.storage.getDirectory();
    const pasta = await raiz.getDirectoryHandle("Exportados", { create: true });
    return pasta.getFileHandle(opcoes?.suggestedName ?? "sem-nome", { create: true });
  };
}

export interface Sessao {
  contexto: BrowserContext;
  pagina: Page;
  /** Requisições para fora do site (deve ficar sempre vazio). */
  externos: string[];
}

export async function abrir(perfil: string, offline = false): Promise<Sessao> {
  const contexto = await chromium.launchPersistentContext(perfil, {
    channel: "msedge", locale: "pt-BR", viewport: { width: 1280, height: 900 }, offline,
  });
  await contexto.addInitScript(pastaFalsa);
  const externos: string[] = [];
  contexto.on("request", (r) => {
    const u = new URL(r.url());
    if (!["localhost", "127.0.0.1"].includes(u.hostname) && !["data:", "blob:"].includes(u.protocol)) externos.push(r.url());
  });
  const pagina = contexto.pages()[0] ?? (await contexto.newPage());
  await pagina.goto(URL_APP);
  return { contexto, pagina, externos };
}

/** Primeiro uso completo: duas empresas fictícias e a pasta local. */
export async function configurar(pagina: Page): Promise<void> {
  await expect(pagina.getByRole("heading", { name: "Bem-vindo à Clínica Digital!" })).toBeVisible();
  await pagina.getByRole("button", { name: "Começar" }).click();
  await pagina.getByLabel("Nome da empresa").nth(0).fill("Consultório Exemplo Centro");
  await pagina.getByLabel("CNPJ (pode digitar só os números)").nth(0).fill("11222333000181");
  await pagina.getByLabel("Nome da empresa").nth(1).fill("Consultório Exemplo Norte");
  await pagina.getByLabel("CNPJ (pode digitar só os números)").nth(1).fill("45287196000185");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Escolher pasta neste computador" }).click();
  await expect(pagina.getByText("Empresa ativa")).toBeVisible();
}

/** Clica num item do menu da barra lateral. */
export async function menu(pagina: Page, item: string): Promise<void> {
  await pagina.getByRole("navigation", { name: "Menu principal" }).getByRole("button", { name: item, exact: true }).click();
}

export async function arquivosDaPasta(pagina: Page): Promise<string[]> {
  return pagina.evaluate(async () => {
    const pasta = await (await navigator.storage.getDirectory()).getDirectoryHandle("Planilhas Clinica");
    const nomes: string[] = [];
    for await (const item of (pasta as FileSystemDirectoryHandle).values()) nomes.push(item.name);
    return nomes.sort();
  });
}

/** Bytes de um arquivo de uma pasta interna do navegador (OPFS). */
export async function bytesDoArquivo(pagina: Page, arquivo: string, pasta = "Planilhas Clinica"): Promise<Buffer> {
  const base64 = await pagina.evaluate(async ([nome, dir]) => {
    const p = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir!);
    const bytes = new Uint8Array(await (await (await p.getFileHandle(nome!)).getFile()).arrayBuffer());
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }, [arquivo, pasta]);
  return Buffer.from(base64, "base64");
}

/** Lê uma planilha .xlsx da pasta (OPFS) e devolve as linhas de uma aba. */
export async function linhasDaPlanilha(pagina: Page, arquivo: string, aba: string, pasta = "Planilhas Clinica")
  : Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await bytesDoArquivo(pagina, arquivo, pasta) as unknown as ArrayBuffer);
  const linhas: unknown[][] = [];
  wb.getWorksheet(aba)?.eachRow((linha) => linhas.push((linha.values as unknown[]).slice(1)));
  return linhas;
}

/** Apaga o perfil temporário do Edge. O Windows às vezes segura um arquivo logo depois de fechar o navegador:
 *  tenta algumas vezes e, se não der, deixa para a limpeza da pasta temporária (não reprova o teste). */
export function apagarPerfil(perfil: string): void {
  try {
    rmSync(perfil, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 });
  } catch {
    // ignora: é só uma pasta temporária
  }
}
