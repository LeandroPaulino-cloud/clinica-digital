<script lang="ts">
  import { onMount } from "svelte";
  import { avisar } from "./avisos.svelte";
  import BarraLateral from "./componentes/BarraLateral.svelte";
  import Notificacoes from "./componentes/Notificacoes.svelte";
  import { CORES_EMPRESA } from "./dados/clinica";
  import { app, iniciar } from "./estado.svelte";
  import { registrarServiceWorker } from "./plataforma/atualizacao";
  import Configuracoes from "./telas/Configuracoes.svelte";
  import Exportar from "./telas/Exportar.svelte";
  import Historico from "./telas/Historico.svelte";
  import ImportarExtrato from "./telas/ImportarExtrato.svelte";
  import ImportarNota from "./telas/ImportarNota.svelte";
  import Inicio from "./telas/Inicio.svelte";
  import NavegadorNaoSuportado from "./telas/NavegadorNaoSuportado.svelte";
  import PrimeiroUso from "./telas/PrimeiroUso.svelte";

  const TITULOS: Record<string, string> = {
    "primeiro-uso": "Primeiro uso", inicio: "Painel", configuracoes: "Configurações", "nao-suportado": "Navegador",
    "importar-extrato": "Importar extrato", "importar-nota": "Importar notas", historico: "Histórico",
    exportar: "Exportar planilha",
  };
  /** Telas do dia a dia, com a barra lateral. */
  const COM_LATERAL = ["inicio", "configuracoes", "importar-extrato", "importar-nota", "historico", "exportar"];
  const comLateral = $derived(COM_LATERAL.includes(app.tela) && !!app.ativa);

  onMount(() => {
    registrarServiceWorker(() => avisar("O app agora funciona também sem internet.", "sucesso"));
    void iniciar();
  });

  $effect(() => {
    document.title = TITULOS[app.tela] ? `${TITULOS[app.tela]} · Clínica Digital` : "Clínica Digital";
  });
</script>

<a class="pular" href="#conteudo">Pular para o conteúdo</a>

{#if comLateral}
  <div class="casca">
    <BarraLateral />
    <div class="principal">
      <!-- linha fina na cor da empresa ativa, no topo de todas as páginas -->
      <div class="linha-empresa" style:background={app.ativa ? CORES_EMPRESA[app.ativa.posicao] : undefined}
        aria-hidden="true"></div>
      <main id="conteudo" tabindex="-1">
        {#key app.visita}
          {#if app.tela === "inicio"}
            <Inicio />
          {:else if app.tela === "configuracoes"}
            <Configuracoes />
          {:else if app.tela === "importar-extrato"}
            <ImportarExtrato />
          {:else if app.tela === "importar-nota"}
            <ImportarNota />
          {:else if app.tela === "historico"}
            <Historico />
          {:else if app.tela === "exportar"}
            <Exportar />
          {/if}
        {/key}
      </main>
    </div>
  </div>
{:else}
  <header class="topo-simples">
    <span class="logo" aria-hidden="true">CD</span>
    <span class="nome-app">Clínica Digital</span>
  </header>
  <main id="conteudo" tabindex="-1" class="sem-lateral">
    {#if app.tela === "carregando"}
      <div class="conteudo"><p role="status" class="suave">Abrindo…</p></div>
    {:else if app.tela === "nao-suportado"}
      <NavegadorNaoSuportado />
    {:else if app.tela === "primeiro-uso"}
      <PrimeiroUso />
    {:else}
      <div class="conteudo">
        <h1>Não foi possível abrir o app</h1>
        <p>{app.erro}</p>
        <p class="suave">Feche esta janela e abra de novo. Se continuar, avise quem cuida do computador.</p>
      </div>
    {/if}
  </main>
{/if}

<Notificacoes />

<style>
  main:focus { outline: none; }
  .casca {
    display: grid; grid-template-columns: var(--largura-lateral) minmax(0, 1fr); min-height: 100vh;
    /* a cor da barra lateral vai até o fim da página, mesmo quando o conteúdo é mais comprido que a tela */
    background: linear-gradient(to right, var(--lateral) calc(var(--largura-lateral) - 1px),
      var(--lateral-borda) calc(var(--largura-lateral) - 1px), var(--lateral-borda) var(--largura-lateral),
      transparent var(--largura-lateral));
  }
  .principal { min-width: 0; }
  .linha-empresa { height: 3px; position: sticky; top: 0; z-index: 5; }
  .topo-simples {
    display: flex; align-items: center; gap: 10px; padding: 14px 28px; background: var(--superficie); color: var(--texto);
    border-bottom: 1px solid var(--borda);
  }
  .logo {
    width: 28px; height: 28px; border-radius: 7px; display: grid; place-items: center; background: var(--acento); color: #fff;
    font-family: var(--fonte-titulo); font-size: 12px; font-weight: 700; letter-spacing: 0.04em;
  }
  .nome-app { font-family: var(--fonte-titulo); font-size: 15px; font-weight: 600; }
  @media (max-width: 900px) {
    .casca { grid-template-columns: 1fr; }
    .casca :global(.lateral) { position: static; height: auto; }
  }
</style>
