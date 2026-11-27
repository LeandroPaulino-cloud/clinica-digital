<!-- Importar extrato (.ofx ou planilha .xlsx): escolher o arquivo, conferir a prévia (empresa de destino em destaque)
     e importar. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import ArquivoEntrada from "../componentes/ArquivoEntrada.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Confirmar from "../componentes/Confirmar.svelte";
  import SeletorEmpresas from "../componentes/SeletorEmpresas.svelte";
  import { CORES_EMPRESA, cnpjFormatado } from "../dados/clinica";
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
    <h1 bind:this={titulo} tabindex="-1">Importar extrato do banco</h1>
    <p style="font-size: 1.1rem">No site ou no aplicativo do banco, baixe o extrato no formato <strong>OFX</strong>
      (às vezes chamado de “Money”) ou como <strong>planilha do Excel (.xlsx)</strong>. Depois escolha o arquivo aqui.
      Antes de gravar, você confere tudo.</p>
    <p>Os lançamentos vão para a empresa ativa: <strong>{app.ativa?.nome}</strong>. Você pode trocar na próxima tela.</p>
    {#if etapa === "lendo"}
      <p role="status" class="cartao" style="font-size: 1.2rem; font-weight: 700">Lendo o extrato…</p>
    {:else}
      <ArquivoEntrada aceita=".ofx,.xlsx" textoBotao="Escolher o arquivo do extrato (.ofx ou .xlsx)"
        dica="Ou arraste o arquivo para cá." aoEscolher={escolheu} />
    {/if}
    {#if erro}<p class="aviso erro" role="alert">{erro}</p>{/if}

  {:else if (etapa === "previa" || etapa === "gravando") && prep}
    <h1 bind:this={titulo} tabindex="-1">Confira antes de importar</h1>
    <p class="suave">Arquivo: {prep.arquivo}</p>
    {#if prep.detalhes.length}
      <div class="cartao coluna" style="gap: 6px">
        <p style="margin: 0"><strong>Como a planilha foi lida</strong> (confira se as colunas estão certas):</p>
        <ul style="margin: 0">{#each prep.detalhes as d}<li>{d}</li>{/each}</ul>
      </div>
    {/if}

    <section class="cartao coluna destino" style:border-color={app.ativa ? CORES_EMPRESA[app.ativa.posicao] : undefined}
      aria-labelledby="titulo-destino">
      <h2 id="titulo-destino">Vai para a empresa: {app.ativa?.nome} (CNPJ {app.ativa ? cnpjFormatado(app.ativa) : ""})</h2>
      <p style="margin: 0">Se o extrato for da outra empresa, clique nela antes de importar:</p>
      <SeletorEmpresas empresas={app.empresas} ativa={app.ativa} aoTrocar={trocarDestino} />
    </section>

    {#each prep.avisos as a}<p class="aviso" role="note">{a}</p>{/each}
    {#each prep.jaImportado.slice(0, 1) as j}
      <p class="aviso" role="note">Este mesmo arquivo já foi importado em {quando(j.criadoEm)} na empresa
        {nomeEmpresa(j.empresaId)}. Os lançamentos repetidos não entram de novo.</p>
    {/each}

    {#each prep.contas as c, i (i)}
      <section class="cartao coluna" aria-label={descreverConta(c, nomeBanco(c.banco))}>
        <h2>{descreverConta(c, nomeBanco(c.banco))}</h2>
        {#if c.outraEmpresa}
          <div class="aviso erro coluna" role="alert" style="align-items: flex-start">
            <p class="texto" style="margin: 0">Atenção: esta conta já foi importada na empresa
              <strong>{c.outraEmpresa.nome}</strong>. Confira se o extrato é mesmo da empresa <strong>{app.ativa?.nome}</strong>.</p>
            <label class="confirma"><input type="checkbox" bind:checked={confirmouConta} />
              Confirmo que esta conta é da empresa {app.ativa?.nome}</label>
          </div>
        {/if}
        {#if c.parecidos}
          <p class="aviso" role="note">Atenção: {c.parecidos} {c.parecidos === 1 ? "lançamento deste arquivo tem" :
            "lançamentos deste arquivo têm"} a mesma data e o mesmo valor de lançamentos que já estão na empresa
            <strong>{app.ativa?.nome}</strong>, vindos de outro arquivo. Se você já importou este extrato em outro formato
            (.ofx ou .xlsx), não importe de novo, para não contar duas vezes.</p>
        {/if}
        <p style="margin: 0">Período: <strong>{formatarData(c.inicio)} a {formatarData(c.fim)}</strong> ·
          {c.lancamentos.length} {c.lancamentos.length === 1 ? "lançamento" : "lançamentos"}</p>
        <div class="indicadores" style="grid-template-columns: repeat(2, 1fr)">
          <div class="indicador"><div class="rotulo">Entradas</div><div class="valor">{formatarDinheiro(c.entradasCentavos)}</div></div>
          <div class="indicador"><div class="rotulo">Saídas</div><div class="valor">{formatarDinheiro(c.saidasCentavos)}</div></div>
        </div>
        <table>
          <caption class="suave">Primeiros lançamentos do arquivo</caption>
          <thead><tr><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col" class="num">Valor</th></tr></thead>
          <tbody>
            {#each c.lancamentos.slice(0, MOSTRAR) as l, i (i)}
              <tr><td>{formatarData(l.data)}</td><td>{l.descricao}</td>
                <td class="num" class:saida={l.valorCentavos < 0}>{formatarDinheiro(l.valorCentavos)}</td></tr>
            {/each}
          </tbody>
        </table>
        {#if c.lancamentos.length > MOSTRAR}<p class="suave" style="margin: 0">… e mais {c.lancamentos.length - MOSTRAR}
          {c.lancamentos.length - MOSTRAR === 1 ? "lançamento" : "lançamentos"}.</p>{/if}
      </section>
    {/each}

    {#if erro}<p class="aviso erro" role="alert">{erro}</p>{/if}
    <div style="display: flex; gap: 16px; flex-wrap: wrap">
      <button type="button" class="botao grande" disabled={!podeImportar || etapa === "gravando"} onclick={importar}>
        {etapa === "gravando" ? "Importando…" : `Importar na empresa ${app.ativa?.nome}`}
      </button>
      <button type="button" class="botao grande secundario" onclick={recomecar}>Cancelar</button>
    </div>

  {:else if etapa === "resultado" && resultado}
    <h1 bind:this={titulo} tabindex="-1">✓ Extrato importado</h1>
    <div class="aviso ok coluna" role="status" style="align-items: flex-start">
      <p class="texto" style="margin: 0; font-size: 1.3rem">{resultado.mensagem}.</p>
      <p style="margin: 0">Empresa: <strong>{app.ativa?.nome}</strong>.</p>
    </div>
    {#if resultado.contas.length > 1}
      <ul>
        {#each resultado.contas as r (r.importacaoId)}
          <li>{descreverConta(r.conta, nomeBanco(r.conta.banco))}: {r.mensagem}</li>
        {/each}
      </ul>
    {/if}
    {#if app.sinc.situacao === "ok"}
      <p>A planilha da empresa na pasta <strong>{app.nomePasta}</strong> foi atualizada.</p>
    {/if}
    <AvisoPasta />
    <div style="display: flex; gap: 16px; flex-wrap: wrap">
      <button type="button" class="botao grande" onclick={recomecar}>Importar outro extrato</button>
      <button type="button" class="botao grande secundario" onclick={() => irPara("inicio")}>Voltar ao início</button>
      {#if resultado.novos > 0}
        <button type="button" class="botao grande secundario" onclick={() => confirmarDesfazer?.abrir()}>Desfazer esta importação</button>
      {/if}
    </div>
  {/if}
</div>

<Confirmar bind:this={confirmarDesfazer} titulo="Desfazer esta importação?" textoSim="Sim, desfazer" aoConfirmar={desfazer}>
  <p>Os {resultado?.novos} lançamentos que entraram agora serão removidos da empresa <strong>{app.ativa?.nome}</strong>
    e a planilha será atualizada. Use isto se importou o extrato errado ou na empresa errada.</p>
</Confirmar>

<style>
  .destino { border-width: 4px; }
  .confirma { display: flex; gap: 12px; align-items: center; font-weight: 700; font-size: 1.05rem; cursor: pointer; }
  .confirma input { width: 26px; height: 26px; }
  table { width: 100%; border-collapse: collapse; font-size: 1rem; }
  caption { text-align: left; padding-bottom: 6px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--borda-clara); }
  th { background: var(--fundo-suave); }
  .num { text-align: right; white-space: nowrap; }
  .saida { color: var(--erro); }
</style>
