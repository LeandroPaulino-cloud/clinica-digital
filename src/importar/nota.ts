/**
 * Importar nota fiscal, em três passos:
 *   1. lerArquivoDeNota: print (imagem), PDF ou XML -> campos lidos, a imagem da nota e o que conferir;
 *   2. a pessoa confere e corrige os campos na tela (validarFormulario diz o que falta) e o app avisa se a nota é da
 *      outra empresa (empresaDaNota) ou se parece já ter sido gravada (Clinica.notasParecidas);
 *   3. gravarNota: grava na empresa escolhida, com o registro da importação (para poder desfazer).
 * Tudo acontece neste computador: a imagem e o texto da nota não saem dele.
 */

import type { Clinica } from "../dados/clinica";
import { type Empresa, NOMES_RECEBIMENTO, NOMES_SITUACAO, type Nota, type Recebimento, type SituacaoNota }
  from "../dados/db";
import { lerPdf, MAX_PAGINAS } from "../leitura/pdf";
import { prepararImagem } from "../ocr/imagem";
import { lerImagemComPosicao } from "../ocr/ocr";
import { lerComOcria } from "../ocr/ocria";
import { agruparLinhas, juntarLeituras, type Linha } from "../regras/linhas";
import { extrairListaDeNotas, type NotaDaLista } from "../regras/lista_notas";
import { decodificarXml, lerNfsesXml, type NfseLida } from "../regras/nfse_xml";
import { avisoLiquido, type CampoNota, extrairNota, type FormaPagamento, FORMAS_PAGAMENTO, type NotaExtraida }
  from "../regras/nota_texto";
import {
  cnpjValido, cpfValido, type DataISO, formatarCnpj, formatarCpf, formatarData, formatarValor, normalizarNome, parseData,
  parseValor, soAlfanum,
} from "../regras/validacao";
import { impressaoDigital } from "./extrato";

export type TipoNota = "print" | "pdf" | "xml";

/** Para o campo de escolher arquivo. */
export const ACEITA_NOTA = ".png,.jpg,.jpeg,.webp,.bmp,.gif,.pdf,.xml";

export function tipoDoArquivo(nome: string, tipoMime = ""): TipoNota | null {
  if (/\.xml$/i.test(nome) || /[/+]xml$/.test(tipoMime)) return "xml";
  if (/\.pdf$/i.test(nome) || tipoMime === "application/pdf") return "pdf";
  if (/\.(png|jpe?g|webp|bmp|gif)$/i.test(nome) || /^image\/(png|jpeg|webp|bmp|gif)$/.test(tipoMime)) return "print";
  return null;
}

/** O que dizer quando o arquivo não é imagem, PDF nem XML. */
export function mensagemFormato(nome: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(nome)?.[1]?.toLowerCase() ?? "";
  if (["heic", "heif"].includes(ext)) {
    return "Esta foto está no formato HEIC (do iPhone), que o navegador não abre. No celular, tire um print da foto "
      + "e envie o print, ou abra a foto no computador e salve como .jpg.";
  }
  if (["doc", "docx", "odt"].includes(ext)) {
    return "Este arquivo é um documento de texto. Abra-o e use “Salvar como” PDF, ou tire um print da nota.";
  }
  if (["zip", "rar", "7z"].includes(ext)) {
    return "Este arquivo é compactado. Clique nele com o botão direito, escolha “Extrair tudo” e depois escolha aqui "
      + "os arquivos de dentro.";
  }
  return "Escolha a nota como imagem (.png ou .jpg), PDF ou XML.";
}

export interface NotaParaConferir {
  tipo: TipoNota;
  arquivo: string;
  /** Impressão digital do arquivo (com ":n" quando o arquivo tem várias notas). */
  hash: string;
  /** Imagens da nota para mostrar ao lado dos campos (vazio no XML). */
  imagens: Blob[];
  extraida: NotaExtraida;
  confiancaOcr: number | null;
  /** Quando um arquivo tem várias notas: "nota 2 de 3 deste arquivo". */
  parte: { numero: number; total: number } | null;
  /** Notas do mesmo print da lista do sistema: são conferidas juntas, numa tabela (a impressão digital do arquivo). */
  grupo: string | null;
  avisos: string[];
}

