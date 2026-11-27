/**
 * Operações sobre os dados da clínica (portado de banco.py).
 *
 * Toda gravação de DADOS (empresas, extrato, notas) avisa os "ouvintes" depois de gravar;
 * a pasta de trabalho usa isso para atualizar as planilhas e o backup.
 * Trocar a empresa ativa é só uma preferência: não dispara backup.
 */

import { cnpjValido, formatarCnpj, soAlfanum } from "../regras/validacao";
import { type BancoClinica, type Empresa, type Importacao, type LancamentoExtrato, type Nota, type OrigemNota,
  type Posicao, TIPOS_EXTRATO } from "./db";
import { calcularChavesDedup } from "./dedup";

export const QUANTIDADE_EMPRESAS = 2;

// Cor da faixa do topo de cada empresa (texto branco, contraste >= 7:1; azul x laranja-escuro
// se distingue mesmo com daltonismo). Nome e CNPJ sempre aparecem escritos.
export const CORES_EMPRESA: Record<Posicao, string> = { 1: "#0B4A85", 2: "#8A3B00" };

export class DadosInvalidos extends Error {}

export interface ResumoImportacao {
  novos: number;
  jaExistiam: number;
  mensagem: string;
  /** Id da importação registrada (para poder desfazer). */
  importacaoId: number;
}

export interface OrigemExtrato {
  /** Formato do arquivo (muda a chave que evita repetidos: a planilha não tem FITID). */
  tipo?: "ofx" | "xlsx";
  banco?: string | null;
  conta?: string | null;
  arquivo?: string | null;
  hash?: string | null;
  inicio?: string | null;
  fim?: string | null;
}

export interface ResumoMes {
  competencia: string;
  entradasCentavos: number;
  saidasCentavos: number;
  saldoCentavos: number;
  lancamentos: number;
  notas: number;
  totalNotasCentavos: number;
}

export interface NovoLancamento {
  data: string; // AAAA-MM-DD
  valorCentavos: number;
  descricao?: string | null;
  fitid?: string | null;
  tipo?: string | null;
}

export type OuvinteGravacao = (empresasAfetadas: Set<number>) => void;

const agora = () => new Date().toISOString();

function plural(q: number, um: string, varios: string): string {
  return `${q} ${q === 1 ? um : varios}`;
}

export function mensagemImportacao(novos: number, jaExistiam: number): string {
  return `${plural(novos, "lançamento novo", "lançamentos novos")}, ${plural(jaExistiam, "já existia", "já existiam")}`;
}

export function cnpjFormatado(e: Empresa): string {
  return formatarCnpj(e.cnpj);
}

/** Compara código de banco ou número de conta sem pontuação nem zeros à esquerda ("0341" = "341",
 *  "12345-6" = "123456"): o .ofx e a planilha do mesmo banco escrevem de jeitos diferentes. */
export function mesmoNumero(a: string | null | undefined, b: string | null | undefined): boolean {
  const n = (s: string | null | undefined) => (s ?? "").replace(/[^0-9a-z]/gi, "").replace(/^0+/, "").toUpperCase();
  return n(a) === n(b);
}

const ehExtrato = (i: Importacao) => TIPOS_EXTRATO.includes(i.tipo);

export class Clinica {
  private ouvintes: OuvinteGravacao[] = [];

  constructor(readonly db: BancoClinica) {}

  aoGravar(fn: OuvinteGravacao): () => void {
    this.ouvintes.push(fn);
    return () => { this.ouvintes = this.ouvintes.filter((o) => o !== fn); };
  }

  /** Chamado depois de cada gravação de dados (e depois de restaurar um backup). */
  avisarGravacao(empresas?: Iterable<number>): void {
    const afetadas = new Set(empresas ?? []);
    for (const o of this.ouvintes) {
      try { o(afetadas); } catch (e) { console.error("Erro ao avisar gravação", e); }
    }
  }

  // ------------------------------------------------------------------ empresas
  async empresas(): Promise<Empresa[]> {
    return this.db.empresas.orderBy("posicao").toArray();
  }

  async configurado(): Promise<boolean> {
    return (await this.db.empresas.count()) === QUANTIDADE_EMPRESAS;
  }

