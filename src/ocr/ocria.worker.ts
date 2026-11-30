/// <reference lib="webworker" />
// Leitor OCRia-nano-1 rodando fora da tela (Web Worker), para não travar o app durante a leitura.
// O motor (wasm) e o modelo vêm do PRÓPRIO site; o pacote confere o tamanho e o sha256 de cada arquivo do modelo.
import init, { LiteParse, OcriaNano } from "@llamaindex/liteparse-wasm";
import urlDoMotor from "@llamaindex/liteparse-wasm/liteparse_wasm_bg.wasm?url";

import type { ItemOcria } from "../regras/ocria_palavras";

export interface PedidoOcria {
  id: number;
  /** Endereço completo da pasta do modelo (".../ocria"). */
  modelo: string;
  /** Imagem (PNG, JPEG...) a ler; sem ela, só carrega o leitor. */
  bytes?: Uint8Array;
}

export type RespostaOcria =
  | { id: number; ok: true; pagina?: { width: number; height: number }; itens?: ItemOcria[] }
  | { id: number; ok: false; erro: string };

let leitor: Promise<OcriaNano> | null = null;

function carregar(modelo: string): Promise<OcriaNano> {
  leitor ??= (async () => {
    await init({ module_or_path: urlDoMotor });
    return OcriaNano.fromUrl({ baseUrl: modelo, scripts: ["latin"], layout: false });
  })();
  leitor.catch(() => { leitor = null; });
  return leitor;
}

interface Pagina { width: number; height: number; textItems: ItemOcria[] }

self.onmessage = async (e: MessageEvent<PedidoOcria>) => {
  const { id, modelo, bytes } = e.data;
  const responder = (r: RespostaOcria) => (self as DedicatedWorkerGlobalScope).postMessage(r);
  try {
    const ocria = await carregar(modelo);
    if (!bytes) { responder({ id, ok: true }); return; }
    const parser = LiteParse.withOcriaNano({ ocrEnabled: true, outputFormat: "json" }, ocria);
    try {
      const r = (await parser.parse(bytes)) as unknown as { pages: Pagina[] };
      const p = r.pages[0];
      if (!p) throw new Error("O leitor não devolveu a página.");
      responder({ id, ok: true, pagina: { width: p.width, height: p.height },
        itens: p.textItems.map(({ text, x, y, width, height, confidence }) => ({ text, x, y, width, height, confidence })) });
    } finally {
      parser.free();
    }
  } catch (erro) {
    responder({ id, ok: false, erro: erro instanceof Error ? erro.message : String(erro) });
  }
};
