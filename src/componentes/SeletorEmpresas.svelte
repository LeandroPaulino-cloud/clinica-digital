<!-- As duas empresas lado a lado; um clique troca. A ativa tem borda azul e o ✓. -->
<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
  import type { Empresa } from "../dados/db";

  let { empresas, ativa, aoTrocar }: { empresas: Empresa[]; ativa: Empresa | null; aoTrocar: (e: Empresa) => void } = $props();
</script>

<div class="seletor" role="group" aria-label="Escolha a empresa">
  {#each empresas as e (e.id)}
    {@const eAtiva = ativa?.id === e.id}
    <button type="button" class="opcao-empresa" class:ativa={eAtiva} aria-pressed={eAtiva} data-empresa={e.posicao}
      aria-label={`${e.nome}, CNPJ ${cnpjFormatado(e)}${eAtiva ? ", empresa ativa" : ", clique para usar"}`}
      onclick={() => aoTrocar(e)}>
      <span class="ponto" style:background={CORES_EMPRESA[e.posicao]} aria-hidden="true"></span>
      <span class="textos"><span class="nome">{e.nome}</span><span class="cnpj">CNPJ {cnpjFormatado(e)}</span></span>
      <span class="marca" aria-hidden="true">{#if eAtiva}<Check size={16} strokeWidth={2.5} />{/if}</span>
    </button>
  {/each}
</div>

<style>
  .seletor { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 700px) { .seletor { grid-template-columns: 1fr; } }
  .opcao-empresa {
    display: flex; align-items: center; gap: 12px; text-align: left; padding: 12px 14px; cursor: pointer;
    background: var(--superficie); color: var(--texto); border: 1px solid var(--borda-forte); border-radius: var(--raio);
  }
  .opcao-empresa:hover { border-color: #b3bac5; }
  .opcao-empresa.ativa { border-color: var(--acento); box-shadow: 0 0 0 3px rgba(31, 95, 191, 0.14); }
  .ponto { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .textos { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nome { font-weight: 600; }
  .cnpj { font-size: 12px; color: var(--texto-2); font-variant-numeric: tabular-nums; }
  .marca {
    width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; flex: none;
    border: 1px solid var(--borda-forte); color: #fff;
  }
  .opcao-empresa.ativa .marca { background: var(--acento); border-color: var(--acento); }
</style>