  /** Grava as 2 empresas: [empresa da posição 1, empresa da posição 2]. */
  async salvarEmpresas(dados: { nome: string; cnpj: string }[]): Promise<Empresa[]> {
    if (dados.length !== QUANTIDADE_EMPRESAS) throw new DadosInvalidos("O programa trabalha com exatamente 2 empresas.");
    const limpos = dados.map((d, i) => {
      const nome = (d.nome ?? "").split(/\s+/).filter(Boolean).join(" ");
      if (!nome) throw new DadosInvalidos(`Escreva o nome da empresa ${i + 1}.`);
      if (!cnpjValido(d.cnpj)) throw new DadosInvalidos(`O CNPJ da empresa ${i + 1} não é válido. Confira os números.`);
      return { posicao: (i + 1) as Posicao, nome, cnpj: soAlfanum(d.cnpj) };
    });
    if (limpos[0]!.cnpj === limpos[1]!.cnpj) throw new DadosInvalidos("As duas empresas estão com o mesmo CNPJ.");

    await this.db.transaction("rw", this.db.empresas, async () => {
      const atuais = await this.db.empresas.toArray();
      // troca em 2 passos para não esbarrar no CNPJ único se as posições forem invertidas
      for (const e of atuais) await this.db.empresas.update(e.id!, { cnpj: `TMP${e.id}` });
      const t = agora();
      for (const l of limpos) {
        const atual = atuais.find((e) => e.posicao === l.posicao);
        if (atual) await this.db.empresas.update(atual.id!, { nome: l.nome, cnpj: l.cnpj, atualizadoEm: t });
        else await this.db.empresas.add({ ...l, criadoEm: t, atualizadoEm: t });
      }
    });
    const empresas = await this.empresas();
    if (!(await this.preferencia("empresaAtiva"))) await this.definirPreferencia("empresaAtiva", empresas[0]!.id);
    this.avisarGravacao(empresas.map((e) => e.id!));
    return empresas;
  }

  async empresaAtiva(): Promise<Empresa | null> {
    const empresas = await this.empresas();
    if (!empresas.length) return null;
    const id = await this.preferencia("empresaAtiva");
    return empresas.find((e) => e.id === id) ?? empresas[0]!;
  }

  async definirEmpresaAtiva(id: number): Promise<void> {
    if (!(await this.db.empresas.get(id))) throw new DadosInvalidos("Empresa não encontrada.");
    await this.definirPreferencia("empresaAtiva", id);
  }

  // ------------------------------------------------------------------ preferências (sem backup)
  async preferencia<T = unknown>(chave: string): Promise<T | undefined> {
    return (await this.db.preferencias.get(chave))?.valor as T | undefined;
  }

  async definirPreferencia(chave: string, valor: unknown): Promise<void> {
    await this.db.preferencias.put({ chave, valor });
  }

