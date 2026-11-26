<!-- Restaurar a partir do backup da pasta: escolhe a pasta (ou usa a de trabalho), lista os backups e confirma. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import type { InfoBackup } from "../dados/backup";
  import { clinica } from "../estado.svelte";
  import { escolherPasta } from "../pasta/pasta";
  import { encontrarBackups, restaurarDaPasta } from "../pasta/sincronizar";
  import Confirmar from "./Confirmar.svelte";

  let { pastaTrabalho = null, aoRestaurar }: {
    pastaTrabalho?: FileSystemDirectoryHandle | null;
    /** `eraPastaDeTrabalho`: os backups estavam na subpasta "Backups" (a pasta escolhida é a de trabalho). */
    aoRestaurar: (origem: FileSystemDirectoryHandle, eraPastaDeTrabalho: boolean) => Promise<void>;
  } = $props();

  let origem = $state<FileSystemDirectoryHandle | null>(null);
  let dentroDe = $state<string | null>(null);
  let backups = $state<InfoBackup[]>([]);
  let escolhido = $state("");
  let procurou = $state(false);
  let confirmar: Confirmar | undefined = $state();

  async function carregar(pasta: FileSystemDirectoryHandle) {
    try {
      const achados = await encontrarBackups(pasta);
      origem = pasta;
      dentroDe = achados.dentroDe;
      backups = achados.backups;
      escolhido = backups[0]?.nome ?? "";
      procurou = true;
    } catch (e) {
      console.error(e);
      avisar("Não foi possível ler essa pasta. Se o navegador perguntar, clique em “Permitir”.", "erro", 10);
    }
  }

  async function escolherOutra() {
    try {
      const pasta = await escolherPasta();
      if (pasta) await carregar(pasta);
    } catch (e) {
      console.error(e);
      avisar("Não foi possível abrir essa pasta.", "erro");
    }
  }

  async function restaurar() {
    if (!origem || !escolhido) return;
    try {
      await restaurarDaPasta(clinica, origem, escolhido, { dentroDe, pastaTrabalho });
      await aoRestaurar(origem, dentroDe !== null);
      avisar("Backup restaurado. Os dados voltaram para como estavam naquele momento.", "sucesso", 10);
    } catch (e) {
      console.error(e);
      avisar(e instanceof Error ? e.message : "Não foi possível restaurar.", "erro", 12);
    }
  }

  const descricaoEscolhido = $derived(backups.find((b) => b.nome === escolhido)?.descricao ?? "");
</script>

<div class="coluna" style="gap: 16px">
  <div style="display: flex; gap: 16px; flex-wrap: wrap">
    {#if pastaTrabalho}
      <button type="button" class="botao" onclick={() => carregar(pastaTrabalho!)}>
        <span class="icone" aria-hidden="true">📂</span> Ver os backups da pasta de trabalho
      </button>
      <button type="button" class="botao secundario" onclick={escolherOutra}>Procurar em outra pasta (ex.: pendrive)…</button>
    {:else}
      <button type="button" class="botao grande" onclick={escolherOutra}>
        <span class="icone" aria-hidden="true">📂</span> Escolher a pasta de trabalho (a que tem as planilhas)
      </button>
    {/if}
  </div>

  {#if procurou && !backups.length}
    <p class="aviso erro" role="alert">Não encontrei backups na pasta “{origem?.name}”. Os backups ficam na subpasta
      “Backups”, dentro da pasta de trabalho. Escolha a pasta que tem as planilhas.</p>
  {:else if backups.length}
    <fieldset class="cartao coluna">
      <legend><h3 style="margin: 0">Backups encontrados em “{origem?.name}” (o mais recente primeiro)</h3></legend>
      <ul class="lista-backups">
        {#each backups.slice(0, 40) as b (b.nome)}
          <li><label><input type="radio" name="backup" value={b.nome} bind:group={escolhido} /> {b.descricao}</label></li>
        {/each}
      </ul>
      <div>
        <button type="button" class="botao grande" onclick={() => confirmar?.abrir()} disabled={!escolhido}>
          <span class="icone" aria-hidden="true">↩</span> Restaurar o backup escolhido
        </button>
      </div>
    </fieldset>
  {/if}
</div>

<Confirmar bind:this={confirmar} titulo="Restaurar este backup?" textoSim="Sim, restaurar" aoConfirmar={restaurar}>
  <p style="font-size: 1.1rem; font-weight: 700">{descricaoEscolhido}</p>
  <p>Os dados do app serão trocados pelos deste backup. Se já houver dados, uma cópia deles será guardada antes,
    como “Antes de restaurar”.</p>
</Confirmar>
