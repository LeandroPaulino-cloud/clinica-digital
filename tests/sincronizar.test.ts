import { describe, expect, it } from "vitest";

import { exportarBackup } from "../src/dados/backup";
import { estadoDaPasta, guardarPasta, reconectarPasta, SUBPASTA_BACKUPS } from "../src/pasta/pasta";
import { encontrarBackups, listarBackupsDaPasta, restaurarDaPasta, Sincronizador } from "../src/pasta/sincronizar";
import { clinicaConfigurada, EMPRESA_1, EMPRESA_2, lanc, novaClinica } from "./ajuda";
import { PastaFalsa } from "./pasta_falsa";

async function preparar() {
  const c = novaClinica();
  const pasta = new PastaFalsa();
  await guardarPasta(c, pasta.comoHandle(), "local");
  // o IndexedDB simulado copia a pasta falsa sem os métodos; no navegador a pasta é guardada de verdade
  const sinc = new Sincronizador(c, async () => pasta.comoHandle());
  return { c, pasta, sinc };
}

describe("pasta de trabalho", () => {
  it("depois de cadastrar as empresas, grava as 2 planilhas e 1 backup", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    await sinc.sincronizar();
    expect(pasta.nomes()).toEqual([SUBPASTA_BACKUPS, `${EMPRESA_1.nome}.xlsx`, `${EMPRESA_2.nome}.xlsx`].sort());
    expect(pasta.nomes(SUBPASTA_BACKUPS)).toHaveLength(1);
    expect(sinc.estado.situacao).toBe("ok");
    expect(sinc.estado.pendente).toBe(false);
  });

  it("guarda só os 30 backups automáticos mais recentes", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    const emp = (await c.empresaAtiva())!;
    for (let i = 1; i <= 33; i++) {
      await c.inserirExtrato(emp.id!, [lanc(1, i, `L${i}`, `F${i}`)]);
      await sinc.sincronizar();
      await new Promise((r) => setTimeout(r, 2)); // nomes com milissegundos diferentes
    }
    expect(pasta.nomes(SUBPASTA_BACKUPS).length).toBe(30);
  });

  it("planilha aberta no Excel: avisa, mantém pendente e grava quando fechar", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    await sinc.sincronizar();
    const arquivo = pasta.arquivo(`${EMPRESA_1.nome}.xlsx`);
    const antes = arquivo.conteudo;
    arquivo.travado = true;
    const emp = (await c.empresaAtiva())!;
    await c.inserirExtrato(emp.id!, [lanc(3, 35000, "PIX", "1")]);
    await sinc.sincronizar();
    expect(sinc.estado.situacao).toBe("arquivo-aberto");
    expect(sinc.estado.arquivosOcupados).toEqual([`${EMPRESA_1.nome}.xlsx`]);
    expect(sinc.estado.mensagem).toContain("Os dados já estão salvos");
    expect(arquivo.conteudo).toBe(antes); // o arquivo antigo não foi estragado
    expect((await c.resumoMes(emp.id!, "2026-11")).lancamentos).toBe(1); // dado seguro no banco

    arquivo.travado = false; // fechou o Excel
    await sinc.tentarDeNovo();
    expect(sinc.estado.situacao).toBe("ok");
    expect(arquivo.conteudo).not.toBe(antes);
  });

  it("sem permissão: avisa para reconectar e grava depois de reconectar", async () => {
    const { c, pasta, sinc } = await preparar();
    pasta.permissao = "prompt"; // o navegador esqueceu a autorização
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    await sinc.sincronizar();
    expect(sinc.estado.situacao).toBe("sem-permissao");
    expect(await estadoDaPasta(pasta.comoHandle())).toBe("sem-permissao");

    expect(await reconectarPasta(pasta.comoHandle())).toBe(true);
    await sinc.tentarDeNovo();
    expect(sinc.estado.situacao).toBe("ok");
    expect(pasta.nomes()).toContain(`${EMPRESA_2.nome}.xlsx`);
  });

  it("sem pasta escolhida: avisa", async () => {
    const c = await clinicaConfigurada();
    const sinc = new Sincronizador(c);
    await sinc.sincronizar();
    expect(sinc.estado.situacao).toBe("sem-pasta");
    expect(sinc.estado.pendente).toBe(true);
  });
});

