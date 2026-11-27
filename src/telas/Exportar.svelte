<!-- Exportar planilha: escolher a empresa, o formato (.xlsx ou .ods) e o período (todos os meses ou um mês só) e
     salvar onde quiser (por exemplo, para mandar ao contador). Nada é enviado: o arquivo fica neste computador. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import SeletorEmpresas from "../componentes/SeletorEmpresas.svelte";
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

  $effect(() => { titulo?.focus(); });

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
  <h1 bind:this={titulo} tabindex="-1">Exportar planilha</h1>
  <p style="font-size: 1.1rem">Gera uma cópia da planilha, com as abas <strong>Extrato</strong> e <strong>Notas</strong>,
    para guardar ou mandar para o contador. A planilha da pasta de trabalho continua sendo atualizada sozinha.</p>

  <section class="coluna" aria-labelledby="titulo-empresa">
    <h2 id="titulo-empresa">1. Empresa</h2>
    <SeletorEmpresas empresas={app.empresas} ativa={app.ativa} aoTrocar={escolherEmpresa} />
  </section>

  <fieldset class="escolhas">
    <legend><span class="numero">2.</span> Formato</legend>
    <label class="opcao-grande" class:escolhida={formato === "xlsx"}>
      <input type="radio" name="formato" value="xlsx" bind:group={formato} />
      <span><strong>Excel (.xlsx)</strong><br /><span class="suave">Abre no Excel e no LibreOffice.</span></span>
    </label>
    <label class="opcao-grande" class:escolhida={formato === "ods"}>
      <input type="radio" name="formato" value="ods" bind:group={formato} />
      <span><strong>LibreOffice (.ods)</strong><br /><span class="suave">Formato aberto, o padrão do LibreOffice Calc.</span></span>
    </label>
  </fieldset>

  <fieldset class="escolhas">
    <legend><span class="numero">3.</span> Período</legend>
    <label class="opcao-grande" class:escolhida={periodo === "todos"}>
      <input type="radio" name="periodo" value="todos" bind:group={periodo} />
      <span><strong>Todos os meses</strong></span>
    </label>
    <label class="opcao-grande" class:escolhida={periodo === "mes"}>
      <input type="radio" name="periodo" value="mes" bind:group={periodo} disabled={!meses.length} />
      <span><strong>Um mês só</strong>{#if !meses.length}<br /><span class="suave">Ainda não há dados.</span>{/if}</span>
    </label>
    {#if periodo === "mes" && meses.length}
      <div class="campo" style="grid-column: 1 / -1; max-width: 420px">
        <label for="mes-exportar">Qual mês?</label>
        <select id="mes-exportar" bind:value={mes}>
          {#each meses as m (m)}<option value={m}>{nomeDoMesTitulo(m)}</option>{/each}
        </select>
      </div>
    {/if}
  </fieldset>

  <div class="cartao coluna" style="gap: 8px">
    <p style="margin: 0; font-size: 1.1rem">A planilha vai ter <strong>{contagem.lancamentos}
      {contagem.lancamentos === 1 ? "lançamento" : "lançamentos"}</strong> do extrato e <strong>{contagem.notas}
      {contagem.notas === 1 ? "nota" : "notas"}</strong>.</p>
    <p class="suave" style="margin: 0">Nome do arquivo: {nome}</p>
  </div>

  {#if erro}<p class="aviso erro" role="alert">{erro}</p>{/if}
  {#if resultado}<p class="aviso ok" role="status" style="font-size: 1.15rem; font-weight: 700">✓ {resultado}</p>{/if}

  <div style="display: flex; gap: 16px; flex-wrap: wrap">
    <button type="button" class="botao grande" onclick={salvar} disabled={salvando}>
      <span class="icone" aria-hidden="true">⬇</span> {salvando ? "Gerando a planilha…" : "Salvar a planilha"}</button>
    <button type="button" class="botao grande secundario" onclick={() => irPara("inicio")}>Voltar ao início</button>
  </div>
  <p class="suave">Ao clicar em “Salvar a planilha”, o Windows pergunta onde guardar o arquivo.</p>
</div>

<style>
  .escolhas {
    border: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px;
  }
  @media (max-width: 760px) { .escolhas { grid-template-columns: 1fr; } }
  .escolhas legend { font-size: 1.4rem; font-weight: 700; margin-bottom: 12px; padding: 0; }
  .opcao-grande {
    display: flex; gap: 14px; align-items: center; padding: 14px 18px; min-height: 72px; cursor: pointer;
    border: 2px solid var(--borda); border-radius: 12px; background: #fff; font-size: 1.1rem;
  }
  .opcao-grande input { width: 26px; height: 26px; flex: none; }
  .opcao-grande.escolhida { border: 4px solid var(--azul); padding: 12px 16px; background: #e6eef8; }
  select {
    font: inherit; font-size: 1.15rem; min-height: 60px; padding: 10px 14px; color: var(--texto);
    border: 2px solid var(--borda); border-radius: 10px; background: #fff;
  }
</style>
