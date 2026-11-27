/**
 * Campos de uma nota fiscal a partir do texto com posição (do PDF ou da leitura do print).
 *
 * Feito para o DANFSe nacional (o padrão da NFS-e em 2026), onde cada quadro tem um título pequeno e o valor logo
 * abaixo: "CNPJ / CPF / NIF" em cima e "418.329.760-50" embaixo. O mesmo título aparece no quadro do EMITENTE
 * (a clínica) e no do TOMADOR (o paciente): por isso o texto é dividido em seções pelos cabeçalhos.
 *
 * Também entende notas de prefeitura no formato "Rótulo: valor" e recibos simples. Quando um campo é achado só por
 * aproximação (sem o rótulo), ou a leitura ficou pouco nítida, ele volta marcado para a pessoa conferir.
 * Nada aqui grava: a pessoa sempre confere a nota antes.
 */

import type { Recebimento, SituacaoNota } from "../dados/db";
import { type Linha, type Trecho, textoDasLinhas } from "./linhas";
import { cnpjsNoTexto, datas, formaPagamentoNoTexto, pareceNotaFiscal, primeiroCpf, valorPrincipal } from "./regras_texto";
import {
  chave, cnpjValido, corrigirDigitos, cpfValido, type DataISO, formaPagamento, formatarCnpj, formatarCpf, formatarDinheiro,
  normalizarNome, parseData, parseValor, semAcento, soAlfanum, soDigitos, vazio,
} from "./validacao";

// --------------------------------------------------------------------------- forma de pagamento
/** A lista da tela de conferência (a nota de serviço quase nunca diz a forma de pagamento). */
export const FORMAS_PAGAMENTO = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Boleto", "Transferência",
  "Convênio", "Outro"] as const;
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

/** Texto da nota -> item da lista. "Cartão" sozinho não diz se é crédito ou débito: volta null (a pessoa escolhe). */
export function formaDaLista(texto: unknown): FormaPagamento | null {
  if (vazio(texto)) return null;
  const f = formaPagamento(texto);
  if ((FORMAS_PAGAMENTO as readonly string[]).includes(f)) return f as FormaPagamento;
  if (f === "Cheque") return "Outro";
  return null;
}

// --------------------------------------------------------------------------- resultado
export type CampoNota = "nome" | "cpf" | "data" | "valor" | "formaPagamento" | "numero" | "recebimento" | "situacao"
  | "descricao";

export interface NotaExtraida {
  nome: string | null;
  /** CPF formatado (ou CNPJ, se o cliente for empresa). Se os dígitos não fecharem, o texto lido, para corrigir. */
  cpf: string | null;
  data: DataISO | null;
  valorCentavos: number | null;
  formaPagamento: FormaPagamento | null;
  numero: string | null;
  /** CNPJ de quem emitiu a nota (só letras e números), quando o quadro do emitente foi achado. */
  cnpjPrestador: string | null;
  /** Todos os CNPJs válidos do texto (para reconhecer a empresa mesmo sem o quadro do emitente). */
  cnpjs: string[];
  /** Campos para a pessoa conferir, com o motivo. */
  confira: Partial<Record<CampoNota, string>>;
  /** A palavra "cancelada" aparece na nota. */
  cancelada: boolean;
  /** Tem cara de nota fiscal (DANFSe, NFS-e, quadro do tomador...). */
  pareceNota: boolean;
  /** Da lista de notas do sistema da clínica (ou deduzido: um DANFSe é de nota autorizada, salvo se cancelada). */
  recebimento?: Recebimento | null;
  situacao?: SituacaoNota | null;
  descricao?: string | null;
}

export const POUCO_NITIDO = "A leitura deste campo ficou pouco nítida. Confira com a nota.";

/** Aviso quando o valor do serviço e o valor líquido (o que foi pago) são diferentes. */
export const avisoLiquido = (servico: number, liquido: number) => `A nota tem valor do serviço `
  + `${formatarDinheiro(servico)} e valor líquido ${formatarDinheiro(liquido)}. Usei o valor líquido (o que foi pago).`;
const CONF_MINIMA = 75;

