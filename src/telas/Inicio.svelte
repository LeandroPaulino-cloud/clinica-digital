<!-- Painel para decidir rápido: filtros numa linha só (mês, período e empresa, ou as duas somadas), 5 indicadores com
     comparação, a leitura rápida em frases, o simulador de compra, 4 gráficos com o estilo escolhido pela pessoa
     (lembrado), as notas ainda processando e as importações recentes. As contas ficam em regras/painel.ts. -->
<script lang="ts">
  import ChartArea from "@lucide/svelte/icons/chart-area";
  import ChartBar from "@lucide/svelte/icons/chart-bar";
  import ChartColumn from "@lucide/svelte/icons/chart-column";
  import ChartLine from "@lucide/svelte/icons/chart-line";
  import ChartPie from "@lucide/svelte/icons/chart-pie";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Info from "@lucide/svelte/icons/info";
  import Landmark from "@lucide/svelte/icons/landmark";
  import ReceiptText from "@lucide/svelte/icons/receipt-text";
  import TrendingDown from "@lucide/svelte/icons/trending-down";
  import TrendingUp from "@lucide/svelte/icons/trending-up";
  import Table from "@lucide/svelte/icons/table";
  import TriangleExclamationPoint from "@lucide/svelte/icons/triangle-exclamation-point";
  import type { Component } from "svelte";
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import EscolherEstilo from "../componentes/EscolherEstilo.svelte";
  import GraficoPartes, { type EstiloPartes } from "../componentes/GraficoPartes.svelte";
  import GraficoTempo, { type EstiloTempo, type SerieTempo } from "../componentes/GraficoTempo.svelte";
  import { ENTRADA, SAIDA, SERIES } from "../componentes/paleta";
  import Simulador from "../componentes/Simulador.svelte";
  import { type Importacao, TIPOS_EXTRATO, type TipoImportacao } from "../dados/db";
  import { app, clinica, irPara, trocarEmpresa } from "../estado.svelte";
  import { mesAtual, nomeDoMes, nomeDoMesTitulo, somarMeses } from "../regras/meses";
  import {
    baseDoSimulador, type DadosPainel, indicadores, leituraRapida, mesesDoGrafico, mesesDoPeriodo, nomeDoPeriodo,
    numerosDoPeriodo, partesPorForma, partesRecebimento, type Periodo,
  } from "../regras/painel";
  import { formatarData, formatarDinheiro } from "../regras/validacao";
  import { lembreteVencido, PREF_ULTIMO_LEMBRETE } from "./lembretes";

  const atual = mesAtual();
  const TIPOS: Record<TipoImportacao, string> = { ofx: "Extrato .ofx", xlsx: "Extrato em planilha", print: "Nota (print)",
    pdf: "Nota (PDF)", xml: "Nota (XML)" };
  const PERIODOS: { valor: Periodo; rotulo: string }[] = [{ valor: 1, rotulo: "Mês" }, { valor: 3, rotulo: "3 meses" },
    { valor: 6, rotulo: "6 meses" }, { valor: 12, rotulo: "12 meses" }];
  const ESTILOS_TEMPO: { valor: EstiloTempo; rotulo: string; icone: Component }[] = [
    { valor: "colunas", rotulo: "Colunas", icone: ChartColumn }, { valor: "linhas", rotulo: "Linhas", icone: ChartLine },
    { valor: "area", rotulo: "Área", icone: ChartArea }, { valor: "tabela", rotulo: "Tabela", icone: Table }];
  const ESTILOS_PARTES: { valor: EstiloPartes; rotulo: string; icone: Component }[] = [
    { valor: "barras", rotulo: "Barras", icone: ChartBar }, { valor: "rosca", rotulo: "Rosca", icone: ChartPie },
    { valor: "tabela", rotulo: "Tabela", icone: Table }];

  interface Estilos { faturamento: EstiloTempo; extrato: EstiloTempo; forma: EstiloPartes; recebimento: EstiloPartes }
  const PADRAO: Estilos = { faturamento: "colunas", extrato: "colunas", forma: "barras", recebimento: "barras" };
  const PREF_ESTILOS = "painel-estilos";

  let dados = $state.raw<DadosPainel | null>(null);
  let importacoes = $state.raw<Importacao[]>([]);
  let estilos = $state<Estilos>({ ...PADRAO });
  let mostrarLembrete = $state(false);
  let titulo: HTMLHeadingElement | undefined = $state();

  const ids = $derived(app.juntas ? app.empresas.map((e) => e.id!) : app.ativa?.id ? [app.ativa.id] : []);

  $effect(() => {
    const lista = ids;
    void app.versaoDados; // recarrega depois de cada gravação
    if (!lista.length) return;
    void clinica.dadosDoPainel(lista).then((d) => { dados = d; });
    void Promise.all(lista.map((id) => clinica.importacoes(id))).then((l) => {
      importacoes = l.flat().filter((i) => !i.desfeitaEm).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 5);
    });
  });

  $effect(() => {
    void clinica.preferencia<Partial<Estilos>>(PREF_ESTILOS).then((p) => { if (p) estilos = { ...PADRAO, ...p }; });
  });

  $effect(() => {
    if (app.tipoPasta !== "local") { mostrarLembrete = false; return; }
    void clinica.preferencia<string>(PREF_ULTIMO_LEMBRETE).then((u) => { mostrarLembrete = lembreteVencido(u); });
  });

  const d = $derived<DadosPainel>(dados ?? { notas: [], extrato: new Map() });
  const mesesComDados = $derived.by(() => {
    const s = new Set<string>();
    for (const n of d.notas) s.add(n.competencia);
    for (const [m, e] of d.extrato) if (e.lancamentos) s.add(m);
    return s;
  });
  /** Fim do período: o mês escolhido antes; senão, o atual (ou o último com dados, se o atual estiver vazio). */
  const mes = $derived.by(() => {
    if (app.mes) return app.mes;
    if (!dados || mesesComDados.has(atual)) return atual;
    return [...mesesComDados].filter((m) => m <= atual).sort().pop() ?? atual;
  });
  const meses = $derived(mesesDoPeriodo(mes, app.periodo));
  const nomePeriodo = $derived(nomeDoPeriodo(meses));
  const periodoTitulo = $derived(nomePeriodo.charAt(0).toUpperCase() + nomePeriodo.slice(1));
  const numeros = $derived(numerosDoPeriodo(d, meses));
  const cartoes = $derived(indicadores(d, mes, app.periodo));
  const frases = $derived(leituraRapida(d, mes, app.periodo));
  const grafico = $derived(mesesDoGrafico(d, mes, atual));
  const base = $derived(baseDoSimulador(d, mes, app.periodo));
  const temDados = $derived(mesesComDados.size > 0);
  const processando = $derived(d.notas.filter((n) => n.situacao === "processando" && meses.includes(n.competencia))
    .sort((a, b) => b.data.localeCompare(a.data)));

  const seriesFaturamento = $derived<SerieTempo[]>([
    { id: "faturamento", nome: "Faturamento", cor: SERIES[0], valores: grafico.map((m) => m.faturamento) },
    { id: "resultado", nome: "Resultado", cor: SERIES[1], valores: grafico.map((m) => m.resultado) },
  ]);
  const seriesExtrato = $derived<SerieTempo[]>([
    { id: "entradas", nome: "Entradas", cor: ENTRADA, valores: grafico.map((m) => m.entradas) },
    { id: "saidas", nome: "Saídas", cor: SAIDA, valores: grafico.map((m) => m.saidas) },
  ]);
  const detalhesFaturamento = (i: number) => {
    const m = grafico[i]!;
    return [`${m.notas} ${m.notas === 1 ? "nota" : "notas"}`,
      ...(m.entradas ? [`margem de ${Math.round(((m.resultado ?? 0) / m.entradas) * 100)}% sobre as entradas`] : [])];
  };
  const detalhesExtrato = (i: number) => {
    const m = grafico[i]!;
    return m.entradas === null ? [] : [`saldo de ${formatarDinheiro(m.entradas - (m.saidas ?? 0))}`];
  };

  const valorEmpresa = $derived(app.juntas ? "juntas" : String(app.ativa?.id ?? ""));
  const opcoesEmpresa = $derived([...app.empresas.map((e) => ({ valor: String(e.id), rotulo: e.nome })),
    { valor: "juntas", rotulo: "As duas somadas" }]);

  async function escolherEmpresa(v: string) {
    if (v === "juntas") { app.juntas = true; return; }
    app.juntas = false;
    const e = app.empresas.find((x) => String(x.id) === v);
    if (e && e.id !== app.ativa?.id) {
      await trocarEmpresa(e);
      avisar(`Empresa ativa: ${e.nome}`);
    }
  }

  function escolherMes(m: string) {
    if (m > atual) return;
    app.mes = m;
  }

  const guardarEstilos = () => { void clinica.definirPreferencia(PREF_ESTILOS, $state.snapshot(estilos)); };

  async function jaCopiei() {
    await clinica.definirPreferencia(PREF_ULTIMO_LEMBRETE, new Date().toISOString());
    mostrarLembrete = false;
    avisar("Combinado. O próximo lembrete será daqui a um mês.", "sucesso");
  }

  function abrirMes() {
    app.mes = mes;
    app.mesDetalhe = mes;
    irPara("historico");
  }

  function quando(iso: string): string {
    const dt = new Date(iso);
    const hoje = new Date();
    const hora = dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (dt.toDateString() === hoje.toDateString()) return `Hoje, ${hora}`;
    const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
    if (dt.toDateString() === ontem.toDateString()) return `Ontem, ${hora}`;
    return dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  const quantidade = (i: Importacao) => TIPOS_EXTRATO.includes(i.tipo)
    ? `${i.novos} ${i.novos === 1 ? "lançamento novo" : "lançamentos novos"}` : "1 nota";
  const nomeEmpresa = (id: number) => app.empresas.find((e) => e.id === id)?.nome ?? "";
</script>

<div class="conteudo">
  <Cabecalho titulo="Painel" bind:elemento={titulo} duasEmpresas={app.juntas}>
    {#snippet acoes()}
      <button type="button" class="botao secundario" onclick={() => irPara("importar-extrato")}>
        <Landmark size={16} strokeWidth={2} aria-hidden="true" /> Importar extrato</button>
      <button type="button" class="botao" onclick={() => irPara("importar-nota")}>
        <ReceiptText size={16} strokeWidth={2} aria-hidden="true" /> Importar notas</button>
    {/snippet}
  </Cabecalho>

  <div class="filtros" role="toolbar" aria-label="Filtros do painel">
    <div class="seletor-mes" role="group" aria-label="Mês do painel">
      <button type="button" class="botao secundario so-icone pequeno" onclick={() => escolherMes(somarMeses(mes, -1))}
        aria-label={`Mês anterior: ${nomeDoMes(somarMeses(mes, -1))}`}><ChevronLeft size={16} /></button>
      <span class="mes-nome" aria-live="polite">{nomeDoMesTitulo(mes)}</span>
      <button type="button" class="botao secundario so-icone pequeno" onclick={() => escolherMes(somarMeses(mes, 1))}
        disabled={mes >= atual} aria-label={`Próximo mês: ${nomeDoMes(somarMeses(mes, 1))}`}><ChevronRight size={16} /></button>
    </div>
    <EscolherEstilo rotulo="Período" opcoes={PERIODOS} bind:valor={app.periodo} />
    <span class="espaco"></span>
    <EscolherEstilo rotulo="Empresa do painel" opcoes={opcoesEmpresa} valor={valorEmpresa} aoEscolher={escolherEmpresa} />
  </div>

  <AvisoPasta />
  {#if mostrarLembrete}
    <div class="aviso" role="region" aria-label="Lembrete de backup">
      <p class="texto">Lembrete do mês: copie a pasta <strong>Backups</strong> (dentro de “{app.nomePasta}”) para um
        pendrive, para proteger os dados se o computador quebrar.</p>
      <button type="button" class="botao secundario pequeno" onclick={jaCopiei}>Já copiei</button>
    </div>
  {/if}

  {#if dados}<h2 class="titulo-periodo" id="titulo-resumo">Resumo de {nomePeriodo}</h2>{/if}
  {#if dados && !temDados}
    <section class="cartao vazio">
      <p><strong>Nenhum dado ainda</strong></p>
      <p class="suave">Importe um extrato do banco ou as notas para ver os números, os gráficos e o simulador de compra.</p>
    </section>
  {:else if dados}
    <div class="indicadores kpis" aria-labelledby="titulo-resumo">
      {#each cartoes as c (c.id)}
        <div class="indicador" data-indicador={c.id}>
          <div class="rotulo">{c.rotulo}</div>
          <div class="valor" class:valor-negativo={c.negativo}>{c.valor}</div>
          {#if c.medidor}
            <div class="medidor-kpi" aria-hidden="true"><span style:width={`${c.medidor.fracao * 100}%`}></span></div>
            <div class="detalhe">{c.medidor.rotulo}</div>
          {/if}
          <div class="detalhe fraco">{c.detalhe}</div>
          {#each c.comparacoes as v (v.referencia)}
            <div class="comparacao">
              {#if v.texto}
                <span class={`variacao ${v.tom}`}>
                  {#if v.tom !== "neutro" && v.sobe === true}<TrendingUp size={13} strokeWidth={2.25} aria-hidden="true" />
                  {:else if v.tom !== "neutro" && v.sobe === false}<TrendingDown size={13} strokeWidth={2.25} aria-hidden="true" />{/if}
                  {v.texto}</span>
              {/if}
              <span class="fraco">{v.referencia}</span>
            </div>
          {/each}
        </div>
      {/each}
    </div>

    <div class="decisao">
      <section class="cartao" aria-labelledby="titulo-leitura">
        <div class="cartao-cabecalho"><h2 id="titulo-leitura">Leitura rápida</h2></div>
        <ul class="frases">
          {#each frases as f (f.texto)}
            <li class={f.tom}>
              {#if f.tom === "bom"}<CircleCheck size={16} strokeWidth={2.25} aria-hidden="true" />
              {:else if f.tom === "atencao"}<TriangleExclamationPoint size={16} strokeWidth={2.25} aria-hidden="true" />
              {:else}<Info size={16} strokeWidth={2.25} aria-hidden="true" />{/if}
              <span>{f.texto}</span>
            </li>
          {/each}
        </ul>
      </section>
      <Simulador {base} />
    </div>

    <div class="graficos">
      <section class="cartao" aria-labelledby="titulo-g-faturamento">
        <div class="cartao-cabecalho">
          <div>
            <h2 id="titulo-g-faturamento">Faturamento e resultado</h2>
            <p class="fraco legenda-cartao">Notas e resultado do extrato, mês a mês</p>
          </div>
          <EscolherEstilo rotulo="Estilo do gráfico de faturamento e resultado" opcoes={ESTILOS_TEMPO}
            bind:valor={estilos.faturamento} aoEscolher={guardarEstilos} />
        </div>
        <GraficoTempo meses={grafico.map((m) => m.competencia)} series={seriesFaturamento} estilo={estilos.faturamento}
          destacados={meses} selecionado={mes} aoEscolher={escolherMes} titulo="Faturamento e resultado por mês"
          vazio="Ainda não há notas nem extrato nestes meses." detalhes={detalhesFaturamento} />
      </section>

      <section class="cartao" aria-labelledby="titulo-g-extrato">
        <div class="cartao-cabecalho">
          <div>
            <h2 id="titulo-g-extrato">Entradas e saídas</h2>
            <p class="fraco legenda-cartao">Extrato do banco, mês a mês</p>
          </div>
          <EscolherEstilo rotulo="Estilo do gráfico de entradas e saídas" opcoes={ESTILOS_TEMPO}
            bind:valor={estilos.extrato} aoEscolher={guardarEstilos} />
        </div>
        <GraficoTempo meses={grafico.map((m) => m.competencia)} series={seriesExtrato} estilo={estilos.extrato}
          destacados={meses} selecionado={mes} aoEscolher={escolherMes} titulo="Entradas e saídas do extrato por mês"
          vazio="Ainda não há extrato nestes meses. O gráfico aparece quando um extrato for importado."
          detalhes={detalhesExtrato} />
      </section>

      <section class="cartao" aria-labelledby="titulo-g-forma">
        <div class="cartao-cabecalho">
          <div>
            <h2 id="titulo-g-forma">Faturamento por forma de pagamento</h2>
            <p class="fraco legenda-cartao">{periodoTitulo}</p>
          </div>
          <EscolherEstilo rotulo="Estilo do gráfico de formas de pagamento" opcoes={ESTILOS_PARTES}
            bind:valor={estilos.forma} aoEscolher={guardarEstilos} />
        </div>
        <GraficoPartes partes={partesPorForma(numeros)} estilo={estilos.forma} titulo="Faturamento por forma de pagamento"
          vazio="Nenhuma nota no período." />
      </section>

      <section class="cartao" aria-labelledby="titulo-g-recebimento">
        <div class="cartao-cabecalho">
          <div>
            <h2 id="titulo-g-recebimento">Recebido e a receber</h2>
            <p class="fraco legenda-cartao">{periodoTitulo}, pela lista de notas do sistema</p>
          </div>
          <EscolherEstilo rotulo="Estilo do gráfico de recebimento" opcoes={ESTILOS_PARTES}
            bind:valor={estilos.recebimento} aoEscolher={guardarEstilos} />
        </div>
        <GraficoPartes partes={partesRecebimento(numeros)} estilo={estilos.recebimento} ordenar={false}
          titulo="Recebido e a receber" vazio="Nenhuma nota no período." />
      </section>
    </div>

    <div class="graficos">
      <section class="cartao lista-cartao" aria-labelledby="titulo-processando">
        <div class="cartao-cabecalho">
          <h2 id="titulo-processando">Notas processando{processando.length ? ` (${processando.length})` : ""}</h2>
          <button type="button" class="botao fantasma pequeno" onclick={abrirMes}>Ver {nomeDoMes(mes).split(" ")[0]} em
            detalhes <ChevronRight size={14} aria-hidden="true" /></button>
        </div>
        {#if processando.length}
          <p class="fraco nota-lista">Ainda sem autorização da prefeitura. Entram no faturamento, com a situação marcada.</p>
          <table class="tabela">
            <thead><tr><th scope="col">Data</th><th scope="col">Paciente</th>
              {#if app.juntas}<th scope="col">Empresa</th>{/if}<th scope="col" class="num">Valor</th></tr></thead>
            <tbody>
              {#each processando.slice(0, 6) as n (n.id)}
                <tr><td class="tabular">{formatarData(n.data)}</td><td>{n.nome ?? "—"}</td>
                  {#if app.juntas}<td class="suave">{nomeEmpresa(n.empresaId)}</td>{/if}
                  <td class="num">{formatarDinheiro(n.valorCentavos)}</td></tr>
              {/each}
            </tbody>
          </table>
          {#if processando.length > 6}<p class="fraco nota-lista">E mais {processando.length - 6}.</p>{/if}
        {:else}
          <p class="suave vazio-pequeno">Nenhuma nota processando no período.</p>
        {/if}
      </section>

      <section class="cartao lista-cartao" aria-labelledby="titulo-importacoes">
        <div class="cartao-cabecalho">
          <h2 id="titulo-importacoes">Importações recentes</h2>
          <button type="button" class="botao fantasma pequeno"
            onclick={() => { app.mesDetalhe = null; irPara("historico"); }}>Histórico de todos os meses
            <ChevronRight size={14} aria-hidden="true" /></button>
        </div>
        {#if importacoes.length}
          <ul class="importacoes">
            {#each importacoes as i (i.id)}
              <li>
                <span class="icone-tipo" aria-hidden="true">
                  {#if TIPOS_EXTRATO.includes(i.tipo)}<Landmark size={16} strokeWidth={1.75} />
                  {:else}<ReceiptText size={16} strokeWidth={1.75} />{/if}
                </span>
                <span class="textos">
                  <span class="titulo-item">{i.arquivo ?? TIPOS[i.tipo]}</span>
                  <span class="fraco">{TIPOS[i.tipo]} · {quantidade(i)}{app.juntas ? ` · ${nomeEmpresa(i.empresaId)}` : ""}</span>
                </span>
                <span class="fraco quando">{quando(i.criadoEm)}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="suave vazio-pequeno">Nenhuma importação ainda.</p>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .filtros { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: -4px; }
  .espaco { flex: 1; }
  .seletor-mes { display: flex; align-items: center; gap: 4px; }
  .mes-nome { min-width: 140px; text-align: center; font-weight: 600; font-size: 14px; }
  .titulo-periodo { margin: 0 0 -8px; font-size: 13px; font-weight: 600; color: var(--texto-2); }
  .kpis { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 1250px) { .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 760px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .kpis .indicador { padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; }
  .kpis .valor { font-size: 21px; margin-top: 2px; white-space: nowrap; }
  .detalhe { font-size: 12px; color: var(--texto-2); line-height: 1.4; }
  .detalhe.fraco { color: var(--texto-3); }
  .medidor-kpi { height: 6px; border-radius: 3px; background: #e6e9ee; overflow: hidden; margin-top: 4px; }
  .medidor-kpi span { display: block; height: 100%; border-radius: 3px; background: #2a78d6; }
  .comparacao { display: flex; align-items: center; gap: 6px; font-size: 12px; flex-wrap: wrap; margin-top: 2px; }
  .variacao {
    display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border-radius: 4px; font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .variacao.bom { background: var(--sucesso-suave); color: var(--sucesso); }
  .variacao.ruim { background: var(--erro-suave); color: var(--erro); }
  .variacao.neutro { background: #eef0f3; color: var(--texto-2); }

  .decisao { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr); gap: 20px; align-items: start; }
  @media (max-width: 1100px) { .decisao { grid-template-columns: minmax(0, 1fr); } }
  .frases { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .frases li { display: flex; gap: 10px; align-items: flex-start; font-size: 13.5px; line-height: 1.45; }
  .frases li :global(svg) { flex: none; margin-top: 2px; color: var(--texto-3); }
  .frases li.bom :global(svg) { color: var(--sucesso); }
  .frases li.atencao :global(svg) { color: var(--aviso); }

  .graficos { display: grid; grid-template-columns: repeat(auto-fit, minmax(440px, 1fr)); gap: 20px; }
  .legenda-cartao { margin: 2px 0 0; font-size: 12px; }
  .cartao-cabecalho { margin-bottom: 12px; flex-wrap: nowrap; align-items: flex-start; }
  .cartao-cabecalho > div { min-width: 0; }

  .lista-cartao { padding-bottom: 8px; }
  .lista-cartao .tabela { margin: 0 -20px; width: calc(100% + 40px); }
  .lista-cartao .tabela th:first-child, .lista-cartao .tabela td:first-child { padding-left: 20px; }
  .lista-cartao .tabela th:last-child, .lista-cartao .tabela td:last-child { padding-right: 20px; }
  .nota-lista { margin: -4px 0 10px; font-size: 12px; }
  .importacoes { list-style: none; margin: 0 -20px; padding: 0; }
  .importacoes li { display: flex; align-items: center; gap: 12px; padding: 10px 20px; border-top: 1px solid var(--borda); }
  .icone-tipo {
    width: 30px; height: 30px; border-radius: var(--raio-p); display: grid; place-items: center; flex: none;
    background: var(--superficie-2); border: 1px solid var(--borda); color: var(--texto-2);
  }
  .importacoes .textos { display: flex; flex-direction: column; min-width: 0; flex: 1; font-size: 13px; }
  .titulo-item { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .importacoes .fraco { font-size: 12px; }
  .quando { white-space: nowrap; }
  .vazio { padding: 36px 20px 28px; text-align: center; }
  .vazio p { margin: 0 0 4px; }
  .vazio-pequeno { margin: 8px 0 12px; }
</style>