// --------------------------------------------------------------------------- leitura
function notaDoXml(nf: NfseLida): NotaExtraida {
  const confira: NotaExtraida["confira"] = {};
  let cpf: string | null = null;
  const doc = nf.cpfTomador ?? "";
  if (doc.length === 11) cpf = formatarCpf(doc);
  else if (doc.length === 14) cpf = formatarCnpj(doc);
  else if (doc) cpf = doc;
  if (!doc) confira.cpf = "O XML da nota não tem o CPF do paciente.";
  else if (!cpfValido(doc) && !cnpjValido(doc)) confira.cpf = "O CPF do XML não é válido. Confira com a nota.";
  if (!nf.nomeTomador) confira.nome = "O XML da nota não tem o nome do paciente.";
  if (!nf.dataEmissao) {
    confira.data = nf.competencia ? "O XML não tem a data de emissão; usei a data de competência."
      : "O XML da nota não tem a data.";
  }
  if (nf.valorServicoCentavos !== null && nf.valorLiquidoCentavos !== null
    && nf.valorServicoCentavos !== nf.valorLiquidoCentavos) {
    confira.valor = avisoLiquido(nf.valorServicoCentavos, nf.valorLiquidoCentavos);
  }
  return {
    nome: nf.nomeTomador ? normalizarNome(nf.nomeTomador) : null, cpf, data: nf.dataEmissao ?? nf.competencia,
    valorCentavos: nf.valorCentavos === null ? null : Math.abs(nf.valorCentavos), formaPagamento: null,
    numero: nf.numero, cnpjPrestador: nf.cnpjPrestador, cnpjs: nf.cnpjPrestador ? [nf.cnpjPrestador] : [], confira,
    cancelada: nf.cancelada, pareceNota: true, situacao: nf.cancelada ? "cancelada" : "autorizada",
    descricao: nf.descricao,
  };
}

function notaDaLista(n: NotaDaLista): NotaExtraida {
  return {
    nome: n.nome, cpf: null, data: n.data, valorCentavos: n.valorCentavos, formaPagamento: n.formaPagamento,
    numero: null, cnpjPrestador: null, cnpjs: [], confira: n.confira, cancelada: n.situacao === "cancelada",
    pareceNota: true, recebimento: n.recebimento, situacao: n.situacao, descricao: n.descricao,
  };
}

/** Recorta a faixa de uma linha da imagem (coordenadas da imagem lida, ampliada `escala` vezes). */
async function recortar(fonte: Blob | HTMLCanvasElement, y0: number, y1: number, escala: number): Promise<Blob> {
  const bitmap = fonte instanceof Blob ? await createImageBitmap(fonte) : fonte;
  const topo = Math.max(0, Math.floor(y0 / escala));
  const altura = Math.max(1, Math.min(bitmap.height, Math.ceil(y1 / escala)) - topo);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = altura;
  canvas.getContext("2d")!.drawImage(bitmap, 0, topo, bitmap.width, altura, 0, 0, bitmap.width, altura);
  if (bitmap instanceof ImageBitmap) bitmap.close();
  return paraBlob(canvas);
}

const paraBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((ok, falhou) =>
  canvas.toBlob((b) => (b ? ok(b) : falhou(new Error("Não foi possível guardar a imagem da página."))), "image/png"));

/** Junta as linhas de várias páginas numa só sequência (uma página embaixo da outra). */
function juntarPaginas(paginas: { linhas: Linha[]; altura: number }[]): Linha[] {
  const todas: Linha[] = [];
  let deslocamento = 0;
  for (const p of paginas) {
    for (const l of p.linhas) todas.push({ ...l, y0: l.y0 + deslocamento, y1: l.y1 + deslocamento });
    deslocamento += p.altura;
  }
  return todas;
}

/**
 * Lê o arquivo (ou o print colado) e devolve as notas encontradas, prontas para conferir.
 * Erros com mensagem pronta para a pessoa: PdfInvalido, ImagemInvalida, XmlNaoENfse.
 */
