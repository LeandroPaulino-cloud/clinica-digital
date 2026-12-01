// Extrato do banco em planilha .xlsx: cada caso imita o jeito de um banco (dados fictícios).
import { describe, expect, it } from "vitest";

import type { Empresa, LancamentoExtrato, Nota } from "../src/dados/db";
import { gerarPlanilhaEmpresa } from "../src/pasta/planilhas";
import { centavosCelula, lerPlanilhaExtrato, PlanilhaInvalida } from "../src/regras/planilha_extrato";
import { criarXlsx, dia } from "./ajuda";

const ler = async (abas: Parameters<typeof criarXlsx>[0], arquivo = "extrato.xlsx") =>
  lerPlanilhaExtrato(await criarXlsx(abas), arquivo);

const resumo = (lancs: { data: string; valorCentavos: number; descricao: string }[]) =>
  lancs.map((l) => [l.data, l.valorCentavos, l.descricao]);

describe("valor de uma célula", () => {
  it("número, texto brasileiro, C/D no fim, menos no fim e parênteses", () => {
    expect(centavosCelula(350)).toBe(35000);
    expect(centavosCelula(-189.9)).toBe(-18990);
    expect(centavosCelula("1.234,56")).toBe(123456);
    expect(centavosCelula("R$ -50,00")).toBe(-5000);
    expect(centavosCelula("150,00C")).toBe(15000);
    expect(centavosCelula("80,00 D")).toBe(-8000);
    expect(centavosCelula("1.234,56-")).toBe(-123456);
    expect(centavosCelula("(80,00)")).toBe(-8000);
    expect(centavosCelula("")).toBeNull();
    expect(centavosCelula(0)).toBeNull();
    expect(centavosCelula("Valor")).toBeNull();
  });
});

