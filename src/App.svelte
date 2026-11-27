<script lang="ts">
  import { onMount } from "svelte";
  import { avisar } from "./avisos.svelte";
  import FaixaEmpresa from "./componentes/FaixaEmpresa.svelte";
  import Notificacoes from "./componentes/Notificacoes.svelte";
  import { app, iniciar, irPara } from "./estado.svelte";
  import { registrarServiceWorker } from "./plataforma/atualizacao";
  import Configuracoes from "./telas/Configuracoes.svelte";
  import ImportarExtrato from "./telas/ImportarExtrato.svelte";
  import Exportar from "./telas/Exportar.svelte";
  import Historico from "./telas/Historico.svelte";
  import ImportarNota from "./telas/ImportarNota.svelte";
  import Inicio from "./telas/Inicio.svelte";
  import NavegadorNaoSuportado from "./telas/NavegadorNaoSuportado.svelte";
  import PrimeiroUso from "./telas/PrimeiroUso.svelte";

  const TITULOS: Record<string, string> = {
    "primeiro-uso": "Primeiro uso", inicio: "Início", configuracoes: "Configurações", "nao-suportado": "Navegador",
    "importar-extrato": "Importar extrato", "importar-nota": "Importar nota fiscal", historico: "Histórico por mês",
    exportar: "Exportar planilha",
  };
  const COM_EMPRESA = ["inicio", "configuracoes", "importar-extrato", "importar-nota", "historico", "exportar"];

  onMount(() => {
    registrarServiceWorker(() => avisar("Pronto: a partir de agora o app funciona mesmo sem internet.", "sucesso"));
    void iniciar();
  });

  $effect(() => {
    document.title = TITULOS[app.tela] ? `${TITULOS[app.tela]} — Clínica Digital` : "Clínica Digital";
  });
</script>

<a class="pular" href="#conteudo">Pular para o conteúdo</a>

<FaixaEmpresa empresa={COM_EMPRESA.includes(app.tela) ? app.ativa : null}>
  {#snippet direita()}
    {#if app.tela === "inicio"}
      <button type="button" class="botao secundario" onclick={() => irPara("configuracoes")}>
        <span class="icone" aria-hidden="true">⚙</span> Configurações
      </button>
    {:else if COM_EMPRESA.includes(app.tela)}
      <button type="button" class="botao secundario" onclick={() => irPara("inicio")}>
        <span class="icone" aria-hidden="true">←</span> Voltar ao início
      </button>
    {/if}
  {/snippet}
</FaixaEmpresa>

<main id="conteudo" tabindex="-1">
  {#if app.tela === "carregando"}
    <div class="conteudo"><p role="status">Abrindo…</p></div>
  {:else if app.tela === "nao-suportado"}
    <NavegadorNaoSuportado />
  {:else if app.tela === "primeiro-uso"}
    <PrimeiroUso />
  {:else if app.tela === "inicio"}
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
  {:else}
    <div class="conteudo">
      <h1>Não foi possível abrir o app</h1>
      <p>{app.erro}</p>
      <p>Feche esta janela e abra de novo. Se continuar, avise quem cuida do computador.</p>
    </div>
  {/if}
</main>

<Notificacoes />

<style>
  main:focus { outline: none; }
</style>
