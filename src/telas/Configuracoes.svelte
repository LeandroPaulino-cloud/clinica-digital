<!-- Configurações: empresas, pasta de trabalho, backups, armazenamento e teste do leitor de imagens. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import DatabaseBackup from "@lucide/svelte/icons/database-backup";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import ShieldCheck from "@lucide/svelte/icons/shield-check";
  import EscolherPasta from "../componentes/EscolherPasta.svelte";
  import FormEmpresas from "../componentes/FormEmpresas.svelte";
  import RestaurarBackup from "../componentes/RestaurarBackup.svelte";
  import { app, clinica, irPara, recarregarEmpresas, recarregarPasta, sincronizador } from "../estado.svelte";
  import { testarLeitor, testarLeitorOcria } from "../ocr/ocr";
  import { guardarPasta, pastaGuardada, type TipoPasta } from "../pasta/pasta";
  import { gravarBackupNaPasta } from "../pasta/sincronizar";
  import { pedirArmazenamentoPersistente } from "../plataforma/armazenamento";

  let pasta = $state<FileSystemDirectoryHandle | null>(null);
  let trocandoPasta = $state(false);
  let testeOcr = $state<{ rodando: boolean; resultado: string; ok: boolean | null }>({ rodando: false, resultado: "", ok: null });

  onMount(async () => {
    pasta = await pastaGuardada(clinica);
    if (!pasta) trocandoPasta = true;
  });

  async function salvarEmpresas(dados: { nome: string; cnpj: string }[]) {
    await clinica.salvarEmpresas(dados);
    await recarregarEmpresas();
    avisar("Empresas salvas.", "sucesso");
  }

  async function novaPasta(p: FileSystemDirectoryHandle, tipo: TipoPasta) {
    await guardarPasta(clinica, p, tipo);
    pasta = p;
    trocandoPasta = false;
    await recarregarPasta();
    await sincronizador.sincronizar();
    avisar(`Pronto: as planilhas agora ficam na pasta “${p.name}”.`, "sucesso");
  }

  async function backupAgora() {
    if (!pasta || app.estadoPasta !== "ok") {
      avisar("Primeiro reconecte ou escolha a pasta de trabalho.", "erro");
      return;
    }
    try {
      await gravarBackupNaPasta(clinica, pasta, "manual");
      avisar("Backup feito na subpasta “Backups”.", "sucesso");
    } catch (e) {
      console.error(e);
      avisar("Não foi possível gravar o backup na pasta.", "erro");
    }
  }

  async function restaurou() {
    await recarregarEmpresas();
    await recarregarPasta();
    await sincronizador.sincronizar();
    irPara("inicio");
  }

  async function pedirPersistencia() {
    app.persistente = await pedirArmazenamentoPersistente();
    avisar(app.persistente ? "O navegador vai guardar os dados do app." : "O navegador não aceitou agora. Instale o app (ícone na barra de endereço) e tente de novo.",
      app.persistente ? "sucesso" : "info", 10);
  }

  async function testarOcr() {
    testeOcr = { rodando: true, resultado: "Lendo a imagem de teste…", ok: null };
    try {
      const r = await testarLeitor();
      const n = await testarLeitorOcria().catch((e: unknown) => { console.error(e); return null; });
      const novo = n?.ok ? ` Leitor de prints da lista (OCRia-nano-1) funcionando (em ${n.segundos.toFixed(1)} s).`
        : " O leitor de prints da lista (OCRia-nano-1) não funcionou: os prints vão ser lidos só pelo leitor reserva.";
      testeOcr = { rodando: false, ok: r.ok, resultado: r.ok
        ? `Leitor de imagens funcionando. Confiança da leitura: ${Math.round(r.confianca)}% (em ${r.segundos.toFixed(1)} s).${novo}`
        : "A leitura de teste não reconheceu o texto esperado." };
    } catch (e) {
      console.error(e);
      testeOcr = { rodando: false, ok: false, resultado: "O leitor de imagens não funcionou neste navegador." };
    }
  }
</script>

