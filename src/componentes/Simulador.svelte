<!-- Simulador de compra da clínica: valor, à vista ou parcelado (com juros, se houver), e quanto a parcela consome do
     resultado médio do extrato por mês. A base vem do período escolhido no painel (pelo menos os últimos 3 meses). -->
<script lang="ts">
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import TriangleExclamationPoint from "@lucide/svelte/icons/triangle-exclamation-point";
  import { nomeDoMes } from "../regras/meses";
  import { type BaseSimulador, type Faixa, nomeDoPeriodo, porcento, simular } from "../regras/painel";
  import { formatarDinheiro, parseValor } from "../regras/validacao";
  import EscolherEstilo from "./EscolherEstilo.svelte";

  let { base }: { base: BaseSimulador | null } = $props();

  let valorTexto = $state("");
  let modo = $state<"avista" | "parcelado">("parcelado");
  let parcelasTexto = $state("10");
  let jurosTexto = $state("");

  const valor = $derived(parseValor(valorTexto));
  const parcelas = $derived(modo === "avista" ? 1 : Math.min(120, Math.max(2, Math.round(Number(parcelasTexto) || 0))));
  const juros = $derived(modo === "avista" ? 0 : Math.max(0, (parseValor(jurosTexto) ?? 0) / 10000));
  const resultado = $derived(base && valor && valor > 0 ? simular({ valorCentavos: valor, parcelas, jurosMes: juros }, base)
    : null);

  const FAIXAS: Record<Faixa, { texto: string; tom: "bom" | "atencao" | "ruim" }> = {
    folga: { texto: "Cabe com folga", tom: "bom" },
    atencao: { texto: "Cabe, mas pesa", tom: "atencao" },
    aperta: { texto: "Aperta: consome quase todo o resultado", tom: "atencao" },
    "nao-cabe": { texto: "Passa do resultado médio de um mês", tom: "ruim" },
    negativo: { texto: "O resultado médio está negativo: a compra aumenta o prejuízo", tom: "ruim" },
  };
  const faixa = $derived(resultado ? FAIXAS[resultado.faixa] : null);
  const mesesBase = $derived(base ? `${base.meses.length} ${base.meses.length === 1 ? "mês" : "meses"}` : "");
</script>

