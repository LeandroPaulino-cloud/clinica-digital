<!-- Aviso quando a pasta de trabalho não pôde ser atualizada. Os dados estão sempre salvos no app. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import { app, clinica, irPara, recarregarPasta, sincronizador } from "../estado.svelte";
  import { pastaGuardada, reconectarPasta } from "../pasta/pasta";
  import { pedirArmazenamentoPersistente } from "../plataforma/armazenamento";

  const situacao = $derived(app.estadoPasta === "sem-permissao" ? "sem-permissao" : app.sinc.situacao);

  async function reconectar() {
    const pasta = await pastaGuardada(clinica);
    if (pasta && (await reconectarPasta(pasta))) {
      await recarregarPasta();
      void pedirArmazenamentoPersistente().then((p) => { app.persistente = p; });
      await sincronizador.sincronizar();
      avisar("Pasta reconectada. As planilhas foram atualizadas.", "sucesso");
    } else {
      avisar("A pasta não foi reconectada. Clique de novo e escolha “Permitir” ou “Editar arquivos”.", "erro", 10);
    }
  }
</script>

{#if situacao === "sem-permissao"}
  <div class="aviso" role="region" aria-label="Pasta de trabalho">
    <p class="texto">O navegador precisa da sua autorização para usar a pasta <strong>{app.nomePasta}</strong> de novo.
      Os dados estão salvos.</p>
    <button type="button" class="botao grande" onclick={reconectar}>
      <span class="icone" aria-hidden="true">🔗</span> Reconectar pasta
    </button>
  </div>
{:else if situacao === "sem-pasta"}
  <div class="aviso" role="region" aria-label="Pasta de trabalho">
    <p class="texto">Falta escolher a pasta onde ficam as planilhas e os backups.</p>
    <button type="button" class="botao grande" onclick={() => irPara("configuracoes")}>Escolher a pasta</button>
  </div>
{:else if situacao === "arquivo-aberto" || situacao === "erro"}
  <div class="aviso" class:erro={situacao === "erro"} role="region" aria-label="Pasta de trabalho">
    <p class="texto">{app.sinc.mensagem}</p>
    <button type="button" class="botao" onclick={() => sincronizador.sincronizar()}>Tentar de novo</button>
  </div>
{/if}