export async function lerArquivoDeNota(arquivo: Blob, nome: string, cnpjsEmpresas: string[],
  aoProgredir?: (fracao: number) => void): Promise<NotaParaConferir[]> {
  const tipo = tipoDoArquivo(nome, arquivo.type);
  if (!tipo) throw new Error(mensagemFormato(nome));
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const hash = await impressaoDigital(bytes);
  const nova = (extraida: NotaExtraida, extras: Partial<NotaParaConferir> = {}): NotaParaConferir => ({
    tipo, arquivo: nome, hash, imagens: [], extraida, confiancaOcr: null, parte: null, grupo: null, avisos: [], ...extras,
  });
  /** Notas de um print (ou página) da lista do sistema: uma por linha, cada uma com o recorte da sua linha. */
  const daLista = async (lista: NotaDaLista[], fonte: Blob | HTMLCanvasElement, escala: number, inicio = 0,
    total = lista.length) => Promise.all(lista.map(async (n, i) => nova(notaDaLista(n), {
    hash: `${hash}:${inicio + i + 1}`, imagens: [await recortar(fonte, n.y0, n.y1, escala)], confiancaOcr: n.confianca,
    parte: { numero: inicio + i + 1, total }, grupo: hash })));

  if (tipo === "xml") {
    const notas = lerNfsesXml(decodificarXml(bytes));
    aoProgredir?.(1);
    return notas.map((nf, i) => nova(notaDoXml(nf), notas.length > 1
      ? { hash: `${hash}:${i + 1}`, parte: { numero: i + 1, total: notas.length } } : {}));
  }

  if (tipo === "print") {
    const imagem = await prepararImagem(arquivo);
    // 1º o leitor OCRia-nano-1 (rápido e firme em print pequeno); se ele não carregar ou não achar a lista do sistema,
    // o leitor Tesseract lê a imagem inteira, como antes
    aoProgredir?.(0.05);
    const rapida = await lerComOcria(imagem, bytes).catch((e: unknown) => { console.warn("OCRia:", e); return null; });
    const listaRapida = rapida ? extrairListaDeNotas(rapida.linhas) : null;
    if (listaRapida?.length) {
      aoProgredir?.(1);
      return daLista(listaRapida, arquivo, imagem.escala);
    }
    const lido = await lerImagemComPosicao(imagem, (f) => aoProgredir?.(f * 0.5));
    if (extrairListaDeNotas(lido.linhas)?.length) {
      // lista do sistema: uma segunda leitura no modo "esparso" acha melhor os valores e as etiquetas pequenas; a
      // primeira acha melhor as datas. Junta o melhor das duas, palavra por palavra.
      const segunda = await lerImagemComPosicao(imagem, (f) => aoProgredir?.(0.5 + f * 0.5), "esparso");
      const juntas = agruparLinhas(juntarLeituras(lido.palavras, segunda.palavras));
      const lista = extrairListaDeNotas(juntas) ?? extrairListaDeNotas(lido.linhas)!;
      return daLista(lista, arquivo, imagem.escala);
    }
    aoProgredir?.(1);
    return [nova(extrairNota(lido.linhas, cnpjsEmpresas), { imagens: [arquivo], confiancaOcr: Math.round(lido.confianca) })];
  }

  // PDF: abrir e desenhar as páginas (até 30%); ler as páginas que são só imagem (o resto)
  const pdf = await lerPdf(bytes, (f) => aoProgredir?.(f * 0.3));
  const avisos = pdf.totalPaginas > pdf.paginas.length
    ? [`Este PDF tem ${pdf.totalPaginas} páginas: li só as ${MAX_PAGINAS} primeiras.`] : [];
  const digitalizadas = pdf.paginas.filter((p) => !p.linhas.length).length;
  const confiancas: number[] = [];
  const paginas: { linhas: Linha[]; altura: number }[] = [];
  let lidas = 0;
  for (const p of pdf.paginas) {
    let linhas = p.linhas;
    if (!linhas.length) {
      const base = lidas;
      const preparada = await prepararImagem(p.canvas);
      const lido = await lerImagemComPosicao(preparada, (f) => aoProgredir?.(0.3 + 0.7 * ((base + f) / digitalizadas)));
      // a página lida pelo OCR está ampliada: volta para a escala da página desenhada
      lido.linhas = lido.linhas.map((l) => ({ ...l, y0: l.y0 / preparada.escala, y1: l.y1 / preparada.escala,
        altura: l.altura / preparada.escala, trechos: l.trechos.map((t) => ({ ...t, x0: t.x0 / preparada.escala,
          x1: t.x1 / preparada.escala })) }));
      linhas = lido.linhas;
      confiancas.push(lido.confianca);
      lidas++;
    }
    paginas.push({ linhas, altura: p.canvas.height });
  }
  aoProgredir?.(1);
  if (digitalizadas) avisos.push("Este PDF é uma imagem (digitalizado): os campos foram lidos da imagem. Confira com atenção.");
  const imagens = await Promise.all(pdf.paginas.map((p) => paraBlob(p.canvas)));
  const confiancaOcr = confiancas.length ? Math.round(Math.min(...confiancas)) : null;

  // PDF da lista de notas do sistema: uma nota por linha, em todas as páginas
  const listas = paginas.map((p) => extrairListaDeNotas(p.linhas));
  if (listas.some((l) => l?.length)) {
    const total = listas.reduce((s, l) => s + (l?.length ?? 0), 0);
    const notas: NotaParaConferir[] = [];
    for (const [i, lista] of listas.entries()) {
      if (lista?.length) notas.push(...await daLista(lista, pdf.paginas[i]!.canvas, 1, notas.length, total));
    }
    return notas;
  }

  // várias páginas, cada uma com uma nota completa (número e valor diferentes): uma nota por página
  const porPagina = paginas.map((p) => extrairNota(p.linhas, cnpjsEmpresas));
  const numeros = new Set(porPagina.map((n) => n.numero));
  if (porPagina.length > 1 && numeros.size === porPagina.length
    && porPagina.every((n) => n.pareceNota && n.numero && n.valorCentavos !== null)) {
    return porPagina.map((extraida, i) => nova(extraida, { hash: `${hash}:${i + 1}`, imagens: [imagens[i]!],
      confiancaOcr, avisos, parte: { numero: i + 1, total: porPagina.length } }));
  }
  return [nova(extrairNota(juntarPaginas(paginas), cnpjsEmpresas), { imagens, confiancaOcr, avisos })];
}

