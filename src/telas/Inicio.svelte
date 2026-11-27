<!-- Tela inicial (painel): empresa, importar, os números do mês escolhido, o gráfico dos últimos 12 meses e os
     caminhos para o histórico por mês e para exportar a planilha. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import GraficoMeses from "../componentes/GraficoMeses.svelte";
  import SeletorEmpresas from "../componentes/SeletorEmpresas.svelte";
  import type { ResumoMes } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app, clinica, irPara, trocarEmpresa } from "../estado.svelte";
  import { mesAtual, nomeDoMes, nomeDoMesTitulo, somarMeses, ultimosMeses } from "../regras/meses";
  import { formatarDinheiro } from "../regras/validacao";
  import { lembreteVencido, PREF_ULTIMO_LEMBRETE } from "./lembretes";

  const atual = mesAtual();
  let resumos = $state.raw<Map<string, ResumoMes> | null>(null);
  let mostrarLembrete = $state(false);

  $effect(() => {
    const id = app.ativa?.id;
    void app.versaoDados; // recarrega depois de cada gravação
    if (id) void clinica.resumosPorMes(id).then((r) => { resumos = r; });
  });

  $effect(() => {
    if (app.tipoPasta !== "local") { mostrarLembrete = false; return; }
    void clinica.preferencia<string>(PREF_ULTIMO_LEMBRETE).then((u) => { mostrarLembrete = lembreteVencido(u); });
  });

  /** Mês aberto ao entrar: o escolhido antes; senão, o mês atual (ou o último com dados, se o atual estiver vazio). */
  const mes = $derived.by(() => {
    if (app.mes) return app.mes;
    if (!resumos || resumos.has(atual)) return atual;
    return [...resumos.keys()].filter((m) => m <= atual).sort().pop() ?? atual;
  });
  const vazio = (competencia: string): ResumoMes => ({ competencia, entradasCentavos: 0, saidasCentavos: 0,
    saldoCentavos: 0, lancamentos: 0, notas: 0, totalNotasCentavos: 0 });
  const resumo = $derived(resumos?.get(mes) ?? vazio(mes));
  // a janela do gráfico termina no mês atual; se o mês escolhido for mais antigo que isso, acompanha ele
  const fimJanela = $derived(mes < somarMeses(atual, -11) ? somarMeses(mes, 6) : atual);
  const janela = $derived(ultimosMeses(fimJanela > atual ? atual : fimJanela).map((m) => resumos?.get(m) ?? vazio(m)));
  const temDados = $derived(!!resumos?.size);

  function escolherMes(m: string) {
    if (m > atual) return;
    app.mes = m;
  }

  async function escolher(e: Empresa) {
    if (e.id === app.ativa?.id) return;
    await trocarEmpresa(e);
    avisar(`Agora você está usando: ${e.nome}`);
  }

  async function jaCopiei() {
    await clinica.definirPreferencia(PREF_ULTIMO_LEMBRETE, new Date().toISOString());
    mostrarLembrete = false;
    avisar("Ótimo! O próximo lembrete será daqui a um mês.", "sucesso");
  }

  function abrirHistorico() {
    app.mes = mes;
    irPara("historico");
  }
</script>

<div class="conteudo">
  <AvisoPasta />

  {#if mostrarLembrete}
    <div class="aviso" role="region" aria-label="Lembrete de backup">
      <p class="texto">Lembrete do mês: copie a pasta <strong>Backups</strong> (dentro de “{app.nomePasta}”) para um
        pendrive. Assim os dados ficam protegidos se o computador quebrar.</p>
      <button type="button" class="botao" onclick={jaCopiei}>Já copiei</button>
    </div>
  {/if}

  <section class="coluna" aria-labelledby="titulo-empresa">
    <h2 id="titulo-empresa">Empresa</h2>
    <SeletorEmpresas empresas={app.empresas} ativa={app.ativa} aoTrocar={escolher} />
  </section>

  <section class="coluna" aria-labelledby="titulo-importar">
    <h2 id="titulo-importar">Importar</h2>
    <div class="linha">
      <button type="button" class="botao grande" onclick={() => irPara("importar-extrato")}>
        <span class="icone" aria-hidden="true">🏦</span> Importar extrato (.ofx ou .xlsx)
      </button>
      <button type="button" class="botao grande" onclick={() => irPara("importar-nota")}>
        <span class="icone" aria-hidden="true">🧾</span> Importar nota fiscal (print, PDF ou XML)
      </button>
    </div>
  </section>

  <section class="cartao coluna painel" aria-labelledby="titulo-resumo">
    <div class="cabecalho-painel">
      <h2 id="titulo-resumo">Resumo de {nomeDoMes(mes)}</h2>
      <div class="troca-mes" role="group" aria-label="Trocar o mês">
        <button type="button" class="botao secundario" onclick={() => escolherMes(somarMeses(mes, -1))}
          aria-label={`Mês anterior: ${nomeDoMes(somarMeses(mes, -1))}`}>
          <span class="icone" aria-hidden="true">‹</span> Mês anterior</button>
        <button type="button" class="botao secundario" onclick={() => escolherMes(somarMeses(mes, 1))}
          disabled={mes >= atual} aria-label={`Próximo mês: ${nomeDoMes(somarMeses(mes, 1))}`}>
          Próximo mês <span class="icone" aria-hidden="true">›</span></button>
      </div>
    </div>

    <div class="indicadores">
      <div class="indicador"><div class="rotulo">Entradas no extrato</div>
        <div class="valor">{formatarDinheiro(resumo.entradasCentavos)}</div></div>
      <div class="indicador"><div class="rotulo">Saídas no extrato</div>
        <div class="valor">{formatarDinheiro(resumo.saidasCentavos)}</div></div>
      <div class="indicador"><div class="rotulo">Saldo do mês</div>
        <div class="valor">{formatarDinheiro(resumo.saldoCentavos)}</div></div>
      <div class="indicador"><div class="rotulo">Notas do mês</div>
        <div class="valor">{resumo.notas} · {formatarDinheiro(resumo.totalNotasCentavos)}</div></div>
    </div>
    {#if resumo.lancamentos === 0 && resumo.notas === 0}
      <p class="suave" style="margin: 0">Não há dados de {nomeDoMes(mes)} nesta empresa.{temDados ? "" :
        " O gráfico e o histórico aparecem quando os extratos e as notas forem importados."}</p>
    {/if}

    {#if temDados}
      <h3 style="margin: 8px 0 0">Entradas e saídas nos últimos 12 meses</h3>
      <GraficoMeses meses={janela} selecionado={mes} aoEscolher={escolherMes} />
    {/if}

    <div class="linha-botoes">
      <button type="button" class="botao" onclick={abrirHistorico}>
        <span class="icone" aria-hidden="true">📅</span> Ver {nomeDoMesTitulo(mes)} em detalhes</button>
      <button type="button" class="botao secundario" onclick={() => { app.mes = null; irPara("historico"); }}>
        Histórico de todos os meses</button>
      <button type="button" class="botao secundario" onclick={() => { app.mes = mes; irPara("exportar"); }}>
        <span class="icone" aria-hidden="true">⬇</span> Exportar planilha (.xlsx ou .ods)</button>
    </div>
  </section>
</div>

<style>
  .painel { gap: 18px; }
  .cabecalho-painel { display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .cabecalho-painel h2 { margin: 0; }
  .troca-mes { display: flex; gap: 10px; flex-wrap: wrap; }
  .linha-botoes { display: flex; gap: 14px; flex-wrap: wrap; }
</style>
