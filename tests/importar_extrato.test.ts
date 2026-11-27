import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { confirmarExtrato, descreverConta, prepararExtrato, verificarContas } from "../src/importar/extrato";
import { clinicaConfigurada, criarXlsx, dia } from "./ajuda";

const bytes = (nome: string) => new Uint8Array(readFileSync(join(import.meta.dirname, "amostras", "ofx", nome)));

describe("importar extrato", () => {
  it("prepara (totais), confirma e conta os repetidos na segunda vez", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const prep = await prepararExtrato(c, emp.id!, "novembro.ofx", bytes("banco_sgml_1252.ofx"));
    expect(prep.contas).toHaveLength(1);
    expect(prep.contas[0]).toMatchObject({ entradasCentavos: 155000, saidasCentavos: -23490, outraEmpresa: null });
    expect(prep.jaImportado).toEqual([]);
    expect(prep.hash).toMatch(/^[0-9a-f]{64}$/);

    const r1 = await confirmarExtrato(c, emp.id!, prep);
    expect([r1.novos, r1.jaExistiam, r1.mensagem]).toEqual([4, 0, "4 lançamentos novos, 0 já existiam"]);
    expect((await c.resumoMes(emp.id!, "2026-11")).saldoCentavos).toBe(131510);

    const prep2 = await prepararExtrato(c, emp.id!, "novembro (1).ofx", bytes("banco_sgml_1252.ofx"));
    expect(prep2.jaImportado).toHaveLength(1);
    const r2 = await confirmarExtrato(c, emp.id!, prep2);
    expect(r2.mensagem).toBe("0 lançamentos novos, 4 já existiam");
  });

  it("avisa quando a conta já foi importada na outra empresa (e reavalia ao trocar o destino)", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    await confirmarExtrato(c, e1!.id!, await prepararExtrato(c, e1!.id!, "a.ofx", bytes("banco_sgml_1252.ofx")));
    const prep = await prepararExtrato(c, e2!.id!, "a.ofx", bytes("banco_sgml_1252.ofx"));
    expect(prep.contas[0]!.outraEmpresa?.id).toBe(e1!.id);
    await verificarContas(c, e1!.id!, prep); // a pessoa trocou o destino para a empresa certa
    expect(prep.contas[0]!.outraEmpresa).toBeNull();
  });

  it("arquivo com duas contas vira duas importações", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const r = await confirmarExtrato(c, emp.id!, await prepararExtrato(c, emp.id!, "duas.ofx", bytes("duas_contas.ofx")));
    expect(r.contas.map((x) => [x.conta.conta, x.novos])).toEqual([["11111-1", 1], ["22222-2", 1]]);
    expect(new Set(r.contas.map((x) => x.importacaoId)).size).toBe(2);
    expect(await c.importacoes(emp.id!)).toHaveLength(2);
  });

  it("descreve a conta", () => {
    expect(descreverConta({ cartao: false, agencia: "1234", conta: "12345-6" }, "Itaú (341)"))
      .toBe("Itaú (341) · Agência 1234 · Conta 12345-6");
    expect(descreverConta({ cartao: true, agencia: null, conta: "5555****1234" }, "x")).toBe("Cartão de crédito 5555****1234");
  });
});

describe("importar extrato em planilha (.xlsx)", () => {
  const planilha = (linhas: (string | number | Date | null)[][]) =>
    criarXlsx([{ nome: "Extrato", linhas: [["Agência: 1234", "Conta: 12345-6"], ["Data", "Histórico", "Valor"], ...linhas] }]);

  it("prepara, confirma e não repete na segunda vez; registra a importação como xlsx", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const bytesXlsx = await planilha([[dia(3), "PIX RECEBIDO", 350], [dia(5), "BOLETO", -189.9], [dia(5), "BOLETO", -189.9]]);
    const prep = await prepararExtrato(c, emp.id!, "novembro.xlsx", bytesXlsx);
    expect(prep.formato).toBe("xlsx");
    expect(prep.detalhes).toHaveLength(1);
    expect(prep.contas[0]).toMatchObject({ conta: "12345-6", entradasCentavos: 35000, saidasCentavos: -37980, parecidos: 0 });
    const r1 = await confirmarExtrato(c, emp.id!, prep);
    expect(r1.mensagem).toBe("3 lançamentos novos, 0 já existiam"); // dois boletos iguais no mesmo dia continuam dois
    expect((await c.importacoes(emp.id!))[0]).toMatchObject({ tipo: "xlsx", arquivo: "novembro.xlsx", conta: "12345-6" });
    const r2 = await confirmarExtrato(c, emp.id!, await prepararExtrato(c, emp.id!, "novembro (1).xlsx", bytesXlsx));
    expect(r2.mensagem).toBe("0 lançamentos novos, 3 já existiam");
  });

  it("planilhas de períodos que se sobrepõem reconhecem os lançamentos em comum", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const a = await planilha([[dia(1), "A", 10], [dia(10), "B", 20], [dia(10), "B", 20]]);
    const b = await planilha([[dia(10), "B", 20], [dia(10), "B", 20], [dia(10), "B", 20], [dia(20), "C", 30]]);
    await confirmarExtrato(c, emp.id!, await prepararExtrato(c, emp.id!, "a.xlsx", a));
    const r = await confirmarExtrato(c, emp.id!, await prepararExtrato(c, emp.id!, "b.xlsx", b));
    expect([r.novos, r.jaExistiam]).toEqual([2, 2]); // o terceiro "B" e o "C" são novos
  });

  it("avisa quando o mesmo extrato já entrou em outro formato (.ofx) e protege a conta da outra empresa", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    await confirmarExtrato(c, e1!.id!, await prepararExtrato(c, e1!.id!, "nov.ofx", bytes("banco_sgml_1252.ofx")));
    const mesma = await planilha([[dia(3), "PIX RECEBIDO ANA TESTE SOUZA", 350], [dia(5), "PAG BOLETO ENERGIA", -189.9],
      [dia(28), "OUTRO", 1]]);
    const prep = await prepararExtrato(c, e1!.id!, "nov.xlsx", mesma);
    expect(prep.contas[0]!.parecidos).toBe(2);
    expect(prep.contas[0]!.outraEmpresa).toBeNull();
    await verificarContas(c, e2!.id!, prep); // destino trocado para a outra empresa
    expect(prep.contas[0]!.parecidos).toBe(0);
    expect(prep.contas[0]!.outraEmpresa?.id).toBe(e1!.id); // "12345-6" da planilha = "12345-6" do banco 0341
  });

  it("desfazer a primeira planilha não apaga o que também veio na segunda", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const r1 = await confirmarExtrato(c, emp.id!, await prepararExtrato(c, emp.id!, "a.xlsx",
      await planilha([[dia(1), "A", 10], [dia(10), "B", 20]])));
    const r2 = await confirmarExtrato(c, emp.id!, await prepararExtrato(c, emp.id!, "b.xlsx",
      await planilha([[dia(10), "B", 20], [dia(20), "C", 30]])));
    expect(await c.desfazerImportacao(r1.contas[0]!.importacaoId)).toEqual({ lancamentos: 1, mantidos: 1, notas: 0 });
    expect((await c.db.extrato.toArray()).map((l) => [l.descricao, l.importacaoId]).sort())
      .toEqual([["B", r2.contas[0]!.importacaoId], ["C", r2.contas[0]!.importacaoId]]);
  });

  it("planilha sem dados de banco e conta", () => {
    expect(descreverConta({ cartao: false, banco: null, agencia: null, conta: null }, "Banco não informado"))
      .toBe("Banco e conta não informados no arquivo");
  });
});
