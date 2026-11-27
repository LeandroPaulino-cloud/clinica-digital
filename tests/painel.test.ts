// Painel: números do período, comparações, leitura rápida, gráficos e simulador de compra. Dados fictícios.
import { describe, expect, it } from "vitest";

import {
  baseDoSimulador, type DadosPainel, dinheiroCurto, type ExtratoDoMes, indicadores, leituraRapida, mesesDoGrafico,
  nomeDoPeriodo, type NotaDoPainel, notaDoPainel, numerosDoPeriodo, parcelaDaCompra, partesPorForma, partesRecebimento,
  porcento, simular,
} from "../src/regras/painel";
import { clinicaConfigurada, lanc } from "./ajuda";

const nota = (competencia: string, valor: number, extra: Partial<NotaDoPainel> = {}): NotaDoPainel => ({
  empresaId: 1, competencia, data: `${competencia}-10`, nome: null, valorCentavos: valor, forma: "Pix",
  recebimento: null, situacao: "autorizada", paciente: null, ...extra,
});
const ext = (entradas: number, saidas: number): ExtratoDoMes => ({ entradasCentavos: entradas, saidasCentavos: saidas,
  lancamentos: 2 });

/** Novembro: 3 notas válidas (uma processando) e 1 cancelada; agosto a outubro: uma nota por mês. */
function dados(): DadosPainel {
  return {
    notas: [
      nota("2026-11", 100000, { recebimento: "recebido", paciente: "cpf:52998224725" }),
      nota("2026-11", 50000, { forma: "Cartão de crédito", recebimento: "a-receber", paciente: "nome:bruno teste" }),
      nota("2026-11", 30000, { recebimento: "a-receber", situacao: "processando", paciente: "cpf:52998224725" }),
      nota("2026-11", 20000, { forma: "Dinheiro", situacao: "cancelada", paciente: "cpf:41832976050" }),
      nota("2026-10", 150000, { recebimento: "recebido", paciente: "cpf:41832976050" }),
      nota("2026-09", 150000, { situacao: null }),
      nota("2026-08", 90000),
    ],
    extrato: new Map([["2026-11", ext(200000, -150000)], ["2026-10", ext(180000, -100000)],
      ["2026-09", ext(100000, -120000)]]),
  };
}

describe("números do período", () => {
  it("um mês: faturamento sem as canceladas, recebimento, pacientes e resultado do extrato", () => {
    const n = numerosDoPeriodo(dados(), ["2026-11"]);
    expect(n).toMatchObject({ faturamento: 180000, notas: 3, recebido: 100000, aReceber: 80000, semInformacao: 0,
      processando: { quantidade: 1, valor: 30000 }, canceladas: { quantidade: 1, valor: 20000 }, pacientes: 2,
      entradas: 200000, saidas: -150000, resultado: 50000, margem: 0.25, ticket: 60000, mesesComExtrato: ["2026-11"] });
    expect([...n.porForma]).toEqual([["Pix", 130000], ["Cartão de crédito", 50000]]);
  });

  it("vários meses somam; nota sem CPF nem nome conta como um paciente", () => {
    const d = dados();
    d.notas.push(nota("2026-10", 1000), nota("2026-10", 1000));
    const n = numerosDoPeriodo(d, ["2026-09", "2026-10", "2026-11"]);
    expect(n).toMatchObject({ faturamento: 482000, notas: 7, resultado: 110000, semInformacao: 152000 });
    expect(n.pacientes).toBe(2 + 1 + 1 + 2); // novembro (2), outubro (1 com CPF + 2 sem nada), setembro (1 sem nada)
  });

  it("nome do período", () => {
    expect(nomeDoPeriodo(["2026-11"])).toBe("novembro de 2026");
    expect(nomeDoPeriodo(["2026-09", "2026-10", "2026-11"])).toBe("setembro a novembro de 2026");
    expect(nomeDoPeriodo(["2025-12", "2026-01", "2026-02"])).toBe("dezembro de 2025 a fevereiro de 2026");
  });

  it("formatação curta", () => {
    expect(porcento(0.1234)).toBe("12%");
    expect(porcento(0.0456)).toBe("4,6%");
    expect(porcento(-0.375)).toBe("38%");
    expect(dinheiroCurto(50000)).toBe("R$ 500");
    expect(dinheiroCurto(1234500)).toBe("R$ 12,3 mil");
    expect(dinheiroCurto(-120000000)).toBe("-R$ 1,2 mi");
  });

  it("paciente: o CPF, ou o nome sem acento quando falta o CPF", () => {
    const base = { empresaId: 1, competencia: "2026-11", data: "2026-11-02", valorCentavos: 1, formaPagamento: null,
      origem: "print" as const, numeroNota: null, arquivoOrigem: null, hashArquivo: null, confiancaOcr: null,
      conferido: true, criadoEm: "", atualizadoEm: "", importacaoId: null };
    expect(notaDoPainel({ ...base, nome: "Ana", cpf: "529.982.247-25" }).paciente).toBe("cpf:52998224725");
    expect(notaDoPainel({ ...base, nome: "Otávio Teste", cpf: null }).paciente).toBe("nome:otavio teste");
    expect(notaDoPainel({ ...base, nome: null, cpf: null })).toMatchObject({ paciente: null, recebimento: null, situacao: null });
  });
});