// --------------------------------------------------------------------------- empresa da nota
export interface EmpresaDaNota {
  /** Empresa dona do CNPJ de quem emitiu a nota (null se não deu para saber). */
  empresa: Empresa | null;
  /** CNPJ do emitente que não é de nenhuma das duas empresas. */
  cnpjDeFora: string | null;
  /** Uma das empresas aparece como CLIENTE da nota (nota de um fornecedor, não da clínica). */
  tomadora: Empresa | null;
}

export function empresaDaNota(n: NotaExtraida, cpfDigitado: string, empresas: Empresa[]): EmpresaDaNota {
  const tomadorDoc = soAlfanum(cpfDigitado);
  const tomadora = empresas.find((e) => e.cnpj === tomadorDoc) ?? null;
  if (n.cnpjPrestador) {
    const e = empresas.find((x) => x.cnpj === n.cnpjPrestador) ?? null;
    return { empresa: e, cnpjDeFora: e ? null : n.cnpjPrestador, tomadora };
  }
  const achadas = empresas.filter((e) => n.cnpjs.includes(e.cnpj) && e.cnpj !== tomadorDoc);
  return { empresa: achadas.length === 1 ? achadas[0]! : null, cnpjDeFora: null, tomadora };
}

// --------------------------------------------------------------------------- formulário de conferência
export const OPCOES_FORMA = FORMAS_PAGAMENTO.map((f) => ({ valor: f, rotulo: f }));
export const OPCOES_RECEBIMENTO = (Object.entries(NOMES_RECEBIMENTO) as [Recebimento, string][])
  .map(([valor, rotulo]) => ({ valor, rotulo }));
export const OPCOES_SITUACAO = (Object.entries(NOMES_SITUACAO) as [SituacaoNota, string][])
  .map(([valor, rotulo]) => ({ valor, rotulo }));

export interface FormularioNota {
  nome: string;
  cpf: string;
  data: string;
  valor: string;
  forma: FormaPagamento | "";
  numero: string;
  recebimento: Recebimento | "";
  situacao: SituacaoNota | "";
  descricao: string;
}

export interface CamposNota {
  nome: string | null;
  cpf: string | null;
  data: DataISO;
  valorCentavos: number;
  formaPagamento: FormaPagamento;
  numero: string | null;
  recebimento: Recebimento | null;
  situacao: SituacaoNota | null;
  descricao: string | null;
}

