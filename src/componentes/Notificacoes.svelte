<script lang="ts">
  import { avisos, fecharAviso } from "../avisos.svelte";
</script>

<div class="notificacoes" role="status" aria-live="polite">
  {#each avisos as a (a.id)}
    <div class={`notificacao ${a.tipo}`}>
      <span>{a.texto}</span>
      <button type="button" onclick={() => fecharAviso(a.id)}>Fechar</button>
    </div>
  {/each}
</div>
