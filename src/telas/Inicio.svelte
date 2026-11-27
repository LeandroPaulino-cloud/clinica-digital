<!-- Painel: os números do mês escolhido (com a variação em relação ao mês anterior), o gráfico dos últimos 12 meses,
     as últimas notas do mês e as importações recentes. -->
<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Landmark from "@lucide/svelte/icons/landmark";
  import ReceiptText from "@lucide/svelte/icons/receipt-text";
  import TrendingDown from "@lucide/svelte/icons/trending-down";
  import TrendingUp from "@lucide/svelte/icons/trending-up";
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import GraficoMeses from "../componentes/GraficoMeses.svelte";
  import type { ResumoMes } from "../dados/clinica";
  import { type Importacao, type Nota, TIPOS_EXTRATO, type TipoImportacao } from "../dados/db";
  import { app, clinica, irPara } from "../estado.svelte";
  import { mesAtual, nomeDoMes, nomeDoMesTitulo, NOMES_MESES, somarMeses, ultimosMeses } from "../regras/meses";
  import { formatarData, formatarDinheiro } from "../regras/validacao";
  import { lembreteVencido, PREF_ULTIMO_LEMBRETE } from "./lembretes";

  const atual = mesAtual();
  const TIPOS: Record<TipoImportacao, string> = { ofx: "Extrato .ofx", xlsx: "Extrato em planilha", print: "Nota (print)",
    pdf: "Nota (PDF)", xml: "Nota (XML)" };

  let resumos = $state.raw<Map<string, ResumoMes> | null>(null);
  let notas = $state.raw<Nota[]>([]);
  let importacoes = $state.raw<Importacao[]>([]);
  let mostrarLembrete = $state(false);
  let titulo: HTMLHeadingElement | undefined = $state();

  /** Mês aberto ao entrar: o escolhido antes; senão, o mês atual (ou o último com dados, se o atual estiver vazio). */
  const mes = $derived.by(() => {
    if (app.mes) return app.mes;
    if (!resumos || resumos.has(atual)) return atual;
    return [...resumos.keys()].filter((m) => m <= atual).sort().pop() ?? atual;
  });
  const vazio = (competencia: string): ResumoMes => ({ competencia, entradasCentavos: 0, saidasCentavos: 0,
    saldoCentavos: 0, lancamentos: 0, notas: 0, totalNotasCentavos: 0 });
  const resumo = $derived(resumos?.get(mes) ?? vazio(mes));
  const anterior = $derived(resumos?.get(somarMeses(mes, -1)) ?? vazio(somarMeses(mes, -1)));
  const nomeAnterior = $derived(NOMES_MESES[Number(somarMeses(mes, -1).slice(5)) - 1]);
  // a janela do gráfico termina no mês atual; se o mês escolhido for mais antigo que isso, acompanha ele
  const fimJanela = $derived(mes < somarMeses(atual, -11) ? somarMeses(mes, 6) : atual);
  const janela = $derived(ultimosMeses(fimJanela > atual ? atual : fimJanela).map((m) => resumos?.get(m) ?? vazio(m)));
  const temDados = $derived(!!resumos?.size);

  $effect(() => {
    const id = app.ativa?.id;
    void app.versaoDados; // recarrega depois de cada gravação
    if (!id) return;
    void clinica.resumosPorMes(id).then((r) => { resumos = r; });
    void clinica.importacoes(id).then((l) => { importacoes = l.filter((i) => !i.desfeitaEm).slice(0, 5); });
  });

  $effect(() => {
    const id = app.ativa?.id;
    const m = mes;
    void app.versaoDados;
    if (id) void clinica.notasDoMes(id, m).then((l) => { notas = [...l].reverse().slice(0, 6); });
  });

  $effect(() => {
    if (app.tipoPasta !== "local") { mostrarLembrete = false; return; }
    void clinica.preferencia<string>(PREF_ULTIMO_LEMBRETE).then((u) => { mostrarLembrete = lembreteVencido(u); });
  });

  /** Variação em relação ao mês anterior. `subirEBom`: para as saídas, subir é ruim. */
  function variacao(agora: number, antes: number, subirEBom = true) {
    if (!antes) return agora ? { texto: `sem dados em ${nomeAnterior}`, tom: "neutro", sobe: null } : null;
    const pct = ((Math.abs(agora) - Math.abs(antes)) / Math.abs(antes)) * 100;
    const sobe = pct >= 0;
    const texto = `${sobe ? "+" : "−"}${Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
    return { texto, tom: Math.abs(pct) < 0.05 ? "neutro" : sobe === subirEBom ? "bom" : "ruim", sobe };
  }

  const cartoes = $derived([
    { rotulo: "Entradas no extrato", valor: formatarDinheiro(resumo.entradasCentavos),
      v: variacao(resumo.entradasCentavos, anterior.entradasCentavos),
      detalhe: `${resumo.lancamentos} ${resumo.lancamentos === 1 ? "lançamento" : "lançamentos"} no mês` },
    { rotulo: "Saídas no extrato", valor: formatarDinheiro(resumo.saidasCentavos),
      v: variacao(resumo.saidasCentavos, anterior.saidasCentavos, false), detalhe: "" },
    { rotulo: "Saldo do mês", valor: formatarDinheiro(resumo.saldoCentavos),
      v: variacao(resumo.saldoCentavos, anterior.saldoCentavos), detalhe: "Entradas menos saídas" },
    { rotulo: "Notas do mês", valor: formatarDinheiro(resumo.totalNotasCentavos),
      v: variacao(resumo.totalNotasCentavos, anterior.totalNotasCentavos),
      detalhe: `${resumo.notas} ${resumo.notas === 1 ? "nota emitida" : "notas emitidas"}` },
  ]);

  function escolherMes(m: string) {
    if (m > atual) return;
    app.mes = m;
  }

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
    const d = new Date(iso);
    const hoje = new Date();
    const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === hoje.toDateString()) return `Hoje, ${hora}`;
    const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
    if (d.toDateString() === ontem.toDateString()) return `Ontem, ${hora}`;
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  const quantidade = (i: Importacao) => TIPOS_EXTRATO.includes(i.tipo)
    ? `${i.novos} ${i.novos === 1 ? "lançamento novo" : "lançamentos novos"}` : "1 nota";
</script>

<div class="conteudo">
  <Cabecalho titulo="Painel" bind:elemento={titulo}>
    {#snippet acoes()}
      <div class="seletor-mes" role="group" aria-label="Mês do painel">
        <button type="button" class="botao secundario so-icone" onclick={() => escolherMes(somarMeses(mes, -1))}
          aria-label={`Mês anterior: ${nomeDoMes(somarMeses(mes, -1))}`}><ChevronLeft size={18} /></button>
        <span class="mes-nome" aria-live="polite">{nomeDoMesTitulo(mes)}</span>
        <button type="button" class="botao secundario so-icone" onclick={() => escolherMes(somarMeses(mes, 1))}
          disabled={mes >= atual} aria-label={`Próximo mês: ${nomeDoMes(somarMeses(mes, 1))}`}><ChevronRight size={18} /></button>
      </div>
      <button type="button" class="botao secundario" onclick={() => irPara("importar-extrato")}>
        <Landmark size={16} strokeWidth={2} aria-hidden="true" /> Importar extrato</button>
      <button type="button" class="botao" onclick={() => irPara("importar-nota")}>
        <ReceiptText size={16} strokeWidth={2} aria-hidden="true" /> Importar notas</button>
    {/snippet}
  </Cabecalho>

  <AvisoPasta />
  {#if mostrarLembrete}
    <div class="aviso" role="region" aria-label="Lembrete de backup">
      <p class="texto">Lembrete do mês: copie a pasta <strong>Backups</strong> (dentro de “{app.nomePasta}”) para um
        pendrive, para proteger os dados se o computador quebrar.</p>
      <button type="button" class="botao secundario pequeno" onclick={jaCopiei}>Já copiei</button>
    </div>
  {/if}

  <h2 class="visualmente-escondido" id="titulo-resumo">Resumo de {nomeDoMes(mes)}</h2>
  <div class="indicadores" aria-labelledby="titulo-resumo">
    {#each cartoes as c (c.rotulo)}
      <div class="indicador">
        <div class="rotulo">{c.rotulo}</div>
        <div class="valor">{c.valor}</div>
        <div class="rodape-indicador">
          {#if c.v}
            <span class={`variacao ${c.v.tom}`}>
              {#if c.v.sobe === true}<TrendingUp size={14} strokeWidth={2.25} aria-hidden="true" />
              {:else if c.v.sobe === false}<TrendingDown size={14} strokeWidth={2.25} aria-hidden="true" />{/if}
              {c.v.texto}</span>
            {#if c.v.sobe !== null}<span class="fraco">em relação a {nomeAnterior}</span>{/if}
          {:else}
            <span class="fraco">{c.detalhe || "Sem movimento"}</span>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  <section class="cartao" aria-labelledby="titulo-grafico">
    <div class="cartao-cabecalho">
      <div>
        <h2 id="titulo-grafico">Entradas e saídas</h2>
        <p class="fraco legenda-cartao">Extrato bancário dos últimos 12 meses</p>
      </div>
    </div>
    {#if temDados}
      <GraficoMeses meses={janela} selecionado={mes} aoEscolher={escolherMes} />
    {:else}
      <div class="vazio">
        <p><strong>Nenhum dado ainda</strong></p>
        <p class="suave">Importe um extrato do banco ou uma nota fiscal para ver os números e o gráfico.</p>
      </div>
    {/if}
  </section>

  <div class="duas-colunas">
    <section class="cartao lista-cartao" aria-labelledby="titulo-notas">
      <div class="cartao-cabecalho">
        <h2 id="titulo-notas">Notas de {nomeDoMes(mes)}</h2>
        <button type="button" class="botao fantasma pequeno" onclick={abrirMes}>Ver {nomeDoMes(mes).split(" ")[0]} em
          detalhes <ChevronRight size={14} aria-hidden="true" /></button>
      </div>
      {#if notas.length}
        <table class="tabela">
          <thead><tr><th scope="col">Data</th><th scope="col">Paciente</th><th scope="col">Forma</th>
            <th scope="col" class="num">Valor</th></tr></thead>
          <tbody>
            {#each notas as n (n.id)}
              <tr><td class="tabular">{formatarData(n.data)}</td><td>{n.nome ?? "—"}</td>
                <td class="suave">{n.formaPagamento ?? "—"}</td><td class="num">{formatarDinheiro(n.valorCentavos)}</td></tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="suave vazio-pequeno">Nenhuma nota neste mês.</p>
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
                <span class="fraco">{TIPOS[i.tipo]} · {quantidade(i)}</span>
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
</div>

<style>
  .seletor-mes { display: flex; align-items: center; gap: 4px; margin-right: 8px; }
  .mes-nome { min-width: 150px; text-align: center; font-weight: 600; font-size: 14px; }
  .rodape-indicador { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; min-height: 18px; }
  .variacao {
    display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border-radius: 4px; font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .variacao.bom { background: var(--sucesso-suave); color: var(--sucesso); }
  .variacao.ruim { background: var(--erro-suave); color: var(--erro); }
  .variacao.neutro { background: #eef0f3; color: var(--texto-2); }
  .legenda-cartao { margin: 2px 0 0; font-size: 12px; }
  .duas-colunas { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  @media (max-width: 1100px) { .duas-colunas { grid-template-columns: minmax(0, 1fr); } }
  .lista-cartao { padding-bottom: 8px; }
  .lista-cartao .tabela { margin: 0 -20px; width: calc(100% + 40px); }
  .lista-cartao .tabela th:first-child, .lista-cartao .tabela td:first-child { padding-left: 20px; }
  .lista-cartao .tabela th:last-child, .lista-cartao .tabela td:last-child { padding-right: 20px; }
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
  .vazio { padding: 36px 0 28px; text-align: center; }
  .vazio p { margin: 0 0 4px; }
  .vazio-pequeno { margin: 8px 0 12px; }
</style>