// --------------------------------------------------------------------------- rótulos e seções
/** Texto minúsculo e sem acento, com as letras nas mesmas posições do original. */
const norm = (s: string) => semAcento(s).toLowerCase();

/** Expressão de um rótulo no começo do trecho. As palavras podem vir separadas por espaço, barra ou hífen
 *  ("nfs e" acha "NFS-e" e "NFSe"; "cnpj cpf nif" acha "CNPJ / CPF / NIF"). */
function rotulo(...frases: string[]): RegExp {
  const partes = [...frases].sort((a, b) => b.length - a.length).map((f) => f.split(" ").join("[^a-z0-9]*"));
  return new RegExp(`^[^a-z0-9]*(?:${partes.join("|")})(?![a-z0-9])`);
}

const R = {
  documento: rotulo("cnpj cpf nif", "cpf cnpj nif", "cnpj cpf", "cpf cnpj", "cpf do tomador", "cpf do paciente",
    "cpf do cliente", "cnpj do tomador", "cpf", "cnpj"),
  nome: rotulo("nome nome empresarial", "nome razao social", "razao social nome", "nome empresarial", "razao social",
    "nome do tomador", "nome do paciente", "nome do cliente", "nome completo", "nome"),
  nomePaciente: rotulo("nome do paciente", "paciente", "nome do cliente", "cliente", "nome do tomador"),
  emissaoNfse: rotulo("data e hora da emissao da nfs e", "data e hora de emissao da nfs e", "data da emissao da nfs e",
    "data de emissao da nfs e", "emissao da nfs e"),
  emissaoDps: rotulo("data e hora da emissao da dps", "data e hora de emissao da dps", "data da emissao da dps",
    "data de emissao da dps"),
  emissao: rotulo("data e hora da emissao", "data e hora de emissao", "data da emissao", "data de emissao",
    "data emissao", "emitida em", "emissao", "data do atendimento", "data do pagamento", "data"),
  competencia: rotulo("competencia da nfs e", "competencia"),
  numero: rotulo("numero da nfs e", "numero nfs e", "numero da nota fiscal", "numero da nota", "no da nfs e",
    "no da nota", "n da nfs e", "n da nota", "nfs e no", "nfs e n", "nfs e numero", "nota fiscal no", "nota fiscal n",
    "nota no"),
  liquido: rotulo("valor liquido da nfs e", "valor liquido da nota", "valor liquido"),
  servico: rotulo("valor total do servico", "valor total dos servicos", "valor do servico", "valor dos servicos",
    "valor total da nota", "valor da nota", "valor total", "total a pagar", "valor pago", "total pago"),
  forma: rotulo("forma de pagamento", "formas de pagamento", "meio de pagamento", "condicao de pagamento", "pagamento"),
};

/** Outros títulos de quadro do DANFSe e das notas de prefeitura (para não confundir título com valor). */
const OUTROS_ROTULOS = rotulo("inscricao municipal", "inscricao estadual", "telefone", "e mail", "email", "endereco",
  "municipio", "cep", "uf", "bairro", "simples nacional na data de competencia", "simples nacional",
  "regime de apuracao tributaria pelo sn", "regime de apuracao", "chave de acesso da nfs e", "chave de acesso",
  "numero da dps", "serie da dps", "serie", "codigo de verificacao", "codigo de tributacao nacional",
  "codigo de tributacao municipal", "local da prestacao", "pais da prestacao", "descricao do servico",
  "desconto condicionado", "desconto incondicionado", "issqn retido", "issqn apurado", "irrf cp csll retidos",
  "pis cofins retidos", "bc issqn", "aliquota aplicada", "aliquota", "retencao do issqn", "tributacao do issqn",
  "total deducoes reducoes", "prestador do servico", "intermediario do servico", "tomador do servico",
  "emitente da nfs e", "informacoes complementares");

const TODOS_ROTULOS = [...Object.values(R), OUTROS_ROTULOS];

type Secao = "topo" | "prestador" | "tomador" | "intermediario" | "servico" | "valores" | "complementar";

