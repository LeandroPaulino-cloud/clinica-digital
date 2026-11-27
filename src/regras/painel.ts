/**
 * Contas do painel: os números de um período (1, 3, 6 ou 12 meses terminando no mês escolhido), as comparações com o
 * período anterior e com a média, a "leitura rápida" em frases, as séries dos gráficos e o simulador de compra.
 *
 * Tudo em centavos inteiros e sem acesso ao banco (os dados chegam prontos de Clinica.dadosDoPainel), para poder testar.
 *
 * Definições:
 * - faturamento = soma das notas do período, menos as canceladas (as "processando" entram, e são mostradas à parte);
 * - resultado = entradas + saídas do extrato do banco (saídas são negativas); margem = resultado / entradas;
 * - ticket médio = faturamento / número de notas; pacientes = CPFs (ou nomes, se faltar o CPF) diferentes nas notas.
 */

import type { Nota, Recebimento, SituacaoNota } from "../dados/db";
import { FORMAS_PAGAMENTO } from "./nota_texto";
import { NOMES_MESES, nomeDoMes, somarMeses, ultimosMeses } from "./meses";
import { chave, formatarDinheiro, soDigitos } from "./validacao";

export type Periodo = 1 | 3 | 6 | 12;
export const PERIODOS: readonly Periodo[] = [1, 3, 6, 12];

/** O que o painel precisa de cada nota. */
export interface NotaDoPainel {
  id?: number;
  empresaId: number;
  competencia: string;
  data: string;
  nome: string | null;
  valorCentavos: number;
  forma: string | null;
  recebimento: Recebimento | null;
  situacao: SituacaoNota | null;
  /** CPF (ou, sem CPF, o nome) para contar pacientes diferentes; null se a nota não tiver nenhum dos dois. */
  paciente: string | null;
}

export interface ExtratoDoMes {
  entradasCentavos: number;
  /** Negativo. */
  saidasCentavos: number;
  lancamentos: number;
}

export interface DadosPainel {
  notas: NotaDoPainel[];
  /** Por competência ("AAAA-MM"). */
  extrato: Map<string, ExtratoDoMes>;
}

export function notaDoPainel(n: Nota): NotaDoPainel {
  const cpf = soDigitos(n.cpf);
  const nome = chave(n.nome);
  return {
    id: n.id, empresaId: n.empresaId, competencia: n.competencia, data: n.data, nome: n.nome,
    valorCentavos: n.valorCentavos, forma: n.formaPagamento || null, recebimento: n.recebimento ?? null,
    situacao: n.situacao ?? null, paciente: cpf.length === 11 ? `cpf:${cpf}` : nome ? `nome:${nome}` : null,
  };
}

// --------------------------------------------------------------------------- números de um período
export interface Numeros {
  meses: readonly string[];
  /** Notas não canceladas. */
  faturamento: number;
  notas: number;
  recebido: number;
  aReceber: number;
  /** Notas sem a informação de recebimento (as importadas por XML ou PDF, por exemplo). */
  semInformacao: number;
  processando: { quantidade: number; valor: number };
  canceladas: { quantidade: number; valor: number };
  pacientes: number;
  /** Por forma de pagamento ("" = sem forma). */
  porForma: Map<string, number>;
  entradas: number;
  saidas: number;
  resultado: number;
  /** Meses do período com algum lançamento do extrato. */
  mesesComExtrato: string[];
  /** Meses do período com alguma nota (não cancelada). */
  mesesComNotas: string[];
  margem: number | null;
  ticket: number | null;
}

