/**
 * Importar nota fiscal, em três passos:
 *   1. lerArquivoDeNota: print (imagem), PDF ou XML -> campos lidos, a imagem da nota e o que conferir;
 *   2. a pessoa confere e corrige os campos na tela (validarFormulario diz o que falta) e o app avisa se a nota é da
 *      outra empresa (empresaDaNota) ou se parece já ter sido gravada (Clinica.notasParecidas);
 *   3. gravarNota: grava na empresa escolhida, com o registro da importação (para poder desfazer).
 * Tudo acontece neste computador: a imagem e o texto da nota não saem dele.
 */

import type { Clinica } from "../dados/clinica";
import type { Empresa, Nota } from "../dados/db";
import { lerPdf, MAX_PAGINAS } from "../leitura/pdf";
import { prepararImagem } from "../ocr/imagem";
import { lerImagemComPosicao } from "../ocr/ocr";
import type { Linha } from "../regras/linhas";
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
    cancelada: nf.cancelada, pareceNota: true,
  };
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
    tipo, arquivo: nome, hash, imagens: [], extraida, confiancaOcr: null, parte: null, avisos: [], ...extras,
  });

  if (tipo === "xml") {
    const notas = lerNfsesXml(decodificarXml(bytes));
    aoProgredir?.(1);
    return notas.map((nf, i) => nova(notaDoXml(nf), notas.length > 1
      ? { hash: `${hash}:${i + 1}`, parte: { numero: i + 1, total: notas.length } } : {}));
  }

  if (tipo === "print") {
    const imagem = await prepararImagem(arquivo);
    const lido = await lerImagemComPosicao(imagem, aoProgredir);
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
      const lido = await lerImagemComPosicao(await prepararImagem(p.canvas),
        (f) => aoProgredir?.(0.3 + 0.7 * ((base + f) / digitalizadas)));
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
export interface FormularioNota {
  nome: string;
  cpf: string;
  data: string;
  valor: string;
  forma: FormaPagamento | "";
  numero: string;
}

export interface CamposNota {
  nome: string | null;
  cpf: string | null;
  data: DataISO;
  valorCentavos: number;
  formaPagamento: FormaPagamento;
  numero: string | null;
}

export function formularioDaNota(n: NotaExtraida): FormularioNota {
  return {
    nome: n.nome ?? "", cpf: n.cpf ?? "", data: n.data ? formatarData(n.data) : "",
    valor: n.valorCentavos !== null ? formatarValor(n.valorCentavos) : "", forma: n.formaPagamento ?? "",
    numero: n.numero ?? "",
  };
}

/** Formulário de correção de uma nota já gravada. Forma fora da lista (de versões antigas) fica para escolher. */
export function formularioDaNotaGravada(n: Pick<Nota, "nome" | "cpf" | "data" | "valorCentavos" | "formaPagamento"
  | "numeroNota">): FormularioNota {
  return {
    nome: n.nome ?? "", cpf: n.cpf ?? "", data: formatarData(n.data), valor: formatarValor(n.valorCentavos),
    forma: (FORMAS_PAGAMENTO as readonly string[]).includes(n.formaPagamento ?? "") ? n.formaPagamento as FormaPagamento
      : "",
    numero: n.numeroNota ?? "",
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
    },
    erros,
  };
}

// --------------------------------------------------------------------------- gravação
export async function gravarNota(clinica: Clinica, empresaId: number, n: NotaParaConferir, campos: CamposNota)
  : Promise<{ notaId: number; importacaoId: number }> {
  return clinica.gravarNotaImportada(empresaId, {
    nome: campos.nome, cpf: campos.cpf, data: campos.data, formaPagamento: campos.formaPagamento,
    valorCentavos: campos.valorCentavos,
  }, { tipo: n.tipo, arquivo: n.arquivo, hash: n.hash, numeroNota: campos.numero, confiancaOcr: n.confiancaOcr });
}
