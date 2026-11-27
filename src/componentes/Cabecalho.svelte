<!-- Cabeçalho de cada página: a empresa ativa (ponto da cor dela, nome e CNPJ), o título e as ações à direita. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
  import { app } from "../estado.svelte";

  let { titulo, subtitulo = "", acoes, elemento = $bindable(), duasEmpresas = false }: {
    titulo: string;
    /** O painel com as duas empresas somadas. */
    duasEmpresas?: boolean;
    subtitulo?: string;
    acoes?: Snippet;
    /** O título (h1), para receber o foco ao trocar de etapa. */
    elemento?: HTMLHeadingElement;
  } = $props();
</script>

<header class="cabecalho-pagina">
  <div class="titulos">
    {#if duasEmpresas}
      <p class="contexto">
        {#each app.empresas as e (e.id)}<span class="ponto" style:background={CORES_EMPRESA[e.posicao]} aria-hidden="true"></span>{/each}
        As duas empresas somadas <span class="separador" aria-hidden="true">·</span> {app.empresas.map((e) => e.nome).join(" + ")}
      </p>
    {:else if app.ativa}
      <p class="contexto">
        <span class="ponto" style:background={CORES_EMPRESA[app.ativa.posicao]} aria-hidden="true"></span>
        {app.ativa.nome} <span class="separador" aria-hidden="true">·</span> CNPJ {cnpjFormatado(app.ativa)}
      </p>
    {/if}
    <h1 bind:this={elemento} tabindex="-1">{titulo}</h1>
    {#if subtitulo}<p class="subtitulo">{subtitulo}</p>{/if}
  </div>
  {#if acoes}<div class="acoes">{@render acoes()}</div>{/if}
</header>

<style>
  .cabecalho-pagina { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .titulos { min-width: 0; }
  .contexto {
    display: flex; align-items: center; gap: 7px; margin: 0 0 4px; font-size: 12px; font-weight: 500;
    color: var(--texto-2);
  }
  .ponto { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .separador { color: var(--texto-3); }
  h1 { margin: 0; }
  .subtitulo { margin: 4px 0 0; color: var(--texto-2); }
  .acoes { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
</style>