export function numerosDoPeriodo(dados: DadosPainel, meses: readonly string[]): Numeros {
  const dentro = new Set(meses);
  const n: Numeros = { meses, faturamento: 0, notas: 0, recebido: 0, aReceber: 0, semInformacao: 0,
    processando: { quantidade: 0, valor: 0 }, canceladas: { quantidade: 0, valor: 0 }, pacientes: 0,
    porForma: new Map(), entradas: 0, saidas: 0, resultado: 0, mesesComExtrato: [], mesesComNotas: [], margem: null,
    ticket: null };
  const pacientes = new Set<string>();
  const comNotas = new Set<string>();
  let semChave = 0;
  for (const nota of dados.notas) {
    if (!dentro.has(nota.competencia)) continue;
    const v = nota.valorCentavos;
    if (nota.situacao === "cancelada") {
      n.canceladas.quantidade++;
      n.canceladas.valor += v;
      continue;
    }
    n.faturamento += v;
    n.notas++;
    comNotas.add(nota.competencia);
    if (nota.situacao === "processando") {
      n.processando.quantidade++;
      n.processando.valor += v;
    }
    if (nota.recebimento === "recebido") n.recebido += v;
    else if (nota.recebimento === "a-receber") n.aReceber += v;
    else n.semInformacao += v;
    n.porForma.set(nota.forma ?? "", (n.porForma.get(nota.forma ?? "") ?? 0) + v);
    if (nota.paciente) pacientes.add(nota.paciente); else semChave++;
  }
  n.pacientes = pacientes.size + semChave;
  n.mesesComNotas = meses.filter((m) => comNotas.has(m));
  for (const m of meses) {
    const e = dados.extrato.get(m);
    if (!e?.lancamentos) continue;
    n.entradas += e.entradasCentavos;
    n.saidas += e.saidasCentavos;
    n.mesesComExtrato.push(m);
  }
  n.resultado = n.entradas + n.saidas;
  n.margem = n.entradas > 0 ? n.resultado / n.entradas : null;
  n.ticket = n.notas ? Math.round(n.faturamento / n.notas) : null;
  return n;
}

/** Os meses do período: `periodo` meses terminando em `fim`. */
export const mesesDoPeriodo = (fim: string, periodo: Periodo) => ultimosMeses(fim, periodo);

/** "novembro de 2026", "setembro a novembro de 2026", "dezembro de 2025 a fevereiro de 2026". */
export function nomeDoPeriodo(meses: readonly string[]): string {
  const ini = meses[0]!;
  const fim = meses[meses.length - 1]!;
  if (ini === fim) return nomeDoMes(fim);
  const nomeIni = ini.slice(0, 4) === fim.slice(0, 4) ? NOMES_MESES[Number(ini.slice(5)) - 1]! : nomeDoMes(ini);
  return `${nomeIni} a ${nomeDoMes(fim)}`;
}

// --------------------------------------------------------------------------- formatação curta
/** 0,1234 -> "12%"; 0,0456 -> "4,6%". */
export function porcento(fracao: number): string {
  const p = Math.abs(fracao * 100);
  return `${p.toLocaleString("pt-BR", { maximumFractionDigits: p >= 10 || p === 0 ? 0 : 1 })}%`;
}

