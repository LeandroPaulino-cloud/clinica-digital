/**
 * Print da LISTA de notas do sistema da clínica: várias notas na mesma imagem, uma por linha, como
 *
 *   ☐  20/11/2026   Maria Exemplo        6.230,00     Cartão de Crédito   Autorizado   Valor Total   Tratamento …   …
 *                                       [A Receber]
 *
 * Cada linha começa por uma data na coluna da esquerda: é ela que diz quantas notas há no print e onde cada uma
 * começa e termina. Dentro da faixa de cada linha ficam o nome (em laranja no sistema da clínica), o valor (com a
 * etiqueta "A Receber" ou "Recebido" logo abaixo), a forma de pagamento, a situação da nota e a descrição.
 * O que não for achado com segurança volta marcado para conferir; nada é gravado sem a pessoa ver.
 */

import type { Recebimento, SituacaoNota } from "../dados/db";
import type { Linha, Trecho } from "./linhas";
import { type CampoNota, formaDaLista, type FormaPagamento, POUCO_NITIDO } from "./nota_texto";
import { chave, corrigirDigitos, type DataISO, normalizarNome, parseData, parseValor } from "./validacao";

export interface NotaDaLista {
  data: DataISO | null;
  nome: string | null;
  valorCentavos: number | null;
  formaPagamento: FormaPagamento | null;
  recebimento: Recebimento | null;
  situacao: SituacaoNota | null;
  descricao: string | null;
  confira: Partial<Record<CampoNota, string>>;
  /** Faixa da linha na imagem (para recortar e mostrar ao lado dos campos). */
  y0: number;
  y1: number;
  /** A menor confiança de leitura entre os campos achados (0 a 100). */
  confianca: number;
}

const CONF_MINIMA = 75;
/** Data no começo do trecho, aceitando restos da caixa de seleção antes dela ("|) — 20/11/2026"). */
const RE_DATA_INICIO = /^[^0-9A-Za-zÀ-ÿ]{0,8}(\d{2}\s?\/\s?\d{2}\s?\/\s?\d{4})/;
const RE_DINHEIRO = /(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?!\d)/;
const letras = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
/** Corrige as confusões típicas da leitura em números ("1.4OO,OO" -> "1.400,00", "2O/11/2O26" -> "20/11/2026"). */
const corrigir = (s: string) => String(corrigirDigitos(s.replace(/[\dOoQDIl|SsB][\dOoQDIl|SsB.]*,[\dOoQDIl|SsB]{2}(?![\p{L}\d])/gu,
  (t) => t.replace(/[OoQD]/g, "0").replace(/[Il|]/g, "1").replace(/[Ss]/g, "5").replace(/B/g, "8"))));

interface Item extends Trecho { yc: number; altura: number }

type Papel = "valor" | "recebimento" | "situacao" | "forma" | "ignorar" | "texto";

function papel(t: Item): Papel {
  const k = chave(t.texto);
  if (!k) return "ignorar";
  if (RE_DINHEIRO.test(corrigir(t.texto)) && letras(corrigir(t.texto)) <= 3) return "valor";
  if (/recebid|eceber/.test(k)) return "recebimento";
  if (/autoriza|process|cancela/.test(k)) return "situacao";
  if (/\b(pix|cartao|credito|debito|dinheiro|boleto|transferencia|convenio)\b/.test(k) && t.texto.length <= 30) return "forma";
  if (/^valor( total)?$/.test(k) || letras(t.texto) < 3) return "ignorar";
  return "texto";
}

/** A lista do sistema (e não um DANFSe ou recibo)? Precisa de datas na esquerda e das etiquetas da lista. */
function pareceLista(itens: Item[], ancoras: Item[]): boolean {
  const k = chave(itens.map((i) => i.texto).join(" "));
  if (/danfse|documento auxiliar|tomador|prestador|emitente/.test(k)) return false;
  const etiquetas = itens.filter((i) => ["recebimento", "situacao", "forma"].includes(papel(i))).length;
  return ancoras.length >= 1 && etiquetas >= Math.max(2, ancoras.length);
}

/** Pedaço do trecho entre as posições `ini` e `fim` do texto (a posição na tela é proporcional). */
function pedaco(t: Item, ini: number, fim: number): Item | null {
  const texto = t.texto.slice(ini, fim).trim();
  if (!texto) return null;
  const largura = t.x1 - t.x0;
  const n = Math.max(t.texto.length, 1);
  return { ...t, texto, x0: t.x0 + (largura * ini) / n, x1: t.x0 + (largura * fim) / n };
}

