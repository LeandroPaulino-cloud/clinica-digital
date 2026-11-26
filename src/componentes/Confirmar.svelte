<!-- Pergunta de confirmação com <dialog> nativo (prende o foco do teclado e fecha com Esc). -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { titulo, textoSim, aoConfirmar, children }: {
    titulo: string; textoSim: string; aoConfirmar: () => void; children?: Snippet;
  } = $props();
  let dialogo: HTMLDialogElement | undefined = $state();

  export function abrir() { dialogo?.showModal(); }
  function sim() { dialogo?.close(); aoConfirmar(); }
</script>

<dialog bind:this={dialogo} aria-labelledby="titulo-confirmar">
  <div class="coluna" style="gap: 18px">
    <h2 id="titulo-confirmar">{titulo}</h2>
    {#if children}{@render children()}{/if}
    <div style="display: flex; gap: 16px; justify-content: flex-end; flex-wrap: wrap">
      <button type="button" class="botao secundario" onclick={() => dialogo?.close()}>Cancelar</button>
      <button type="button" class="botao" onclick={sim}>{textoSim}</button>
    </div>
  </div>
</dialog>
