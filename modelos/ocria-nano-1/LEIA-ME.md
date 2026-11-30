# OCRia-nano-1 (só o leitor de letras latinas)

Modelo de leitura de imagens (OCR) da LlamaIndex, servido pelo próprio site da Clínica Digital (pasta `ocria/`), para
funcionar sem internet e sem enviar imagens para fora.

- Origem: https://huggingface.co/llamaindex/OCRia-nano-1, versão `v1.0.0` (a fixada no pacote
  `@llamaindex/liteparse-wasm` 2.21.4, que confere o tamanho e o sha256 de cada arquivo ao carregar).
- Arquivos: `det.onnx`, `det.meta.json`, `router.onnx`, `rec_latin.onnx`, `rec_latin.charset.json`. Sem modificações.
- Licença: OCRia-nano-1 Model License (arquivo `LICENSE`, que vai junto no site). Crédito: LlamaIndex, Inc.
  Uso gratuito para uso pessoal e para organizações com menos de US$ 2 milhões de receita bruta no ano anterior e
  menos de US$ 2 milhões de investimento; não pode ser usado para oferecer serviço concorrente de leitura de
  documentos. Ver as restrições de uso (Attachment A) no `LICENSE`.
- O motor que roda o modelo (LiteParse, Apache-2.0) vem do pacote npm `@llamaindex/liteparse-wasm`.