const CABECALHOS: [Secao, RegExp][] = [
  ["prestador", rotulo("emitente da nfs e", "emitente", "prestador do servico", "prestador dos servicos",
    "prestador de servicos", "prestador de servico", "dados do prestador de servicos", "dados do prestador do servico",
    "dados do prestador", "identificacao do prestador", "prestador")],
  ["tomador", rotulo("tomador do servico", "tomador dos servicos", "tomador de servicos", "tomador de servico",
    "dados do tomador de servicos", "dados do tomador do servico", "dados do tomador", "identificacao do tomador",
    "tomador")],
  ["intermediario", rotulo("intermediario do servico", "intermediario dos servicos", "intermediario")],
  ["servico", rotulo("servico prestado", "servicos prestados", "discriminacao dos servicos", "discriminacao do servico",
    "descricao dos servicos", "descricao do servico", "discriminacao")],
  ["valores", rotulo("valor total da nfs e", "valores da nfs e", "valores da nota", "valores", "tributacao municipal",
    "tributacao federal", "totais aproximados dos tributos")],
  ["complementar", rotulo("informacoes complementares", "outras informacoes", "observacoes")],
];

const limparSeparadores = (s: string) => s.replace(/^[\s:=\-–—|.;,]+/, "").replace(/[\s|;,]+$/, "").trim();
const letrasOuNumeros = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "").length;

function ehVazio(s: string): boolean {
  const k = chave(s);
  return !k || /^(nao informado|nao identificado( na nfs e)?|nao se aplica|sem informacao|n a)$/.test(k);
}

/** O trecho é só um título de quadro ("Inscrição Municipal", "E-mail", "CNPJ / CPF / NIF:")? */
function ehRotulo(texto: string): boolean {
  const n = norm(texto);
  return TODOS_ROTULOS.some((re) => {
    const m = re.exec(n);
    return !!m && letrasOuNumeros(n.slice(m[0].length)) <= 2;
  });
}

// --------------------------------------------------------------------------- preparação
interface Achado { texto: string; conf: number; linha: number }

interface Contexto {
  linhas: Linha[];
  secoes: Secao[];
  /** Texto que veio grudado no cabeçalho ("Tomador: Maria Teste"). */
  restos: Partial<Record<Secao, Achado>>;
}

/** Divide o texto em seções pelos cabeçalhos. Se o cabeçalho veio grudado com o primeiro título do quadro
 *  ("TOMADOR DO SERVIÇO CNPJ / CPF / NIF"), separa os dois, para o valor de baixo continuar alinhado. */
function preparar(linhas: Linha[]): Contexto {
  const saida: Linha[] = [];
  const secoes: Secao[] = [];
  const restos: Contexto["restos"] = {};
  let secao: Secao = "topo";
  for (const l of linhas) {
    const trechos: Trecho[] = [];
    let daLinha: Secao | null = null;
    for (const t of l.trechos) {
      const n = norm(t.texto);
      const achado = CABECALHOS.map(([s, re]) => [s, re.exec(n)] as const).find(([, m]) => m);
      if (!achado) { trechos.push(t); continue; }
      const [s, m] = achado;
      const fim = m![0].length;
      const bruto = t.texto.slice(fim);
      const resto = limparSeparadores(bruto);
      // "Prestador de serviços odontológicos" no meio da descrição não é cabeçalho; "Tomador: Maria" e
      // "TOMADOR DO SERVIÇO CNPJ / CPF / NIF" são.
      const cabecalho = !letrasOuNumeros(resto) || /^\s*[:\-–]/.test(bruto)
        || TODOS_ROTULOS.some((re) => re.test(norm(resto)));
      if (!cabecalho) { trechos.push(t); continue; }
      daLinha ??= s;
      if (!letrasOuNumeros(resto)) { trechos.push(t); continue; }
      const largura = t.x1 - t.x0;
      const corte = t.x0 + largura * (fim / Math.max(t.texto.length, 1));
      const inicioResto = t.x0 + largura * ((t.texto.length - resto.length) / Math.max(t.texto.length, 1));
      trechos.push({ ...t, texto: t.texto.slice(0, fim).trim(), x1: corte });
      trechos.push({ texto: resto, x0: inicioResto, x1: t.x1, conf: t.conf });
      restos[s] ??= { texto: resto, conf: t.conf, linha: saida.length };
    }
    if (daLinha) secao = daLinha;
    saida.push({ ...l, trechos });
    secoes.push(secao);
  }
  return { linhas: saida, secoes, restos };
}

