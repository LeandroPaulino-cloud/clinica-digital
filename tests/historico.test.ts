// Meses, resumo por mês, histórico, corrigir e excluir nota. Dados fictícios.
import { describe, expect, it } from "vitest";

import { mesAtual, mesCurto, nomeDoMes, nomeDoMesTitulo, somarMeses, ultimosMeses } from "../src/regras/meses";
import { clinicaConfigurada, lanc } from "./ajuda";

describe("meses", () => {
  it("nomes, soma e sequência", () => {
    expect(nomeDoMes("2026-03")).toBe("março de 2026");
    expect(nomeDoMesTitulo("2026-11")).toBe("Novembro de 2026");
    expect(mesCurto("2026-02")).toBe("fev/26");
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(somarMeses("2025-12", 1)).toBe("2026-01");
    expect(somarMeses("2026-11", -23)).toBe("2024-12");
    expect(ultimosMeses("2026-02", 4)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(ultimosMeses("2026-11")).toHaveLength(12);
    expect(mesAtual(new Date(2026, 0, 31, 23, 59))).toBe("2026-01");
  });
});

describe("histórico por mês", () => {
  async function comDados() {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    const ext = await c.inserirExtrato(e1!.id!, [lanc(5, 35000, "PIX ANA", "A"), lanc(3, -18990, "BOLETO", "B"),
      { data: "2026-10-30", valorCentavos: 10000, descricao: "TED", fitid: "C" }], { banco: "341", conta: "1-1",
      arquivo: "extrato.ofx", inicio: "2026-10-01", fim: "2026-11-30" });
    const n1 = await c.gravarNotaImportada(e1!.id!, { nome: "Ana Teste", data: "2026-11-12", valorCentavos: 35000,
      formaPagamento: "Pix" }, { tipo: "print", arquivo: "print.png", numeroNota: "10" });
    const n2 = await c.gravarNotaImportada(e1!.id!, { nome: "Bruno Teste", data: "2026-11-02", valorCentavos: 8000,
      formaPagamento: "Dinheiro" }, { tipo: "xml", arquivo: "lote.xml" });
    await c.gravarNotaImportada(e2!.id!, { nome: "Outra Empresa", data: "2026-11-02", valorCentavos: 1 }, { tipo: "pdf" });
    return { c, e1: e1!, e2: e2!, ext, n1, n2 };
  }

  it("resumo de todos os meses numa passada", async () => {
    const { c, e1, e2 } = await comDados();
    const meses = await c.resumosPorMes(e1.id!);
    expect([...meses.keys()].sort()).toEqual(["2026-10", "2026-11"]);
    expect(meses.get("2026-11")).toEqual(await c.resumoMes(e1.id!, "2026-11"));
    expect(meses.get("2026-11")).toMatchObject({ entradasCentavos: 35000, saidasCentavos: -18990, saldoCentavos: 16010,
      lancamentos: 2, notas: 2, totalNotasCentavos: 43000 });
    expect(meses.get("2026-10")).toMatchObject({ entradasCentavos: 10000, lancamentos: 1, notas: 0 });
    expect((await c.resumosPorMes(e2.id!)).get("2026-11")?.notas).toBe(1);
  });

  it("lançamentos e notas do mês em ordem de data; importações do mês", async () => {
    const { c, e1, ext, n1, n2 } = await comDados();
    expect((await c.lancamentosDoMes(e1.id!, "2026-11")).map((l) => l.descricao)).toEqual(["BOLETO", "PIX ANA"]);
    expect((await c.notasDoMes(e1.id!, "2026-11")).map((n) => n.nome)).toEqual(["Bruno Teste", "Ana Teste"]);
    expect((await c.importacoesDoMes(e1.id!, "2026-11")).map((i) => i.id).sort())
      .toEqual([ext.importacaoId, n1.importacaoId, n2.importacaoId].sort());
    expect((await c.importacoesDoMes(e1.id!, "2026-10")).map((i) => i.id)).toEqual([ext.importacaoId]);
    expect(await c.tamanhoDaImportacao(ext.importacaoId)).toEqual({ lancamentos: 3, notas: 0 });
    await c.desfazerImportacao(n2.importacaoId);
    expect((await c.importacoesDoMes(e1.id!, "2026-11")).map((i) => i.id)).not.toContain(n2.importacaoId);
  });

  it("corrigir nota: a data nova leva a nota para outro mês", async () => {
    const { c, e1, n1 } = await comDados();
    let avisos = 0;
    c.aoGravar(() => { avisos++; });
    await c.atualizarNota(n1.notaId, { nome: "Ana Teste Corrigida", cpf: "529.982.247-25", data: "2026-10-28",
      valorCentavos: 36000, formaPagamento: "Cartão de crédito", numeroNota: "11" });
    expect(await c.db.notas.get(n1.notaId)).toMatchObject({ nome: "Ana Teste Corrigida", competencia: "2026-10",
      data: "2026-10-28", valorCentavos: 36000, formaPagamento: "Cartão de crédito", numeroNota: "11", origem: "print" });
    expect(avisos).toBe(1);
    expect((await c.notasDoMes(e1.id!, "2026-10")).map((n) => n.id)).toEqual([n1.notaId]);
    await expect(c.atualizarNota(n1.notaId, { data: "31/10/2026", valorCentavos: 1 })).rejects.toThrow();
  });

  it("recebimento, situação e descrição: gravados, mantidos ao corrigir sem eles e trocados quando informados", async () => {
    const { c, e1 } = await comDados();
    const { notaId } = await c.gravarNotaImportada(e1.id!, { nome: "Carla Teste", data: "2026-11-20", valorCentavos: 623000,
      formaPagamento: "Cartão de crédito", recebimento: "a-receber", situacao: "processando",
      descricao: "  Tratamento   odontológico " }, { tipo: "print" });
    expect(await c.db.notas.get(notaId)).toMatchObject({ recebimento: "a-receber", situacao: "processando",
      descricao: "Tratamento odontológico" });
    await c.atualizarNota(notaId, { nome: "Carla Teste", data: "2026-11-20", valorCentavos: 623000 });
    expect(await c.db.notas.get(notaId)).toMatchObject({ recebimento: "a-receber", situacao: "processando" });
    await c.atualizarNota(notaId, { data: "2026-11-20", valorCentavos: 623000, recebimento: "recebido",
      situacao: "autorizada" });
    expect(await c.db.notas.get(notaId)).toMatchObject({ recebimento: "recebido", situacao: "autorizada" });
  });

  it("excluir nota: a importação dela fica desfeita", async () => {
    const { c, e1, n1 } = await comDados();
    await c.excluirNota(n1.notaId);
    expect(await c.db.notas.get(n1.notaId)).toBeUndefined();
    expect((await c.db.importacoes.get(n1.importacaoId))?.desfeitaEm).toBeTruthy();
    expect((await c.resumoMes(e1.id!, "2026-11")).notas).toBe(1);
  });

  it("dados para exportar: todos ou um mês", async () => {
    const { c, e1 } = await comDados();
    const todos = await c.dadosParaExportar(e1.id!, null);
    expect([todos.extrato.length, todos.notas.length]).toEqual([3, 2]);
    const out = await c.dadosParaExportar(e1.id!, "2026-10");
    expect([out.extrato.length, out.notas.length]).toEqual([1, 0]);
  });
});
