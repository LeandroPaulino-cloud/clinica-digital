/**
 * Leitura de imagens (OCR) com tesseract.js, 100% no navegador.
 * O motor (wasm) e o modelo de português vêm do PRÓPRIO site (pasta ocr/), nunca de CDN,
 * e ficam no cache do app para funcionar sem internet.
 *
 * O leitor fica ligado entre uma nota e outra (abrir o modelo leva alguns segundos) e é desligado depois de um
 * tempo sem uso, para liberar memória. Uma leitura por vez.
 */

import type { Worker } from "tesseract.js";

import { agruparLinhas, type Linha, type Palavra } from "../regras/linhas";
import { corDaTinta, ehLaranja, type ImagemPreparada } from "./imagem";
import { lerTextoComOcria } from "./ocria";

const BASE = import.meta.env.BASE_URL; // ex.: "/clinica-digital/"
const DESLIGAR_DEPOIS_MS = 90_000;

export interface ResultadoOcr {
  texto: string;
  confianca: number;
}

export interface LeituraComPosicao extends ResultadoOcr {
  /** Texto com posição na imagem, em linhas e colunas (ver regras/linhas.ts). */
  linhas: Linha[];
  /** As palavras soltas (para juntar duas leituras da mesma imagem). */
  palavras: Palavra[];
}

export type ImagemOcr = Blob | HTMLCanvasElement | string;

let trabalhador: Promise<Worker> | null = null;
let progressoAtual: ((fracao: number) => void) | undefined;
let desligar: ReturnType<typeof setTimeout> | null = null;
let fila: Promise<unknown> = Promise.resolve();
let modos: Record<ModoLeitura, string> | null = null;

/**
 * "normal": o leitor organiza o texto em blocos e linhas (bom para documentos como o DANFSe).
 * "esparso": acha o máximo de texto espalhado pela tela (etiquetas, colunas), sem impor uma ordem de leitura.
 * Nos dois, quem organiza linhas e colunas no fim é o app (regras/linhas.ts).
 */
export type ModoLeitura = "normal" | "esparso";

function obterTrabalhador(): Promise<Worker> {
  if (desligar) { clearTimeout(desligar); desligar = null; }
  trabalhador ??= (async () => {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const w = await createWorker("por", OEM.LSTM_ONLY, {
      workerPath: `${BASE}ocr/worker.min.js`,
      corePath: `${BASE}ocr/`,
      langPath: `${BASE}ocr`,
      gzip: true,
      workerBlobURL: false, // o worker vem do próprio site (a política de segurança não permite blob:)
      cacheMethod: "none", // o service worker já guarda o modelo; não duplicar no IndexedDB
      logger: (m) => { if (m.status === "recognizing text") progressoAtual?.(m.progress); },
    });
    modos = { normal: PSM.AUTO, esparso: PSM.SPARSE_TEXT };
    return w;
  })();
  trabalhador.catch(() => { trabalhador = null; });
  return trabalhador;
}

function desligarDepois(): void {
  desligar = setTimeout(() => {
    const t = trabalhador;
    trabalhador = null;
    void t?.then((w) => w.terminate()).catch(() => undefined);
  }, DESLIGAR_DEPOIS_MS);
}

async function reconhecer(imagem: ImagemOcr, posicoes: boolean, aoProgredir?: (fracao: number) => void,
  modo: ModoLeitura = "normal") {
  const vez = fila.then(async () => {
    const w = await obterTrabalhador();
    progressoAtual = aoProgredir;
    try {
      await w.setParameters({ tessedit_pageseg_mode: modos![modo] as never });
      return (await w.recognize(imagem, {}, { text: true, blocks: posicoes })).data;
    } finally {
      progressoAtual = undefined;
      desligarDepois();
    }
  });
  fila = vez.catch(() => undefined);
  return vez;
}

export async function lerImagem(imagem: ImagemOcr, aoProgredir?: (fracao: number) => void): Promise<ResultadoOcr> {
  const data = await reconhecer(imagem, false, aoProgredir);
  return { texto: data.text, confianca: data.confidence };
}

/** Lê a imagem guardando a posição de cada palavra (para achar o valor embaixo de cada título da nota) e se a
 *  palavra está em laranja (o nome do paciente na lista de notas). */
export async function lerImagemComPosicao(imagem: ImagemPreparada, aoProgredir?: (fracao: number) => void,
  modo: ModoLeitura = "normal"): Promise<LeituraComPosicao> {
  const data = await reconhecer(imagem.canvas, true, aoProgredir, modo);
  const e = imagem.escala;
  const m = imagem.margem; // as posições voltam para a imagem sem a margem
  const palavras: Palavra[] = [];
  for (const bloco of data.blocks ?? []) {
    for (const paragrafo of bloco.paragraphs) {
      for (const linha of paragrafo.lines) {
        for (const p of linha.words) {
          // ruído da leitura: sinais soltos (aspas, dois-pontos) com pouca confiança e pedacinhos ilegíveis
          const alfanum = (p.text.match(/[\p{L}\p{N}]/gu) ?? []).length;
          if ((!alfanum && p.confidence < 60) || (alfanum <= 2 && p.confidence < 40)) continue;
          const caixa = { x0: p.bbox.x0 - m, y0: p.bbox.y0 - m, x1: p.bbox.x1 - m, y1: p.bbox.y1 - m };
          const cor = corDaTinta(imagem.original, { x0: caixa.x0 / e, y0: caixa.y0 / e, x1: caixa.x1 / e, y1: caixa.y1 / e });
          palavras.push({ texto: p.text, ...caixa, conf: p.confidence, laranja: ehLaranja(cor) });
        }
      }
    }
  }
  return { texto: data.text, confianca: data.confidence, linhas: agruparLinhas(palavras), palavras };
}

/** Usado no botão "Testar o leitor de imagens" (Configurações): lê uma imagem fictícia de exemplo. */
export async function testarLeitor(): Promise<ResultadoOcr & { ok: boolean; segundos: number }> {
  const inicio = performance.now();
  const r = await lerImagem(`${BASE}amostra_ocr.png`);
  return { ...r, ok: /portugu[eê]s/i.test(r.texto) && r.texto.includes("529.982.247-25"),
    segundos: (performance.now() - inicio) / 1000 };
}

/** O mesmo teste com o leitor OCRia-nano-1 (o principal dos prints da lista de notas). */
export async function testarLeitorOcria(): Promise<{ ok: boolean; segundos: number }> {
  const inicio = performance.now();
  const bytes = new Uint8Array(await (await fetch(`${BASE}amostra_ocr.png`)).arrayBuffer());
  const texto = await lerTextoComOcria(bytes);
  // confere o texto e os dígitos do CPF (a pontuação pode vir trocada: "529,982.247-25")
  return { ok: /portugu[eê]s/i.test(texto) && texto.replace(/\D/g, "").includes("52998224725"),
    segundos: (performance.now() - inicio) / 1000 };
}
