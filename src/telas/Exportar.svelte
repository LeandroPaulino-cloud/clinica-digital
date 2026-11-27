<!-- Exportar planilha: escolher a empresa, o formato (.xlsx ou .ods) e o período (todos os meses ou um mês só) e
     salvar onde quiser (por exemplo, para mandar ao contador). Nada é enviado: o arquivo fica neste computador. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import SeletorEmpresas from "../componentes/SeletorEmpresas.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import Download from "@lucide/svelte/icons/download";
  import FileSpreadsheet from "@lucide/svelte/icons/file-spreadsheet";
  import type { ResumoMes } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app, clinica, irPara, trocarEmpresa } from "../estado.svelte";
  import { type FormatoExportacao, gerarExportacao, nomeExportacao, salvarArquivo } from "../pasta/exportar";
  import { nomeDoMesTitulo } from "../regras/meses";

  let resumos = $state.raw<Map<string, ResumoMes>>(new Map());
  let formato = $state<FormatoExportacao>("xlsx");
  let periodo = $state<"todos" | "mes">("todos");
  let mes = $state("");
  let salvando = $state(false);
  let resultado = $state("");
  let erro = $state("");
  let titulo: HTMLHeadingElement | undefined = $state();

  const meses = $derived([...resumos.keys()].sort().reverse());
  const competencia = $derived(periodo === "mes" && mes ? mes : null);
  const contagem = $derived.by(() => {
    const lista = competencia ? [resumos.get(competencia)] : [...resumos.values()];
    return lista.reduce((t, r) => ({ lancamentos: t.lancamentos + (r?.lancamentos ?? 0), notas: t.notas + (r?.notas ?? 0) }),
      { lancamentos: 0, notas: 0 });
  });
  const nome = $derived(app.ativa ? nomeExportacao(app.ativa, app.empresas, competencia, formato) : "");

  $effect(() => {
    const id = app.ativa?.id;
    void app.versaoDados;
    if (!id) return;
    void clinica.resumosPorMes(id).then((r) => {
      resumos = r;
      const lista = [...r.keys()].sort().reverse();
      if (!mes || !r.has(mes)) {
        const preferido = app.mes && r.has(app.mes) ? app.mes : null;
        mes = preferido ?? lista[0] ?? "";
        if (preferido && periodo === "todos" && !resultado) periodo = "mes";
      }
    });
  });


  async function escolherEmpresa(e: Empresa) {
    if (e.id === app.ativa?.id) return;
    await trocarEmpresa(e);
    resultado = "";
    avisar(`Agora você está usando: ${e.nome}`);
  }

  async function salvar() {
    if (!app.ativa || salvando) return;
    erro = "";
    resultado = "";
    salvando = true;
    try {
      const { blob, nome: arquivo } = await gerarExportacao(clinica, app.ativa, app.empresas, competencia, formato);
      const r = await salvarArquivo(blob, arquivo, formato);
      if (r === "salvo") resultado = `Planilha salva: ${arquivo}`;
      else if (r === "baixado") resultado = `Planilha baixada para a pasta Downloads: ${arquivo}`;
    } catch (e) {
      console.error(e);
      erro = "Não foi possível salvar a planilha. Se o arquivo estiver aberto no Excel ou no LibreOffice, feche e tente "
        + "de novo, ou escolha outro nome.";
    } finally {
      salvando = false;
    }
  }
</script>

