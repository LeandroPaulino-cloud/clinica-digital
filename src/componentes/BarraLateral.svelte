<!-- Barra lateral: marca, as duas empresas (um clique troca), o menu e, no rodapé, Configurações e o estado das
     planilhas na pasta de trabalho. -->
<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import FileDown from "@lucide/svelte/icons/file-down";
  import Landmark from "@lucide/svelte/icons/landmark";
  import LayoutDashboard from "@lucide/svelte/icons/layout-dashboard";
  import ReceiptText from "@lucide/svelte/icons/receipt-text";
  import Settings from "@lucide/svelte/icons/settings";
  import type { Component } from "svelte";
  import { avisar } from "../avisos.svelte";
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app, irPara, type Tela, trocarEmpresa } from "../estado.svelte";

  const MENU: { tela: Tela; rotulo: string; icone: Component }[] = [
    { tela: "inicio", rotulo: "Painel", icone: LayoutDashboard },
    { tela: "importar-extrato", rotulo: "Importar extrato", icone: Landmark },
    { tela: "importar-nota", rotulo: "Importar notas", icone: ReceiptText },
    { tela: "historico", rotulo: "Histórico", icone: CalendarDays },
    { tela: "exportar", rotulo: "Exportar", icone: FileDown },
  ];

  const estado = $derived.by((): { texto: string; tom: "ok" | "atencao" | "erro" | "andamento" } => {
    if (app.estadoPasta === "sem-permissao") return { texto: "Pasta sem autorização", tom: "atencao" };
    const s = app.sinc;
    switch (s.situacao) {
      case "sincronizando": return { texto: "Atualizando as planilhas…", tom: "andamento" };
      case "sem-pasta": return { texto: "Falta escolher a pasta", tom: "atencao" };
      case "sem-permissao": return { texto: "Pasta sem autorização", tom: "atencao" };
      case "arquivo-aberto": return { texto: "Planilha aberta em outro programa", tom: "atencao" };
      case "erro": return { texto: "Não foi possível salvar na pasta", tom: "erro" };
      default: return { texto: s.ultimaVez ? `Planilhas salvas às ${s.ultimaVez.toLocaleTimeString("pt-BR",
        { hour: "2-digit", minute: "2-digit" })}` : "Planilhas em dia", tom: "ok" };
    }
  });

  async function escolher(e: Empresa) {
    const saiDasDuas = app.juntas;
    app.juntas = false; // o painel volta a mostrar só a empresa escolhida
    if (e.id === app.ativa?.id) { if (saiDasDuas) avisar(`Painel só de ${e.nome}`); return; }
    await trocarEmpresa(e);
    avisar(`Empresa ativa: ${e.nome}`);
  }
</script>

