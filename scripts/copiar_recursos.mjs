// Copia para public/ o que o site serve sozinho (nada de CDN quando o app está em uso):
//   - public/ocr/: motor do OCR (tesseract.js) e o modelo de português;
//   - public/pdf/: leitor de PDF (pdf.js): o "worker", os decodificadores de imagem (wasm) e as fontes padrão;
//   - public/ocria/: modelo OCRia-nano-1 (letras latinas) e a licença dele (ver modelos/ocria-nano-1/LEIA-ME.md).
// Roda automaticamente antes de `npm run dev` e `npm run build`.

import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(raiz, "package.json"));
const pasta = (pacote) => dirname(require.resolve(`${pacote}/package.json`));

const tesseract = pasta("tesseract.js");
const core = pasta("tesseract.js-core");
const por = pasta("@tesseract.js-data/por");
const pdfjs = pasta("pdfjs-dist");

const FONTES_PDF = ["FoxitDingbats.pfb", "FoxitFixed.pfb", "FoxitFixedBold.pfb", "FoxitFixedBoldItalic.pfb",
  "FoxitFixedItalic.pfb", "FoxitSerif.pfb", "FoxitSerifBold.pfb", "FoxitSerifBoldItalic.pfb", "FoxitSerifItalic.pfb",
  "FoxitSymbol.pfb", "LiberationSans-Bold.ttf", "LiberationSans-BoldItalic.ttf", "LiberationSans-Italic.ttf",
  "LiberationSans-Regular.ttf", "LICENSE_FOXIT", "LICENSE_LIBERATION"];

const destinos = {
  ocr: [
    [join(tesseract, "dist", "worker.min.js"), "worker.min.js"],
    // Variantes "só LSTM" do motor. Edge/Chrome atuais usam a relaxed-SIMD; as outras são reserva.
    [join(core, "tesseract-core-relaxedsimd-lstm.wasm.js"), "tesseract-core-relaxedsimd-lstm.wasm.js"],
    [join(core, "tesseract-core-simd-lstm.wasm.js"), "tesseract-core-simd-lstm.wasm.js"],
    [join(core, "tesseract-core-lstm.wasm.js"), "tesseract-core-lstm.wasm.js"],
    // Modelo de português (tessdata "best_int": boa precisão, arquivo pequeno)
    [join(por, "4.0.0_best_int", "por.traineddata.gz"), "por.traineddata.gz"],
  ],
  pdf: [
    // ".js" em vez de ".mjs": todo servidor manda .js com o tipo certo (o worker é carregado como módulo)
    [join(pdfjs, "build", "pdf.worker.min.mjs"), "pdf.worker.min.js"],
    // decodificadores de imagens de PDFs digitalizados (JBIG2, JPEG 2000) e de cores (ICC)
    ...["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm", "jbig2_nowasm_fallback.js", "openjpeg_nowasm_fallback.js",
      "LICENSE_JBIG2", "LICENSE_OPENJPEG", "LICENSE_QCMS", "LICENSE_PDFJS_JBIG2", "LICENSE_PDFJS_OPENJPEG",
      "LICENSE_PDFJS_QCMS"].map((f) => [join(pdfjs, "wasm", f), `wasm/${f}`]),
    ...FONTES_PDF.map((f) => [join(pdfjs, "standard_fonts", f), `fontes/${f}`]),
  ],
  ocria: ["det.onnx", "det.meta.json", "router.onnx", "rec_latin.onnx", "rec_latin.charset.json", "LICENSE"]
    .map((f) => [join(raiz, "modelos", "ocria-nano-1", f), f]),
};

let total = 0;
for (const [sub, arquivos] of Object.entries(destinos)) {
  const destino = join(raiz, "public", sub);
  rmSync(destino, { recursive: true, force: true });
  for (const [origem, nome] of arquivos) {
    if (!existsSync(origem)) {
      console.error(`Arquivo não encontrado: ${origem}. Rode "npm ci".`);
      process.exit(1);
    }
    mkdirSync(dirname(join(destino, nome)), { recursive: true });
    copyFileSync(origem, join(destino, nome));
    total++;
  }
}
console.log(`Recursos do OCR, do PDF e do OCRia copiados para public/ (${total} arquivos).`);
