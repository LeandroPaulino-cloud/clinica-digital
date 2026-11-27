<!-- Escolha da pasta de trabalho: explica as duas opções em linguagem simples. A clínica escolhe. -->
<script lang="ts">
  import Cloud from "@lucide/svelte/icons/cloud";
  import Monitor from "@lucide/svelte/icons/monitor";
  import { avisar } from "../avisos.svelte";
  import { escolherPasta, estadoDaPasta, type TipoPasta } from "../pasta/pasta";

  let { aoEscolher }: { aoEscolher: (pasta: FileSystemDirectoryHandle, tipo: TipoPasta) => Promise<void> } = $props();
  let ocupado = $state(false);

  async function escolher(tipo: TipoPasta) {
    ocupado = true;
    try {
      const pasta = await escolherPasta();
      if (!pasta) return; // cancelou
      if ((await estadoDaPasta(pasta)) !== "ok") {
        avisar("O navegador não recebeu autorização para gravar nessa pasta. Escolha de novo e clique em “Editar arquivos”.", "erro", 12);
        return;
      }
      await aoEscolher(pasta, tipo);
    } catch (e) {
      console.error(e);
      avisar("Não foi possível usar essa pasta. Tente outra.", "erro");
    } finally {
      ocupado = false;
    }
  }
</script>

<div class="coluna" style="gap: 16px">
  <div class="opcoes">
    <section class="cartao opcao" aria-labelledby="op-onedrive">
      <h3 id="op-onedrive">Opção 1: pasta no OneDrive da clínica</h3>
      <ul>
        <li>O OneDrive guarda uma <strong>cópia na nuvem</strong> da Microsoft.</li>
        <li>Se o computador <strong>quebrar ou for roubado</strong>, as planilhas e os backups continuam lá.</li>
        <li>As planilhas têm nomes e CPFs de pacientes: use o OneDrive <strong>da clínica</strong>, não uma conta pessoal.</li>
      </ul>
      <button type="button" class="botao" disabled={ocupado} onclick={() => escolher("onedrive")}>
        <Cloud size={16} strokeWidth={2} aria-hidden="true" /> Escolher pasta no OneDrive
      </button>
    </section>
    <section class="cartao opcao" aria-labelledby="op-local">
      <h3 id="op-local">Opção 2: pasta só neste computador</h3>
      <ul>
        <li><strong>Nada vai para a internet.</strong></li>
        <li>Mas, se o computador quebrar, os dados podem se perder.</li>
        <li>Por isso, <strong>de vez em quando copie a pasta “Backups” para um pendrive</strong>. O app vai lembrar você uma vez por mês.</li>
      </ul>
      <button type="button" class="botao" disabled={ocupado} onclick={() => escolher("local")}>
        <Monitor size={16} strokeWidth={2} aria-hidden="true" /> Escolher pasta neste computador
      </button>
    </section>
  </div>

  <section class="cartao" aria-labelledby="como-escolher">
    <h3 id="como-escolher">Como escolher a pasta</h3>
    <ol>
      <li>Na janela que abrir, entre em <strong>Documentos</strong> (ou na pasta do <strong>OneDrive</strong>).</li>
      <li>Clique em <strong>Nova pasta</strong> e dê o nome <strong>Planilhas Clinica</strong>.</li>
      <li>Entre na pasta nova e clique em <strong>Selecionar pasta</strong>.</li>
      <li>Quando o navegador perguntar, clique em <strong>Editar arquivos</strong> (ou <strong>Permitir</strong>).</li>
    </ol>
    <p class="suave">Não dá para escolher a pasta Documentos inteira nem a Área de Trabalho: tem que ser uma pasta dentro delas.</p>
  </section>
</div>

<style>
  .opcao h3 { margin: 0; }
  .opcao ul { color: var(--texto-2); display: flex; flex-direction: column; gap: 4px; }
  .opcao button { align-self: flex-start; }
  ol { margin: 0 0 8px; padding-left: 1.2rem; color: var(--texto-2); display: flex; flex-direction: column; gap: 4px; }
</style>
