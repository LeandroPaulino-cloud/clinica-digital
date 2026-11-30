// Ponta a ponta no Edge: primeiro uso, dados depois de fechar e abrir, funcionamento sem internet,
// restaurar depois de apagar os dados e nenhuma conexão para fora do site (LGPD).
//
// A janela "Escolher pasta" do Windows não pode ser automatizada. No lugar dela, os testes usam
// uma pasta interna do navegador (OPFS), que tem a mesma API de arquivos que a pasta real.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type BrowserContext, chromium, expect, type Page, test } from "@playwright/test";

import { apagarPerfil } from "./ajuda";

const URL_APP = "http://localhost:4174/clinica-digital/";

const PASTA_FALSA = () => {
  window.showDirectoryPicker = async () => {
    const raiz = await navigator.storage.getDirectory();
    return raiz.getDirectoryHandle("Planilhas Clinica", { create: true });
  };
};

async function abrir(perfil: string, offline = false): Promise<{ contexto: BrowserContext; pagina: Page; externos: string[] }> {
  const contexto = await chromium.launchPersistentContext(perfil, {
    channel: "msedge", locale: "pt-BR", viewport: { width: 1280, height: 900 }, offline,
  });
  await contexto.addInitScript(PASTA_FALSA);
  const externos: string[] = [];
  contexto.on("request", (r) => {
    const u = new URL(r.url());
    if (!["localhost", "127.0.0.1"].includes(u.hostname) && !["data:", "blob:"].includes(u.protocol)) externos.push(r.url());
  });
  const pagina = contexto.pages()[0] ?? (await contexto.newPage());
  await pagina.goto(URL_APP);
  return { contexto, pagina, externos };
}

async function esperarModoOffline(pagina: Page) {
  // espera o service worker assumir a página (é ele que faz o app abrir sem internet)
  await pagina.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 60_000 });
  await pagina.waitForFunction(async () => (await caches.keys()).some((k) => k.includes("precache")), null,
    { timeout: 60_000 });
}

async function arquivosDaPasta(pagina: Page): Promise<string[]> {
  return pagina.evaluate(async () => {
    const pasta = await (await navigator.storage.getDirectory()).getDirectoryHandle("Planilhas Clinica");
    const nomes: string[] = [];
    for await (const item of (pasta as FileSystemDirectoryHandle).values()) nomes.push(item.name);
    return nomes.sort();
  });
}

