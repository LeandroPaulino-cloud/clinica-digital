/**
 * Operações sobre os dados da clínica (portado de banco.py).
 *
 * Toda gravação de DADOS (empresas, extrato, notas) avisa os "ouvintes" depois de gravar;
 * a pasta de trabalho usa isso para atualizar as planilhas e o backup.
 * Trocar a empresa ativa é só uma preferência: não dispara backup.
 */

import { cnpjValido, formatarCnpj, soAlfanum } from "../regras/validacao";
import { type BancoClinica, type Empresa, type LancamentoExtrato, type Nota, type OrigemNota, type Posicao } from "./db";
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
  async inserirExtrato(empresaId: number, lancamentos: NovoLancamento[],
    origem: { banco?: string | null; conta?: string | null; arquivo?: string | null; hash?: string | null } = {})
    : Promise<ResumoImportacao> {
    for (const l of lancamentos) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.data ?? "")) throw new DadosInvalidos(`Data inválida no extrato: ${l.data}`);
      if (!Number.isInteger(l.valorCentavos)) throw new DadosInvalidos("Valor inválido no extrato.");
    }
    const chaves = await calcularChavesDedup(lancamentos, origem.banco, origem.conta);
    let novos = 0;
    await this.db.transaction("rw", this.db.extrato, async () => {
      const t = agora();
      for (const [posicao, l] of lancamentos.entries()) {
        const chaveDedup = chaves[posicao]!;
        const existe = await this.db.extrato.where("[empresaId+chaveDedup]").equals([empresaId, chaveDedup]).count();
        if (existe) continue;
        const registro: LancamentoExtrato = {
          empresaId, competencia: l.data.slice(0, 7), data: l.data, descricao: l.descricao ?? null,
          valorCentavos: l.valorCentavos, tipo: l.tipo ?? null, fitid: l.fitid ?? null,
          banco: origem.banco ?? null, conta: origem.conta ?? null, chaveDedup, posicaoNoArquivo: posicao,
          arquivoOrigem: origem.arquivo ?? null, hashArquivo: origem.hash ?? null, importadoEm: t,
        };
        await this.db.extrato.add(registro);
        novos++;
      }
    });
    const jaExistiam = lancamentos.length - novos;
    if (novos) this.avisarGravacao([empresaId]);
    return { novos, jaExistiam, mensagem: mensagemImportacao(novos, jaExistiam) };
  }

  // ------------------------------------------------------------------ notas
  async inserirNota(empresaId: number, nota: {
    nome?: string | null; cpf?: string | null; data: string; formaPagamento?: string | null; valorCentavos: number;
  }, origem: OrigemNota, extras: Partial<Pick<Nota, "numeroNota" | "arquivoOrigem" | "hashArquivo" | "confiancaOcr"
    | "conferido">> = {}): Promise<number> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nota.data ?? "") || !Number.isInteger(nota.valorCentavos)) {
      throw new DadosInvalidos("A nota precisa ter data e valor total.");
    }
    const t = agora();
    const id = await this.db.notas.add({
      empresaId, competencia: nota.data.slice(0, 7), nome: nota.nome ?? null, cpf: nota.cpf ?? null, data: nota.data,
      formaPagamento: nota.formaPagamento ?? null, valorCentavos: nota.valorCentavos, origem,
      numeroNota: extras.numeroNota ?? null, arquivoOrigem: extras.arquivoOrigem ?? null,
      hashArquivo: extras.hashArquivo ?? null, confiancaOcr: extras.confiancaOcr ?? null,
      conferido: extras.conferido ?? false, criadoEm: t, atualizadoEm: t,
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
