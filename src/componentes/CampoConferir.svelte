<!-- Campo da conferência da nota: destaque amarelo com "Confira" quando a leitura ficou duvidosa, e o erro embaixo.
     O motivo, a dica e o erro ficam ligados ao campo (o leitor de tela lê junto). -->
<script lang="ts">
  let { id, rotulo, valor = $bindable(""), confira = "", erro = "", dica = "", teclado = "text", aoEditar, aoSair }: {
    id: string;
    rotulo: string;
    valor?: string;
    confira?: string;
    erro?: string;
    dica?: string;
    teclado?: "text" | "numeric" | "decimal";
    aoEditar?: () => void;
    aoSair?: () => void;
  } = $props();

  const descricao = $derived([confira && `${id}-confira`, dica && `${id}-dica`, erro && `${id}-erro`]
    .filter(Boolean).join(" ") || undefined);
</script>

<div class="campo" class:confira={!!confira}>
  <label for={id}>{rotulo}{#if confira} <span class="selo-confira">Confira</span>{/if}</label>
  {#if confira}<span class="motivo" id={`${id}-confira`}>{confira}</span>{/if}
  <input {id} type="text" inputmode={teclado} autocomplete="off" spellcheck="false" bind:value={valor}
    aria-invalid={erro ? "true" : undefined} aria-describedby={descricao}
    oninput={() => aoEditar?.()} onblur={() => aoSair?.()} />
  {#if dica}<span class="suave" id={`${id}-dica`}>{dica}</span>{/if}
  {#if erro}<span class="erro" id={`${id}-erro`}>{erro}</span>{/if}
</div>