describe("indicadores", () => {
  it("um mês: compara com o mês anterior e com a média dos 3 anteriores (só meses com dados)", () => {
    const [fat, rec, res, ticket, pac] = indicadores(dados(), "2026-11", 1);
    expect(fat).toMatchObject({ valor: "R$ 1.800,00", detalhe: "3 notas", comparacoes: [
      { texto: "+20%", tom: "bom", referencia: "vs. outubro" },
      { texto: "+38%", tom: "bom", referencia: "vs. média de 3 meses" }] });
    expect(rec).toMatchObject({ valor: "R$ 1.000,00", detalhe: "R$ 800,00 a receber",
      medidor: { rotulo: "56% do faturado já entrou" } });
    // resultado: outubro 800 -> novembro 500; média de setembro (-200) e outubro (800) = 300
    expect(res).toMatchObject({ valor: "R$ 500,00", detalhe: "Margem de 25% sobre as entradas", comparacoes: [
      { texto: "−38%", tom: "ruim" }, { texto: "+67%", tom: "bom" }] });
    expect(ticket).toMatchObject({ valor: "R$ 600,00", comparacoes: [{ texto: "−60%" }, { texto: "−54%" }] });
    expect(pac).toMatchObject({ valor: "2", comparacoes: [{ texto: "+100%" }, { texto: "+100%" }] });
  });

  it("período maior: compara com o período anterior só se ele tiver dados em tantos meses quanto o atual", () => {
    const [fat, , res] = indicadores(dados(), "2026-11", 3);
    expect(fat).toMatchObject({ valor: "R$ 4.800,00", detalhe: "5 notas · R$ 1.600,00 por mês",
      comparacoes: [{ texto: "", referencia: "dados incompletos nos 3 meses anteriores" }] }); // só agosto antes
    expect(res).toMatchObject({ valor: "R$ 1.100,00", comparacoes: [{ texto: "", sobe: null,
      referencia: "sem dados dos 3 meses anteriores" }] });
    const d = dados();
    d.notas.push(nota("2026-06", 100000), nota("2026-07", 110000));
    expect(indicadores(d, "2026-11", 3)[0]!.comparacoes).toEqual([{ texto: "+60%", tom: "bom", sobe: true,
      referencia: "vs. 3 meses anteriores" }]); // 4.800 x 3.000
    expect(leituraRapida(d, "2026-11", 3)[0]!.texto).toBe(
      "Faturamento de R$ 4.800,00 de setembro a novembro de 2026, 60% acima dos 3 meses anteriores.");
    expect(leituraRapida(dados(), "2026-11", 3)[0]!.texto).toBe("Faturamento de R$ 4.800,00 de setembro a novembro de 2026.");
  });

  it("mês sem nada", () => {
    const [fat, rec, res, ticket, pac] = indicadores(dados(), "2026-07", 1);
    expect(fat).toMatchObject({ valor: "R$ 0,00", comparacoes: [] });
    expect(rec).toMatchObject({ detalhe: "Sem notas no período", medidor: undefined });
    expect(res).toMatchObject({ valor: "—", detalhe: "Sem extrato no período", comparacoes: [] });
    expect(ticket).toMatchObject({ valor: "—", comparacoes: [] });
    expect(pac).toMatchObject({ valor: "0", comparacoes: [] });
  });
});

describe("leitura rápida", () => {
  it("frases do mês", () => {
    expect(leituraRapida(dados(), "2026-11", 1)).toEqual([
      { texto: "Faturamento de R$ 1.800,00 em novembro de 2026, 38% acima da média dos 3 meses anteriores.", tom: "bom" },
      { texto: "R$ 800,00 ainda a receber (44% do faturado).", tom: "info" },
      { texto: "O extrato fechou com resultado de R$ 500,00 (margem de 25% sobre as entradas).", tom: "bom" },
      { texto: "Pix respondeu por 72% do faturamento.", tom: "info" },
      { texto: "1 nota ainda está processando (R$ 300,00).", tom: "atencao" },
      { texto: "1 nota cancelada ficou fora das contas.", tom: "info" },
    ]);
  });

  it("prejuízo, extrato faltando e período sem notas", () => {
    expect(leituraRapida(dados(), "2026-09", 1).map((f) => f.texto)).toContain(
      "As saídas do extrato superaram as entradas em R$ 200,00.");
    expect(leituraRapida(dados(), "2026-11", 6).map((f) => f.texto)).toContain(
      "Falta o extrato de junho de 2026, julho de 2026 e agosto de 2026.");
    expect(leituraRapida(dados(), "2026-07", 1).map((f) => f.texto)).toEqual(["Nenhuma nota em julho de 2026.",
      "Sem extrato do banco no período: o resultado e o simulador dependem dele."]);
  });
});