/** Valores curtos para eixos e frases: "R$ 500", "R$ 12 mil", "R$ 1,2 mi". */
export function dinheiroCurto(centavos: number): string {
  const reais = Math.abs(centavos) / 100;
  const sinal = centavos < 0 ? "-" : "";
  const f = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  if (reais >= 1_000_000) return `${sinal}R$ ${f(reais / 1_000_000)} mi`;
  if (reais >= 1000) return `${sinal}R$ ${f(reais / 1000)} mil`;
  return `${sinal}R$ ${reais.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

const nomeMes = (m: string) => NOMES_MESES[Number(m.slice(5)) - 1]!;

// --------------------------------------------------------------------------- indicadores (os 5 cartões)
export type Tom = "bom" | "ruim" | "neutro";

export interface Comparacao {
  /** "+12%", "−3,1 p.p."; vazio quando não há com o que comparar. */
  texto: string;
  tom: Tom;
  sobe: boolean | null;
  /** "em relação a outubro", "sem dados de outubro". */
  referencia: string;
}

export interface Indicador {
  id: "faturamento" | "recebido" | "resultado" | "ticket" | "pacientes";
  rotulo: string;
  valor: string;
  negativo?: boolean;
  detalhe: string;
  comparacoes: Comparacao[];
  /** Barra fina de proporção (recebido / faturado). */
  medidor?: { fracao: number; rotulo: string };
}

interface Alvo {
  com: string;
  sem: string;
}

/** Variação de `agora` em relação a `antes` (null = sem dados para comparar). */
function comparar(agora: number | null, antes: number | null, alvo: Alvo, opcoes: { pontos?: boolean } = {})
  : Comparacao | null {
  if (agora === null) return null;
  if (antes === null) return { texto: "", tom: "neutro", sobe: null, referencia: alvo.sem };
  if (opcoes.pontos) { // margem: diferença em pontos percentuais
    const pp = (agora - antes) * 100;
    const t = Math.abs(pp).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    return { texto: `${pp >= 0 ? "+" : "−"}${t} p.p.`, tom: Math.abs(pp) < 0.05 ? "neutro" : pp > 0 ? "bom" : "ruim",
      sobe: pp >= 0, referencia: alvo.com };
  }
  if (!antes) return null;
  const pct = (agora - antes) / Math.abs(antes);
  return { texto: `${pct >= 0 ? "+" : "−"}${porcento(pct)}`, tom: Math.abs(pct) < 0.0005 ? "neutro" : pct > 0 ? "bom" : "ruim",
    sobe: pct >= 0, referencia: alvo.com };
}

/** Média por mês, contando só os meses que têm o dado. */
function media(valores: (number | null)[]): number | null {
  const v = valores.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function indicadores(dados: DadosPainel, fim: string, periodo: Periodo): Indicador[] {
  const meses = mesesDoPeriodo(fim, periodo);
  const agora = numerosDoPeriodo(dados, meses);
  const antes = numerosDoPeriodo(dados, mesesDoPeriodo(somarMeses(fim, -periodo), periodo));
  // 1 mês: compara com o mês anterior e com a média dos 3 anteriores; período maior: com o período anterior, desde que
  // ele tenha dados em tantos meses quanto o atual (senão a comparação engana: "+600%" só porque faltam meses antes)
  const nome1 = nomeMes(somarMeses(fim, -1));
  const alvo = (mesesAntes: number): Alvo => (periodo === 1
    ? { com: `vs. ${nome1}`, sem: `sem dados de ${nome1}` }
    : { com: `vs. ${periodo} meses anteriores`, sem: mesesAntes ? `dados incompletos nos ${periodo} meses anteriores`
      : `sem dados dos ${periodo} meses anteriores` });
  const alvoMedia: Alvo = { com: "vs. média de 3 meses", sem: "" };
  const tres = periodo === 1 ? ultimosMeses(somarMeses(fim, -1), 3).map((m) => numerosDoPeriodo(dados, [m])) : [];

  const temNotas = (n: Numeros) => n.notas > 0;
  const temExtrato = (n: Numeros) => n.mesesComExtrato.length > 0;
  const notasOk = antes.mesesComNotas.length >= Math.max(1, agora.mesesComNotas.length);
  const extratoOk = antes.mesesComExtrato.length >= Math.max(1, agora.mesesComExtrato.length);
  const lista = (atual: number | null, anterior: number | null, mesesAntes: number,
    daMedia: (n: Numeros) => number | null, opcoes: { pontos?: boolean } = {}) => {
    const c: Comparacao[] = [];
    const a = comparar(atual, anterior, alvo(mesesAntes), opcoes);
    if (a) c.push(a);
    if (periodo === 1 && a?.texto) {
      const m = comparar(atual, media(tres.map(daMedia)), alvoMedia, opcoes);
      if (m?.texto) c.push(m);
    }
    return c;
  };
  const porMes = (centavos: number, n: number) => (n > 1 ? ` · ${formatarDinheiro(Math.round(centavos / n))} por mês` : "");

  const faturamento: Indicador = {
    id: "faturamento", rotulo: "Faturamento (notas)", valor: formatarDinheiro(agora.faturamento),
    detalhe: `${agora.notas} ${agora.notas === 1 ? "nota" : "notas"}${porMes(agora.faturamento, agora.mesesComNotas.length)}`,
    comparacoes: temNotas(agora) ? lista(agora.faturamento, notasOk ? antes.faturamento : null,
      antes.mesesComNotas.length, (n) => (temNotas(n) ? n.faturamento : null)) : [],
  };

  const total = agora.recebido + agora.aReceber + agora.semInformacao;
  const recebido: Indicador = {
    id: "recebido", rotulo: "Recebido", valor: formatarDinheiro(agora.recebido),
    detalhe: !total ? "Sem notas no período"
      : [agora.aReceber ? `${formatarDinheiro(agora.aReceber)} a receber` : "Nada a receber",
        agora.semInformacao ? `${formatarDinheiro(agora.semInformacao)} sem informação` : ""].filter(Boolean).join(" · "),
    comparacoes: [],
    medidor: total ? { fracao: agora.recebido / total, rotulo: `${porcento(agora.recebido / total)} do faturado já entrou` }
      : undefined,
  };

  const resultado: Indicador = {
    id: "resultado", rotulo: "Resultado do extrato", valor: temExtrato(agora) ? formatarDinheiro(agora.resultado) : "—",
    negativo: agora.resultado < 0,
    detalhe: !temExtrato(agora) ? "Sem extrato no período"
      : agora.margem !== null ? `Margem de ${agora.margem < 0 ? "-" : ""}${porcento(agora.margem)} sobre as entradas`
        : "Sem entradas no período",
    comparacoes: temExtrato(agora) ? lista(agora.resultado, extratoOk ? antes.resultado : null,
      antes.mesesComExtrato.length, (n) => (temExtrato(n) ? n.resultado : null)) : [],
  };

  const ticket: Indicador = {
    id: "ticket", rotulo: "Ticket médio", valor: agora.ticket !== null ? formatarDinheiro(agora.ticket) : "—",
    detalhe: "Faturamento por nota",
    comparacoes: lista(agora.ticket, notasOk ? antes.ticket : null, antes.mesesComNotas.length, (n) => n.ticket),
  };

  const pacientes: Indicador = {
    id: "pacientes", rotulo: "Pacientes", valor: String(agora.pacientes),
    detalhe: agora.pacientes === 1 ? "Paciente diferente nas notas" : "Pacientes diferentes nas notas",
    comparacoes: temNotas(agora) ? lista(agora.pacientes, notasOk ? antes.pacientes : null,
      antes.mesesComNotas.length, (n) => (temNotas(n) ? n.pacientes : null)) : [],
  };

  return [faturamento, recebido, resultado, ticket, pacientes];
}

// --------------------------------------------------------------------------- leitura rápida
export interface Frase {
  texto: string;
  tom: "bom" | "atencao" | "info";
}

export function leituraRapida(dados: DadosPainel, fim: string, periodo: Periodo): Frase[] {
  const meses = mesesDoPeriodo(fim, periodo);
  const agora = numerosDoPeriodo(dados, meses);
  const quando = periodo === 1 ? `em ${nomeDoPeriodo(meses)}` : `de ${nomeDoPeriodo(meses)}`;
  const frases: Frase[] = [];

  // faturamento e a comparação mais útil (média de 3 meses para 1 mês; o período anterior para os maiores)
  if (!agora.notas) {
    frases.push({ texto: `Nenhuma nota ${quando}.`, tom: "info" });
  } else {
    const base = periodo === 1
      ? media(ultimosMeses(somarMeses(fim, -1), 3).map((m) => numerosDoPeriodo(dados, [m]))
        .map((n) => (n.notas ? n.faturamento : null)))
      : (() => {
        const a = numerosDoPeriodo(dados, mesesDoPeriodo(somarMeses(fim, -periodo), periodo));
        return a.notas && a.mesesComNotas.length >= agora.mesesComNotas.length ? a.faturamento : null;
      })();
    const contra = periodo === 1 ? "da média dos 3 meses anteriores" : `dos ${periodo} meses anteriores`;
    let texto = `Faturamento de ${formatarDinheiro(agora.faturamento)} ${quando}`;
    let tom: Frase["tom"] = "info";
    if (base) {
      const pct = (agora.faturamento - base) / base;
      if (Math.abs(pct) < 0.02) texto += `, em linha com o valor ${contra}`;
      else { texto += `, ${porcento(pct)} ${pct > 0 ? "acima" : "abaixo"} ${contra}`; tom = pct > 0 ? "bom" : "atencao"; }
    }
    frases.push({ texto: `${texto}.`, tom });
  }

  // recebimento
  if (agora.aReceber) {
    frases.push({ texto: `${formatarDinheiro(agora.aReceber)} ainda a receber (${porcento(agora.aReceber / agora.faturamento)} do faturado).`,
      tom: agora.aReceber / agora.faturamento > 0.5 ? "atencao" : "info" });
  } else if (agora.recebido && !agora.semInformacao) {
    frases.push({ texto: "Todo o faturado do período já foi recebido.", tom: "bom" });
  }

  // resultado do extrato
  if (!agora.mesesComExtrato.length) {
    frases.push({ texto: "Sem extrato do banco no período: o resultado e o simulador dependem dele.", tom: "atencao" });
  } else {
    if (agora.resultado >= 0) {
      frases.push({ texto: `O extrato fechou com resultado de ${formatarDinheiro(agora.resultado)}`
        + (agora.margem !== null ? ` (margem de ${porcento(agora.margem)} sobre as entradas).` : "."), tom: "bom" });
    } else {
      frases.push({ texto: `As saídas do extrato superaram as entradas em ${formatarDinheiro(-agora.resultado)}.`, tom: "atencao" });
    }
    const faltam = meses.filter((m) => !agora.mesesComExtrato.includes(m));
    if (faltam.length) {
      frases.push({ texto: `Falta o extrato de ${faltam.length > 3 ? `${faltam.length} meses do período`
        : faltam.map(nomeDoMes).join(", ").replace(/, ([^,]*)$/, " e $1")}.`, tom: "atencao" });
    }
  }

  // forma de pagamento que mais pesa
  const formas = [...agora.porForma].filter(([f]) => f).sort((a, b) => b[1] - a[1]);
  if (formas.length && agora.faturamento) {
    const [forma, valor] = formas[0]!;
    const fracao = valor / agora.faturamento;
    if (fracao >= 0.3) frases.push({ texto: `${forma} respondeu por ${porcento(fracao)} do faturamento.`, tom: "info" });
  }

  // notas ainda não autorizadas e canceladas
  if (agora.processando.quantidade) {
    const q = agora.processando.quantidade;
    frases.push({ texto: `${q} ${q === 1 ? "nota ainda está processando" : "notas ainda estão processando"} `
      + `(${formatarDinheiro(agora.processando.valor)}).`, tom: "atencao" });
  }
  if (agora.canceladas.quantidade) {
    const q = agora.canceladas.quantidade;
    frases.push({ texto: `${q} ${q === 1 ? "nota cancelada ficou" : "notas canceladas ficaram"} fora das contas.`, tom: "info" });
  }
  return frases;
}

// --------------------------------------------------------------------------- séries dos gráficos
export interface MesDoGrafico {
  competencia: string;
  /** null = sem notas no mês. */
  faturamento: number | null;
  notas: number;
  /** null = sem extrato no mês. */
  resultado: number | null;
  entradas: number | null;
  /** Positivo (o tamanho das saídas). */
  saidas: number | null;
}

/**
 * Os meses do gráfico: até 12, terminando no mês atual (ou, se o fim do período for mais antigo que isso, seis meses
 * depois dele). Os primeiros meses sem dado nenhum saem, deixando pelo menos 6.
 */
export function mesesDoGrafico(dados: DadosPainel, fim: string, atual: string): MesDoGrafico[] {
  const ultimo = fim < somarMeses(atual, -11) ? (somarMeses(fim, 6) > atual ? atual : somarMeses(fim, 6)) : atual;
  const lista = ultimosMeses(ultimo, 12).map((m): MesDoGrafico => {
    const n = numerosDoPeriodo(dados, [m]);
    const tem = n.mesesComExtrato.length > 0;
    return { competencia: m, faturamento: n.notas ? n.faturamento : null, notas: n.notas,
      resultado: tem ? n.resultado : null, entradas: tem ? n.entradas : null, saidas: tem ? -n.saidas : null };
  });
  while (lista.length > 6 && lista[0]!.faturamento === null && lista[0]!.resultado === null) lista.shift();
  return lista;
}

export interface Parte {
  id: string;
  nome: string;
  valor: number;
  /** Posição fixa na paleta (a cor acompanha a categoria, não a ordem de tamanho); null = cinza. */
  cor: number | null;
}

/** Faturamento por forma de pagamento, na ordem fixa da lista (cada forma tem sempre a mesma cor). */
export function partesPorForma(n: Numeros): Parte[] {
  const partes: Parte[] = FORMAS_PAGAMENTO.map((f, i) => ({ id: f, nome: f, valor: n.porForma.get(f) ?? 0, cor: i }));
  // forma fora da lista (dado antigo) entra em "Outro"; nota sem forma fica em cinza
  for (const [f, v] of n.porForma) if (f && !(FORMAS_PAGAMENTO as readonly string[]).includes(f)) partes[partes.length - 1]!.valor += v;
  partes.push({ id: "", nome: "Sem forma informada", valor: n.porForma.get("") ?? 0, cor: null });
  return partes.filter((p) => p.valor > 0);
}

export function partesRecebimento(n: Numeros): Parte[] {
  return [
    { id: "recebido", nome: "Recebido", valor: n.recebido, cor: 0 },
    { id: "a-receber", nome: "A receber", valor: n.aReceber, cor: 1 },
    { id: "sem", nome: "Sem informação", valor: n.semInformacao, cor: null },
  ].filter((p) => p.valor > 0);
}

// --------------------------------------------------------------------------- simulador de compra
export interface BaseSimulador {
  /** Meses com extrato usados na média. */
  meses: string[];
  resultadoMedio: number;
  pior: { competencia: string; resultado: number };
}

/** Base do simulador: o resultado do extrato por mês no período (pelo menos os últimos 3 meses). */
export function baseDoSimulador(dados: DadosPainel, fim: string, periodo: Periodo): BaseSimulador | null {
  const meses = ultimosMeses(fim, Math.max(3, periodo)).filter((m) => (dados.extrato.get(m)?.lancamentos ?? 0) > 0);
  if (!meses.length) return null;
  const resultados = meses.map((m) => { const e = dados.extrato.get(m)!; return e.entradasCentavos + e.saidasCentavos; });
  let p = 0;
  resultados.forEach((r, i) => { if (r < resultados[p]!) p = i; });
  return { meses, resultadoMedio: Math.round(resultados.reduce((a, b) => a + b, 0) / meses.length),
    pior: { competencia: meses[p]!, resultado: resultados[p]! } };
}

export interface Compra {
  valorCentavos: number;
  /** 1 = à vista. */
  parcelas: number;
  /** Juros ao mês, em fração (0,015 = 1,5%). */
  jurosMes: number;
}

export type Faixa = "folga" | "atencao" | "aperta" | "nao-cabe" | "negativo";

export interface Simulacao {
  parcela: number;
  total: number;
  juros: number;
  /** Parte do resultado médio de um mês que a parcela (ou o valor à vista) consome; null se o resultado não for positivo. */
  fracao: number | null;
  /** Resultado médio que sobra por mês depois da parcela. */
  sobra: number;
  /** Como ficaria o pior mês da base, com a parcela. */
  piorDepois: number;
  faixa: Faixa;
}

/** Parcela fixa (tabela Price): valor · i / (1 − (1 + i)^−n); sem juros, valor / n. */
export function parcelaDaCompra(c: Compra): number {
  const n = Math.max(1, Math.round(c.parcelas));
  if (n === 1) return c.valorCentavos;
  const i = c.jurosMes;
  return Math.round(i > 0 ? (c.valorCentavos * i) / (1 - (1 + i) ** -n) : c.valorCentavos / n);
}

export function simular(c: Compra, base: BaseSimulador): Simulacao {
  const n = Math.max(1, Math.round(c.parcelas));
  const parcela = parcelaDaCompra(c);
  const total = n === 1 ? c.valorCentavos : parcela * n;
  const fracao = base.resultadoMedio > 0 ? parcela / base.resultadoMedio : null;
  const faixa: Faixa = fracao === null ? "negativo" : fracao <= 0.3 ? "folga" : fracao <= 0.6 ? "atencao"
    : fracao <= 1 ? "aperta" : "nao-cabe";
  return { parcela, total, juros: total - c.valorCentavos, fracao, sobra: base.resultadoMedio - parcela,
    piorDepois: base.pior.resultado - parcela, faixa };
}