<div class="conteudo">
  <Cabecalho titulo="Configurações" />

  <div class="cartao ajustes">
    <section class="ajuste" aria-labelledby="cfg-empresas">
      <div class="explica">
        <h2 id="cfg-empresas">Empresas</h2>
        <p>O app trabalha com exatamente duas empresas. Corrija aqui o nome ou o CNPJ, se precisar.</p>
      </div>
      <div class="controle"><FormEmpresas iniciais={app.empresas} textoBotao="Salvar empresas" aoSalvar={salvarEmpresas} /></div>
    </section>

    <section class="ajuste" aria-labelledby="cfg-pasta">
      <div class="explica">
        <h2 id="cfg-pasta">Pasta de trabalho</h2>
        <p>Onde ficam a planilha de cada empresa e a subpasta “Backups”.</p>
      </div>
      <div class="controle coluna">
        <AvisoPasta />
        {#if pasta}
          <div class="pasta-atual">
            <FolderOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            <div><strong>{pasta.name}</strong>
              <span class="fraco">{app.tipoPasta === "onedrive" ? "No OneDrive" : app.tipoPasta === "local"
                ? "Só neste computador" : "Tipo não informado"}</span></div>
          </div>
        {/if}
        <div class="botoes">
          <button type="button" class="botao" onclick={backupAgora}>
            <DatabaseBackup size={16} strokeWidth={2} aria-hidden="true" /> Fazer backup agora</button>
          {#if pasta}
            <button type="button" class="botao secundario" aria-expanded={trocandoPasta}
              onclick={() => (trocandoPasta = !trocandoPasta)}>Trocar de pasta</button>
          {/if}
        </div>
        {#if trocandoPasta}<EscolherPasta aoEscolher={novaPasta} />{/if}
      </div>
    </section>

    <section class="ajuste" aria-labelledby="cfg-restaurar">
      <div class="explica">
        <h2 id="cfg-restaurar">Restaurar a partir do backup da pasta</h2>
        <p>Volta os dados do app para como estavam no momento do backup. Antes, o estado atual é guardado como “Antes de
          restaurar” (dá para desfazer).</p>
      </div>
      <div class="controle"><RestaurarBackup pastaTrabalho={app.estadoPasta === "ok" ? pasta : null} aoRestaurar={restaurou} /></div>
    </section>

    <section class="ajuste" aria-labelledby="cfg-armazenamento">
      <div class="explica">
        <h2 id="cfg-armazenamento">Guarda dos dados no navegador</h2>
        <p>Pede ao navegador para não apagar os dados do app quando o disco ficar cheio.</p>
      </div>
      <div class="controle">
        {#if app.persistente}
          <p class="estado-ok"><ShieldCheck size={16} strokeWidth={2} aria-hidden="true" /> Armazenamento persistente ligado.</p>
        {:else}
          <p class="suave">O navegador ainda pode apagar os dados se o disco ficar cheio. O backup na pasta protege mesmo assim.</p>
          <button type="button" class="botao secundario" onclick={pedirPersistencia}>Pedir para o navegador guardar os dados</button>
        {/if}
      </div>
    </section>

    <section class="ajuste" aria-labelledby="cfg-ocr">
      <div class="explica">
        <h2 id="cfg-ocr">Leitor de imagens</h2>
        <p>Lê uma imagem de exemplo (com dados fictícios) para conferir se a leitura de prints funciona neste computador.</p>
      </div>
      <div class="controle">
        <button type="button" class="botao secundario" disabled={testeOcr.rodando} onclick={testarOcr}>Testar o leitor de imagens</button>
        {#if testeOcr.resultado}
          <p role="status" class="resultado-ocr" class:ok={testeOcr.ok} class:falhou={testeOcr.ok === false}>
            {testeOcr.ok ? "✓ " : testeOcr.ok === false ? "✗ " : ""}{testeOcr.resultado}</p>
        {/if}
      </div>
    </section>

    <section class="ajuste" aria-labelledby="cfg-sobre">
      <div class="explica">
        <h2 id="cfg-sobre">Sobre</h2>
        <p>Clínica Digital, versão {__VERSAO__}.</p>
      </div>
      <div class="controle">
        <p class="suave">Todos os dados ficam neste computador (no navegador e na pasta de trabalho). O app não envia dados
          para a internet e não tem propaganda nem rastreamento.</p>
        <p class="suave creditos">Leitura dos prints da lista de notas: modelo
          <a href="https://huggingface.co/llamaindex/OCRia-nano-1" target="_blank" rel="noopener noreferrer">OCRia-nano-1</a>
          da LlamaIndex, Inc. (versão 1.0.0, sem modificações), sob a
          <a href={`${import.meta.env.BASE_URL}ocria/LICENSE`} target="_blank" rel="noopener">licença do modelo</a>, que
          vale também para quem usa este app: uso gratuito para uso pessoal e para organizações com menos de US$ 2
          milhões de receita bruta no ano anterior e menos de US$ 2 milhões de investimento, respeitadas as restrições
          de uso do anexo A da licença. Motor LiteParse (Apache-2.0). Leitor reserva: Tesseract (Apache-2.0). A
          LlamaIndex não endossa este app.</p>
      </div>
    </section>
  </div>
</div>

<style>
  .ajustes { padding: 0; }
  .ajuste {
    display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 32px; padding: 24px;
    border-top: 1px solid var(--borda);
  }
  .ajuste:first-child { border-top: 0; }
  @media (max-width: 1000px) { .ajuste { grid-template-columns: minmax(0, 1fr); gap: 12px; } }
  .explica h2 { margin: 0 0 4px; }
  .explica p { margin: 0; color: var(--texto-2); font-size: 13px; }
  .controle { min-width: 0; }
  .controle p { margin: 0 0 10px; }
  .botoes { display: flex; gap: 8px; flex-wrap: wrap; }
  .pasta-atual {
    display: flex; gap: 12px; align-items: center; padding: 12px 14px; border: 1px solid var(--borda);
    border-radius: var(--raio-p); background: var(--superficie-2); color: var(--texto-2);
  }
  .pasta-atual div { display: flex; flex-direction: column; color: var(--texto); }
  .pasta-atual .fraco { font-size: 12px; }
  .estado-ok { display: flex; align-items: center; gap: 8px; color: var(--sucesso); font-weight: 600; }
  .resultado-ocr { margin-top: 10px !important; font-weight: 600; }
  .resultado-ocr.ok { color: var(--sucesso); }
  .resultado-ocr.falhou { color: var(--erro); }
</style>
