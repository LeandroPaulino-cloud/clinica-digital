<!-- Tela inicial: seletor de empresa, resumo do mês (vazio por enquanto) e os botões de importação (em breve). -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import SeletorEmpresas from "../componentes/SeletorEmpresas.svelte";
  import type { ResumoMes } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app, clinica, trocarEmpresa } from "../estado.svelte";
  import { formatarDinheiro } from "../regras/validacao";
  import { lembreteVencido, PREF_ULTIMO_LEMBRETE } from "./lembretes";

  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
    "novembro", "dezembro"];
  const hoje = new Date();
  const competencia = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const nomeMes = `${MESES[hoje.getMonth()]} de ${hoje.getFullYear()}`;

  let resumo = $state<ResumoMes | null>(null);
  let mostrarLembrete = $state(false);

  $effect(() => {
    const id = app.ativa?.id;
    void app.sinc.ultimaVez; // recarrega o resumo depois de cada gravação
    if (id) void clinica.resumoMes(id, competencia).then((r) => { resumo = r; });
  });

  $effect(() => {
    if (app.tipoPasta !== "local") { mostrarLembrete = false; return; }
    void clinica.preferencia<string>(PREF_ULTIMO_LEMBRETE).then((u) => { mostrarLembrete = lembreteVencido(u); });
  });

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

  const emBreve = () => avisar("Em breve: esta função chega na próxima versão do app.");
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

  <section class="cartao coluna" aria-labelledby="titulo-resumo">
    <h2 id="titulo-resumo">Resumo de {nomeMes}</h2>
    <div class="indicadores">
      <div class="indicador"><div class="rotulo">Entradas no extrato</div>
        <div class="valor">{formatarDinheiro(resumo?.entradasCentavos ?? 0)}</div></div>
      <div class="indicador"><div class="rotulo">Saídas no extrato</div>
        <div class="valor">{formatarDinheiro(resumo?.saidasCentavos ?? 0)}</div></div>
      <div class="indicador"><div class="rotulo">Saldo do mês</div>
        <div class="valor">{formatarDinheiro(resumo?.saldoCentavos ?? 0)}</div></div>
      <div class="indicador"><div class="rotulo">Notas do mês</div>
        <div class="valor">{resumo?.notas ?? 0} · {formatarDinheiro(resumo?.totalNotasCentavos ?? 0)}</div></div>
    </div>
    {#if !resumo || (resumo.lancamentos === 0 && resumo.notas === 0)}
      <p class="suave">Ainda não há dados deste mês para esta empresa. O gráfico e o histórico por mês aparecem aqui
        quando os extratos e as notas forem importados.</p>
    {/if}
  </section>

  <section class="coluna" aria-labelledby="titulo-importar">
    <h2 id="titulo-importar">Importar <span class="selo-breve" id="em-breve">Em breve</span></h2>
    <div class="linha">
      <button type="button" class="botao grande" aria-disabled="true" aria-describedby="em-breve" onclick={emBreve}>
        <span class="icone" aria-hidden="true">🏦</span> Importar extrato (.ofx)
      </button>
      <button type="button" class="botao grande" aria-disabled="true" aria-describedby="em-breve" onclick={emBreve}>
        <span class="icone" aria-hidden="true">🧾</span> Importar print de nota
      </button>
    </div>
  </section>
</div>
