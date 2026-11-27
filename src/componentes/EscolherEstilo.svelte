<!-- Botões lado a lado para escolher uma opção (o estilo de um gráfico, o período, a empresa). Com ícone, o botão mostra
     só o ícone e o nome aparece ao passar o mouse (e é lido pelo leitor de tela). -->
<script lang="ts" generics="T extends string | number">
  import type { Component } from "svelte";

  let { opcoes, valor = $bindable(), rotulo, aoEscolher }: {
    opcoes: readonly { valor: T; rotulo: string; icone?: Component }[];
    valor: T;
    /** Nome do grupo, para leitores de tela ("Estilo do gráfico de faturamento"). */
    rotulo: string;
    aoEscolher?: (v: T) => void;
  } = $props();
</script>

<div class="alternar" role="group" aria-label={rotulo}>
  {#each opcoes as o (o.valor)}
    <button type="button" aria-pressed={valor === o.valor} class:so-icone={!!o.icone}
      title={o.icone ? o.rotulo : undefined} aria-label={o.icone ? o.rotulo : undefined}
      onclick={() => { valor = o.valor; aoEscolher?.(o.valor); }}>
      {#if o.icone}<o.icone size={16} strokeWidth={1.9} aria-hidden="true" />{:else}{o.rotulo}{/if}</button>
  {/each}
</div>

<style>
  .alternar { display: inline-flex; padding: 2px; background: #eef0f3; border-radius: var(--raio-p); flex: none; }
  .alternar button {
    height: 28px; padding: 0 11px; border: 0; border-radius: 6px; background: transparent; color: var(--texto-2);
    font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap;
  }
  .alternar button:hover { color: var(--texto); }
  .alternar button.so-icone { width: 32px; padding: 0; display: grid; place-items: center; }
  .alternar button[aria-pressed="true"] { background: #fff; color: var(--texto); box-shadow: var(--sombra-1); }
  .alternar button:focus-visible { outline: 2px solid var(--foco); outline-offset: 1px; }
</style>
