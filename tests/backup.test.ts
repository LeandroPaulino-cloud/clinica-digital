// Portado de tests/test_backup.py (branch fase1-desktop).
import { describe, expect, it } from "vitest";

import {
  backupParaTexto, backupsParaApagar, BackupInvalido, exportarBackup, infoBackup, lerBackupDeTexto,
  MANTER_AUTOMATICOS, nomeArquivoBackup, ordenarBackups, restaurarBackup,
} from "../src/dados/backup";
import { clinicaConfigurada, lanc, novaClinica } from "./ajuda";

describe("backup", () => {
  it("exporta e restaura tudo (ida e volta pelo texto)", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    await c.inserirExtrato(emp.id!, [lanc(3, 35000, "PIX", "1"), lanc(5, -18990, "BOLETO", "2")]);
    await c.inserirNota(emp.id!, { nome: "Ana Teste", data: "2026-11-12", valorCentavos: 85000 }, "print");
    const texto = backupParaTexto(await exportarBackup(c.db));

    const outra = novaClinica(); // como se os dados do site tivessem sido apagados
    await restaurarBackup(outra.db, lerBackupDeTexto(texto));
    expect(await outra.configurado()).toBe(true);
    expect((await outra.empresaAtiva())?.nome).toBe(emp.nome);
    expect(await outra.resumoMes(emp.id!, "2026-11")).toEqual(await c.resumoMes(emp.id!, "2026-11"));
    // a deduplicação continua valendo depois de restaurar
    const r = await outra.inserirExtrato(emp.id!, [lanc(3, 35000, "PIX", "1")]);
    expect(r.jaExistiam).toBe(1);
  });

  it("restaurar troca os dados atuais e mantém a lembrança da pasta deste computador", async () => {
    const c = await clinicaConfigurada();
    const emp = (await c.empresaAtiva())!;
    const ponto = await exportarBackup(c.db);
    await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")]);
    await c.definirPreferencia("pasta", { nome: "Planilhas Clinica" });
    await restaurarBackup(c.db, ponto);
    expect((await c.resumoMes(emp.id!, "2026-11")).lancamentos).toBe(0);
    expect(await c.preferencia("pasta")).toEqual({ nome: "Planilhas Clinica" });
  });

  it("a lembrança da pasta não vai no backup", async () => {
    const c = await clinicaConfigurada();
    await c.definirPreferencia("pasta", { nome: "x" });
    const b = await exportarBackup(c.db);
    expect(b.preferencias.some((p) => p.chave === "pasta")).toBe(false);
    expect(b.preferencias.some((p) => p.chave === "empresaAtiva")).toBe(true);
  });

  it.each([
    ["não sou json", "não é um backup"],
    [JSON.stringify({ app: "outro" }), "não é um backup"],
    [JSON.stringify({ app: "clinica-digital", formato: 99, esquema: 1 }), "versão mais nova"],
    [JSON.stringify({ app: "clinica-digital", formato: 1, esquema: 1, empresas: [], extrato: [], notas: [],
      preferencias: [] }), "danificado"],
  ])("recusa arquivo inválido (%#)", (texto, mensagem) => {
    expect(() => lerBackupDeTexto(texto)).toThrow(BackupInvalido);
    expect(() => lerBackupDeTexto(texto)).toThrow(mensagem);
  });

  it("recusa backup com lançamento danificado sem mexer nos dados atuais", async () => {
    const c = await clinicaConfigurada();
    const b = await exportarBackup(c.db);
    const ruim = { ...b, extrato: [{ id: 1, empresaId: b.empresas[0]!.id, data: "ontem", competencia: "x",
      valorCentavos: 1, chaveDedup: "k" }] };
    await expect(restaurarBackup(c.db, ruim as never)).rejects.toBeInstanceOf(BackupInvalido);
    expect(await c.configurado()).toBe(true);
  });
});

describe("nomes e rodízio dos arquivos de backup", () => {
  it("nome tem tipo, data e hora", () => {
    const nome = nomeArquivoBackup("manual", new Date(2026, 10, 26, 9, 5, 7, 42));
    expect(nome).toBe("clinica-backup_manual_2026-11-26_090507-042.json");
    expect(infoBackup(nome)?.descricao).toBe("26/11/2026 às 09:05:07 — Feito por você");
    expect(infoBackup("planilha.xlsx")).toBeNull();
  });

  it("ordena do mais novo para o mais antigo", () => {
    const nomes = [nomeArquivoBackup("auto", new Date(2026, 0, 1)), nomeArquivoBackup("manual", new Date(2026, 5, 1)),
      "outro-arquivo.txt", nomeArquivoBackup("antes-de-restaurar", new Date(2026, 2, 1))];
    expect(ordenarBackups(nomes).map((i) => i.tipo)).toEqual(["manual", "antes-de-restaurar", "auto"]);
  });

  it("guarda só os 30 automáticos mais recentes; os manuais ficam", () => {
    const autos = Array.from({ length: 35 }, (_, i) => nomeArquivoBackup("auto", new Date(2026, 10, 1, 0, i)));
    const manual = nomeArquivoBackup("manual", new Date(2026, 0, 1));
    const apagar = backupsParaApagar([...autos, manual]);
    expect(apagar).toHaveLength(35 - MANTER_AUTOMATICOS);
    expect(apagar).toEqual(autos.slice(0, 5).reverse());
    expect(apagar).not.toContain(manual);
  });
});