<div class="conteudo">
  <Cabecalho titulo="Exportar planilha" bind:elemento={titulo}
    subtitulo="Uma cópia da planilha (abas Extrato e Notas) para guardar ou mandar ao contador." />

  <div class="grade">
    <section class="cartao formulario">
      <div class="secao">
        <h2>Empresa</h2>
        <SeletorEmpresas empresas={app.empresas} ativa={app.ativa} aoTrocar={escolherEmpresa} />
      </div>

      <fieldset class="secao">
        <legend>Formato</legend>
        <div class="opcoes-lado">
          <label class="opcao-grande" class:escolhida={formato === "xlsx"}>
            <input type="radio" name="formato" value="xlsx" bind:group={formato} />
            <span><strong>Excel (.xlsx)</strong><span class="fraco">Abre no Excel e no LibreOffice</span></span>
          </label>
          <label class="opcao-grande" class:escolhida={formato === "ods"}>
            <input type="radio" name="formato" value="ods" bind:group={formato} />
            <span><strong>LibreOffice (.ods)</strong><span class="fraco">Formato aberto do LibreOffice Calc</span></span>
          </label>
        </div>
      </fieldset>

      <fieldset class="secao">
        <legend>Período</legend>
        <div class="opcoes-lado">
          <label class="opcao-grande" class:escolhida={periodo === "todos"}>
            <input type="radio" name="periodo" value="todos" bind:group={periodo} />
            <span><strong>Todos os meses</strong></span>
          </label>
          <label class="opcao-grande" class:escolhida={periodo === "mes"}>
            <input type="radio" name="periodo" value="mes" bind:group={periodo} disabled={!meses.length} />
            <span><strong>Um mês só</strong>{#if !meses.length}<span class="fraco">Ainda não há dados</span>{/if}</span>
          </label>
        </div>
        {#if periodo === "mes" && meses.length}
          <div class="campo" style="max-width: 320px; margin-top: 12px">
            <label for="mes-exportar">Qual mês?</label>
            <select id="mes-exportar" bind:value={mes}>
              {#each meses as m (m)}<option value={m}>{nomeDoMesTitulo(m)}</option>{/each}
            </select>
          </div>
        {/if}
      </fieldset>
    </section>

    <aside class="cartao resumo">
      <span class="icone-arquivo" aria-hidden="true"><FileSpreadsheet size={22} strokeWidth={1.75} /></span>
      <p class="nome-arquivo">{nome}</p>
      <p class="suave" style="margin: 0">A planilha vai ter <strong>{contagem.lancamentos}
        {contagem.lancamentos === 1 ? "lançamento" : "lançamentos"}</strong> do extrato e <strong>{contagem.notas}
        {contagem.notas === 1 ? "nota" : "notas"}</strong>.</p>
      <button type="button" class="botao" onclick={salvar} disabled={salvando}>
        <Download size={16} strokeWidth={2} aria-hidden="true" /> {salvando ? "Gerando a planilha…" : "Salvar a planilha"}</button>
      <p class="fraco" style="margin: 0; font-size: 12px">O Windows pergunta onde guardar o arquivo. A planilha da pasta
        de trabalho continua sendo atualizada sozinha.</p>
      {#if erro}<p class="aviso erro" role="alert">{erro}</p>{/if}
      {#if resultado}<p class="aviso ok" role="status">✓ {resultado}</p>{/if}
    </aside>
  </div>
</div>

<style>
  .grade { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  @media (max-width: 1000px) { .grade { grid-template-columns: minmax(0, 1fr); } }
  .formulario { display: flex; flex-direction: column; gap: 0; padding: 0; }
  .secao { border: 0; margin: 0; padding: 20px; border-top: 1px solid var(--borda); display: flex; flex-direction: column; gap: 10px; }
  .secao:first-child { border-top: 0; }
  .secao h2, .secao legend { font-size: 14px; font-weight: 600; margin: 0; padding: 0; float: left; width: 100%; }
  .secao legend + * { clear: both; }
  .opcoes-lado { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .opcao-grande {
    display: flex; gap: 10px; align-items: center; padding: 12px 14px; cursor: pointer;
    border: 1px solid var(--borda-forte); border-radius: var(--raio); background: var(--superficie);
  }
  .opcao-grande:hover { border-color: #b3bac5; }
  .opcao-grande > span { display: flex; flex-direction: column; }
  .opcao-grande .fraco { font-size: 12px; }
  .opcao-grande input { width: 16px; height: 16px; flex: none; margin: 0; accent-color: var(--acento); }
  .opcao-grande.escolhida { border-color: var(--acento); background: var(--acento-suave); box-shadow: 0 0 0 1px var(--acento); }
  .resumo { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; position: sticky; top: 16px; }
  .icone-arquivo {
    width: 44px; height: 44px; border-radius: var(--raio-p); display: grid; place-items: center;
    background: var(--sucesso-suave); color: var(--sucesso);
  }
  .nome-arquivo { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
  .resumo .botao { width: 100%; height: 40px; }
  .resumo .aviso { width: 100%; }
</style>
