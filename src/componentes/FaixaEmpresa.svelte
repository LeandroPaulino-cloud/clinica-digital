<!-- Faixa do topo, sempre visível: cor da empresa ativa E nome e CNPJ escritos (não depende só da cor). -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
  import type { Empresa } from "../dados/db";

  let { empresa, direita }: { empresa: Empresa | null; direita?: Snippet } = $props();
  const cor = $derived(empresa ? CORES_EMPRESA[empresa.posicao] : CORES_EMPRESA[1]);
</script>

<header class="faixa" style:background={cor}>
  <div role="status" aria-live="polite">
    {#if empresa}
      <div class="rotulo">Empresa ativa</div>
      <div class="nome">{empresa.nome}</div>
      <div class="cnpj">CNPJ {cnpjFormatado(empresa)}</div>
    {:else}
      <div class="nome">Clínica Digital</div>
      <div class="cnpj">Primeiro uso</div>
    {/if}
  </div>
  {#if direita}{@render direita()}{/if}
</header>
