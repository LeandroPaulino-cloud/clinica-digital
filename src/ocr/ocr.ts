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

const BASE = import.meta.env.BASE_URL; // ex.: "/clinica-digital/"
const DESLIGAR_DEPOIS_MS = 90_000;

export interface ResultadoOcr {
  texto: string;
  confianca: number;
}

export interface LeituraComPosicao extends ResultadoOcr {
  /** Texto com posição na imagem, em linhas e colunas (ver regras/linhas.ts). */
  linhas: Linha[];
}

export type ImagemOcr = Blob | HTMLCanvasElement | string;

let trabalhador: Promise<Worker> | null = null;
let progressoAtual: ((fracao: number) => void) | undefined;
let desligar: ReturnType<typeof setTimeout> | null = null;
let fila: Promise<unknown> = Promise.resolve();

function obterTrabalhador(): Promise<Worker> {
  if (desligar) { clearTimeout(desligar); desligar = null; }
  trabalhador ??= (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    return createWorker("por", OEM.LSTM_ONLY, {
      workerPath: `${BASE}ocr/worker.min.js`,
      corePath: `${BASE}ocr/`,
      langPath: `${BASE}ocr`,
      gzip: true,
      workerBlobURL: false, // o worker vem do próprio site (a política de segurança não permite blob:)
      cacheMethod: "none", // o service worker já guarda o modelo; não duplicar no IndexedDB
      logger: (m) => { if (m.status === "recognizing text") progressoAtual?.(m.progress); },
    });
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

async function reconhecer(imagem: ImagemOcr, posicoes: boolean, aoProgredir?: (fracao: number) => void) {
  const vez = fila.then(async () => {
    const w = await obterTrabalhador();
    progressoAtual = aoProgredir;
    try {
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
export async function lerImagemComPosicao(imagem: ImagemPreparada, aoProgredir?: (fracao: number) => void)
  : Promise<LeituraComPosicao> {
  const data = await reconhecer(imagem.canvas, true, aoProgredir);
  const e = imagem.escala;
  const palavras: Palavra[] = [];
  for (const bloco of data.blocks ?? []) {
    for (const paragrafo of bloco.paragraphs) {
      for (const linha of paragrafo.lines) {
        for (const p of linha.words) {
          const cor = corDaTinta(imagem.original, { x0: p.bbox.x0 / e, y0: p.bbox.y0 / e, x1: p.bbox.x1 / e,
            y1: p.bbox.y1 / e });
          palavras.push({ texto: p.text, x0: p.bbox.x0, y0: p.bbox.y0, x1: p.bbox.x1, y1: p.bbox.y1, conf: p.confidence,
            laranja: ehLaranja(cor) });
        }
      }
    }
  }
  return { texto: data.text, confianca: data.confidence, linhas: agruparLinhas(palavras) };
}

/** Usado no botão "Testar o leitor de imagens" (Configurações): lê uma imagem fictícia de exemplo. */
export async function testarLeitor(): Promise<ResultadoOcr & { ok: boolean; segundos: number }> {
  const inicio = performance.now();
  const r = await lerImagem(`${BASE}amostra_ocr.png`);
  return { ...r, ok: /portugu[eê]s/i.test(r.texto) && r.texto.includes("529.982.247-25"),
    segundos: (performance.now() - inicio) / 1000 };
}
