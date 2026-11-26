<!-- As duas empresas lado a lado, como botões grandes. A ativa tem borda grossa e o selo "✓ ATIVA". -->
<script lang="ts">
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
  import type { Empresa } from "../dados/db";

  let { empresas, ativa, aoTrocar }: { empresas: Empresa[]; ativa: Empresa | null; aoTrocar: (e: Empresa) => void } = $props();
</script>

<div class="linha" role="group" aria-label="Escolha a empresa">
  {#each empresas as e (e.id)}
    {@const eAtiva = ativa?.id === e.id}
    <button
      type="button"
      class="empresa"
      class:ativa={eAtiva}
      style:border-color={eAtiva ? CORES_EMPRESA[e.posicao] : undefined}
      aria-pressed={eAtiva}
      aria-label={`${e.nome}, CNPJ ${cnpjFormatado(e)}${eAtiva ? ", empresa ativa" : ", clique para usar"}`}
      data-empresa={e.posicao}
      onclick={() => aoTrocar(e)}
    >
      <span class="marca" style:background={CORES_EMPRESA[e.posicao]} aria-hidden="true"></span>
      <span class="coluna" style="gap: 4px">
        {#if eAtiva}
          <span class="selo-ativa" style:background={CORES_EMPRESA[e.posicao]}>✓ ATIVA</span>
        {:else}
          <span class="dica">Clique para usar esta empresa</span>
        {/if}
        <span class="nome">{e.nome}</span>
        <span class="cnpj">CNPJ {cnpjFormatado(e)}</span>
      </span>
    </button>
  {/each}
</div>
