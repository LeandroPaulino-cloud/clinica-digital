/**
 * Leitura de PDF (por exemplo, o DANFSe baixado) com o pdf.js, 100% no navegador. O leitor e os arquivos dele
 * vêm do PRÓPRIO site (pasta pdf/), nunca de CDN.
 *
 * - PDF com texto (o normal, gerado pelo sistema da nota): o texto vem direto, sem leitura de imagem.
 * - PDF digitalizado (só imagem): a página é desenhada em tamanho grande e lida pelo OCR.
 * Toda página também vira uma imagem, para aparecer ao lado dos campos na conferência.
 */

import { agruparLinhas, type Linha } from "../regras/linhas";
import { palavrasDoPdf } from "./pdf_texto";

const BASE = import.meta.env.BASE_URL;

/** Mais que isso não é uma nota: lê só as primeiras e avisa. */
export const MAX_PAGINAS = 20;

export class PdfInvalido extends Error {}

export interface PaginaPdf {
  numero: number;
  /** Texto da página com posição (vazio se a página for só imagem). */
  linhas: Linha[];
  /** A página desenhada. Se não tiver texto, está grande o bastante para o OCR. */
  canvas: HTMLCanvasElement;
}

export interface PdfLido {
  paginas: PaginaPdf[];
  totalPaginas: number;
}

/** Largura da imagem: para mostrar na tela, e para ler (página digitalizada). */
const LARGURA_MOSTRAR = 1400;
const LARGURA_LER = 2400;

export async function lerPdf(bytes: Uint8Array, aoProgredir?: (fracao: number) => void): Promise<PdfLido> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${BASE}pdf/pdf.worker.min.js`;
  const tarefa = pdfjs.getDocument({
    data: bytes.slice(), // o pdf.js toma posse dos bytes
    wasmUrl: `${BASE}pdf/wasm/`,
    standardFontDataUrl: `${BASE}pdf/fontes/`,
    enableXfa: false,
  });
  let doc: Awaited<typeof tarefa.promise>;
  try {
    doc = await tarefa.promise;
  } catch (e) {
    void tarefa.destroy();
    if (e instanceof pdfjs.PasswordException) {
      throw new PdfInvalido("Este PDF tem senha. Abra o PDF, imprima como PDF sem senha (ou tire um print da nota) "
        + "e escolha o arquivo novo.");
    }
    console.error(e);
    throw new PdfInvalido("Não foi possível abrir este PDF. Ele pode estar danificado ou não ser um PDF de verdade.");
  }
  try {
    const total = Math.min(doc.numPages, MAX_PAGINAS);
    const paginas: PaginaPdf[] = [];
    for (let n = 1; n <= total; n++) {
      const pagina = await doc.getPage(n);
      const conteudo = await pagina.getTextContent();
      const temTexto = conteudo.items.some((i) => "str" in i && i.str.trim());
      const largura = pagina.getViewport({ scale: 1 }).width;
      const vista = pagina.getViewport({ scale: (temTexto ? LARGURA_MOSTRAR : LARGURA_LER) / largura });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vista.width);
      canvas.height = Math.ceil(vista.height);
      await pagina.render({ canvas, viewport: vista }).promise;
      const linhas = temTexto
        ? agruparLinhas(palavrasDoPdf(conteudo.items, vista.transform, vista.scale), { fragmentos: true })
        : [];
      paginas.push({ numero: n, linhas, canvas });
      pagina.cleanup();
      aoProgredir?.(n / total);
    }
    return { paginas, totalPaginas: doc.numPages };
  } finally {
    await tarefa.destroy();
  }
}