describe("restaurar a partir do backup da pasta", () => {
  it("recupera tudo depois de apagar os dados do site", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    const [e1, e2] = await c.empresas();
    await c.inserirExtrato(e1!.id!, [lanc(3, 35000, "PIX", "1"), lanc(5, -18990, "BOLETO", "2")]);
    await c.inserirNota(e2!.id!, { nome: "Ana Teste", data: "2026-11-12", valorCentavos: 85000 }, "xml");
    await c.definirEmpresaAtiva(e2!.id!);
    await c.inserirNota(e2!.id!, { nome: "Bruno Teste", data: "2026-11-13", valorCentavos: 1000 }, "print");
    await sinc.sincronizar();
    const original = await exportarBackup(c.db);

    // "Apagar dados do site": banco novo e vazio; a pessoa escolhe a mesma pasta de novo
    const nova = novaClinica();
    expect(await nova.configurado()).toBe(false);
    await guardarPasta(nova, pasta.comoHandle(), "local");
    const backups = await listarBackupsDaPasta(pasta.comoHandle());
    expect(backups[0]?.tipo).toBe("auto");
    await restaurarDaPasta(nova, pasta.comoHandle(), backups[0]!.nome);

    const restaurado = await exportarBackup(nova.db);
    expect(restaurado.empresas).toEqual(original.empresas);
    expect(restaurado.extrato).toEqual(original.extrato);
    expect(restaurado.notas).toEqual(original.notas);
    expect((await nova.empresaAtiva())?.id).toBe(e2!.id);
    expect(await nova.preferencia("pasta")).toBeTruthy(); // a lembrança da pasta não foi apagada
  });

  it("antes de restaurar por cima de dados existentes, guarda o estado atual", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    await sinc.sincronizar();
    const [primeiro] = await listarBackupsDaPasta(pasta.comoHandle());
    const emp = (await c.empresaAtiva())!;
    await c.inserirExtrato(emp.id!, [lanc(3, 100, "A", "1")]);
    await sinc.sincronizar();

    await restaurarDaPasta(c, pasta.comoHandle(), primeiro!.nome);
    expect((await c.resumoMes(emp.id!, "2026-11")).lancamentos).toBe(0);
    const tipos = (await listarBackupsDaPasta(pasta.comoHandle())).map((b) => b.tipo);
    expect(tipos).toContain("antes-de-restaurar");
  });

  it("arquivo danificado não apaga nada", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    await sinc.sincronizar();
    const backups = await pasta.getDirectoryHandle(SUBPASTA_BACKUPS);
    const nome = "clinica-backup_manual_2026-01-01_000000-000.json";
    const arq = await backups.getFileHandle(nome, { create: true });
    const w = await arq.createWritable();
    await w.write("{ quebrado");
    await w.close();
    await expect(restaurarDaPasta(c, pasta.comoHandle(), nome)).rejects.toThrow("não é um backup");
    expect(await c.configurado()).toBe(true);
  });
});

describe("encontrar backups", () => {
  it("acha na subpasta Backups ou direto na pasta escolhida (cópia no pendrive)", async () => {
    const { c, pasta, sinc } = await preparar();
    await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
    await sinc.sincronizar();
    const naTrabalho = await encontrarBackups(pasta.comoHandle());
    expect(naTrabalho.dentroDe).toBe(SUBPASTA_BACKUPS);
    expect(naTrabalho.backups).toHaveLength(1);

    const subpastaBackups = (await pasta.getDirectoryHandle(SUBPASTA_BACKUPS)) as unknown as PastaFalsa;
    const direto = await encontrarBackups(subpastaBackups.comoHandle());
    expect(direto.dentroDe).toBeNull();
    expect(direto.backups).toHaveLength(1);

    const nova = novaClinica();
    await restaurarDaPasta(nova, subpastaBackups.comoHandle(), direto.backups[0]!.nome, { dentroDe: null });
    expect(await nova.configurado()).toBe(true);
  });

  it("pasta sem backups", async () => {
    expect((await encontrarBackups(new PastaFalsa().comoHandle())).backups).toEqual([]);
  });
});
