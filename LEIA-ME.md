# Clínica Digital

Site instalável (PWA) que transforma extratos bancários (.ofx ou planilha .xlsx) e prints de notas fiscais em planilhas,
separadas por empresa (CNPJ) e por mês. Roda inteiro no navegador **Microsoft Edge ou Google Chrome** do computador.

**Privacidade (LGPD):** nenhum dado sai do computador. Não há servidor, propaganda, analytics nem telemetria.
Todos os arquivos do app (inclusive o leitor de imagens e o modelo de português) vêm do próprio site, e uma
política de segurança (CSP) faz o navegador bloquear qualquer envio para outro endereço.

> Estado atual (versão 0.3.1): cadastro das 2 empresas, pasta de trabalho, backups, instalação, funcionamento sem
> internet e **importar extrato (.ofx ou planilha .xlsx do banco)** com prévia, "X novos, Y já existiam", proteção contra empresa errada e
> desfazer. Próximas entregas: importar print/PDF/XML de nota, dashboard com dados, histórico por mês e
> exportação .xlsx/.ods.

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

- `src/regras/`: validações portadas do Python (CPF, CNPJ, datas, valores, texto de notas, XML de NFS-e) e leitores de extrato (OFX e planilha .xlsx).
- `src/importar/`: importação em duas etapas (preparar e conferir, depois gravar).
- `src/dados/`: banco IndexedDB (Dexie), deduplicação do extrato e formato do backup.
- `src/pasta/`: pasta de trabalho (File System Access API), planilhas .xlsx (ExcelJS) e sincronização.
- `src/plataforma/`: navegador suportado, armazenamento persistente e service worker.
- `src/ocr/`: leitor de imagens (tesseract.js) com os arquivos servidos pelo próprio site.
- `src/telas/` e `src/componentes/`: interface em Svelte 5.
- `tests/` (Vitest) e `e2e/` (Playwright). Amostras só com dados fictícios.

Regras: versões exatas no `package-lock.json`; dados reais nunca entram no Git. As versões anteriores estão
na branch `fase1-desktop` (app de desktop em Python) e na tag `v0-streamlit`, só neste computador.
