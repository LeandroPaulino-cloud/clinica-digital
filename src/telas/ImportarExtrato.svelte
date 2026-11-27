<!-- Importar extrato (.ofx ou planilha .xlsx): escolher o arquivo, conferir a prévia (empresa de destino em destaque)
     e importar. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import ArquivoEntrada from "../componentes/ArquivoEntrada.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Confirmar from "../componentes/Confirmar.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import Destino from "../componentes/Destino.svelte";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Landmark from "@lucide/svelte/icons/landmark";
  import type { Empresa } from "../dados/db";
  import { app, clinica, irPara, sincronizador, trocarEmpresa } from "../estado.svelte";
  import { confirmarExtrato, descreverConta, type ExtratoPreparado, formatoDoArquivo, prepararExtrato,
    type ResultadoExtrato, verificarContas } from "../importar/extrato";
  import { nomeBanco, OfxInvalido } from "../regras/ofx";
  import { PlanilhaInvalida } from "../regras/planilha_extrato";
  import { formatarData, formatarDinheiro } from "../regras/validacao";

  type Etapa = "escolher" | "lendo" | "previa" | "gravando" | "resultado";
  const MOSTRAR = 8;

  let etapa = $state<Etapa>("escolher");
  let prep = $state<ExtratoPreparado | null>(null);
  let resultado = $state<ResultadoExtrato | null>(null);
  let erro = $state("");
  let confirmouConta = $state(false);
  let titulo: HTMLHeadingElement | undefined = $state();
  let confirmarDesfazer: Confirmar | undefined = $state();

  const contaDeOutra = $derived(prep?.contas.find((c) => c.outraEmpresa) ?? null);
  const podeImportar = $derived(!!prep?.contas.length && (!contaDeOutra || confirmouConta));

  function focarTitulo() { queueMicrotask(() => titulo?.focus()); }

  /** Planilhas em outros formatos: dá para salvar de novo como .xlsx no Excel ou no LibreOffice. */
  const OUTROS_FORMATOS: Record<string, string> = { xls: "formato antigo do Excel", ods: "planilha do LibreOffice",
    csv: "texto separado por vírgulas", xlsm: "planilha do Excel com macros" };

  async function escolheu(arquivo: File) {
    erro = "";
    if (!formatoDoArquivo(arquivo.name)) {
      const ext = /\.([a-z0-9]+)$/i.exec(arquivo.name)?.[1]?.toLowerCase() ?? "";
      erro = OUTROS_FORMATOS[ext]
        ? `Este arquivo é .${ext} (${OUTROS_FORMATOS[ext]}). Abra no Excel ou no LibreOffice, use “Salvar como” e `
          + "escolha “Pasta de Trabalho do Excel (.xlsx)”. Depois escolha aqui o arquivo novo."
        : "Escolha o extrato baixado do banco: arquivo .ofx ou planilha .xlsx.";
      return;
    }
    etapa = "lendo";
    try {
      prep = await prepararExtrato(clinica, app.ativa!.id!, arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
      confirmouConta = false;
      etapa = "previa";
      focarTitulo();
    } catch (e) {
      const conhecido = e instanceof OfxInvalido || e instanceof PlanilhaInvalida;
      erro = conhecido ? (e as Error).message : "Não foi possível ler este arquivo. Ele pode estar danificado.";
      if (!conhecido) console.error(e);
      etapa = "escolher";
    }
  }

  async function trocarDestino(e: Empresa) {
    if (e.id === app.ativa?.id || !prep) return;
    await trocarEmpresa(e);
    await verificarContas(clinica, e.id!, prep);
    prep = { ...prep };
    confirmouConta = false;
    avisar(`O extrato vai para: ${e.nome}`);
  }

  async function importar() {
    if (!prep || !podeImportar) return;
    etapa = "gravando";
    try {
      resultado = await confirmarExtrato(clinica, app.ativa!.id!, prep);
      etapa = "resultado";
      focarTitulo();
      await sincronizador.sincronizar();
    } catch (e) {
      console.error(e);
      erro = "Não foi possível gravar o extrato. Nada foi alterado. Tente de novo.";
      etapa = "previa";
    }
  }

  async function desfazer() {
    if (!resultado) return;
    let removidos = 0, mantidos = 0;
    for (const r of resultado.contas) {
      const d = await clinica.desfazerImportacao(r.importacaoId);
      removidos += d.lancamentos;
      mantidos += d.mantidos;
    }
    await sincronizador.sincronizar();
    avisar(`Importação desfeita: ${removidos} ${removidos === 1 ? "lançamento removido" : "lançamentos removidos"}`
      + (mantidos ? ` (${mantidos} continuam, porque também estão num extrato importado depois)` : "") + ".", "sucesso", 10);
    recomecar();
  }

  function recomecar() {
    etapa = "escolher";
    prep = null;
    resultado = null;
    erro = "";
    focarTitulo();
  }

  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const nomeEmpresa = (id: number) => app.empresas.find((e) => e.id === id)?.nome ?? "outra empresa";
</script>

<div class="conteudo">
  {#if etapa === "escolher" || etapa === "lendo"}
    <Cabecalho titulo="Importar extrato" bind:elemento={titulo}
      subtitulo="Extrato do banco em OFX ou em planilha do Excel. Antes de gravar, você confere tudo." />
    <div class="duas-colunas">
      <section class="cartao">
        {#if etapa === "lendo"}
          <div class="lendo" role="status"><span class="girando" aria-hidden="true"></span> Lendo o extrato…</div>
        {:else}
          <ArquivoEntrada aceita=".ofx,.xlsx" textoBotao="Escolher arquivo" dica="Arquivo .ofx ou planilha .xlsx do banco"
            aoEscolher={escolheu} />
        {/if}
        {#if erro}<p class="aviso erro" role="alert" style="margin-top: 14px">{erro}</p>{/if}
      </section>
      <aside class="cartao ajuda">
        <h2>Como baixar o extrato</h2>
        <ol>
          <li>No site ou aplicativo do banco, abra o extrato da conta.</li>
          <li>Escolha o período e exporte em <strong>OFX</strong> (às vezes chamado de “Money”) ou em
            <strong>Excel (.xlsx)</strong>.</li>
          <li>Escolha o arquivo aqui ao lado.</li>
        </ol>
        <p class="fraco">Os lançamentos vão para <strong>{app.ativa?.nome}</strong>. Dá para trocar a empresa na
          conferência. Lançamentos que já existem não entram de novo.</p>
      </aside>
    </div>

  {:else if (etapa === "previa" || etapa === "gravando") && prep}
    <Cabecalho titulo="Confira antes de importar" subtitulo={`Arquivo: ${prep.arquivo}`} bind:elemento={titulo}>
      {#snippet acoes()}
        <button type="button" class="botao secundario" onclick={recomecar}>Cancelar</button>
        <button type="button" class="botao" disabled={!podeImportar || etapa === "gravando"} onclick={importar}>
          {etapa === "gravando" ? "Importando…" : `Importar na empresa ${app.ativa?.nome}`}</button>
      {/snippet}
    </Cabecalho>

    <Destino aoTrocar={trocarDestino} />

    {#each prep.avisos as a}<p class="aviso" role="note">{a}</p>{/each}
    {#each prep.jaImportado.slice(0, 1) as j}
      <p class="aviso" role="note">Este mesmo arquivo já foi importado em {quando(j.criadoEm)} na empresa
        {nomeEmpresa(j.empresaId)}. Os lançamentos repetidos não entram de novo.</p>
    {/each}
    {#if prep.detalhes.length}
      <details class="cartao leitura" open>
        <summary>Como a planilha foi lida (confira se as colunas estão certas)</summary>
        <ul>{#each prep.detalhes as d}<li>{d}</li>{/each}</ul>
      </details>
    {/if}

    {#each prep.contas as c, i (i)}
      <section class="cartao conta" aria-label={descreverConta(c, nomeBanco(c.banco))}>
        <div class="conta-topo">
          <span class="icone-conta" aria-hidden="true"><Landmark size={18} strokeWidth={1.75} /></span>
          <div>
            <h2>{descreverConta(c, nomeBanco(c.banco))}</h2>
            <p class="fraco">Período: {formatarData(c.inicio)} a {formatarData(c.fim)}</p>
          </div>
        </div>
        {#if c.outraEmpresa}
          <div class="aviso erro coluna" role="alert" style="align-items: flex-start">
            <p class="texto">Atenção: esta conta já foi importada na empresa <strong>{c.outraEmpresa.nome}</strong>.
              Confira se o extrato é mesmo da empresa <strong>{app.ativa?.nome}</strong>.</p>
            <label class="confirma"><input type="checkbox" bind:checked={confirmouConta} />
              Confirmo que esta conta é da empresa {app.ativa?.nome}</label>
          </div>
        {/if}
        {#if c.parecidos}
          <p class="aviso" role="note">{c.parecidos} {c.parecidos === 1 ? "lançamento deste arquivo tem" :
            "lançamentos deste arquivo têm"} a mesma data e o mesmo valor de lançamentos que já estão na empresa
            <strong>{app.ativa?.nome}</strong>, vindos de outro arquivo. Se você já importou este extrato em outro formato
            (.ofx ou .xlsx), não importe de novo, para não contar duas vezes.</p>
        {/if}
        <dl class="numeros">
          <div><dt>Lançamentos</dt><dd>{c.lancamentos.length}</dd></div>
          <div><dt>Entradas</dt><dd>{formatarDinheiro(c.entradasCentavos)}</dd></div>
          <div><dt>Saídas</dt><dd class:valor-negativo={c.saidasCentavos < 0}>{formatarDinheiro(c.saidasCentavos)}</dd></div>
        </dl>
        <div class="tabela-borda">
          <table class="tabela">
            <caption class="visualmente-escondido">Primeiros lançamentos do arquivo</caption>
            <thead><tr><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col" class="num">Valor</th></tr></thead>
            <tbody>
              {#each c.lancamentos.slice(0, MOSTRAR) as l, i (i)}
                <tr><td class="tabular">{formatarData(l.data)}</td><td>{l.descricao}</td>
                  <td class="num" class:valor-negativo={l.valorCentavos < 0}>{formatarDinheiro(l.valorCentavos)}</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if c.lancamentos.length > MOSTRAR}<p class="fraco" style="margin: 0">… e mais {c.lancamentos.length - MOSTRAR}
          {c.lancamentos.length - MOSTRAR === 1 ? "lançamento" : "lançamentos"}.</p>{/if}
      </section>
    {/each}

    {#if erro}<p class="aviso erro" role="alert">{erro}</p>{/if}

  {:else if etapa === "resultado" && resultado}
    <section class="cartao resultado">
      <span class="icone-ok" aria-hidden="true"><CircleCheck size={28} strokeWidth={1.75} /></span>
      <h1 bind:this={titulo} tabindex="-1">Extrato importado</h1>
      <p class="mensagem" role="status">{resultado.mensagem}, na empresa <strong>{app.ativa?.nome}</strong>.</p>
      {#if resultado.contas.length > 1}
        <ul class="por-conta">
          {#each resultado.contas as r (r.importacaoId)}
            <li>{descreverConta(r.conta, nomeBanco(r.conta.banco))}: {r.mensagem}</li>
          {/each}
        </ul>
      {/if}
      {#if app.sinc.situacao === "ok"}
        <p class="fraco">A planilha da empresa na pasta {app.nomePasta} foi atualizada.</p>
      {/if}
      <div class="acoes">
        <button type="button" class="botao" onclick={recomecar}>Importar outro extrato</button>
        <button type="button" class="botao secundario" onclick={() => irPara("inicio")}>Ir para o painel</button>
        {#if resultado.novos > 0}
          <button type="button" class="botao fantasma" onclick={() => confirmarDesfazer?.abrir()}>Desfazer esta importação</button>
        {/if}
      </div>
    </section>
    <AvisoPasta />
  {/if}
</div>

<Confirmar bind:this={confirmarDesfazer} titulo="Desfazer esta importação?" textoSim="Sim, desfazer" aoConfirmar={desfazer}>
  <p>Os {resultado?.novos} lançamentos que entraram agora serão removidos da empresa <strong>{app.ativa?.nome}</strong>
    e a planilha será atualizada. Use isto se importou o extrato errado ou na empresa errada.</p>
</Confirmar>

<style>
  .duas-colunas { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  @media (max-width: 1000px) { .duas-colunas { grid-template-columns: minmax(0, 1fr); } }
  .ajuda ol { margin: 0 0 12px; padding-left: 1.2rem; display: flex; flex-direction: column; gap: 6px; }
  .ajuda p { margin: 0; font-size: 13px; }
  .lendo { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 48px 0; font-weight: 600; }
  .girando {
    width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--borda-forte); border-top-color: var(--acento);
    animation: girar 0.8s linear infinite;
  }
  @keyframes girar { to { transform: rotate(360deg); } }
  .leitura { padding: 14px 20px; }
  .leitura summary { cursor: pointer; font-weight: 600; }
  .leitura ul { margin: 10px 0 0; padding-left: 1.2rem; color: var(--texto-2); }
  .conta { display: flex; flex-direction: column; gap: 14px; }
  .conta-topo { display: flex; gap: 12px; align-items: center; }
  .conta-topo h2 { margin: 0; }
  .conta-topo p { margin: 2px 0 0; font-size: 13px; }
  .icone-conta {
    width: 36px; height: 36px; border-radius: var(--raio-p); display: grid; place-items: center; flex: none;
    background: var(--acento-suave); color: var(--acento-texto);
  }
  .numeros { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0; }
  .numeros div { background: var(--superficie-2); border: 1px solid var(--borda); border-radius: var(--raio-p); padding: 10px 14px; }
  .numeros dt { font-size: 12px; color: var(--texto-2); }
  .numeros dd { margin: 2px 0 0; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .tabela-borda { border: 1px solid var(--borda); border-radius: var(--raio-p); overflow: hidden; }
  .confirma { display: flex; gap: 10px; align-items: center; font-weight: 600; cursor: pointer; }
  .confirma input { width: 18px; height: 18px; }
  .resultado { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 28px; }
  .resultado h1 { margin: 0; }
  .icone-ok {
    width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center;
    background: var(--sucesso-suave); color: var(--sucesso);
  }
  .mensagem { font-size: 15px; margin: 0; }
  .por-conta { margin: 0; padding-left: 1.2rem; color: var(--texto-2); }
  .acoes { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
</style>