  // ------------------------------------------------------------------ extrato
  /** Grava lançamentos do extrato. Os que já existiam são contados, nunca descartados em silêncio. */
  async inserirExtrato(empresaId: number, lancamentos: NovoLancamento[], origem: OrigemExtrato = {})
    : Promise<ResumoImportacao> {
    for (const l of lancamentos) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.data ?? "")) throw new DadosInvalidos(`Data inválida no extrato: ${l.data}`);
      if (!Number.isInteger(l.valorCentavos)) throw new DadosInvalidos("Valor inválido no extrato.");
    }
    const tipo = origem.tipo ?? "ofx";
    const chaves = await calcularChavesDedup(lancamentos, origem.banco, origem.conta, tipo === "xlsx" ? "planilha" : "ofx");
    let novos = 0;
    let importacaoId = 0;
    const repetidas: string[] = [];
    await this.db.transaction("rw", this.db.extrato, this.db.importacoes, async () => {
      const t = agora();
      importacaoId = await this.db.importacoes.add({
        empresaId, tipo, arquivo: origem.arquivo ?? null, hashArquivo: origem.hash ?? null,
        banco: origem.banco ?? null, conta: origem.conta ?? null, inicio: origem.inicio ?? null, fim: origem.fim ?? null,
        novos: 0, jaExistiam: 0, criadoEm: t, desfeitaEm: null,
      });
      for (const [posicao, l] of lancamentos.entries()) {
        const chaveDedup = chaves[posicao]!;
        const existe = await this.db.extrato.where("[empresaId+chaveDedup]").equals([empresaId, chaveDedup]).count();
        if (existe) { repetidas.push(chaveDedup); continue; }
        const registro: LancamentoExtrato = {
          empresaId, competencia: l.data.slice(0, 7), data: l.data, descricao: l.descricao ?? null,
          valorCentavos: l.valorCentavos, tipo: l.tipo ?? null, fitid: l.fitid ?? null,
          banco: origem.banco ?? null, conta: origem.conta ?? null, chaveDedup, posicaoNoArquivo: posicao,
          arquivoOrigem: origem.arquivo ?? null, hashArquivo: origem.hash ?? null, importadoEm: t, importacaoId,
        };
        await this.db.extrato.add(registro);
        novos++;
      }
      await this.db.importacoes.update(importacaoId, { novos, jaExistiam: lancamentos.length - novos, repetidas });
    });
    const jaExistiam = lancamentos.length - novos;
    if (novos) this.avisarGravacao([empresaId]);
    return { novos, jaExistiam, mensagem: mensagemImportacao(novos, jaExistiam), importacaoId };
  }

  // ------------------------------------------------------------------ importações
  /** Outra empresa que já recebeu lançamentos desta conta bancária (proteção contra importar na empresa errada).
   *  Se um dos lados não informa o banco, compara só a conta. */
  async empresaQueUsaConta(empresaId: number, banco: string | null, conta: string | null): Promise<Empresa | null> {
    if (!conta) return null;
    const outra = await this.db.importacoes
      .filter((i) => ehExtrato(i) && !i.desfeitaEm && i.novos > 0 && i.empresaId !== empresaId
        && !!i.conta && mesmoNumero(i.conta, conta) && (!banco || !i.banco || mesmoNumero(i.banco, banco)))
      .first();
    return outra ? ((await this.db.empresas.get(outra.empresaId)) ?? null) : null;
  }

  /**
   * Quantos lançamentos do arquivo têm a mesma data e o mesmo valor de lançamentos que JÁ ESTÃO na empresa, mas com
   * outra chave (vieram de outro arquivo: o mesmo extrato em outro formato, .ofx e .xlsx, não é reconhecido como
   * repetido). Serve só para avisar antes de importar. Contas diferentes conhecidas não contam.
   */
  async lancamentosParecidos(empresaId: number, itens: { data: string; valorCentavos: number; chaveDedup: string }[],
    banco: string | null, conta: string | null): Promise<number> {
    if (!itens.length) return 0;
    const doArquivo = new Set(itens.map((i) => i.chaveDedup));
    const jaEstao = new Set<string>();
    const disponiveis = new Map<string, number>();
    for (const mes of new Set(itens.map((i) => i.data.slice(0, 7)))) {
      await this.db.extrato.where("[empresaId+competencia]").equals([empresaId, mes]).each((l) => {
        if (doArquivo.has(l.chaveDedup)) { jaEstao.add(l.chaveDedup); return; }
        if (conta && l.conta && !mesmoNumero(conta, l.conta)) return;
        if (banco && l.banco && !mesmoNumero(banco, l.banco)) return;
        const k = `${l.data}|${l.valorCentavos}`;
        disponiveis.set(k, (disponiveis.get(k) ?? 0) + 1);
      });
    }
    let parecidos = 0;
    for (const i of itens) {
      if (jaEstao.has(i.chaveDedup)) continue;
      const k = `${i.data}|${i.valorCentavos}`;
      const q = disponiveis.get(k) ?? 0;
      if (q > 0) { parecidos++; disponiveis.set(k, q - 1); }
    }
    return parecidos;
  }

  /** Importações anteriores deste mesmo arquivo (mesma impressão digital). */
  async importacoesDoArquivo(hash: string): Promise<Importacao[]> {
    return (await this.db.importacoes.where("hashArquivo").equals(hash).toArray()).filter((i) => !i.desfeitaEm);
  }

  async importacoes(empresaId: number): Promise<Importacao[]> {
    return (await this.db.importacoes.where("empresaId").equals(empresaId).toArray())
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || (b.id ?? 0) - (a.id ?? 0));
  }

  /**
   * Desfaz uma importação: apaga os lançamentos e notas que vieram dela e marca a importação como desfeita.
   *
   * Cuidado com extratos que se sobrepõem: se um lançamento também veio num extrato importado DEPOIS (lá ele foi
   * contado como "já existia"), ele não é apagado: passa a pertencer à importação posterior. Cada importação guarda
   * as chaves que já existiam; nas antigas, sem essa lista, vale o período coberto pelo extrato da mesma conta.
   */
  async desfazerImportacao(importacaoId: number): Promise<{ lancamentos: number; mantidos: number; notas: number }> {
    const imp = await this.db.importacoes.get(importacaoId);
    if (!imp) throw new DadosInvalidos("Importação não encontrada.");
    if (imp.desfeitaEm) return { lancamentos: 0, mantidos: 0, notas: 0 };
    let lancamentos = 0, mantidos = 0, notas = 0;
    await this.db.transaction("rw", this.db.extrato, this.db.notas, this.db.importacoes, async () => {
      const posteriores = (await this.db.importacoes.where("empresaId").equals(imp.empresaId).toArray())
        .filter((i) => i.id! > importacaoId && !i.desfeitaEm && ehExtrato(i))
        .map((i) => ({ i, repetidas: i.repetidas ? new Set(i.repetidas) : null }));
      const tambemVeioEm = (l: LancamentoExtrato) => posteriores.find(({ i, repetidas }) => repetidas
        ? repetidas.has(l.chaveDedup)
        : i.tipo === "ofx" && i.conta === imp.conta && (i.banco ?? null) === (imp.banco ?? null)
          && !!i.inicio && !!i.fim && i.inicio <= l.data && l.data <= i.fim)?.i;
      for (const l of await this.db.extrato.where("importacaoId").equals(importacaoId).toArray()) {
        const cobre = tambemVeioEm(l);
        if (cobre) {
          await this.db.extrato.update(l.id!, { importacaoId: cobre.id! });
          mantidos++;
        } else {
          await this.db.extrato.delete(l.id!);
          lancamentos++;
        }
      }
      notas = await this.db.notas.where("importacaoId").equals(importacaoId).delete();
      await this.db.importacoes.update(importacaoId, { desfeitaEm: agora() });
    });
    this.avisarGravacao([imp.empresaId]);
    return { lancamentos, mantidos, notas };
  }

  // ------------------------------------------------------------------ notas
  async inserirNota(empresaId: number, nota: {
    nome?: string | null; cpf?: string | null; data: string; formaPagamento?: string | null; valorCentavos: number;
  }, origem: OrigemNota, extras: Partial<Pick<Nota, "numeroNota" | "arquivoOrigem" | "hashArquivo" | "confiancaOcr"
    | "conferido" | "importacaoId">> = {}): Promise<number> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nota.data ?? "") || !Number.isInteger(nota.valorCentavos)) {
      throw new DadosInvalidos("A nota precisa ter data e valor total.");
    }
    const t = agora();
    const id = await this.db.notas.add({
      empresaId, competencia: nota.data.slice(0, 7), nome: nota.nome ?? null, cpf: nota.cpf ?? null, data: nota.data,
      formaPagamento: nota.formaPagamento ?? null, valorCentavos: nota.valorCentavos, origem,
      numeroNota: extras.numeroNota ?? null, arquivoOrigem: extras.arquivoOrigem ?? null,
      hashArquivo: extras.hashArquivo ?? null, confiancaOcr: extras.confiancaOcr ?? null,
      conferido: extras.conferido ?? false, criadoEm: t, atualizadoEm: t, importacaoId: extras.importacaoId ?? null,
    });
    this.avisarGravacao([empresaId]);
    return id;
  }

  // ------------------------------------------------------------------ consultas (dashboard / histórico)
  /** Meses com algum dado, do mais recente para o mais antigo. */
  async competencias(empresaId: number): Promise<string[]> {
    const meses = new Set<string>();
    await this.db.extrato.where("empresaId").equals(empresaId).each((l) => meses.add(l.competencia));
    await this.db.notas.where("empresaId").equals(empresaId).each((n) => meses.add(n.competencia));
    return [...meses].sort().reverse();
  }

  async resumoMes(empresaId: number, competencia: string): Promise<ResumoMes> {
    let entradas = 0, saidas = 0, lancamentos = 0, notas = 0, totalNotas = 0;
    await this.db.extrato.where("[empresaId+competencia]").equals([empresaId, competencia]).each((l) => {
      lancamentos++;
      if (l.valorCentavos > 0) entradas += l.valorCentavos; else saidas += l.valorCentavos;
    });
    await this.db.notas.where("[empresaId+competencia]").equals([empresaId, competencia]).each((n) => {
      notas++;
      totalNotas += n.valorCentavos;
    });
    return { competencia, entradasCentavos: entradas, saidasCentavos: saidas, saldoCentavos: entradas + saidas,
      lancamentos, notas, totalNotasCentavos: totalNotas };
  }
}
