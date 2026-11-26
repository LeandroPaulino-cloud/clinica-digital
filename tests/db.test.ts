// Portado de tests/test_banco.py (branch fase1-desktop).
import { describe, expect, it } from "vitest";

import { DadosInvalidos, mensagemImportacao } from "../src/dados/clinica";
import { BancoClinica, VERSAO_ESQUEMA } from "../src/dados/db";
import { calcularChavesDedup } from "../src/dados/dedup";
import { clinicaConfigurada, EMPRESA_1, EMPRESA_2, lanc, novaClinica } from "./ajuda";

describe("esquema", () => {
  it("cria as tabelas na versão atual", async () => {
    const c = novaClinica();
    await c.db.open();
    expect(c.db.tables.map((t) => t.name).sort()).toEqual(["empresas", "extrato", "importacoes", "notas", "preferencias"]);
    expect(c.db.verno).toBe(VERSAO_ESQUEMA);
    const indices = c.db.extrato.schema.indexes.map((i) => i.name);
    expect(indices).toContain("[empresaId+chaveDedup]");
    expect(c.db.extrato.schema.indexes.find((i) => i.name === "[empresaId+chaveDedup]")?.unique).toBe(true);
  });

  it("os dados continuam ao abrir o banco de novo", async () => {
    const c = await clinicaConfigurada();
    const nome = c.db.name;
    c.db.close();
    const outra = new BancoClinica(nome);
    expect(await outra.empresas.count()).toBe(2);
  });
});

describe("empresas", () => {
  it("primeiro uso pede as empresas", async () => {
    const c = novaClinica();
    expect(await c.configurado()).toBe(false);
    expect(await c.empresaAtiva()).toBeNull();
  });

  it("salva as duas empresas", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    expect([e1!.posicao, e1!.nome, e1!.cnpj]).toEqual([1, EMPRESA_1.nome, "11222333000181"]);
    expect(e2!.cnpj).toBe("45287196000185");
    expect(await c.configurado()).toBe(true);
    expect((await c.empresaAtiva())?.id).toBe(e1!.id);
  });

  it.each([
    [[EMPRESA_1], "exatamente 2"],
    [[EMPRESA_1, EMPRESA_2, EMPRESA_1], "exatamente 2"],
    [[{ nome: "  ", cnpj: "11.222.333/0001-81" }, EMPRESA_2], "nome da empresa 1"],
    [[EMPRESA_1, { nome: "Outra", cnpj: "45.287.196/0001-86" }], "CNPJ da empresa 2"],
    [[EMPRESA_1, { nome: "Outra", cnpj: "11222333000181" }], "mesmo CNPJ"],
  ])("recusa empresas inválidas (%#)", async (dados, mensagem) => {
    const c = novaClinica();
    await expect(c.salvarEmpresas(dados)).rejects.toThrow(mensagem);
    await expect(c.salvarEmpresas(dados)).rejects.toBeInstanceOf(DadosInvalidos);
    expect(await c.empresas()).toEqual([]);
  });

  it("alterar empresas mantém os ids (mesmo trocando os CNPJs de posição)", async () => {
    const c = await clinicaConfigurada();
    const antes = await c.empresas();
    await c.salvarEmpresas([{ nome: "Novo Nome", cnpj: EMPRESA_2.cnpj }, { nome: "Outro", cnpj: EMPRESA_1.cnpj }]);
    const depois = await c.empresas();
    expect(depois.map((e) => e.id)).toEqual(antes.map((e) => e.id));
    expect(depois[0]!.nome).toBe("Novo Nome");
    expect(depois[0]!.cnpj).toBe("45287196000185");
  });

  it("trocar a empresa ativa não avisa gravação (não gera backup)", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    let avisos = 0;
    c.aoGravar(() => { avisos++; });
    for (let i = 0; i < 5; i++) {
      await c.definirEmpresaAtiva(e2!.id!);
      await c.definirEmpresaAtiva(e1!.id!);
    }
    await c.definirEmpresaAtiva(e2!.id!);
    expect((await c.empresaAtiva())?.id).toBe(e2!.id);
    expect(avisos).toBe(0);
  });

  it("empresa ativa inexistente", async () => {
    const c = await clinicaConfigurada();
    await expect(c.definirEmpresaAtiva(999)).rejects.toBeInstanceOf(DadosInvalidos);
  });
});

