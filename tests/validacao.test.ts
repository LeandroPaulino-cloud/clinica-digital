// Portado de tests/test_validacao.py (branch fase1-desktop). Dados fictícios.
import { describe, expect, it } from "vitest";

import {
  chave, cnpjValido, competencia, corrigirDigitos, cpfValido, formaPagamento, formatarCnpj, formatarCpf,
  formatarData, formatarDinheiro, formatarValor, normalizarNome, normalizarNota, parseData, parseValor, semAcento,
} from "../src/regras/validacao";

describe("CPF", () => {
  it.each([
    ["529.982.247-25", true], ["52998224725", true], ["123.456.789-00", false],
    ["111.111.111-11", false], ["529.982.247", false], ["", false],
  ])("cpfValido(%s) = %s", (cpf, ok) => expect(cpfValido(cpf)).toBe(ok));

  it("CPF que perdeu o zero na planilha", () => {
    expect(formatarCpf(8273641562)).toBe("082.736.415-62");
    expect(cpfValido(formatarCpf(8273641562))).toBe(true);
  });
});

describe("CNPJ", () => {
  it.each([
    ["11.222.333/0001-81", true], ["11.222.333/0001-82", false],
    ["12.ABC.345/01DE-35", true], // CNPJ alfanumérico (exemplo oficial da Receita)
    ["12ABC34501DE36", false], ["00.000.000/0000-00", false],
  ])("cnpjValido(%s) = %s", (cnpj, ok) => expect(cnpjValido(cnpj)).toBe(ok));

  it("formata", () => {
    expect(formatarCnpj("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatarCnpj("12abc34501de35")).toBe("12.ABC.345/01DE-35");
  });
});

describe("valores (em centavos)", () => {
  it.each<[unknown, number | null]>([
    ["R$ 1.234,50", 123450], ["1,234.50", 123450], ["180", 18000], ["1.500", 150000],
    ["350.00", 35000], ["180,5", 18050], ["(45,00)", -4500], [600, 60000], ["abc", null], ["", null],
    ["R$ -45,00", -4500], ["0,10", 10], [0.1 + 0.2, 30], ["12,345", 1235],
  ])("parseValor(%s) = %s", (entrada, esperado) => expect(parseValor(entrada)).toBe(esperado));

  it("formata no padrão brasileiro", () => {
    expect(formatarValor(123450)).toBe("1.234,50");
    expect(formatarValor(5)).toBe("0,05");
    expect(formatarValor(100000000)).toBe("1.000.000,00");
    expect(formatarDinheiro(-18990)).toBe("-R$ 189,90");
    expect(formatarDinheiro(0)).toBe("R$ 0,00");
  });
});

describe("datas (ISO)", () => {
  it.each<[unknown, string | null]>([
    ["05/11/2026", "2026-11-05"], ["5/11/26", "2026-11-05"], ["21/9/65", "1965-09-21"],
    ["2026-11-05 00:00:00", "2026-11-05"], ["05.11.2026", "2026-11-05"],
    ["5 de novembro de 2026", "2026-11-05"], [46331, "2026-11-05"],
    ["31/02/2026", null], ["78/11/2026", null], ["sem data", null], ["29/02/2028", "2028-02-29"],
  ])("parseData(%s) = %s", (entrada, esperado) => expect(parseData(entrada)).toBe(esperado));

  it("formata e calcula a competência", () => {
    expect(formatarData("2026-11-05")).toBe("05/11/2026");
    expect(formatarData("texto")).toBe("texto");
    expect(competencia("05/11/2026")).toBe("2026-11");
    expect(competencia("2027-01-31")).toBe("2027-01");
    expect(competencia("sem data")).toBeNull();
  });
});

describe("texto", () => {
  it("corrige confusões do OCR só em números", () => {
    expect(corrigirDigitos("(11) 98765-432]")).toBe("(11) 98765-4321");
    expect(corrigirDigitos("12/O3/1985")).toBe("12/03/1985");
    expect(corrigirDigitos("Maria Silva")).toBe("Maria Silva");
  });

  it("nomes", () => {
    expect(normalizarNome("MARIA DOS SANTOS")).toBe("Maria dos Santos");
    expect(normalizarNome("joão da silva e souza")).toBe("João da Silva e Souza");
    expect(normalizarNome("Ana McDonald")).toBe("Ana McDonald");
    expect(normalizarNome("  JOSÉ  ALVES. ")).toBe("José Alves");
  });

  it("acentos e chave de comparação", () => {
    expect(semAcento("Ação Ênfase º")).toBe("Acao Enfase o");
    expect(semAcento("Ação").length).toBe(4); // mantém as posições
    expect(chave("  Cartão de Crédito! ")).toBe("cartao de credito");
  });
});

describe("forma de pagamento", () => {
  it.each([
    ["pix", "Pix"], ["Cartão de Crédito", "Cartão de crédito"], ["débito", "Cartão de débito"],
    ["em espécie", "Dinheiro"], ["TED", "Transferência"], ["outra coisa", "outra coisa"],
  ])("formaPagamento(%s) = %s", (entrada, esperado) => expect(formaPagamento(entrada)).toBe(esperado));
});

describe("nota", () => {
  it("com problemas mantém o valor original", () => {
    const { nota, problemas } = normalizarNota({
      data: "78/11/2026", nome: "CARLOS LIMA", cpf: "123.456.789-00", valor: "R$ 350,00",
      formaPagamento: "cartao de debito",
    });
    expect(nota.data).toBe("78/11/2026");
    expect(nota.nome).toBe("Carlos Lima");
    expect(nota.valor).toBe(35000);
    expect(nota.formaPagamento).toBe("Cartão de débito");
    expect(problemas.some((p) => p.includes("Data"))).toBe(true);
    expect(problemas.some((p) => p.includes("CPF"))).toBe(true);
  });

  it("completa, sem problemas", () => {
    const { nota, problemas } = normalizarNota({
      nome: "ana souza", cpf: "529.982.247-25", data: "12/11/2026", formaPagamento: "PIX", valor: "1.200,00",
    });
    expect(problemas).toEqual([]);
    expect(nota).toEqual({ nome: "Ana Souza", cpf: "529.982.247-25", data: "2026-11-12", formaPagamento: "Pix",
      valor: 120000 });
  });

  it("campos obrigatórios", () => {
    const { problemas } = normalizarNota({ nome: "Fulano" });
    expect(problemas).toContain("Falta a data");
    expect(problemas).toContain("Falta o valor total");
  });

  it("valor negativo vira positivo (nota não tem valor negativo)", () => {
    expect(normalizarNota({ data: "01/11/2026", valor: "-50,00" }).nota.valor).toBe(5000);
  });
});
