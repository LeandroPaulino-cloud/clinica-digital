/**
 * Leitura de imagens (OCR) com tesseract.js, 100% no navegador.
 * O motor (wasm) e o modelo de português vêm do PRÓPRIO site (pasta ocr/), nunca de CDN,
 * e ficam no cache do app para funcionar sem internet.
 */

const BASE = import.meta.env.BASE_URL; // ex.: "/clinica-digital/"

export interface ResultadoOcr {
  texto: string;
  confianca: number;
}

export async function lerImagem(imagem: Blob | string, aoProgredir?: (fracao: number) => void): Promise<ResultadoOcr> {
  const { createWorker, OEM } = await import("tesseract.js");
  const worker = await createWorker("por", OEM.LSTM_ONLY, {
    workerPath: `${BASE}ocr/worker.min.js`,
    corePath: `${BASE}ocr/`,
    langPath: `${BASE}ocr`,
    gzip: true,
    workerBlobURL: false, // o worker vem do próprio site (a política de segurança não permite blob:)
    cacheMethod: "none", // o service worker já guarda o modelo; não duplicar no IndexedDB
    logger: (m) => { if (m.status === "recognizing text") aoProgredir?.(m.progress); },
  });
  try {
    const { data } = await worker.recognize(imagem);
    return { texto: data.text, confianca: data.confidence };
  } finally {
    await worker.terminate();
  }
}

/** Usado no botão "Testar o leitor de imagens" (Configurações): lê uma imagem fictícia de exemplo. */
export async function testarLeitor(): Promise<ResultadoOcr & { ok: boolean; segundos: number }> {
  const inicio = performance.now();
  const r = await lerImagem(`${BASE}amostra_ocr.png`);
  return { ...r, ok: /portugu[eê]s/i.test(r.texto) && r.texto.includes("529.982.247-25"),
    segundos: (performance.now() - inicio) / 1000 };
}