describe("planilha de extrato", () => {
  it("títulos depois do cabeçalho do banco, agência e conta, linhas de saldo de fora (jeito Itaú)", async () => {
    const r = await ler([{ nome: "Lançamentos", linhas: [
      ["Itaú Unibanco - Extrato de conta corrente"],
      ["Agência: 1234", null, "Conta: 12345-6"],
      [],
      ["data", "lançamento", "ag./origem", "valor (R$)", "saldos (R$)"],
      [dia(1), "SALDO ANTERIOR", null, null, 1000],
      [dia(3), "PIX RECEBIDO ANA TESTE", "0001", 350, 1350],
      [dia(5), "PAG BOLETO ENERGIA", null, -189.9, 1160.1],
      [dia(5), "SALDO DO DIA", null, null, 1160.1],
    ] }]);
    expect(r.contas).toHaveLength(1);
    expect(r.contas[0]).toMatchObject({ banco: "341", agencia: "1234", conta: "12345-6", inicio: "2026-11-03",
      fim: "2026-11-05", cartao: false });
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([
      ["2026-11-03", 35000, "PIX RECEBIDO ANA TESTE"], ["2026-11-05", -18990, "PAG BOLETO ENERGIA"],
    ]);
    expect(r.avisos).toEqual([]);
    expect(r.detalhes[0]).toBe("Aba “Lançamentos”: 2 lançamentos. Colunas usadas: data “data”, descrição “lançamento”, "
      + "valor “valor (R$)”. 2 linhas de saldo ou total ficaram de fora.");
  });

  it("crédito e débito em colunas, valores em texto e descrição em duas linhas (jeito Bradesco)", async () => {
    const r = await ler([{ nome: "Extrato", linhas: [
      ["Bradesco", "Ag 0456 CC 7788-9"],
      ["Data", "Lançamento", "Dcto.", "Crédito (R$)", "Débito (R$)", "Saldo (R$)"],
      ["03/11/2026", "TRANSFERENCIA PIX", "123", "1.200,00", "", "2.200,00"],
      ["", "REM: JOAO EXEMPLO 03/11", "", "", "", ""],
      ["04/11/2026", "TARIFA BANCARIA", "", "", "12,90", "2.187,10"],
      ["", "Total", "", "1.200,00", "12,90", ""],
    ] }]);
    expect(r.contas[0]).toMatchObject({ banco: "237", agencia: "0456", conta: "7788-9" });
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([
      ["2026-11-03", 120000, "TRANSFERENCIA PIX — REM: JOAO EXEMPLO 03/11"], ["2026-11-04", -1290, "TARIFA BANCARIA"],
    ]);
    expect(r.contas[0]!.lancamentos[0]!.documento).toBe("123");
  });

  it("valor sempre positivo e coluna C/D (jeito Caixa)", async () => {
    const r = await ler([{ nome: "Planilha1", linhas: [
      ["Data Mov.", "Nr. Doc.", "Histórico", "Valor", "Deb/Cred", "Saldo"],
      [dia(3), "000123", "CRED PIX", 500, "C", 500],
      [dia(4), "", "DEB TARIFA", 15, "D", 485],
    ] }]);
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([["2026-11-03", 50000, "CRED PIX"], ["2026-11-04", -1500, "DEB TARIFA"]]);
    expect(r.detalhes[0]).toContain("crédito/débito “Deb/Cred”");
  });

  it("C ou D colado no valor, menos no fim e parênteses (jeito Sicoob)", async () => {
    const r = await ler([{ nome: "Extrato", linhas: [
      ["Data", "Histórico", "Valor"],
      ["03/11/2026", "PIX RECEB", "150,00C"], ["04/11/2026", "PAGTO", "80,00D"],
      ["05/11/26", "CHEQUE", "1.234,56-"], ["2026-11-06", "ESTORNO", "(80,00)"],
    ] }]);
    expect(r.contas[0]!.lancamentos.map((l) => [l.data, l.valorCentavos])).toEqual([
      ["2026-11-03", 15000], ["2026-11-04", -8000], ["2026-11-05", -123456], ["2026-11-06", -8000],
    ]);
  });

  it("Vencimento, Valor, Valor total e Descrição: vencimento é a data; Valor, com Valor total de reserva", async () => {
    const r = await ler([{ nome: "Contas", linhas: [
      ["Vencimento", "Valor", "Valor Total", "Descrição"],
      [dia(5), "1.200,00", "3.600,00", "Aluguel do equipamento 1/3"],
      ["10/11/2026", 350.5, 350.5, "Material odontológico"],
      ["15/11/2026", null, "-89,90", "Tarifa"],
    ] }]);
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([
      ["2026-11-05", 120000, "Aluguel do equipamento 1/3"], ["2026-11-10", 35050, "Material odontológico"],
      ["2026-11-15", -8990, "Tarifa"],
    ]);
    expect(r.detalhes[0]).toContain("data “Vencimento”");
    expect(r.detalhes[0]).toContain("valor “Valor” (ou “Valor Total” quando vazio)");
    expect(r.detalhes[0]).toContain("descrição “Descrição”");
  });

  it("com Data e Vencimento, a data do lançamento vence o vencimento", async () => {
    const r = await ler([{ nome: "Extrato", linhas: [
      ["Vencimento", "Data", "Descrição", "Valor"],
      [dia(20), dia(3), "Boleto pago", -100],
    ] }]);
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([["2026-11-03", -10000, "Boleto pago"]]);
  });

  it("Entrada e Saída, duas datas e duas descrições (jeito C6)", async () => {
    const r = await ler([{ nome: "Extrato", linhas: [
      ["Data Lançamento", "Data Contábil", "Título", "Descrição", "Entrada(R$)", "Saída(R$)", "Saldo do Dia(R$)"],
      [dia(3), dia(4), "Pix recebido", "ANA TESTE", 200, 0, 200],
      [dia(6), dia(6), "Pagamento", "BOLETO ALUGUEL", 0, 1500, -1300],
    ] }]);
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([
      ["2026-11-03", 20000, "Pix recebido — ANA TESTE"], ["2026-11-06", -150000, "Pagamento — BOLETO ALUGUEL"],
    ]);
  });

  it("várias abas da mesma conta viram uma conta; aba de notas fica de fora com aviso", async () => {
    const r = await ler([
      { nome: "Outubro", linhas: [["Data", "Descrição", "Valor"], [new Date(Date.UTC(2026, 9, 20)), "A", 10]] },
      { nome: "Novembro", linhas: [["Data", "Descrição", "Valor"], [dia(2), "B", -20]] },
      { nome: "Notas", linhas: [["Data", "Nome", "CPF", "Valor total"], [dia(2), "Pessoa Teste", "52998224725", 100]] },
      { nome: "Vazia", linhas: [] },
    ]);
    expect(r.contas).toHaveLength(1);
    expect(r.contas[0]).toMatchObject({ banco: null, conta: null, inicio: "2026-10-20", fim: "2026-11-02" });
    expect(r.contas[0]!.lancamentos).toHaveLength(2);
    expect(r.avisos).toEqual(["A aba “Notas” ficou de fora: parece ser de notas ou atendimentos (tem CPF ou paciente), "
      + "não de extrato do banco."]);
  });

  it("abas de contas diferentes viram contas diferentes", async () => {
    const r = await ler([
      { nome: "A", linhas: [["Conta: 11111-1"], ["Data", "Descrição", "Valor"], [dia(2), "A", 10]] },
      { nome: "B", linhas: [["Conta: 22222-2"], ["Data", "Descrição", "Valor"], [dia(2), "B", 10]] },
    ]);
    expect(r.contas.map((c) => c.conta)).toEqual(["11111-1", "22222-2"]);
  });

  it("lê de volta a planilha que o próprio app gera (aba Extrato) e deixa a aba Notas de fora", async () => {
    const empresa: Empresa = { id: 1, posicao: 1, nome: "Consultório Exemplo Centro", cnpj: "11222333000181",
      criadoEm: "", atualizadoEm: "" };
    const base = { empresaId: 1, competencia: "2026-11", tipo: null, fitid: null, banco: "341", conta: "12345-6",
      chaveDedup: "", posicaoNoArquivo: 0, arquivoOrigem: "x.ofx", hashArquivo: null, importadoEm: "", importacaoId: null };
    const extrato: LancamentoExtrato[] = [
      { ...base, id: 1, data: "2026-11-03", descricao: "PIX RECEBIDO ANA TESTE", valorCentavos: 35000 },
      { ...base, id: 2, data: "2026-11-05", descricao: "PAG BOLETO ENERGIA", valorCentavos: -18990 },
    ];
    const notas: Nota[] = [{ id: 1, empresaId: 1, competencia: "2026-11", nome: "Joana Teste", cpf: "529.982.247-25",
      data: "2026-11-12", formaPagamento: "Pix", valorCentavos: 123450, origem: "print", numeroNota: null,
      arquivoOrigem: null, hashArquivo: null, confiancaOcr: null, conferido: true, criadoEm: "", atualizadoEm: "",
      importacaoId: null }];
    const bytes = new Uint8Array(await gerarPlanilhaEmpresa(empresa, extrato, notas));
    const r = await lerPlanilhaExtrato(bytes, "Consultório Exemplo Centro.xlsx");
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([
      ["2026-11-03", 35000, "PIX RECEBIDO ANA TESTE"], ["2026-11-05", -18990, "PAG BOLETO ENERGIA"],
    ]);
    expect(r.avisos[0]).toContain("A aba “Notas” ficou de fora");
  });

  it("lê a aba Financeiro da planilha antiga (Tipo Entrada/Saída e valor positivo)", async () => {
    const r = await ler([{ nome: "Financeiro", linhas: [
      ["ID", "Data", "Mês", "Tipo", "Descrição", "Categoria", "Fornecedor / Pagador", "CPF/CNPJ", "Valor"],
      ["FIN-1", dia(3), "2026-11", "Entrada", "Consulta", "Receita", "Paciente Exemplo", "", 300],
      ["FIN-2", dia(4), "2026-11", "Saída", "Material", "Insumos", "Fornecedor Exemplo", "11222333000181", 120.5],
    ] }]);
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([
      ["2026-11-03", 30000, "Consulta — Paciente Exemplo"], ["2026-11-04", -12050, "Material — Fornecedor Exemplo"],
    ]);
  });

  it("títulos repetidos no meio (nova página) não viram lançamento nem descrição", async () => {
    const r = await ler([{ nome: "E", linhas: [
      ["Data", "Histórico", "Valor"], [dia(3), "A", 10], ["Data", "Histórico", "Valor"], [dia(4), "B", -5],
    ] }]);
    expect(resumo(r.contas[0]!.lancamentos)).toEqual([["2026-11-03", 1000, "A"], ["2026-11-04", -500, "B"]]);
  });

  it("avisa das linhas ignoradas e quando todos os valores são positivos", async () => {
    const r = await ler([{ nome: "E", linhas: [
      ["Data", "Histórico", "Valor"],
      [dia(1), "A", 10], [dia(2), "B", 20], [dia(3), "C", 30], [dia(4), "D", 40], [dia(5), "E", 50],
      [dia(6), "SEM VALOR", null], [null, "SEM DATA", 70],
    ] }]);
    expect(r.contas[0]!.lancamentos).toHaveLength(5);
    expect(r.avisos).toEqual([
      "1 linha com valor mas sem data foi ignorada.",
      "1 linha com data mas sem valor foi ignorada.",
      "Todos os valores desta planilha são positivos (entradas). Se o extrato tem saídas, confira se a planilha tem uma "
        + "coluna que diz se é crédito ou débito.",
    ]);
  });

  it("banco pelo nome do arquivo", async () => {
    const r = await ler([{ nome: "E", linhas: [["Data", "Histórico", "Valor"], [dia(3), "A", 10]] }], "Extrato Sicredi nov.xlsx");
    expect(r.contas[0]!.banco).toBe("748");
  });

  it("planilha sem a tabela do extrato: diz o que precisa e quais títulos encontrou", async () => {
    const erro = await ler([{ nome: "Plan1", linhas: [["Paciente", "Procedimento", "Dentista"], ["X", "Y", "Z"]] }])
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(PlanilhaInvalida);
    expect((erro as Error).message).toBe("Não encontrei a tabela do extrato nesta planilha. Ela precisa ter uma linha de "
      + "títulos com a coluna “Data” e a coluna “Valor” (ou as colunas “Crédito” e “Débito”). Títulos encontrados: "
      + "“Paciente”, “Procedimento”, “Dentista”.");
    const notas = await ler([{ nome: "N", linhas: [["Data", "Paciente", "Valor"], [dia(1), "X", 10]] }]).catch((e: Error) => e.message);
    expect(notas).toContain("parece ser de notas ou atendimentos");
  });

  it("arquivo que não é planilha", async () => {
    await expect(lerPlanilhaExtrato(new TextEncoder().encode("isto não é xlsx"))).rejects.toThrow("Não foi possível abrir esta planilha");
  });
});
