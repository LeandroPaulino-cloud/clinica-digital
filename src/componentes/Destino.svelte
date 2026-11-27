<!-- Para qual empresa vão os dados (com a cor dela) e o botão para trocar para a outra empresa. -->
<script lang="ts">
  import ArrowLeftRight from "@lucide/svelte/icons/arrow-left-right";
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app } from "../estado.svelte";

  let { aoTrocar }: { aoTrocar: (e: Empresa) => void } = $props();
  const outra = $derived(app.empresas.find((e) => e.id !== app.ativa?.id) ?? null);
</script>

<section class="destino" style:--cor={app.ativa ? CORES_EMPRESA[app.ativa.posicao] : undefined}
  aria-labelledby="titulo-destino">
  <span class="ponto" aria-hidden="true"></span>
  <h2 id="titulo-destino">Vai para a empresa: {app.ativa?.nome}
    <span class="cnpj">(CNPJ {app.ativa ? cnpjFormatado(app.ativa) : ""})</span></h2>
  {#if outra}
    <button type="button" class="botao secundario pequeno" onclick={() => aoTrocar(outra)}>
      <ArrowLeftRight size={14} aria-hidden="true" /> Trocar para {outra.nome}</button>
  {/if}
</section>

<style>
  .destino {
    display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; background: var(--superficie);
    border: 1px solid var(--borda); border-left: 4px solid var(--cor, var(--acento)); border-radius: 0 var(--raio) var(--raio) 0;
    box-shadow: var(--sombra-1);
  }
  .ponto { width: 10px; height: 10px; border-radius: 50%; background: var(--cor, var(--acento)); flex: none; }
  h2 { margin: 0; flex: 1 1 360px; font-size: 14px; }
  .cnpj { font-weight: 400; color: var(--texto-2); }
</style>