<section class="cartao simulador" aria-labelledby="titulo-simulador">
  <div class="cartao-cabecalho">
    <div>
      <h2 id="titulo-simulador">Simulador de compra</h2>
      <p class="fraco legenda-cartao">Quanto uma compra da clínica pesa no resultado do mês</p>
    </div>
  </div>

  {#if !base}
    <p class="suave sem-base">Importe o extrato do banco para simular: a conta usa o resultado do extrato (entradas menos
      saídas) dos últimos meses.</p>
  {:else}
    <div class="corpo">
      <div class="entradas">
        <div class="campo">
          <label for="sim-valor">Valor da compra (R$)</label>
          <input id="sim-valor" inputmode="decimal" placeholder="Ex.: 25.000,00" bind:value={valorTexto} />
        </div>
        <div class="campo">
          <span class="rotulo-campo" id="sim-modo">Pagamento</span>
          <EscolherEstilo rotulo="Pagamento" bind:valor={modo}
            opcoes={[{ valor: "avista", rotulo: "À vista" }, { valor: "parcelado", rotulo: "Parcelado" }]} />
        </div>
        {#if modo === "parcelado"}
          <div class="duas">
            <div class="campo">
              <label for="sim-parcelas">Parcelas</label>
              <input id="sim-parcelas" type="number" min="2" max="120" bind:value={parcelasTexto} />
            </div>
            <div class="campo">
              <label for="sim-juros">Juros ao mês (%)</label>
              <input id="sim-juros" inputmode="decimal" placeholder="0" bind:value={jurosTexto} />
            </div>
          </div>
        {/if}
        <p class="fraco base">Base: resultado médio de <strong>{formatarDinheiro(base.resultadoMedio)}</strong> por mês no
          extrato, em {mesesBase} ({nomeDoPeriodo([base.meses[0]!, base.meses[base.meses.length - 1]!])}).</p>
      </div>

      <div class="saida" aria-live="polite">
        {#if !resultado}
          <p class="suave">Digite o valor da compra para ver quanto ela pesa no mês.</p>
        {:else}
          <p class="parcela">
            {#if parcelas > 1}<span class="vezes">{parcelas} ×</span> {formatarDinheiro(resultado.parcela)}
            {:else}{formatarDinheiro(resultado.parcela)} <span class="vezes">à vista</span>{/if}
          </p>
          <div class={`medidor ${faixa!.tom}`}>
            <div class="trilho" aria-hidden="true">
              <span class="preenche" style:width={`${Math.min(1, resultado.fracao ?? 1) * 100}%`}></span>
            </div>
            <p class="veredito">
              {#if faixa!.tom === "bom"}<CircleCheck size={16} strokeWidth={2.25} aria-hidden="true" />
              {:else if faixa!.tom === "atencao"}<TriangleExclamationPoint size={16} strokeWidth={2.25} aria-hidden="true" />
              {:else}<CircleX size={16} strokeWidth={2.25} aria-hidden="true" />{/if}
              <span><strong>{faixa!.texto}</strong>{#if resultado.fracao !== null}: {parcelas > 1 ? "a parcela consome" : "o valor equivale a"}
                {porcento(resultado.fracao)} do resultado médio de um mês{/if}.</span>
            </p>
          </div>
          <dl class="numeros">
            <div><dt>Sobra por mês, em média, depois da {parcelas > 1 ? "parcela" : "compra"}</dt>
              <dd class:valor-negativo={resultado.sobra < 0}>{formatarDinheiro(resultado.sobra)}</dd></div>
            <div><dt>No pior mês da base ({nomeDoMes(base.pior.competencia)}), ficaria</dt>
              <dd class:valor-negativo={resultado.piorDepois < 0}>{formatarDinheiro(resultado.piorDepois)}</dd></div>
            {#if parcelas > 1}
              <div><dt>Total pago</dt><dd>{formatarDinheiro(resultado.total)}{#if resultado.juros > 0}<span
                class="fraco juros">{formatarDinheiro(resultado.juros)} de juros</span>{/if}</dd></div>
            {/if}
          </dl>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .legenda-cartao { margin: 2px 0 0; font-size: 12px; }
  .sem-base { margin: 4px 0 8px; }
  .corpo { display: grid; grid-template-columns: minmax(220px, 1fr) minmax(240px, 1.2fr); gap: 24px; }
  @media (max-width: 1250px) { .corpo { grid-template-columns: minmax(0, 1fr); } }
  .entradas { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .entradas input { width: 100%; min-width: 0; box-sizing: border-box; }
  .campo { display: flex; flex-direction: column; gap: 6px; }
  .campo label, .rotulo-campo { font-size: 13px; font-weight: 600; color: var(--texto); }
  .duas { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
  .base { margin: 0; font-size: 12px; line-height: 1.5; }
  .saida { display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; background: var(--superficie-2);
    border: 1px solid var(--borda); border-radius: var(--raio); }
  .saida > .suave { margin: auto 0; }
  .parcela { margin: 0; font-size: 26px; font-weight: 600; letter-spacing: -0.01em; }
  .vezes { font-size: 15px; font-weight: 500; color: var(--texto-2); }
  .medidor { --cor: var(--sucesso); display: flex; flex-direction: column; gap: 8px; }
  .medidor.atencao { --cor: var(--aviso); }
  .medidor.ruim { --cor: var(--erro); }
  .trilho { height: 8px; border-radius: 4px; background: #e6e9ee; overflow: hidden; }
  .preenche { display: block; height: 100%; border-radius: 4px; background: var(--cor); }
  .veredito { margin: 0; display: flex; gap: 8px; align-items: flex-start; font-size: 13px; line-height: 1.45; }
  .veredito :global(svg) { color: var(--cor); flex: none; margin-top: 1px; }
  .numeros { margin: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
  .numeros div { display: flex; justify-content: space-between; gap: 12px; padding-top: 6px; border-top: 1px solid var(--borda); }
  .numeros dt { color: var(--texto-2); }
  .numeros dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
  .numeros .juros { display: block; font-weight: 400; font-size: 12px; }
</style>