test("primeiro uso, fechar e abrir, sem internet e restaurar da pasta", async () => {
  const perfil = mkdtempSync(join(tmpdir(), "clinica-edge-"));
  try {
    // ---------------------------------------------------------------- 1) primeiro uso
    let { contexto, pagina, externos } = await abrir(perfil);
    await expect(pagina.getByRole("heading", { name: "Bem-vindo à Clínica Digital!" })).toBeVisible();
    await pagina.getByRole("button", { name: "Começar" }).click();
    await pagina.getByLabel("Nome da empresa").nth(0).fill("Consultório Exemplo Centro");
    await pagina.getByLabel("CNPJ (pode digitar só os números)").nth(0).fill("11222333000181");
    await pagina.getByLabel("Nome da empresa").nth(1).fill("Consultório Exemplo Norte");
    await pagina.getByLabel("CNPJ (pode digitar só os números)").nth(1).fill("45287196000185");
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await expect(pagina.getByRole("heading", { name: "Onde guardar as planilhas e os backups?" })).toBeVisible();
    await pagina.getByRole("button", { name: "Escolher pasta neste computador" }).click();

    await expect(pagina.getByText("Empresa ativa")).toBeVisible();
    await expect(pagina.locator(".contexto")).toContainText("Consultório Exemplo Centro");
    await expect(pagina.locator(".contexto")).toContainText("CNPJ 11.222.333/0001-81");
    await expect.poll(() => arquivosDaPasta(pagina), { timeout: 30_000 })
      .toEqual(["Backups", "Consultório Exemplo Centro.xlsx", "Consultório Exemplo Norte.xlsx"]);

    // troca de empresa: faixa muda de cor, mostra o nome e o botão fica marcado
    const corAntes = await pagina.locator(".linha-empresa").evaluate((el) => getComputedStyle(el).backgroundColor);
    await pagina.getByRole("button", { name: /Consultório Exemplo Norte, CNPJ/ }).click();
    await expect(pagina.locator(".contexto")).toContainText("Consultório Exemplo Norte");
    await expect(pagina.getByRole("button", { name: /Consultório Exemplo Norte, CNPJ.*empresa ativa/ }))
      .toHaveAttribute("aria-pressed", "true");
    expect(await pagina.locator(".linha-empresa").evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(corAntes);
    await expect(pagina.getByRole("navigation", { name: "Menu principal" }).getByRole("button", { name: "Importar notas" }))
      .toBeVisible();

    // a política de segurança bloqueia qualquer envio para fora do site
    const bloqueado = await pagina.evaluate(async () => {
      try { await fetch("https://example.com/coletar", { method: "POST", body: "teste" }); return false; } catch { return true; }
    });
    expect(bloqueado).toBe(true);

    await esperarModoOffline(pagina);
    expect(externos).toEqual([]);
    await contexto.close();

    // ---------------------------------------------------------------- 2) fechar e abrir SEM INTERNET
    ({ contexto, pagina, externos } = await abrir(perfil, true));
    await expect(pagina.locator(".contexto")).toContainText("Consultório Exemplo Norte"); // dados e empresa ativa mantidos
    await expect(pagina.getByRole("heading", { name: /Resumo de/ })).toBeVisible();

    // o leitor de imagens também funciona sem internet (motor e modelo servidos pelo próprio app)
    await pagina.getByRole("button", { name: "Configurações" }).click();
    await pagina.getByRole("button", { name: "Testar o leitor de imagens" }).click();
    await expect(pagina.getByText(/Leitor de imagens funcionando/)).toBeVisible({ timeout: 90_000 });
    // o leitor OCRia-nano-1 (motor e modelo do cache do app) também funciona sem internet
    await expect(pagina.getByText(/Leitor de prints da lista \(OCRia-nano-1\) funcionando/)).toBeVisible();
    expect(externos).toEqual([]);

    // ---------------------------------------------------------------- 3) "apagar os dados do site" (só o banco)
    await pagina.evaluate(() => new Promise<void>((ok, erro) => {
      const r = indexedDB.deleteDatabase("clinica-digital");
      r.onsuccess = () => ok();
      r.onerror = () => erro(r.error);
      r.onblocked = () => ok();
    }));
    await contexto.close();

    ({ contexto, pagina, externos } = await abrir(perfil, true));
    await expect(pagina.getByRole("heading", { name: "Bem-vindo à Clínica Digital!" })).toBeVisible();
    await pagina.getByRole("button", { name: "Restaurar a partir do backup da pasta" }).click();
    await pagina.getByRole("button", { name: /Escolher a pasta de trabalho/ }).click();
    await expect(pagina.getByText(/Backups encontrados em/)).toBeVisible();
    await pagina.getByRole("button", { name: /Restaurar o backup escolhido/ }).click();
    await pagina.getByRole("dialog").getByRole("button", { name: "Sim, restaurar" }).click();

    await expect(pagina.locator(".contexto")).toContainText("Consultório Exemplo Norte", { timeout: 30_000 });
    await expect(pagina.getByRole("button", { name: /Consultório Exemplo Centro, CNPJ 11.222.333\/0001-81/ })).toBeVisible();
    expect(externos).toEqual([]);
    await contexto.close();
  } finally {
    apagarPerfil(perfil);
  }
});

test("navegador não suportado vê o aviso", async ({ browser }) => {
  const contexto = await browser.newContext({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
  });
  const pagina = await contexto.newPage();
  await pagina.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
  });
  await pagina.goto(URL_APP);
  await expect(pagina.getByRole("heading", { name: /Abra a Clínica Digital no Microsoft Edge ou no Google Chrome/ }))
    .toBeVisible();
  await contexto.close();
});
