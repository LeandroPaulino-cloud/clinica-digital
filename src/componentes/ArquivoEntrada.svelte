<!-- Área para escolher arquivos: arrastar e soltar, ou o botão. Com `multiplos`, aceita vários. -->
<script lang="ts">
  import Upload from "@lucide/svelte/icons/upload";

  let { aceita, textoBotao, dica, multiplos = false, aoEscolher, aoEscolherVarios }: {
    aceita: string;
    textoBotao: string;
    /** Formatos aceitos, por exemplo "Arquivo .ofx ou planilha .xlsx". */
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

<div class="zona" class:arrastando role="group" aria-label={textoBotao}
  ondragover={(e) => { e.preventDefault(); arrastando = true; }}
  ondragleave={() => (arrastando = false)}
  ondrop={(e) => { e.preventDefault(); arrastando = false; escolheu(e.dataTransfer?.files); }}>
  <span class="icone" aria-hidden="true"><Upload size={20} strokeWidth={1.75} /></span>
  <p class="titulo">Arraste {multiplos ? "os arquivos" : "o arquivo"} para cá</p>
  <p class="fraco formatos">{dica}</p>
  <button type="button" class="botao secundario" onclick={() => entrada?.click()}>{textoBotao}</button>
  <input bind:this={entrada} type="file" accept={aceita} multiple={multiplos} class="escondido" tabindex="-1"
    aria-hidden="true" onchange={(e) => escolheu(e.currentTarget.files)} />
</div>

<style>
  .zona {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center;
    padding: 28px 20px; border: 1.5px dashed var(--borda-forte); border-radius: var(--raio); background: var(--superficie-2);
    transition: border-color 0.12s, background-color 0.12s;
  }
  .zona.arrastando { border-color: var(--acento); background: var(--acento-suave); }
  .icone {
    width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; margin-bottom: 4px;
    background: var(--superficie); border: 1px solid var(--borda); color: var(--texto-2);
  }
  .titulo { margin: 0; font-weight: 600; }
  .formatos { margin: 0 0 8px; font-size: 13px; }
  .escondido { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
</style>
