<!-- Campo de escolha (lista suspensa) com o mesmo jeito dos outros campos: "Confira" em amarelo e o erro embaixo. -->
<script lang="ts" generics="T extends string">
  let { id, rotulo, valor = $bindable(), opcoes, vazio = "Escolha…", confira = "", erro = "", aoEditar }: {
    id: string;
    rotulo: string;
    valor: T | "";
    opcoes: readonly { valor: T; rotulo: string }[];
    /** Texto da opção vazia. */
    vazio?: string;
    confira?: string;
    erro?: string;
    aoEditar?: () => void;
  } = $props();

  const descricao = $derived([confira && `${id}-confira`, erro && `${id}-erro`].filter(Boolean).join(" ") || undefined);
</script>

<div class="campo" class:confira={!!confira}>
  <label for={id}>{rotulo}{#if confira} <span class="selo-confira">Confira</span>{/if}</label>
  {#if confira}<span class="motivo" id={`${id}-confira`}>{confira}</span>{/if}
  <select {id} bind:value={valor} aria-invalid={erro ? "true" : undefined} aria-describedby={descricao}
    onchange={() => aoEditar?.()}>
    <option value="">{vazio}</option>
    {#each opcoes as o (o.valor)}<option value={o.valor}>{o.rotulo}</option>{/each}
  </select>
  {#if erro}<span class="erro" id={`${id}-erro`}>{erro}</span>{/if}
</div>

<style>
  select[aria-invalid="true"] { border-color: var(--erro); box-shadow: 0 0 0 3px rgba(192, 38, 45, 0.12); }
</style>
