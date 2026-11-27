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
  .formas { border: 2px solid var(--borda-clara); border-radius: 12px; padding: 12px 16px 16px; margin: 0;
    display: flex; flex-direction: column; gap: 8px; }
  .formas legend { font-size: 1.05rem; font-weight: 700; padding: 0 6px; }
  .grade-formas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .forma {
    display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 14px; cursor: pointer;
    border: 2px solid var(--borda); border-radius: 10px; background: #fff; font-weight: 600;
  }
  .forma input { width: 24px; height: 24px; flex: none; }
  .forma.escolhida { border: 4px solid var(--azul); padding: 6px 12px; background: #e6eef8; }
</style>
