import Dexie from "dexie";
import { describe, expect, it } from "vitest";

import { exportarBackup, lerBackupDeTexto, restaurarBackup } from "../src/dados/backup";
import { Clinica } from "../src/dados/clinica";
import { BancoClinica, VERSAO_ESQUEMA } from "../src/dados/db";
import { clinicaConfigurada, lanc, novaClinica } from "./ajuda";

const ORIGEM = { banco: "0341", conta: "12345-6", arquivo: "nov.ofx", hash: "h1", inicio: "2026-11-01", fim: "2026-11-30" };

describe("registro das importações", () => {
  it("cada importação de extrato fica registrada com o resumo", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const r = await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1"), lanc(4, 200, "B", "2")], ORIGEM);
    const [imp] = await c.importacoes(emp.id!);
    expect(imp).toMatchObject({ id: r.importacaoId, tipo: "ofx", novos: 2, jaExistiam: 0, banco: "0341",
      conta: "12345-6", arquivo: "nov.ofx", desfeitaEm: null });
    const lancs = await c.db.extrato.toArray();
    expect(lancs.every((l) => l.importacaoId === r.importacaoId)).toBe(true);
  });

  it("acha importações anteriores do mesmo arquivo", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")], ORIGEM);
    expect(await c.importacoesDoArquivo("h1")).toHaveLength(1);
    expect(await c.importacoesDoArquivo("outro")).toHaveLength(0);
  });
});

describe("proteção contra importar na empresa errada", () => {
  it("avisa quando a conta já foi importada na outra empresa", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    await c.inserirExtrato(e1!.id!, [lanc(3, 100, "A", "1")], ORIGEM);
    expect((await c.empresaQueUsaConta(e2!.id!, "0341", "12345-6"))?.id).toBe(e1!.id);
    expect(await c.empresaQueUsaConta(e1!.id!, "0341", "12345-6")).toBeNull(); // mesma empresa: tudo bem
    expect(await c.empresaQueUsaConta(e2!.id!, "0341", "99999-9")).toBeNull(); // outra conta
    expect(await c.empresaQueUsaConta(e2!.id!, null, null)).toBeNull();
  });

  it("depois de desfazer, a conta deixa de contar", async () => {
    const c = await clinicaConfigurada();
    const [e1, e2] = await c.empresas();
    const r = await c.inserirExtrato(e1!.id!, [lanc(3, 100, "A", "1")], ORIGEM);
    await c.desfazerImportacao(r.importacaoId);
    expect(await c.empresaQueUsaConta(e2!.id!, "0341", "12345-6")).toBeNull();
  });
});

describe("desfazer importação", () => {
  it("apaga os lançamentos daquela importação e deixa reimportar", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const lancs = [lanc(3, 35000, "PIX", "F1"), lanc(5, -18990, "BOLETO", "F2")];
    const r = await c.inserirExtrato(emp.id!, lancs, ORIGEM);
    const avisos: number[] = [];
    c.aoGravar(() => avisos.push(1));
    expect(await c.desfazerImportacao(r.importacaoId)).toEqual({ lancamentos: 2, mantidos: 0, notas: 0 });
    expect(avisos).toHaveLength(1); // atualiza planilhas e backup
    expect((await c.resumoMes(emp.id!, "2026-11")).lancamentos).toBe(0);
    expect((await c.importacoes(emp.id!))[0]!.desfeitaEm).not.toBeNull();
    expect(await c.desfazerImportacao(r.importacaoId)).toEqual({ lancamentos: 0, mantidos: 0, notas: 0 }); // 2ª vez: nada
    expect((await c.inserirExtrato(emp.id!, lancs, ORIGEM)).novos).toBe(2);
  });

  it("não apaga lançamentos que também estavam num extrato importado depois (períodos sobrepostos)", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const nov = [lanc(3, 100, "A", "F1"), lanc(20, 200, "B", "F2")];
    const a = await c.inserirExtrato(emp.id!, nov, { ...ORIGEM, inicio: "2026-11-01", fim: "2026-11-30" });
    const b = await c.inserirExtrato(emp.id!, [lanc(20, 200, "B", "F2"), { data: "2026-12-02", valorCentavos: 300,
      descricao: "C", fitid: "F3" }], { ...ORIGEM, hash: "h2", inicio: "2026-11-15", fim: "2026-12-31" });
    expect([b.novos, b.jaExistiam]).toEqual([1, 1]);
    expect(await c.desfazerImportacao(a.importacaoId)).toEqual({ lancamentos: 1, mantidos: 1, notas: 0 });
    const restantes = (await c.db.extrato.toArray()).map((l) => [l.descricao, l.importacaoId]).sort();
    expect(restantes).toEqual([["B", b.importacaoId], ["C", b.importacaoId]]);
  });

  it("importação inexistente", async () => {
    const c = await clinicaConfigurada();
    await expect(c.desfazerImportacao(999)).rejects.toThrow("não encontrada");
  });
});

describe("migração do esquema 1 para o 2", () => {
  it("abre um banco antigo sem perder nada", async () => {
    const nome = "migracao-" + Date.now();
    const antigo = new Dexie(nome);
    antigo.version(1).stores({
      empresas: "++id, &posicao, &cnpj",
      extrato: "++id, empresaId, [empresaId+competencia], &[empresaId+chaveDedup]",
      notas: "++id, empresaId, [empresaId+competencia]",
      preferencias: "chave",
    });
    await antigo.table("empresas").bulkAdd([
      { posicao: 1, nome: "A", cnpj: "11222333000181", criadoEm: "", atualizadoEm: "" },
      { posicao: 2, nome: "B", cnpj: "45287196000185", criadoEm: "", atualizadoEm: "" },
    ]);
    await antigo.table("extrato").add({ empresaId: 1, competencia: "2026-10", data: "2026-10-05", descricao: "X",
      valorCentavos: 500, chaveDedup: "k1" });
    antigo.close();

    const c = new Clinica(new BancoClinica(nome));
    await c.db.open();
    expect(c.db.verno).toBe(VERSAO_ESQUEMA);
    expect(await c.configurado()).toBe(true);
    const [l] = await c.db.extrato.toArray();
    expect(l).toMatchObject({ descricao: "X", importacaoId: null });
    expect(await c.db.importacoes.count()).toBe(0);
  });
});

describe("backup com importações", () => {
  it("leva as importações e permite desfazer depois de restaurar", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const r = await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")], ORIGEM);
    const backup = await exportarBackup(c.db);
    expect(backup.formato).toBe(2);
    const outra = novaClinica();
    await restaurarBackup(outra.db, lerBackupDeTexto(JSON.stringify(backup)));
    expect(await outra.importacoes(emp.id!)).toHaveLength(1);
    expect((await outra.desfazerImportacao(r.importacaoId)).lancamentos).toBe(1);
  });

  it("aceita backup do formato 1 (antes das importações)", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")]);
    const atual = await exportarBackup(c.db);
    const v1 = { ...atual, formato: 1, esquema: 1, importacoes: undefined,
      extrato: atual.extrato.map(({ importacaoId: _i, ...resto }) => resto) };
    const outra = novaClinica();
    await restaurarBackup(outra.db, lerBackupDeTexto(JSON.stringify(v1)));
    const [l] = await outra.db.extrato.toArray();
    expect(l).toMatchObject({ descricao: "A", importacaoId: null });
    expect(await outra.db.importacoes.count()).toBe(0);
  });
});