describe("chave de deduplicação", () => {
  it("usa o FITID único", async () => {
    const chaves = await calcularChavesDedup([lanc(1, 100, "A", "X1"), lanc(2, 200, "B", "X2")], "341", "123");
    expect(chaves).toEqual(["fitid|341|123|X1", "fitid|341|123|X2"]);
  });

  it("FITID repetido ou ausente usa hash com a posição", async () => {
    const chaves = await calcularChavesDedup([lanc(1, 100, "Tarifa", "0"), lanc(1, 100, "Tarifa", "0"),
      lanc(1, 100, "Tarifa")]);
    expect(chaves.every((c) => c.startsWith("hash|"))).toBe(true);
    expect(new Set(chaves).size).toBe(3); // lançamentos iguais no mesmo arquivo não se anulam
  });

  it("FITID igual em contas diferentes não colide", async () => {
    const a = await calcularChavesDedup([lanc(1, 100, "A", "1")], "341", "111");
    const b = await calcularChavesDedup([lanc(1, 100, "A", "1")], "341", "222");
    expect(a).not.toEqual(b);
  });

  it("a mesma entrada gera sempre a mesma chave (reimportar o mesmo arquivo)", async () => {
    const lancs = [lanc(3, 500, "PIX RECEBIDO"), lanc(4, -100, "TARIFA")];
    expect(await calcularChavesDedup(lancs)).toEqual(await calcularChavesDedup(lancs));
  });
});

describe("extrato", () => {
  it("reimportar conta os que já existiam", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const lancs = [lanc(3, 35000, "PIX RECEBIDO", "F1"), lanc(5, -18990, "BOLETO ENERGIA", "F2")];
    const r1 = await c.inserirExtrato(emp.id!, lancs, { banco: "341", conta: "123", arquivo: "nov.ofx" });
    expect([r1.novos, r1.jaExistiam]).toEqual([2, 0]);
    const r2 = await c.inserirExtrato(emp.id!, [...lancs, lanc(10, 120000, "TED", "F3")], { banco: "341", conta: "123" });
    expect([r2.novos, r2.jaExistiam]).toEqual([1, 2]);
    expect(r2.mensagem).toBe("1 lançamento novo, 2 já existiam");
    expect(mensagemImportacao(0, 1)).toBe("0 lançamentos novos, 1 já existia");
  });

  it("mesmo lançamento em empresas diferentes entra nas duas", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    const lancs = [lanc(3, 35000, "PIX", "F1")];
    expect((await c.inserirExtrato(e1!.id!, lancs)).novos).toBe(1);
    expect((await c.inserirExtrato(e2!.id!, lancs)).novos).toBe(1);
  });

  it("resumo do mês e competências", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    await c.inserirExtrato(e1!.id!, [lanc(3, 35000, "PIX", "1"), lanc(5, -18990, "BOLETO", "2"),
      { data: "2026-10-30", valorCentavos: 1000, descricao: "X" }]);
    await c.inserirNota(e1!.id!, { nome: "Ana Teste", cpf: "529.982.247-25", data: "2026-11-12",
      formaPagamento: "Pix", valorCentavos: 85000 }, "print");
    const r = await c.resumoMes(e1!.id!, "2026-11");
    expect([r.entradasCentavos, r.saidasCentavos, r.saldoCentavos]).toEqual([35000, -18990, 16010]);
    expect([r.lancamentos, r.notas, r.totalNotasCentavos]).toEqual([2, 1, 85000]);
    expect(await c.competencias(e1!.id!)).toEqual(["2026-11", "2026-10"]);
    expect(await c.competencias(e2!.id!)).toEqual([]);
    expect((await c.resumoMes(e2!.id!, "2026-11")).lancamentos).toBe(0);
  });

  it("recusa data ou valor inválidos sem gravar nada", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    await expect(c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1"), { data: "03/11/2026", valorCentavos: 1 }]))
      .rejects.toBeInstanceOf(DadosInvalidos);
    await expect(c.inserirExtrato(emp.id!, [{ data: "2026-11-03", valorCentavos: 1.5 }]))
      .rejects.toBeInstanceOf(DadosInvalidos);
    expect((await c.resumoMes(emp.id!, "2026-11")).lancamentos).toBe(0);
  });

  it("nota sem valor é recusada", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    await expect(c.inserirNota(emp.id!, { data: "2026-11-01", valorCentavos: Number.NaN }, "print"))
      .rejects.toBeInstanceOf(DadosInvalidos);
  });
});

describe("aviso depois de gravar", () => {
  it("avisa com as empresas afetadas", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const chamadas: number[][] = [];
    c.aoGravar((ids) => chamadas.push([...ids]));
    await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")]);
    await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")]); // nada novo: não avisa
    expect(chamadas).toEqual([[emp.id]]);
  });

  it("salvar empresas avisa as duas", async () => {
    const c = novaClinica();
    const chamadas: number[][] = [];
    c.aoGravar((ids) => chamadas.push([...ids]));
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toHaveLength(2);
  });
});