export function formularioDaNota(n: NotaExtraida): FormularioNota {
  return {
    nome: n.nome ?? "", cpf: n.cpf ?? "", data: n.data ? formatarData(n.data) : "",
    valor: n.valorCentavos !== null ? formatarValor(n.valorCentavos) : "", forma: n.formaPagamento ?? "",
    numero: n.numero ?? "", recebimento: n.recebimento ?? "", situacao: n.situacao ?? "", descricao: n.descricao ?? "",
  };
}

/** Formulário de correção de uma nota já gravada. Forma fora da lista (de versões antigas) fica para escolher. */
export function formularioDaNotaGravada(n: Pick<Nota, "nome" | "cpf" | "data" | "valorCentavos" | "formaPagamento"
  | "numeroNota" | "recebimento" | "situacao" | "descricao">): FormularioNota {
  return {
    nome: n.nome ?? "", cpf: n.cpf ?? "", data: formatarData(n.data), valor: formatarValor(n.valorCentavos),
    forma: (FORMAS_PAGAMENTO as readonly string[]).includes(n.formaPagamento ?? "") ? n.formaPagamento as FormaPagamento
      : "",
    numero: n.numeroNota ?? "", recebimento: n.recebimento ?? "", situacao: n.situacao ?? "", descricao: n.descricao ?? "",
  };
}

const hojeISO = (h: Date) =>
  `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;

/** Confere o que a pessoa escreveu. Sem erros, devolve os campos prontos para gravar. */
export function validarFormulario(f: FormularioNota, hoje = new Date())
  : { campos: CamposNota | null; erros: Partial<Record<CampoNota, string>> } {
  const erros: Partial<Record<CampoNota, string>> = {};
  const dataTexto = f.data.trim();
  const data = parseData(dataTexto);
  if (!dataTexto) erros.data = "Escreva a data da nota (por exemplo, 12/11/2026).";
  else if (!data) erros.data = "Data não reconhecida. Escreva assim: 12/11/2026.";
  else if (data > hojeISO(hoje)) erros.data = "Esta data ainda não chegou. Confira o dia, o mês e o ano.";

  const valorTexto = f.valor.trim();
  const valor = parseValor(valorTexto);
  if (!valorTexto) erros.valor = "Escreva o valor total da nota (por exemplo, 350,00).";
  else if (valor === null || valor <= 0) erros.valor = "Valor não reconhecido. Escreva assim: 350,00.";

  const cpfTexto = f.cpf.trim();
  let cpf: string | null = null;
  if (cpfValido(cpfTexto)) cpf = formatarCpf(cpfTexto);
  else if (cnpjValido(cpfTexto)) cpf = formatarCnpj(cpfTexto);
  else if (cpfTexto) erros.cpf = "Este CPF não é válido. Confira os números com a nota.";

  if (!f.forma) erros.formaPagamento = "Escolha a forma de pagamento.";

  if (Object.keys(erros).length) return { campos: null, erros };
  const numero = f.numero.trim();
  return {
    campos: {
      nome: f.nome.replace(/\s+/g, " ").trim() || null, cpf, data: data!, valorCentavos: valor!,
      formaPagamento: f.forma as FormaPagamento, numero: /^\d+$/.test(numero) ? numero.replace(/^0+(?=\d)/, "") : numero || null,
      recebimento: f.recebimento || null, situacao: f.situacao || null,
      descricao: f.descricao.replace(/\s+/g, " ").trim() || null,
    },
    erros,
  };
}

// --------------------------------------------------------------------------- gravação
export async function gravarNota(clinica: Clinica, empresaId: number, n: NotaParaConferir, campos: CamposNota)
  : Promise<{ notaId: number; importacaoId: number }> {
  return clinica.gravarNotaImportada(empresaId, {
    nome: campos.nome, cpf: campos.cpf, data: campos.data, formaPagamento: campos.formaPagamento,
    valorCentavos: campos.valorCentavos, recebimento: campos.recebimento, situacao: campos.situacao,
    descricao: campos.descricao,
  }, { tipo: n.tipo, arquivo: n.arquivo, hash: n.hash, numeroNota: campos.numero, confiancaOcr: n.confiancaOcr });
}