/** Separa o que a leitura grudou: a data no começo ("20/11/2026 Maria Exemplo") e o valor no meio de outro texto
 *  ("A Receber 840,00"). A correção dos dígitos troca letra por letra, então as posições no texto não mudam. */
function fatiar(t: Item, largura: number): Item[] {
  const corrigido = corrigir(t.texto);
  const data = t.x0 < largura * 0.3 ? RE_DATA_INICIO.exec(corrigido) : null;
  if (data && letras(t.texto.slice(data[0].length)) >= 2) {
    return [pedaco(t, 0, data[0].length)!, ...fatiar(pedaco(t, data[0].length, t.texto.length)!, largura)];
  }
  const dinheiro = RE_DINHEIRO.exec(corrigido);
  if (dinheiro && letras(t.texto.replace(dinheiro[0], "")) >= 2) {
    const ini = dinheiro.index;
    const fim = ini + dinheiro[0].length;
    return [pedaco(t, 0, ini), pedaco(t, ini, fim), pedaco(t, fim, t.texto.length)].filter((i): i is Item => !!i);
  }
  return [t];
}

const mediana = (ns: number[]) => [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)] ?? 0;

/** As etiquetas da lista do sistema, como aparecem na tela. */
const ETIQUETAS = ["A Receber", "Recebido", "Autorizado", "Processando", "Cancelado", "Pix", "Cartão de Crédito",
  "Cartão de Débito", "Dinheiro", "Boleto", "Transferência", "Convênio", "Valor Total"];
const CHAVES_ETIQUETAS = ETIQUETAS.map((e) => chave(e));

