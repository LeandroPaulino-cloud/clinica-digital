/**
 * Leitor de imagens OCRia-nano-1 (LlamaIndex), 100% no navegador: mais rápido que o Tesseract e mais firme em prints
 * pequenos. É o leitor principal do print da lista de notas; se não carregar (ou não achar a lista), o app usa o
 * leitor Tesseract (ocr.ts). Fica ligado entre um print e outro e é desligado depois de um tempo sem uso.
 */

import { agruparLinhas, type Palavra } from "../regras/linhas";
import { palavrasDoOcria } from "../regras/ocria_palavras";
import { corDaTinta, ehLaranja, type ImagemPreparada } from "./imagem";
import type { LeituraComPosicao } from "./ocr";
import type { PedidoOcria, RespostaOcria } from "./ocria.worker";

const DESLIGAR_DEPOIS_MS = 90_000;

let trabalhador: Worker | null = null;
let desligar: ReturnType<typeof setTimeout> | null = null;
let proximoId = 1;
const esperando = new Map<number, (r: RespostaOcria) => void>();

function obterTrabalhador(): Worker {
  if (desligar) { clearTimeout(desligar); desligar = null; }
  if (!trabalhador) {
    trabalhador = new Worker(new URL("./ocria.worker.ts", import.meta.url), { type: "module" });
    trabalhador.onmessage = (e: MessageEvent<RespostaOcria>) => {
      esperando.get(e.data.id)?.(e.data);
      esperando.delete(e.data.id);
    };
    trabalhador.onerror = () => {
      for (const [id, fim] of esperando) fim({ id, ok: false, erro: "O leitor parou de funcionar." });
      esperando.clear();
      trabalhador?.terminate();
      trabalhador = null;
    };
  }
  return trabalhador;
}

function desligarDepois(): void {
  desligar = setTimeout(() => { trabalhador?.terminate(); trabalhador = null; }, DESLIGAR_DEPOIS_MS);
}

async function pedir(bytes?: Uint8Array): Promise<Extract<RespostaOcria, { ok: true }>> {
  const w = obterTrabalhador();
  const id = proximoId++;
  const modelo = new URL(`${import.meta.env.BASE_URL}ocria`, location.href).href;
  try {
    const r = await new Promise<RespostaOcria>((fim) => {
      esperando.set(id, fim);
      w.postMessage({ id, modelo, bytes } satisfies PedidoOcria);
    });
    if (!r.ok) throw new Error(r.erro);
    return r;
  } finally {
    desligarDepois();
  }
}

/** Lê a imagem (os bytes do print original) com posição e cor de cada palavra, no mesmo formato do outro leitor. */
export async function lerComOcria(imagem: ImagemPreparada, bytes: Uint8Array): Promise<LeituraComPosicao> {
  const r = await pedir(bytes);
  const e = imagem.escala;
  const palavras: Palavra[] = palavrasDoOcria(r.itens ?? [], r.pagina!, imagem.original, e).map((p) => ({
    ...p, laranja: ehLaranja(corDaTinta(imagem.original, { x0: p.x0 / e, y0: p.y0 / e, x1: p.x1 / e, y1: p.y1 / e })),
  }));
  const confs = palavras.map((p) => p.conf ?? 0);
  return {
    texto: palavras.map((p) => p.texto).join(" "),
    confianca: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0,
    linhas: agruparLinhas(palavras),
    palavras,
  };
}

/** Para o teste em Configurações: lê uma imagem (já em bytes) e devolve só o texto. */
export async function lerTextoComOcria(bytes: Uint8Array): Promise<string> {
  const r = await pedir(bytes);
  return (r.itens ?? []).map((i) => i.text).join("\n");
}
