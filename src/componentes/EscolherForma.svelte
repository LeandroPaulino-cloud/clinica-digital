<!-- Forma de pagamento: opções grandes (botões de rádio), com o destaque "Confira" e o erro, como os outros campos. -->
<script lang="ts">
  import { FORMAS_PAGAMENTO, type FormaPagamento } from "../regras/nota_texto";

  let { valor = $bindable(""), confira = "", erro = "", prefixo = "forma", aoEditar }: {
    valor?: FormaPagamento | "";
    confira?: string;
    erro?: string;
    /** Começo dos ids (a primeira opção é `${prefixo}-0`, para receber o foco quando falta escolher). */
    prefixo?: string;
    aoEditar?: () => void;
  } = $props();

  const descricao = $derived(`${confira ? `${prefixo}-confira` : `${prefixo}-dica`}${erro ? ` ${prefixo}-erro` : ""}`);
</script>

<fieldset class="formas" class:confira={!!confira} aria-describedby={descricao}>
  <legend>Forma de pagamento{#if confira} <span class="selo-confira">Confira</span>{/if}</legend>
  {#if confira}
    <span class="motivo" id={`${prefixo}-confira`}>{confira}</span>
  {:else}
    <span class="suave" id={`${prefixo}-dica`}>A nota quase nunca diz a forma de pagamento: escolha uma.</span>
  {/if}
  <div class="grade-formas">
    {#each FORMAS_PAGAMENTO as f, i (f)}
      <label class="forma" class:escolhida={valor === f}>
        <input type="radio" name={prefixo} id={`${prefixo}-${i}`} value={f} bind:group={valor}
          onchange={() => aoEditar?.()} />
        {f}
      </label>
    {/each}
  </div>
  {#if erro}<span class="erro" id={`${prefixo}-erro`}>{erro}</span>{/if}
</fieldset>

<style>
  .formas { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
  .formas.confira { padding: 10px 12px; }
  .formas legend { font-size: 13px; font-weight: 600; padding: 0; margin-bottom: 2px; }
  .formas > .suave { font-size: 12px; color: var(--texto-3); }
  .grade-formas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .forma {
    display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 6px 10px; cursor: pointer; font-size: 13px;
    border: 1px solid var(--borda-forte); border-radius: var(--raio-p); background: var(--superficie); font-weight: 500;
  }
  .forma:hover { border-color: #b3bac5; }
  .forma input { width: 15px; height: 15px; flex: none; margin: 0; accent-color: var(--acento); }
  .forma.escolhida { border-color: var(--acento); background: var(--acento-suave); color: var(--acento-texto);
    box-shadow: 0 0 0 1px var(--acento); }
</style>