/** Distância de edição (letras trocadas, a mais ou a menos) entre dois textos. */
function distancia(a: string, b: string): number {
  let antes = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const agora = [i];
    for (let j = 1; j <= b.length; j++) {
      agora[j] = Math.min(antes[j]! + 1, agora[j - 1]! + 1, antes[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    antes = agora;
  }
  return antes[b.length]!;
}

/**
 * Etiqueta lida com letras trocadas (letra pequena em print reduzido): "Recabido" -> "Recebido", "Plx" -> "Pix",
 * "Cartio de Crodto" -> "Cartão de Crédito". Só troca quando o texto fica bem perto de UMA etiqueta; o resto
 * (nomes, descrições) volta como veio.
 */
export function etiquetaParecida(texto: string): string {
  const k = chave(texto);
  if (!k || CHAVES_ETIQUETAS.includes(k)) return texto;
  let melhor = -1;
  let menor = Infinity;
  let empate = false;
  CHAVES_ETIQUETAS.forEach((e, i) => {
    if (Math.abs(e.length - k.length) > Math.max(1, e.length * 0.25)) return;
    const d = distancia(k, e);
    if (d < menor) { menor = d; melhor = i; empate = false; } else if (d === menor) empate = true;
  });
  if (melhor < 0 || empate) return texto;
  return menor <= Math.max(1, Math.floor(CHAVES_ETIQUETAS[melhor]!.length * 0.25)) ? ETIQUETAS[melhor]! : texto;
}

/** As notas do print da lista, uma por linha. Devolve null se a imagem não for a lista do sistema. */
export function extrairListaDeNotas(linhas: Linha[]): NotaDaLista[] | null {
  let itens: Item[] = linhas.flatMap((l) => l.trechos.map((t) => ({ ...t, yc: (l.y0 + l.y1) / 2, altura: l.altura })));
  if (!itens.length) return null;
  const largura = Math.max(...itens.map((i) => i.x1));

  // âncoras: datas na coluna da esquerda (uma por nota)
  itens = itens.flatMap((i) => fatiar(i, largura))
    .map((i) => (i.laranja ? i : { ...i, texto: etiquetaParecida(i.texto) })); // o nome (laranja) nunca é trocado
  const ehAncora = (i: Item) => i.x0 < largura * 0.3 && RE_DATA_INICIO.test(corrigir(i.texto))
    && parseData(RE_DATA_INICIO.exec(corrigir(i.texto))![1]!.replace(/\s/g, "")) !== null;
  const ancoras: Item[] = [];
  for (const a of itens.filter(ehAncora).sort((x, y) => x.yc - y.yc)) {
    const ultima = ancoras[ancoras.length - 1];
    if (!ultima || a.yc - ultima.yc > Math.max(a.altura, ultima.altura) * 1.5) ancoras.push(a);
  }
  if (!pareceLista(itens, ancoras)) return null;

  // faixas: do meio entre uma data e a anterior até o meio entre ela e a próxima
  const passos = ancoras.slice(1).map((a, i) => a.yc - ancoras[i]!.yc);
  const passo = passos.length ? mediana(passos) : ancoras[0]!.altura * 5;
  const faixas = ancoras.map((a, i) => ({
    ancora: a,
    y0: i ? (ancoras[i - 1]!.yc + a.yc) / 2 : a.yc - passo / 2,
    y1: i < ancoras.length - 1 ? (a.yc + ancoras[i + 1]!.yc) / 2 : a.yc + passo / 2,
  }));
  const algumLaranja = itens.some((i) => i.laranja && papel(i) === "texto");

  return faixas.map(({ ancora, y0, y1 }) => {
    const daLinha = itens.filter((i) => i !== ancora && i.yc >= y0 && i.yc < y1).sort((a, b) => a.x0 - b.x0);
    const confira: NotaDaLista["confira"] = {};
    const confiancas: number[] = [ancora.conf];
    const de = (p: Papel) => daLinha.filter((i) => papel(i) === p);

    const data = parseData(RE_DATA_INICIO.exec(corrigir(ancora.texto))![1]!.replace(/\s/g, ""));
    if (ancora.conf < CONF_MINIMA) confira.data = POUCO_NITIDO;

    const valorItem = de("valor")[0] ?? null;
    let valorCentavos: number | null = null;
    if (valorItem) {
      const v = parseValor(RE_DINHEIRO.exec(corrigir(valorItem.texto))![1]);
      valorCentavos = v === null ? null : Math.abs(v);
      confiancas.push(valorItem.conf);
      if (valorItem.conf < CONF_MINIMA) confira.valor = POUCO_NITIDO;
    } else {
      confira.valor = "Não encontrei o valor nesta linha.";
    }

    // nome: o texto entre a data e o valor (no sistema da clínica, em laranja)
    const limiteNome = valorItem?.x0 ?? largura * 0.45;
    const candidatos = de("texto").filter((i) => i.x0 >= ancora.x1 - 1 && i.x0 < limiteNome);
    const laranjas = candidatos.filter((i) => i.laranja);
    const escolhidos = laranjas.length ? laranjas : candidatos.slice(0, 1);
    let nome: string | null = null;
    if (escolhidos.length) {
      nome = normalizarNome(escolhidos.map((i) => i.texto).join(" "));
      confiancas.push(...escolhidos.map((i) => i.conf));
      if (escolhidos.some((i) => i.conf < CONF_MINIMA)) confira.nome = POUCO_NITIDO;
      else if (algumLaranja && !laranjas.length) confira.nome = "Confira o nome: nesta linha ele não veio em laranja.";
    } else {
      confira.nome = "Não encontrei o nome nesta linha.";
    }

    const recebimentoItem = de("recebimento")[0];
    const recebimento: Recebimento | null = recebimentoItem
      ? (/recebid/.test(chave(recebimentoItem.texto)) ? "recebido" : "a-receber") : null;
    if (!recebimento) confira.recebimento = "Não encontrei se foi recebido ou se está a receber.";

    const situacaoItem = de("situacao")[0];
    const k = situacaoItem ? chave(situacaoItem.texto) : "";
    const situacao: SituacaoNota | null = /autoriza/.test(k) ? "autorizada" : /process/.test(k) ? "processando"
      : /cancela/.test(k) ? "cancelada" : null;
    if (!situacao) confira.situacao = "Não encontrei a situação da nota.";

    const formaItem = de("forma")[0];
    const formaPagamento = formaItem ? formaDaLista(formaItem.texto) : null;
    if (!formaPagamento) confira.formaPagamento = formaItem ? `A lista diz “${formaItem.texto}”. Escolha a forma.`
      : "Não encontrei a forma de pagamento nesta linha.";

    // descrição: o texto mais comprido depois da forma de pagamento e da situação (não o "…" do fim da linha)
    const depois = Math.max(formaItem?.x1 ?? 0, situacaoItem?.x1 ?? 0, largura * 0.55);
    const descricaoItem = de("texto").filter((i) => i.x0 > depois && !escolhidos.includes(i) && i.conf >= 60)
      .sort((a, b) => letras(b.texto) - letras(a.texto))[0];
    const descricao = descricaoItem ? descricaoItem.texto.replace(/\s+/g, " ").trim() : null;

    return { data, nome, valorCentavos, formaPagamento, recebimento, situacao, descricao, confira,
      y0, y1, confianca: Math.round(Math.min(...confiancas)) };
  });
}
