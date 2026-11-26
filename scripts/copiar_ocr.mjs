// Copia o motor do OCR (tesseract.js) e o modelo de português para public/ocr/,
// para o site servir tudo sozinho (nada de CDN quando o app está em uso).
// Roda automaticamente antes de `npm run dev` e `npm run build`.

import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(raiz, "package.json"));
const destino = join(raiz, "public", "ocr");

const pasta = (pacote) => dirname(require.resolve(`${pacote}/package.json`));
const tesseract = pasta("tesseract.js");
const core = pasta("tesseract.js-core");
const por = pasta("@tesseract.js-data/por");

const arquivos = [
  [join(tesseract, "dist", "worker.min.js"), "worker.min.js"],
  // Variantes "só LSTM" do motor. Edge/Chrome atuais usam a relaxed-SIMD; as outras são reserva.
  [join(core, "tesseract-core-relaxedsimd-lstm.wasm.js"), "tesseract-core-relaxedsimd-lstm.wasm.js"],
  [join(core, "tesseract-core-simd-lstm.wasm.js"), "tesseract-core-simd-lstm.wasm.js"],
  [join(core, "tesseract-core-lstm.wasm.js"), "tesseract-core-lstm.wasm.js"],
  // Modelo de português (tessdata "best_int": boa precisão, arquivo pequeno)
  [join(por, "4.0.0_best_int", "por.traineddata.gz"), "por.traineddata.gz"],
];

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
for (const [origem, nome] of arquivos) {
  if (!existsSync(origem)) {
    console.error(`Arquivo do OCR não encontrado: ${origem}. Rode "npm ci".`);
    process.exit(1);
  }
  copyFileSync(origem, join(destino, nome));
}
console.log(`OCR copiado para ${destino} (${arquivos.length} arquivos).`);
