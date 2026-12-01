# Clínica Digital

Site instalável (PWA) que transforma extratos bancários (.ofx ou planilha .xlsx) e notas fiscais (print, PDF ou XML) em planilhas,
separadas por empresa (CNPJ) e por mês. Roda inteiro no navegador **Microsoft Edge ou Google Chrome** do computador.

**Privacidade (LGPD):** nenhum dado sai do computador. Não há servidor, propaganda, analytics nem telemetria.
Todos os arquivos do app (inclusive os leitores de imagens, os modelos deles e o leitor de PDF) vêm do próprio site, e uma
política de segurança (CSP) faz o navegador bloquear qualquer envio para outro endereço.

> Estado atual (versão 0.9.1: planilha com Vencimento, Valor, Valor total e Descrição; 0.9.0: o print da lista de notas é lido pelo OCRia-nano-1, mais rápido e firme em print
> pequeno, com o Tesseract de reserva; 0.8.0: painel para decisão de compra, com simulador): cadastro
> das 2 empresas, pasta de trabalho, backups, instalação, funcionamento sem internet, **importar extrato** (.ofx ou
> planilha .xlsx do banco) e **importar nota fiscal** (print colado com Ctrl+V, imagem, PDF ou XML; o print da lista de
> notas do sistema da clínica, com várias notas, é lido de uma vez), sempre com conferência e desfazer; **painel**
> (mês, 3, 6 ou 12 meses; uma empresa ou as duas somadas; faturamento, recebido, resultado do extrato com margem, ticket
> médio e pacientes, com comparação; leitura rápida em frases; simulador de compra; 4 gráficos em colunas, linhas,
> área, barras, rosca ou tabela, com o estilo lembrado; notas processando); **histórico por mês** (corrigir ou excluir
> nota, desfazer importação); **exportar** a planilha em .xlsx ou .ods (todos os meses ou um mês).

## Para quem usa

1. Abra o endereço do app no **Edge** (ou no Chrome).
2. Instale: clique no ícone **Instalar** na barra de endereço (ou menu ⋯ → Aplicativos → Instalar este site como
   aplicativo). Depois, abra pelo ícone da área de trabalho ou do menu Iniciar.
3. No primeiro uso, cadastre o nome e o CNPJ das 2 empresas e escolha a **pasta de trabalho**.

Onde ficam os dados:

| O quê | Onde |
|---|---|
| Dados do app (fonte da verdade) | No navegador (IndexedDB), neste computador |
| Planilha de cada empresa (`<Empresa>.xlsx`, abas Extrato e Notas) | Na pasta de trabalho escolhida |
| Backups (os 30 automáticos mais recentes + os feitos à mão) | Na subpasta `Backups` da pasta de trabalho |

Se os dados do navegador forem apagados (ou num computador novo), use **Restaurar a partir do backup da pasta**
na tela de boas-vindas.

## Para quem desenvolve

Requisitos: Node.js 26 (ver `.nvmrc`) e, para os testes de ponta a ponta, o Microsoft Edge instalado.
Para validar as planilhas no LibreOffice Calc, o LibreOffice instalado (o teste é pulado se não houver).

```powershell
npm ci
npm run dev                # http://localhost:5173/clinica-digital/
npm test                   # Vitest: regras, banco, backup, pasta e planilhas (abre no LibreOffice se houver)
npm run check              # tipos e acessibilidade (svelte-check)
npm run build              # gera dist/
npm run e2e                # Playwright no Edge instalado (precisa do build)
```

Publicação: cada envio para a branch `main` roda os testes e publica no GitHub Pages
(`.github/workflows/publicar.yml`).

Estrutura:

- `src/regras/`: validações portadas do Python (CPF, CNPJ, datas, valores, XML de NFS-e), leitores de extrato (OFX e
  planilha .xlsx) e o leitor dos campos da nota (DANFSe) a partir do texto com posição (`linhas.ts`, `nota_texto.ts`).
- `src/importar/`: importação em duas etapas (preparar e conferir, depois gravar).
- `src/dados/`: banco IndexedDB (Dexie), deduplicação do extrato e formato do backup.
- `src/pasta/`: pasta de trabalho (File System Access API), planilhas .xlsx (ExcelJS) e .ods (gerador próprio com
  fflate), exportação e sincronização. As colunas das duas abas ficam num modelo só (`abasDaEmpresa`).
- `src/plataforma/`: navegador suportado, armazenamento persistente e service worker.
- `src/ocr/`: leitor de imagens (tesseract.js) e o preparo da imagem, com os arquivos servidos pelo próprio site.
- `src/leitura/`: leitor de PDF (pdf.js), com o worker, os decodificadores e as fontes em `public/pdf/`
  (copiados por `scripts/copiar_recursos.mjs`).
- `src/telas/` e `src/componentes/`: interface em Svelte 5.
- `tests/` (Vitest) e `e2e/` (Playwright). Amostras só com dados fictícios (o DANFSe de teste é montado em
  `tests/danfse.ts`).

Regras: versões exatas no `package-lock.json`; dados reais nunca entram no Git. As versões anteriores estão
na branch `fase1-desktop` (app de desktop em Python) e na tag `v0-streamlit`, só neste computador.

## Licenças de terceiros

- Leitura dos prints da lista de notas: modelo **OCRia-nano-1** da LlamaIndex, Inc. (versão 1.0.0, só letras latinas,
  sem modificações), sob a [OCRia-nano-1 Model License](modelos/ocria-nano-1/LICENSE). Uso gratuito para uso pessoal e
  para organizações com menos de US$ 2 milhões de receita bruta no ano anterior e menos de US$ 2 milhões de
  investimento, respeitadas as restrições de uso do anexo A. A licença vai junto no site (`ocria/LICENSE`) e vale para
  quem usa o app. Detalhes em `modelos/ocria-nano-1/LEIA-ME.md`.
- Motor LiteParse (`@llamaindex/liteparse-wasm`), Tesseract (`tesseract.js`) e pdf.js: Apache-2.0.
