<!-- Área grande para escolher arquivos: botão (teclado) ou arrastar e soltar. Com `multiplos`, aceita vários. -->
<script lang="ts">
  let { aceita, textoBotao, dica, multiplos = false, aoEscolher, aoEscolherVarios }: {
    aceita: string;
    textoBotao: string;
    dica: string;
    multiplos?: boolean;
    aoEscolher?: (arquivo: File) => void;
    aoEscolherVarios?: (arquivos: File[]) => void;
  } = $props();

  let entrada: HTMLInputElement | undefined = $state();
  let arrastando = $state(false);

  function escolheu(lista: FileList | null | undefined) {
    const arquivos = [...(lista ?? [])];
    if (arquivos.length) {
      if (multiplos && aoEscolherVarios) aoEscolherVarios(arquivos);
      else aoEscolher?.(arquivos[0]!);
    }
    if (entrada) entrada.value = ""; // permite escolher o mesmo arquivo de novo
  }
</script>

<div
  class="zona"
  class:arrastando
  role="group"
  aria-label={textoBotao}
  ondragover={(e) => { e.preventDefault(); arrastando = true; }}
  ondragleave={() => (arrastando = false)}
  ondrop={(e) => { e.preventDefault(); arrastando = false; escolheu(e.dataTransfer?.files); }}
>
  <button type="button" class="botao grande" onclick={() => entrada?.click()}>
    <span class="icone" aria-hidden="true">📄</span> {textoBotao}
  </button>
  <p class="suave" style="margin: 0">{dica}</p>
  <input bind:this={entrada} type="file" accept={aceita} multiple={multiplos} class="escondido" tabindex="-1"
    aria-hidden="true" onchange={(e) => escolheu(e.currentTarget.files)} />
</div>

<style>
  .zona {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center;
    padding: 36px 24px; border: 3px dashed var(--borda); border-radius: var(--raio); background: var(--fundo-suave);
  }
  .zona.arrastando { border-color: var(--azul); background: #e6eef8; }
  .escondido { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
</style>
