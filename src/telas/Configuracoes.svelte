<!-- Configurações: empresas, pasta de trabalho, backups, armazenamento e teste do leitor de imagens. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import EscolherPasta from "../componentes/EscolherPasta.svelte";
  import FormEmpresas from "../componentes/FormEmpresas.svelte";
  import RestaurarBackup from "../componentes/RestaurarBackup.svelte";
  import { app, clinica, irPara, recarregarEmpresas, recarregarPasta, sincronizador } from "../estado.svelte";
  import { testarLeitor } from "../ocr/ocr";
  import { guardarPasta, pastaGuardada, type TipoPasta } from "../pasta/pasta";
  import { gravarBackupNaPasta } from "../pasta/sincronizar";
  import { pedirArmazenamentoPersistente } from "../plataforma/armazenamento";

  let pasta = $state<FileSystemDirectoryHandle | null>(null);
  let trocandoPasta = $state(false);
  let testeOcr = $state<{ rodando: boolean; resultado: string; ok: boolean | null }>({ rodando: false, resultado: "", ok: null });

  onMount(async () => {
    pasta = await pastaGuardada(clinica);
    if (!pasta) trocandoPasta = true;
  });

  async function salvarEmpresas(dados: { nome: string; cnpj: string }[]) {
    await clinica.salvarEmpresas(dados);
    await recarregarEmpresas();
    avisar("Empresas salvas.", "sucesso");
  }

  async function novaPasta(p: FileSystemDirectoryHandle, tipo: TipoPasta) {
    await guardarPasta(clinica, p, tipo);
    pasta = p;
    trocandoPasta = false;
    await recarregarPasta();
    await sincronizador.sincronizar();
    avisar(`Pronto: as planilhas agora ficam na pasta “${p.name}”.`, "sucesso");
  }

  async function backupAgora() {
    if (!pasta || app.estadoPasta !== "ok") {
      avisar("Primeiro reconecte ou escolha a pasta de trabalho.", "erro");
      return;
    }
    try {
      await gravarBackupNaPasta(clinica, pasta, "manual");
      avisar("Backup feito na subpasta “Backups”.", "sucesso");
    } catch (e) {
      console.error(e);
      avisar("Não foi possível gravar o backup na pasta.", "erro");
    }
  }

  async function restaurou() {
    await recarregarEmpresas();
    await recarregarPasta();
    await sincronizador.sincronizar();
    irPara("inicio");
  }

  async function pedirPersistencia() {
    app.persistente = await pedirArmazenamentoPersistente();
    avisar(app.persistente ? "O navegador vai guardar os dados do app." : "O navegador não aceitou agora. Instale o app (ícone na barra de endereço) e tente de novo.",
      app.persistente ? "sucesso" : "info", 10);
  }

  async function testarOcr() {
    testeOcr = { rodando: true, resultado: "Lendo a imagem de teste…", ok: null };
    try {
      const r = await testarLeitor();
      testeOcr = { rodando: false, ok: r.ok, resultado: r.ok
        ? `Leitor de imagens funcionando. Confiança da leitura: ${Math.round(r.confianca)}% (em ${r.segundos.toFixed(1)} s).`
        : "A leitura de teste não reconheceu o texto esperado." };
    } catch (e) {
      console.error(e);
      testeOcr = { rodando: false, ok: false, resultado: "O leitor de imagens não funcionou neste navegador." };
    }
  }
</script>

<div class="conteudo">
  <h1>Configurações</h1>

  <section class="coluna" aria-labelledby="cfg-empresas">
    <h2 id="cfg-empresas">Empresas</h2>
    <p class="suave">O app trabalha com exatamente 2 empresas. Corrija aqui o nome ou o CNPJ, se precisar.</p>
    <FormEmpresas iniciais={app.empresas} textoBotao="Salvar empresas" aoSalvar={salvarEmpresas} />
  </section>

  <section class="coluna" aria-labelledby="cfg-pasta">
    <h2 id="cfg-pasta">Pasta de trabalho</h2>
    <AvisoPasta />
    {#if pasta}
      <p style="font-size: 1.1rem">Pasta atual: <strong>{pasta.name}</strong>
        ({app.tipoPasta === "onedrive" ? "no OneDrive" : app.tipoPasta === "local" ? "só neste computador" : "tipo não informado"}).
        Ela tem uma planilha de cada empresa e a subpasta “Backups”.</p>
    {/if}
    <div style="display: flex; gap: 16px; flex-wrap: wrap">
      <button type="button" class="botao" onclick={backupAgora}><span class="icone" aria-hidden="true">💾</span> Fazer backup agora</button>
      {#if pasta}
        <button type="button" class="botao secundario" aria-expanded={trocandoPasta} onclick={() => (trocandoPasta = !trocandoPasta)}>
          Trocar de pasta
        </button>
      {/if}
    </div>
    {#if trocandoPasta}<EscolherPasta aoEscolher={novaPasta} />{/if}
  </section>

  <section class="coluna" aria-labelledby="cfg-restaurar">
    <h2 id="cfg-restaurar">Restaurar a partir do backup da pasta</h2>
    <p class="suave">Volta os dados do app para como estavam no momento do backup. Antes de restaurar, o estado atual é
      guardado como “Antes de restaurar” (dá para desfazer).</p>
    <RestaurarBackup pastaTrabalho={app.estadoPasta === "ok" ? pasta : null} aoRestaurar={restaurou} />
  </section>

  <section class="coluna" aria-labelledby="cfg-armazenamento">
    <h2 id="cfg-armazenamento">Guarda dos dados no navegador</h2>
    {#if app.persistente}
      <p>✓ O navegador vai guardar os dados do app (armazenamento persistente ligado).</p>
    {:else}
      <p>O navegador ainda pode apagar os dados do app se o disco ficar cheio. O backup na pasta protege mesmo assim.</p>
      <div><button type="button" class="botao secundario" onclick={pedirPersistencia}>Pedir para o navegador guardar os dados</button></div>
    {/if}
  </section>

  <section class="coluna" aria-labelledby="cfg-ocr">
    <h2 id="cfg-ocr">Verificar o leitor de imagens</h2>
    <p class="suave">Lê uma imagem de exemplo (com dados fictícios) para conferir se o leitor de prints funciona neste computador.</p>
    <div><button type="button" class="botao secundario" disabled={testeOcr.rodando} onclick={testarOcr}>Testar o leitor de imagens</button></div>
    {#if testeOcr.resultado}
      <p role="status" style:color={testeOcr.ok === false ? "var(--erro)" : testeOcr.ok ? "var(--sucesso)" : undefined}
        style="font-weight: 700">{testeOcr.ok ? "✓ " : testeOcr.ok === false ? "✗ " : ""}{testeOcr.resultado}</p>
    {/if}
  </section>

  <section class="coluna" aria-labelledby="cfg-sobre">
    <h2 id="cfg-sobre">Sobre</h2>
    <p>Clínica Digital, versão {__VERSAO__}. Todos os dados ficam neste computador (no navegador e na pasta de
      trabalho). O app não envia dados para a internet e não tem propaganda nem rastreamento.</p>
  </section>
</div>