describe("gráficos", () => {
  it("meses do gráfico: até o mês atual, sem os primeiros meses vazios (mínimo de 6)", () => {
    const meses = mesesDoGrafico(dados(), "2026-11", "2026-11");
    expect(meses.map((m) => m.competencia)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(meses[2]).toEqual({ competencia: "2026-08", faturamento: 90000, notas: 1, resultado: null, entradas: null,
      saidas: null });
    expect(meses[5]).toMatchObject({ faturamento: 180000, resultado: 50000, entradas: 200000, saidas: 150000 });
    // mês escolhido muito antigo: o gráfico vai até 6 meses depois dele
    expect(mesesDoGrafico(dados(), "2025-01", "2026-11").at(-1)!.competencia).toBe("2025-07");
  });

  it("partes: cada forma com a cor fixa dela; recebimento com cinza para o que não foi informado", () => {
    const n = numerosDoPeriodo(dados(), ["2026-09", "2026-10", "2026-11"]);
    expect(partesPorForma(n)).toEqual([
      { id: "Pix", nome: "Pix", valor: 430000, cor: 0 },
      { id: "Cartão de crédito", nome: "Cartão de crédito", valor: 50000, cor: 2 },
    ]);
    expect(partesRecebimento(n)).toEqual([
      { id: "recebido", nome: "Recebido", valor: 250000, cor: 0 },
      { id: "a-receber", nome: "A receber", valor: 80000, cor: 1 },
      { id: "sem", nome: "Sem informação", valor: 150000, cor: null },
    ]);
  });
});

describe("simulador de compra", () => {
  it("base: resultado médio e o pior mês dos últimos 3 meses (só os que têm extrato)", () => {
    expect(baseDoSimulador(dados(), "2026-11", 1)).toEqual({ meses: ["2026-09", "2026-10", "2026-11"],
      resultadoMedio: 36667, pior: { competencia: "2026-09", resultado: -20000 } });
    expect(baseDoSimulador(dados(), "2026-11", 12)!.meses).toHaveLength(3);
    expect(baseDoSimulador(dados(), "2026-07", 1)).toBeNull();
  });

  it("parcelado sem juros, com juros (tabela Price) e à vista", () => {
    const base = baseDoSimulador(dados(), "2026-11", 1)!;
    expect(simular({ valorCentavos: 120000, parcelas: 12, jurosMes: 0 }, base)).toMatchObject({ parcela: 10000,
      total: 120000, juros: 0, faixa: "folga", sobra: 26667, piorDepois: -30000 });
    expect(parcelaDaCompra({ valorCentavos: 1000000, parcelas: 10, jurosMes: 0.02 })).toBe(111327);
    const avista = simular({ valorCentavos: 50000, parcelas: 1, jurosMes: 0.02 }, base);
    expect(avista).toMatchObject({ parcela: 50000, total: 50000, juros: 0, faixa: "nao-cabe" });
    expect(avista.fracao).toBeCloseTo(1.364, 3);
    expect(simular({ valorCentavos: 20000, parcelas: 1, jurosMes: 0 }, base).faixa).toBe("atencao");
    expect(simular({ valorCentavos: 30000, parcelas: 1, jurosMes: 0 }, base).faixa).toBe("aperta");
  });

  it("resultado médio negativo: qualquer parcela aumenta o prejuízo", () => {
    const s = simular({ valorCentavos: 10000, parcelas: 2, jurosMes: 0 }, { meses: ["2026-09"], resultadoMedio: -20000,
      pior: { competencia: "2026-09", resultado: -20000 } });
    expect(s).toMatchObject({ fracao: null, faixa: "negativo", sobra: -25000 });
  });
});

describe("dados do painel no banco", () => {
  it("uma empresa ou as duas somadas", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    await c.inserirExtrato(e1!.id!, [lanc(5, 35000, "PIX ANA", "A"), lanc(6, -10000, "BOLETO", "B")]);
    await c.inserirExtrato(e2!.id!, [lanc(5, 20000, "PIX OUTRA", "C")]);
    await c.gravarNotaImportada(e1!.id!, { nome: "Ana Teste", cpf: "52998224725", data: "2026-11-05", valorCentavos: 35000,
      formaPagamento: "Pix", recebimento: "recebido", situacao: "autorizada" }, { tipo: "print" });
    await c.gravarNotaImportada(e2!.id!, { nome: "Ana Teste", cpf: "52998224725", data: "2026-11-06", valorCentavos: 20000,
      formaPagamento: "Pix" }, { tipo: "xml" });

    const uma = numerosDoPeriodo(await c.dadosDoPainel([e1!.id!]), ["2026-11"]);
    expect(uma).toMatchObject({ faturamento: 35000, recebido: 35000, resultado: 25000, pacientes: 1 });
    const duas = numerosDoPeriodo(await c.dadosDoPainel([e1!.id!, e2!.id!]), ["2026-11"]);
    expect(duas).toMatchObject({ faturamento: 55000, recebido: 35000, semInformacao: 20000, entradas: 55000,
      resultado: 45000, pacientes: 1, notas: 2 });
  });
});