<aside class="lateral">
  <div class="marca">
    <span class="logo" aria-hidden="true">CD</span>
    <span class="nome-app">Clínica Digital</span>
  </div>

  <section class="bloco" aria-labelledby="titulo-empresas">
    <h2 id="titulo-empresas" class="rotulo-bloco">Empresa ativa</h2>
    <div class="empresas">
      {#each app.empresas as e (e.id)}
        {@const ativa = app.ativa?.id === e.id}
        <button type="button" class="empresa-item" class:ativa aria-pressed={ativa} data-empresa={e.posicao}
          aria-label={`${e.nome}, CNPJ ${cnpjFormatado(e)}${ativa ? ", empresa ativa" : ", clique para usar"}`}
          onclick={() => escolher(e)}>
          <span class="ponto" style:background={CORES_EMPRESA[e.posicao]} aria-hidden="true"></span>
          <span class="textos">
            <span class="nome">{e.nome}</span>
            <span class="cnpj">{cnpjFormatado(e)}</span>
          </span>
          {#if ativa}<Check size={16} strokeWidth={2.25} aria-hidden="true" />{/if}
        </button>
      {/each}
    </div>
  </section>

  <nav class="bloco menu" aria-label="Menu principal">
    <h2 class="rotulo-bloco">Menu</h2>
    {#each MENU as item (item.tela)}
      <button type="button" class="item" class:atual={app.tela === item.tela}
        aria-current={app.tela === item.tela ? "page" : undefined}
        onclick={() => { if (item.tela === "historico") app.mesDetalhe = null; irPara(item.tela); }}>
        <item.icone size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>{item.rotulo}</span>
      </button>
    {/each}
  </nav>

  <div class="rodape">
    <button type="button" class="item" class:atual={app.tela === "configuracoes"}
      aria-current={app.tela === "configuracoes" ? "page" : undefined} onclick={() => irPara("configuracoes")}>
      <Settings size={18} strokeWidth={1.75} aria-hidden="true" />
      <span>Configurações</span>
    </button>
    <button type="button" class={`estado ${estado.tom}`} onclick={() => irPara("configuracoes")}
      title={app.nomePasta ? `Pasta de trabalho: ${app.nomePasta}` : "Pasta de trabalho"}>
      <span class="sinal" aria-hidden="true"></span>
      <span class="estado-texto">
        <span>{estado.texto}</span>
        {#if app.nomePasta}<span class="pasta">{app.nomePasta}</span>{/if}
      </span>
    </button>
    <p class="versao">Versão {__VERSAO__}</p>
  </div>
</aside>

<style>
  .lateral {
    /* painel flutuante de cantos arredondados, solto das bordas da janela */
    position: sticky; top: 12px; height: calc(100vh - 24px); margin: 12px 0 12px 12px; overflow-y: auto;
    display: flex; flex-direction: column; gap: 22px;
    background: var(--lateral); color: var(--lateral-texto); padding: 18px 12px 14px;
    border: 1px solid var(--lateral-borda); border-radius: 18px; box-shadow: 0 1px 3px rgba(16, 24, 40, 0.06);
  }
  .marca { display: flex; align-items: center; gap: 10px; padding: 2px 8px 0; }
  .logo {
    width: 30px; height: 30px; border-radius: 7px; display: grid; place-items: center; flex: none;
    background: var(--acento); color: #fff; font-family: var(--fonte-titulo); font-size: 12px; font-weight: 700;
    letter-spacing: 0.04em;
  }
  .nome-app { color: var(--lateral-forte); font-family: var(--fonte-titulo); font-size: 15px; font-weight: 600; }
  .bloco { display: flex; flex-direction: column; gap: 2px; }
  .rotulo-bloco {
    margin: 0 0 6px; padding: 0 8px; font-family: var(--fonte); font-size: 11px; font-weight: 600; color: var(--texto-3);
    text-transform: uppercase; letter-spacing: 0.06em;
  }
  .empresas { display: flex; flex-direction: column; gap: 4px; }
  .empresa-item {
    display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 8px 10px; cursor: pointer;
    background: transparent; color: var(--lateral-texto); border: 1px solid transparent; border-radius: 12px;
  }
  .empresa-item:hover { background: var(--lateral-2); }
  .empresa-item.ativa { background: var(--superficie); border-color: var(--borda-forte); color: var(--lateral-forte);
    box-shadow: var(--sombra-1); }
  .ponto { width: 9px; height: 9px; border-radius: 50%; flex: none; }
  .textos { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .textos .nome { font-size: 13px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
  .textos .cnpj { font-size: 11px; color: var(--texto-3); font-variant-numeric: tabular-nums; }
  .empresa-item.ativa .cnpj { color: var(--texto-2); }
  .item {
    display: flex; align-items: center; gap: 10px; width: 100%; height: 36px; padding: 0 10px; cursor: pointer;
    background: transparent; color: var(--lateral-texto); border: 0; border-radius: 10px;
    font-size: 14px; font-weight: 500; text-align: left;
  }
  .item:hover { background: var(--lateral-2); color: var(--lateral-forte); }
  .item.atual { background: var(--acento-suave); color: var(--acento-texto); font-weight: 600; }
  .rodape { margin-top: auto; display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--lateral-borda);
    padding-top: 10px; }
  .logo { border-radius: 9px; }
  .estado {
    display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 8px 10px; cursor: pointer; text-align: left;
    background: transparent; border: 0; border-radius: 10px; color: var(--lateral-texto); font-size: 12px;
  }
  .estado:hover { background: var(--lateral-2); }
  .sinal { width: 8px; height: 8px; border-radius: 50%; margin-top: 4px; flex: none; background: #1f9d63; }
  .estado.atencao .sinal { background: #e09b12; }
  .estado.erro .sinal { background: var(--erro); }
  .estado.andamento .sinal { background: var(--acento); }
  .estado-texto { display: flex; flex-direction: column; min-width: 0; }
  .pasta { color: var(--texto-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .versao { margin: 0; padding: 0 10px; font-size: 11px; color: var(--texto-3); }
</style>
