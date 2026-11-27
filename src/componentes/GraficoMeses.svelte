<!-- Entradas e saídas dos últimos 12 meses, em SVG próprio (sem biblioteca).
     Colunas a partir de uma linha do zero: entradas para cima (azul), saídas para baixo (vermelho) e um ponto no saldo.
     Cores do par azul x vermelho validadas para daltonismo (contraste >= 3:1 no branco); a posição (acima/abaixo) e a
     legenda escrita também dizem o que é cada coluna. Passar o mouse ou o Tab num mês mostra os valores; clicar (ou
     Enter) escolhe o mês. O botão "Ver como tabela" mostra os mesmos números sem gráfico. -->
<script lang="ts">
  import type { ResumoMes } from "../dados/clinica";
  import { mesCurto, nomeDoMes, nomeDoMesTitulo } from "../regras/meses";
  import { formatarDinheiro } from "../regras/validacao";

  let { meses, selecionado, aoEscolher }: {
    /** Do mais antigo para o mais novo (meses sem dados com zero). */
    meses: ResumoMes[];
    selecionado: string;
    aoEscolher: (competencia: string) => void;
  } = $props();

  const L = 1000; // largura do desenho (o SVG se ajusta à tela)
  const A = 300;
  const ESQ = 92;
  const DIR = 12;
  const TOPO = 16;
  const BASE_EIXO = 34; // faixa dos nomes dos meses
  const COLUNA = 22; // ~24 px na tela

  let tabela = $state(false);
  let foco = $state<number | null>(null);

  /** Passo "redondo" para as linhas de referência (1, 2, 2,5 ou 5 vezes uma potência de 10, em centavos). */
  function passo(maximo: number): number {
    const bruto = Math.max(maximo, 100) / 3;
    const pot = 10 ** Math.floor(Math.log10(bruto));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * pot >= bruto) return m * pot;
    return 10 * pot;
  }

  const escala = $derived.by(() => {
    const maxE = Math.max(0, ...meses.map((m) => m.entradasCentavos));
    const maxS = Math.max(0, ...meses.map((m) => -m.saidasCentavos));
    const p = passo(Math.max(maxE, maxS));
    const topo = Math.max(p, Math.ceil(maxE / p) * p);
    const fundo = maxS > 0 ? Math.ceil(maxS / p) * p : 0;
    const alturaPlot = A - TOPO - BASE_EIXO;
    const y = (v: number) => TOPO + ((topo - v) / (topo + fundo)) * alturaPlot;
    const marcas: number[] = [];
    for (let v = -fundo; v <= topo + 1; v += p) marcas.push(v);
    return { y, marcas, zero: y(0) };
  });

  const faixa = $derived((L - ESQ - DIR) / Math.max(meses.length, 1));
  const centro = (i: number) => ESQ + faixa * i + faixa / 2;
  const vazio = $derived(meses.every((m) => !m.entradasCentavos && !m.saidasCentavos));

  /** Valores do eixo, curtos: "R$ 500", "R$ 12 mil", "R$ 1,2 mi". */
  function curto(centavos: number): string {
    const reais = Math.abs(centavos) / 100;
    const sinal = centavos < 0 ? "-" : "";
    if (reais >= 1_000_000) return `${sinal}R$ ${(reais / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
    if (reais >= 1000) return `${sinal}R$ ${(reais / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
    return `${sinal}R$ ${reais.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
  }

  /** Coluna com a ponta arredondada (4) e reta na linha do zero. */
  function coluna(x: number, de: number, ate: number): string {
    const alto = Math.abs(ate - de);
    if (alto < 0.5) return "";
    const r = Math.min(4, alto, COLUNA / 2);
    const esq = x - COLUNA / 2;
    const dir = x + COLUNA / 2;
    if (ate < de) { // para cima
      return `M${esq},${de}V${ate + r}Q${esq},${ate} ${esq + r},${ate}H${dir - r}Q${dir},${ate} ${dir},${ate + r}V${de}Z`;
    }
    return `M${esq},${de}V${ate - r}Q${esq},${ate} ${esq + r},${ate}H${dir - r}Q${dir},${ate} ${dir},${ate - r}V${de}Z`;
  }

  const descricao = (m: ResumoMes) => `${nomeDoMesTitulo(m.competencia)}: entradas ${formatarDinheiro(m.entradasCentavos)}, `
    + `saídas ${formatarDinheiro(m.saidasCentavos)}, saldo ${formatarDinheiro(m.saldoCentavos)}.`;

  function tecla(e: KeyboardEvent, m: ResumoMes) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoEscolher(m.competencia); }
  }
</script>

<div class="grafico coluna">
  <div class="topo-grafico">
    <ul class="legenda" aria-label="Legenda">
      <li><span class="chave entrada" aria-hidden="true"></span> Entradas</li>
      <li><span class="chave saida" aria-hidden="true"></span> Saídas</li>
      <li><span class="chave saldo" aria-hidden="true"></span> Saldo</li>
    </ul>
    <div class="alternar" role="group" aria-label="Mostrar como">
      <button type="button" aria-pressed={!tabela} onclick={() => (tabela = false)}>Gráfico</button>
      <button type="button" aria-pressed={tabela} onclick={() => (tabela = true)}>Tabela</button>
    </div>
  </div>

  {#if vazio && !tabela}
    <p class="suave">Ainda não há lançamentos do extrato nos últimos 12 meses. O gráfico aparece quando um extrato for
      importado.</p>
  {:else if tabela}
    <div class="tabela-rolavel">
      <table class="tabela">
        <caption class="visualmente-escondido">Entradas, saídas e saldo do extrato, e as notas, nos últimos 12 meses</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col" class="num">Entradas</th><th scope="col" class="num">Saídas</th>
          <th scope="col" class="num">Saldo</th><th scope="col" class="num">Notas</th></tr></thead>
        <tbody>
          {#each [...meses].reverse() as m (m.competencia)}
            <tr class:escolhido={m.competencia === selecionado}>
              <th scope="row">{nomeDoMesTitulo(m.competencia)}</th>
              <td class="num">{formatarDinheiro(m.entradasCentavos)}</td>
              <td class="num" class:valor-negativo={m.saidasCentavos < 0}>{formatarDinheiro(m.saidasCentavos)}</td>
              <td class="num" class:valor-negativo={m.saldoCentavos < 0}>{formatarDinheiro(m.saldoCentavos)}</td>
              <td class="num">{m.notas} · {formatarDinheiro(m.totalNotasCentavos)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <div class="area">
      <svg viewBox={`0 0 ${L} ${A}`} role="group" aria-label="Gráfico de entradas e saídas nos últimos 12 meses. Use Tab para ouvir cada mês.">
        <!-- linhas de referência e valores do eixo -->
        {#each escala.marcas as v (v)}
          <line class={v === 0 ? "zero" : "grade"} x1={ESQ} x2={L - DIR} y1={escala.y(v)} y2={escala.y(v)} />
          <text class="eixo" x={ESQ - 12} y={escala.y(v) + 4} text-anchor="end">{v === 0 ? "R$ 0" : curto(v)}</text>
        {/each}
        {#each meses as m, i (m.competencia)}
          {@const x = centro(i)}
          {@const escolhido = m.competencia === selecionado}
          <g class="mes" class:escolhido class:focado={foco === i} role="button" tabindex="0"
            aria-label={`${descricao(m)}${escolhido ? " Mês escolhido." : " Clique para escolher este mês."}`}
            aria-pressed={escolhido}
            onclick={() => aoEscolher(m.competencia)} onkeydown={(e) => tecla(e, m)}
            onpointerenter={() => (foco = i)} onpointerleave={() => (foco = null)}
            onfocus={() => (foco = i)} onblur={() => (foco = null)}>
            <rect class="faixa" x={x - faixa / 2 + 3} y={TOPO - 8} width={faixa - 6} height={A - TOPO + 8 - 4} rx="6" />
            {#if m.entradasCentavos}<path class="entrada" d={coluna(x, escala.zero - 1, escala.y(m.entradasCentavos))} />{/if}
            {#if m.saidasCentavos}<path class="saida" d={coluna(x, escala.zero + 1, escala.y(m.saidasCentavos))} />{/if}
            {#if m.entradasCentavos || m.saidasCentavos}
              <circle class="saldo" cx={x + COLUNA / 2 + 8} cy={escala.y(m.saldoCentavos)} r="4.5" />
            {/if}
            <text class="mes-nome" class:forte={escolhido} x={x} y={A - 10} text-anchor="middle">{mesCurto(m.competencia)}</text>
          </g>
        {/each}
      </svg>
      {#if foco !== null && meses[foco]}
        {@const m = meses[foco]!}
        <div class="dica" role="presentation" style:left={`${(centro(foco) / L) * 100}%`}
          class:para-esquerda={foco > meses.length / 2}>
          <p class="dica-titulo">{nomeDoMesTitulo(m.competencia)}</p>
          <p><span class="linha-chave entrada"></span><strong>{formatarDinheiro(m.entradasCentavos)}</strong> entradas</p>
          <p><span class="linha-chave saida"></span><strong>{formatarDinheiro(m.saidasCentavos)}</strong> saídas</p>
          <p><span class="linha-chave saldo"></span><strong>{formatarDinheiro(m.saldoCentavos)}</strong> saldo</p>
          <p class="suave">{m.notas} {m.notas === 1 ? "nota" : "notas"} · {formatarDinheiro(m.totalNotasCentavos)}</p>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .grafico { --entrada: #2a78d6; --saida: #e34948; --saldo: #2b2f36; gap: 10px; }
  .topo-grafico { display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .legenda { list-style: none; margin: 0; padding: 0; display: flex; gap: 18px; flex-wrap: wrap; font-size: 12px;
    color: var(--texto-2); }
  .legenda li { display: flex; align-items: center; gap: 6px; }
  .chave { display: inline-block; width: 10px; height: 10px; border-radius: 3px; }
  .chave.entrada { background: var(--entrada); }
  .chave.saida { background: var(--saida); }
  .chave.saldo { width: 8px; height: 8px; border-radius: 50%; background: var(--saldo); }
  .alternar { display: inline-flex; padding: 2px; background: #eef0f3; border-radius: var(--raio-p); }
  .alternar button {
    height: 28px; padding: 0 12px; border: 0; border-radius: 5px; background: transparent; color: var(--texto-2);
    font-size: 13px; font-weight: 500; cursor: pointer;
  }
  .alternar button[aria-pressed="true"] { background: #fff; color: var(--texto); box-shadow: var(--sombra-1); }
  .area { position: relative; }
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .grade { stroke: #edf0f3; stroke-width: 1; }
  .zero { stroke: #b7bec9; stroke-width: 1; }
  .eixo { font-size: 12.5px; fill: var(--texto-3); font-variant-numeric: tabular-nums; }
  .mes { cursor: pointer; outline: none; }
  .faixa { fill: transparent; }
  .mes.escolhido .faixa { fill: #f1f4f8; }
  .mes.focado .faixa { fill: #eaf0f8; }
  .mes:focus-visible .faixa { fill: #eaf0f8; stroke: var(--acento); stroke-width: 2; }
  .entrada { fill: var(--entrada); }
  .saida { fill: var(--saida); }
  .saldo { fill: var(--saldo); stroke: #fff; stroke-width: 2; }
  .mes.focado .entrada, .mes.focado .saida { filter: brightness(1.08); }
  .mes-nome { font-size: 12.5px; fill: var(--texto-3); }
  .mes-nome.forte { font-weight: 600; fill: var(--texto); }
  .dica {
    position: absolute; top: 0; transform: translateX(14px); pointer-events: none; z-index: 2; min-width: 200px;
    background: #fff; border: 1px solid var(--borda); border-radius: var(--raio); padding: 10px 12px;
    box-shadow: var(--sombra-2); font-size: 13px;
  }
  .dica.para-esquerda { transform: translateX(calc(-100% - 14px)); }
  .dica p { margin: 0; display: flex; align-items: center; gap: 8px; white-space: nowrap; line-height: 1.6; }
  .dica .dica-titulo { font-weight: 600; margin-bottom: 2px; }
  .dica strong { font-variant-numeric: tabular-nums; }
  .linha-chave { display: inline-block; width: 12px; height: 2px; border-radius: 2px; }
  .linha-chave.entrada { background: var(--entrada); }
  .linha-chave.saida { background: var(--saida); }
  .linha-chave.saldo { background: var(--saldo); }
  .tabela-rolavel { overflow-x: auto; }
  tr.escolhido { background: var(--acento-suave); font-weight: 600; }
  @media (forced-colors: active) {
    .entrada, .chave.entrada, .linha-chave.entrada { fill: Highlight; background: Highlight; }
    .saida, .chave.saida, .linha-chave.saida { fill: CanvasText; background: CanvasText; }
  }
</style>
