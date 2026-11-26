import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { confirmarExtrato, descreverConta, prepararExtrato, verificarContas } from "../src/importar/extrato";
import { clinicaConfigurada } from "./ajuda";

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