const textoDasSecoes = (ctx: Contexto, secoes: Secao[]) =>
  textoDasLinhas(ctx.linhas.filter((_, i) => secoes.includes(ctx.secoes[i]!)));

// --------------------------------------------------------------------------- busca rótulo -> valor
/** Valor logo abaixo do título: na linha de baixo, o trecho que começa na coluna do título. */
function valorAbaixo(ctx: Contexto, i: number, j: number, forma: (s: string) => boolean): Achado | null {
  const l = ctx.linhas[i]!;
  const t = l.trechos[j]!;
  const proximo = l.trechos[j + 1];
  const folga = l.altura * 0.8;
  const limite = proximo ? proximo.x0 - folga / 2 : Infinity;
  for (let k = i + 1; k < ctx.linhas.length && k <= i + 3; k++) {
    const lk = ctx.linhas[k]!;
    if (lk.y0 - l.y1 > l.altura * 4) break;
    const candidatos = lk.trechos.filter((u) => (u.x0 >= t.x0 - folga && u.x0 < limite)
      || (u.x0 < t.x0 && u.x1 > t.x0 + folga));
    if (!candidatos.length) continue;
    const u = candidatos.sort((a, b) => Math.abs(a.x0 - t.x0) - Math.abs(b.x0 - t.x0))[0]!;
    if (ehRotulo(u.texto) || ehVazio(u.texto)) return null; // quadro vazio ("-") ou já é a próxima linha de títulos
    const texto = limparSeparadores(u.texto);
    if (forma(texto)) return { texto, conf: u.conf, linha: k };
  }
  return null;
}

/** Todos os valores de um rótulo, na ordem do texto: na frente dele ("CPF: 123..."), à direita, ou embaixo. */
function* achados(ctx: Contexto, re: RegExp, forma: (s: string) => boolean, secoes: Secao[] | null = null)
  : Generator<Achado> {
  for (const [i, l] of ctx.linhas.entries()) {
    if (secoes && !secoes.includes(ctx.secoes[i]!)) continue;
    for (const [j, t] of l.trechos.entries()) {
      const m = re.exec(norm(t.texto));
      if (!m) continue;
      const resto = limparSeparadores(t.texto.slice(m[0].length));
      if (letrasOuNumeros(resto) > 2) { // rótulo e valor juntos
        if (!ehVazio(resto) && forma(resto)) yield { texto: resto, conf: t.conf, linha: i };
        continue;
      }
      const direita = l.trechos[j + 1];
      if (direita && !ehRotulo(direita.texto) && !ehVazio(direita.texto) && forma(limparSeparadores(direita.texto))) {
        yield { texto: limparSeparadores(direita.texto), conf: direita.conf, linha: i };
        continue;
      }
      const abaixo = valorAbaixo(ctx, i, j, forma);
      if (abaixo) yield abaixo;
    }
  }
}

function primeiro(gen: Generator<Achado>, aceitar: (a: Achado) => boolean = () => true): Achado | null {
  for (const a of gen) if (aceitar(a)) return a;
  return null;
}

// --------------------------------------------------------------------------- formas dos valores
/** "R$" lido como "RS" viraria "R5" na correção dos dígitos: separa antes. */
const corrigir = (s: string) =>
  String(corrigirDigitos(s.replace(/\bR\s?[$S]\s*(?=\d{1,3}(?:\.\d{3})*,\d{2}(?!\d))/g, "R$ ")));

const formaDocumento = (s: string) => {
  if (s.length > 32) return false;
  const c = corrigir(s);
  const d = soDigitos(c).length;
  return (d >= 11 && d <= 14) || (soAlfanum(c).length === 14 && cnpjValido(c));
};
const formaData = (s: string) => parseData(corrigir(s)) !== null;
const RE_DINHEIRO = /(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d+\.\d{2})(?!\d)/;
const formaValor = (s: string) => RE_DINHEIRO.test(corrigir(s));
const formaNumero = (s: string) => /^\D{0,3}\d{1,15}\D{0,2}$/.test(corrigir(s).replace(/\s/g, ""));
const formaNome = (s: string) => {
  const letras = (s.match(/\p{L}/gu) ?? []).length;
  return letras >= 3 && (s.match(/\d/g) ?? []).length <= 2 && !s.includes("@") && !ehRotulo(s) && !ehVazio(s);
};

