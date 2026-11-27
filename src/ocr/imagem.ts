/**
 * Preparo da imagem antes da leitura (OCR): o print é ampliado (letra pequena de tela lê mal), vira tons de cinza e
 * tem o contraste esticado. Print em modo escuro (letra clara em fundo escuro) é invertido.
 */

export class ImagemInvalida extends Error {}

/** A imagem pronta para o OCR, a escala usada e os pixels coloridos originais (para saber a cor das palavras). */
export interface ImagemPreparada {
  canvas: HTMLCanvasElement;
  escala: number;
  /** Margem branca em volta da imagem no canvas (o leitor erra texto encostado na borda). */
  margem: number;
  original: PixelsColoridos;
}

export interface PixelsColoridos {
  dados: Uint8ClampedArray;
  largura: number;
  altura: number;
}

export interface Cor { r: number; g: number; b: number }

/**
 * Cor da tinta (as letras) dentro de um retângulo da imagem original: a média dos pixels bem mais escuros que o
 * fundo do retângulo. Devolve null se não houver letras ali.
 */
export function corDaTinta(img: PixelsColoridos, caixa: { x0: number; y0: number; x1: number; y1: number }): Cor | null {
  const x0 = Math.max(0, Math.floor(caixa.x0));
  const y0 = Math.max(0, Math.floor(caixa.y0));
  const x1 = Math.min(img.largura, Math.ceil(caixa.x1));
  const y1 = Math.min(img.altura, Math.ceil(caixa.y1));
  if (x1 <= x0 || y1 <= y0) return null;
  const luz: number[] = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const k = (y * img.largura + x) * 4;
      luz.push(img.dados[k]! * 0.299 + img.dados[k + 1]! * 0.587 + img.dados[k + 2]! * 0.114);
    }
  }
  const fundo = [...luz].sort((a, b) => a - b)[Math.floor(luz.length * 0.85)]!;
  let r = 0, g = 0, b = 0, n = 0, i = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++, i++) {
      if (luz[i]! > fundo - 50) continue;
      const k = (y * img.largura + x) * 4;
      r += img.dados[k]!; g += img.dados[k + 1]!; b += img.dados[k + 2]!; n++;
    }
  }
  return n >= 4 ? { r: r / n, g: g / n, b: b / n } : null;
}

/** Laranja ou vermelho-alaranjado (o nome do paciente na lista de notas do sistema da clínica). */
export function ehLaranja(c: Cor | null): boolean {
  if (!c) return false;
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return false;
  const s = (max - min) / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  return (h <= 42 || h >= 345) && s >= 0.4 && l >= 0.28 && l <= 0.78;
}

/** Tamanho bom para a leitura: a imagem é ampliada (no máximo 3 vezes) ou reduzida até ter uns 6 milhões de pixels.
 *  Assim o print largo e baixo da lista de notas, de letra pequena, é ampliado bastante. */
const PIXELS_ALVO = 6_000_000;
const LARGURA_MAXIMA = 4800;
const MARGEM = 24;

export function escalaDaLeitura(largura: number, altura: number): number {
  return Math.min(3, Math.sqrt(PIXELS_ALVO / Math.max(largura * altura, 1)), LARGURA_MAXIMA / Math.max(largura, 1));
}

/** Tons de cinza com contraste esticado (entre os pontos 1% mais escuro e 1% mais claro). Mexe direto nos pixels. */
export function cinzaComContraste(pixels: Uint8ClampedArray): void {
  const n = pixels.length / 4;
  if (!n) return;
  const cinza = new Uint8Array(n);
  const histograma = new Uint32Array(256);
  let soma = 0;
  for (let i = 0; i < n; i++) {
    const g = (pixels[i * 4]! * 299 + pixels[i * 4 + 1]! * 587 + pixels[i * 4 + 2]! * 114) / 1000 | 0;
    cinza[i] = g;
    histograma[g]!++;
    soma += g;
  }
  const percentil = (p: number) => {
    let acumulado = 0;
    for (let v = 0; v < 256; v++) {
      acumulado += histograma[v]!;
      if (acumulado >= n * p) return v;
    }
    return 255;
  };
  let baixo = percentil(0.01);
  let alto = percentil(0.99);
  // print nítido (já tem letra bem escura) ou imagem quase lisa: não estica. Esticar escureceria bordas claras
  // (das etiquetas e caixas da lista de notas) e o leitor as tomaria por letras.
  if (percentil(0.002) < 100 || alto - baixo < 40) { baixo = 0; alto = 255; }
  const inverter = soma / n < 100; // fundo escuro
  for (let i = 0; i < n; i++) {
    let v = Math.round(((cinza[i]! - baixo) * 255) / (alto - baixo));
    v = Math.max(0, Math.min(255, v));
    if (inverter) v = 255 - v;
    pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = v;
    pixels[i * 4 + 3] = 255;
  }
}

/** Imagem (arquivo, print colado ou página de PDF) pronta para o OCR. */
export async function prepararImagem(origem: Blob | HTMLCanvasElement): Promise<ImagemPreparada> {
  let fonte: CanvasImageSource;
  let largura: number;
  let altura: number;
  let bitmap: ImageBitmap | null = null;
  if (origem instanceof Blob) {
    try {
      bitmap = await createImageBitmap(origem);
    } catch {
      throw new ImagemInvalida("Não foi possível abrir esta imagem. Ela pode estar danificada ou num formato que o "
        + "navegador não abre (como o HEIC das fotos do iPhone). Tire um print da nota e tente de novo.");
    }
    fonte = bitmap;
    largura = bitmap.width;
    altura = bitmap.height;
  } else {
    fonte = origem;
    largura = origem.width;
    altura = origem.height;
  }
  // os pixels coloridos, no tamanho original (a cor das letras ajuda a achar o nome do paciente)
  const copia = document.createElement("canvas");
  copia.width = largura;
  copia.height = altura;
  const ctxCopia = copia.getContext("2d", { willReadFrequently: true })!;
  ctxCopia.fillStyle = "#ffffff";
  ctxCopia.fillRect(0, 0, largura, altura);
  ctxCopia.drawImage(fonte, 0, 0);
  const original: PixelsColoridos = { dados: ctxCopia.getImageData(0, 0, largura, altura).data, largura, altura };
  const escala = escalaDaLeitura(largura, altura);
  const canvas = document.createElement("canvas");
  const margem = Math.round(MARGEM * Math.max(escala, 1));
  canvas.width = Math.max(1, Math.round(largura * escala)) + 2 * margem;
  canvas.height = Math.max(1, Math.round(altura * escala)) + 2 * margem;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#ffffff"; // PNG transparente: fundo branco
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(fonte, margem, margem, canvas.width - 2 * margem, canvas.height - 2 * margem);
  bitmap?.close();
  const dados = ctx.getImageData(0, 0, canvas.width, canvas.height);
  cinzaComContraste(dados.data);
  ctx.putImageData(dados, 0, 0);
  return { canvas, escala, margem, original };
}