function lerDocumento(s: string): { texto: string; valido: boolean; cnpj: boolean } {
  const c = corrigir(s);
  const d = soDigitos(c);
  if (d.length === 11) return { texto: formatarCpf(d), valido: cpfValido(d), cnpj: false };
  const a = soAlfanum(c);
  if (a.length === 14) return { texto: formatarCnpj(a), valido: cnpjValido(a), cnpj: true };
  return { texto: s.trim(), valido: false, cnpj: false };
}

function lerValor(s: string): number | null {
  const m = RE_DINHEIRO.exec(corrigir(s));
  const v = m ? parseValor(m[1]) : null;
  return v === null ? null : Math.abs(v);
}

const lerData = (s: string) => parseData(corrigir(s));
const lerNumero = (s: string) => soDigitos(corrigir(s)).replace(/^0+(?=\d)/, "");

// --------------------------------------------------------------------------- montagem
/**
 * Lê os campos da nota.
 * @param cnpjsEmpresas CNPJs das duas empresas (só letras e números): numa nota sem quadros, ajudam a não pegar
 *   o CNPJ da clínica como se fosse o documento do paciente.
 */
export function extrairNota(linhas: Linha[], cnpjsEmpresas: string[] = []): NotaExtraida {
  const ctx = preparar(linhas);
  const texto = textoDasLinhas(ctx.linhas);
  const corrigido = corrigir(texto);
  const k = chave(texto);
  const temTomador = ctx.secoes.includes("tomador");
  const temPrestador = ctx.secoes.includes("prestador");
  const confira: NotaExtraida["confira"] = {};
  const nitido = (a: Achado, campo: CampoNota) => { if (a.conf < CONF_MINIMA) confira[campo] = POUCO_NITIDO; };
  const daEmpresa = (s: string) => cnpjsEmpresas.includes(soAlfanum(lerDocumento(s).texto));

  // ---- CPF do paciente (quadro do tomador)
  let cpf: string | null = null;
  const doc = primeiro(achados(ctx, R.documento, formaDocumento, temTomador ? ["tomador"] : null),
    (a) => temTomador || !daEmpresa(a.texto));
  if (doc) {
    const d = lerDocumento(doc.texto);
    cpf = d.texto;
    if (!d.valido) confira.cpf = `Os números lidos não formam um ${d.cnpj ? "CNPJ" : "CPF"} válido. Confira com a nota.`;
    else nitido(doc, "cpf");
  } else {
    const achou = primeiroCpf(corrigir(temTomador ? textoDasSecoes(ctx, ["tomador"]) : texto));
    if (achou) {
      cpf = formatarCpf(achou);
      confira.cpf = "Achei este CPF no texto da nota. Confira se é o do paciente.";
    } else {
      confira.cpf = "Não encontrei o CPF na nota.";
    }
  }

  // ---- nome do paciente
  let nome: string | null = null;
  const nomeAchado = (temTomador ? primeiro(achados(ctx, R.nome, formaNome, ["tomador"])) : null)
    ?? primeiro(achados(ctx, R.nomePaciente, formaNome))
    ?? (ctx.restos.tomador && formaNome(ctx.restos.tomador.texto) ? ctx.restos.tomador : null);
  if (nomeAchado) {
    nome = normalizarNome(nomeAchado.texto);
    nitido(nomeAchado, "nome");
  } else {
    const generico = temTomador ? null : primeiro(achados(ctx, R.nome, formaNome));
    if (generico) {
      nome = normalizarNome(generico.texto);
      confira.nome = "Confira se este é o nome do paciente (e não o da clínica).";
    } else {
      confira.nome = "Não encontrei o nome do paciente na nota.";
    }
  }

  // ---- quem emitiu (para saber a empresa)
  let cnpjPrestador: string | null = null;
  if (temPrestador) {
    const a = primeiro(achados(ctx, R.documento, formaDocumento, ["prestador"]),
      (x) => lerDocumento(x.texto).cnpj && lerDocumento(x.texto).valido);
    const c = a ? lerDocumento(a.texto).texto : cnpjsNoTexto(corrigir(textoDasSecoes(ctx, ["prestador"])))[0];
    if (c) cnpjPrestador = soAlfanum(c);
  }
  const cnpjs = [...new Set(cnpjsNoTexto(corrigido).map(soAlfanum))];

  // ---- data (da emissão da nota)
  let data: DataISO | null = null;
  const dataAchada = primeiro(achados(ctx, R.emissaoNfse, formaData)) ?? primeiro(achados(ctx, R.emissaoDps, formaData))
    ?? primeiro(achados(ctx, R.emissao, formaData));
  if (dataAchada) {
    data = lerData(dataAchada.texto);
    nitido(dataAchada, "data");
  } else {
    const comp = primeiro(achados(ctx, R.competencia, formaData));
    const solta = datas(corrigido)[0];
    if (comp) {
      data = lerData(comp.texto);
      confira.data = "Não achei a data de emissão; usei a data de competência da nota.";
    } else if (solta) {
      data = parseData(solta);
      confira.data = "Achei esta data no texto da nota. Confira se é a data da nota.";
    } else {
      confira.data = "Não encontrei a data na nota.";
    }
  }

  // ---- valor (o líquido é o que foi pago; o do serviço é o total antes de descontos e retenções)
  let valorCentavos: number | null = null;
  const liq = primeiro(achados(ctx, R.liquido, formaValor));
  const serv = primeiro(achados(ctx, R.servico, formaValor));
  const vLiq = liq ? lerValor(liq.texto) : null;
  const vServ = serv ? lerValor(serv.texto) : null;
  if (vLiq !== null || vServ !== null) {
    valorCentavos = vLiq ?? vServ;
    nitido((vLiq !== null ? liq : serv)!, "valor");
    if (vLiq !== null && vServ !== null && vLiq !== vServ) confira.valor = avisoLiquido(vServ, vLiq);
  } else {
    const v = valorPrincipal(corrigido);
    const c = v ? parseValor(v) : null;
    if (c !== null) {
      valorCentavos = Math.abs(c);
      confira.valor = "Achei este valor no texto. Confira se é o valor total da nota.";
    } else {
      confira.valor = "Não encontrei o valor na nota.";
    }
  }

  // ---- forma de pagamento (raramente está na nota de serviço)
  let forma: FormaPagamento | null = null;
  const formaAchada = primeiro(achados(ctx, R.forma, (s) => letrasOuNumeros(s) > 1));
  if (formaAchada) {
    forma = formaDaLista(formaAchada.texto);
    confira.formaPagamento = forma ? "Veio do texto da nota. Confira."
      : `A nota diz “${formaAchada.texto}”. Escolha a forma de pagamento na lista.`;
  } else {
    const solta = formaPagamentoNoTexto(textoDasSecoes(ctx, temTomador ? ["servico", "complementar"] : ["topo",
      "servico", "complementar", "valores"]));
    forma = solta ? formaDaLista(solta) : null;
    if (forma) confira.formaPagamento = "Achei a forma de pagamento no texto da nota. Confira.";
  }

  // ---- número da nota
  const num = primeiro(achados(ctx, R.numero, formaNumero));
  const numero = num ? lerNumero(num.texto) || null : null;
  if (num) nitido(num, "numero");

  return {
    nome, cpf, data, valorCentavos, formaPagamento: forma, numero, cnpjPrestador, cnpjs, confira,
    cancelada: /\bcancelad[ao]\b/.test(k),
    pareceNota: temTomador || /\bdanfse\b|documento auxiliar da nfs e/.test(k) || pareceNotaFiscal(texto),
    situacao: /\bcancelad[ao]\b/.test(k) ? "cancelada" : /\bdanfse\b|documento auxiliar da nfs e/.test(k) ? "autorizada" : null,
  };
}
