<!-- Séries em reais mês a mês, em SVG próprio, em três estilos (colunas lado a lado, linhas ou área) ou como tabela.
     Um eixo só (todas as séries em reais). O desenho tem a largura real do cartão (as letras não encolhem). Passar o
     mouse ou o Tab num mês mostra os valores; clicar (ou Enter) escolhe o mês. Os meses do período ficam sombreados. -->
<script module lang="ts">
  export type EstiloTempo = "colunas" | "linhas" | "area" | "tabela";
  export interface SerieTempo {
    id: string;
    nome: string;
    cor: string;
    /** Um valor por mês (null = sem dados no mês). */
    valores: (number | null)[];
  }
</script>

<script lang="ts">
  import { mesCurto, nomeDoMesTitulo } from "../regras/meses";
  import { dinheiroCurto } from "../regras/painel";
  import { formatarDinheiro } from "../regras/validacao";

  let { meses, series, estilo, destacados, selecionado, aoEscolher, titulo, vazio, detalhes }: {
    meses: string[];
    series: SerieTempo[];
    estilo: EstiloTempo;
    /** Meses do período escolhido (sombreados). */
    destacados: readonly string[];
    selecionado: string;
    aoEscolher: (competencia: string) => void;
    /** Para leitores de tela e a legenda da tabela. */
    titulo: string;
    /** Frase quando não há dado nenhum. */
    vazio: string;
    /** Linhas a mais na dica de cada mês. */
    detalhes?: (i: number) => string[];
  } = $props();

  let largura = $state(640);
  const L = $derived(Math.max(320, largura));
  const A = 236;
  const ESQ = 70;
  const comNomes = $derived(estilo === "linhas" || estilo === "area");
  const DIR = $derived(comNomes ? 96 : 8);
  const TOPO = 12;
  const BASE_EIXO = 30;

  let foco = $state<number | null>(null);

  /** Passo "redondo" para as linhas de referência (1, 2, 2,5 ou 5 vezes uma potência de 10, em centavos). */
  function passo(maximo: number): number {
    const bruto = Math.max(maximo, 100) / 3;
    const pot = 10 ** Math.floor(Math.log10(bruto));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * pot >= bruto) return m * pot;
    return 10 * pot;
  }

  const escala = $derived.by(() => {
    const vals = series.flatMap((s) => s.valores.filter((v): v is number => v !== null));
    const max = Math.max(0, ...vals);
    const min = Math.min(0, ...vals);
    const p = passo(Math.max(max, -min));
    const topo = Math.max(p, Math.ceil(max / p) * p);
    const fundo = min < 0 ? Math.ceil(-min / p) * p : 0;
    const altura = A - TOPO - BASE_EIXO;
    const y = (v: number) => TOPO + ((topo - v) / (topo + fundo)) * altura;
    const marcas: number[] = [];
    for (let v = -fundo; v <= topo + 1; v += p) marcas.push(v);
    return { y, marcas, zero: y(0) };
  });

  const faixa = $derived((L - ESQ - DIR) / Math.max(meses.length, 1));
  const centro = (i: number) => ESQ + faixa * i + faixa / 2;
  /** Pouco espaço: o nome de um mês sim, outro não (sempre com o último). */
  const pular = $derived(faixa < 46);
  const semDados = $derived(series.every((s) => s.valores.every((v) => v === null)));
  const destaque = $derived(new Set(destacados));
  /** Primeiro e último mês do período dentro do gráfico. */
  const periodo = $derived.by(() => {
    const i = meses.map((m, k) => (destaque.has(m) ? k : -1)).filter((k) => k >= 0);
    return i.length ? { ini: i[0]!, fim: i[i.length - 1]! } : null;
  });

  const larguraColuna = $derived(Math.max(4, Math.min(20, (faixa * 0.64 - (series.length - 1) * 2) / series.length)));
  function xColuna(i: number, k: number): number {
    const grupo = series.length * larguraColuna + (series.length - 1) * 2;
    return centro(i) - grupo / 2 + k * (larguraColuna + 2) + larguraColuna / 2;
  }

  /** Coluna com a ponta arredondada (4) e reta na linha do zero. */
  function coluna(x: number, de: number, ate: number): string {
    const alto = Math.abs(ate - de);
    if (alto < 0.5) return "";
    const w = larguraColuna;
    const r = Math.min(4, alto, w / 2);
    const esq = x - w / 2;
    const dir = x + w / 2;
    const s = ate < de ? 1 : -1; // para cima ou para baixo
    return `M${esq},${de}V${ate + s * r}Q${esq},${ate} ${esq + r},${ate}H${dir - r}Q${dir},${ate} ${dir},${ate + s * r}V${de}Z`;
  }

  /** Trechos seguidos (sem meses vazios no meio) de uma série. */
  function trechos(valores: (number | null)[]): [number, number][][] {
    const t: [number, number][][] = [];
    let atual: [number, number][] = [];
    valores.forEach((v, i) => {
      if (v === null) { if (atual.length) t.push(atual); atual = []; } else atual.push([i, v]);
    });
    if (atual.length) t.push(atual);
    return t;
  }
  const caminhoLinha = (valores: (number | null)[]) => trechos(valores)
    .map((t) => t.map(([i, v], j) => `${j ? "L" : "M"}${centro(i)},${escala.y(v)}`).join("")).join("");
  const caminhoArea = (valores: (number | null)[]) => trechos(valores)
    .map((t) => `M${centro(t[0]![0])},${escala.zero}${t.map(([i, v]) => `L${centro(i)},${escala.y(v)}`).join("")}`
      + `L${centro(t[t.length - 1]![0])},${escala.zero}Z`).join("");

  /** O nome de cada série no fim da linha (no último mês), sem encavalar. */
  const nomesFim = $derived.by(() => {
    if (!comNomes) return [];
    const ultimo = meses.length - 1;
    const r = series.flatMap((s) => {
      const v = s.valores[ultimo];
      return v === null || v === undefined ? [] : [{ id: s.id, nome: s.nome, y: escala.y(v) + 4 }];
    }).sort((a, b) => a.y - b.y);
    for (let k = 1; k < r.length; k++) if (r[k]!.y - r[k - 1]!.y < 15) r[k]!.y = r[k - 1]!.y + 15;
    return r;
  });

  const valorTexto = (v: number | null | undefined) => (v === null || v === undefined ? "sem dados" : formatarDinheiro(v));
  const descricao = (i: number) => `${nomeDoMesTitulo(meses[i]!)}: `
    + series.map((s) => `${s.nome.toLowerCase()} ${valorTexto(s.valores[i])}`).join(", ") + ".";

  function tecla(e: KeyboardEvent, m: string) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoEscolher(m); }
  }
</script>

<div class="grafico-tempo">
  <ul class="legenda" aria-label="Legenda">
    {#each series as s (s.id)}
      <li><span class="chave" class:linha={comNomes} style:background={s.cor} aria-hidden="true"></span>{s.nome}</li>
    {/each}
  </ul>

  {#if estilo === "tabela"}
    <div class="tabela-rolavel">
      <table class="tabela">
        <caption class="visualmente-escondido">{titulo}</caption>
        <thead><tr><th scope="col">Mês</th>{#each series as s (s.id)}<th scope="col" class="num">{s.nome}</th>{/each}</tr></thead>
        <tbody>
          {#each [...meses.keys()].reverse() as i (meses[i])}
            <tr class:escolhido={meses[i] === selecionado} class:no-periodo={destaque.has(meses[i]!)}>
              <th scope="row">{nomeDoMesTitulo(meses[i]!)}</th>
              {#each series as s (s.id)}
                {@const v = s.valores[i] ?? null}
                <td class="num" class:valor-negativo={v !== null && v < 0}>{v === null ? "—" : formatarDinheiro(v)}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if semDados}
    <p class="suave sem-dados">{vazio}</p>
  {:else}
    <div class="area-desenho" bind:clientWidth={largura}>
      <svg viewBox={`0 0 ${L} ${A}`} role="group" aria-label={`${titulo}. Use Tab para ouvir cada mês.`}>
        {#each escala.marcas as v (v)}
          <line class={v === 0 ? "zero" : "grade"} x1={ESQ} x2={L - DIR} y1={escala.y(v)} y2={escala.y(v)} />
          <text class="eixo" x={ESQ - 10} y={escala.y(v) + 4} text-anchor="end">{v === 0 ? "R$ 0" : dinheiroCurto(v)}</text>
        {/each}

        <!-- o período escolhido (uma faixa só) e o mês em foco, por baixo dos desenhos -->
        {#if periodo}
          <rect class="faixa no-periodo" x={centro(periodo.ini) - faixa / 2 + 2} y={TOPO - 6}
            width={faixa * (periodo.fim - periodo.ini + 1) - 4} height={A - TOPO + 6 - 4} rx="6" />
        {/if}
        {#if foco !== null}
          <rect class="faixa focado" x={centro(foco) - faixa / 2 + 2} y={TOPO - 6} width={faixa - 4} height={A - TOPO + 6 - 4}
            rx="6" />
        {/if}

        {#if estilo === "colunas"}
          {#each series as s, k (s.id)}
            {#each s.valores as v, i (i)}
              {#if v !== null && v !== 0}
                <path d={coluna(xColuna(i, k), escala.zero + (v > 0 ? -1 : 1), escala.y(v))} style:fill={s.cor} />
              {/if}
            {/each}
          {/each}
        {:else}
          {#each series as s (s.id)}
            {#if estilo === "area"}<path class="preenchimento" d={caminhoArea(s.valores)} style:fill={s.cor} />{/if}
            <path class="traco" d={caminhoLinha(s.valores)} style:stroke={s.cor} />
          {/each}
          {#each series as s (s.id)}
            {#each s.valores as v, i (i)}
              {#if v !== null}
                <circle class="ponto" cx={centro(i)} cy={escala.y(v)} r={foco === i ? 5 : 4} style:fill={s.cor} />
              {/if}
            {/each}
          {/each}
          {#each nomesFim as n (n.id)}
            <text class="nome-fim" x={centro(meses.length - 1) + 12} y={n.y}>{n.nome}</text>
          {/each}
        {/if}

        {#each meses as m, i (m)}
          {@const escolhido = m === selecionado}
          <g class="mes" role="button" tabindex="0" aria-pressed={escolhido}
            aria-label={`${descricao(i)}${escolhido ? " Mês escolhido." : " Clique para escolher este mês."}`}
            onclick={() => aoEscolher(m)} onkeydown={(e) => tecla(e, m)}
            onpointerenter={() => (foco = i)} onpointerleave={() => (foco = null)}
            onfocus={() => (foco = i)} onblur={() => (foco = null)}>
            <rect class="alvo" x={centro(i) - faixa / 2} y={TOPO - 6} width={faixa} height={A - TOPO + 6} />
            {#if !pular || (meses.length - 1 - i) % 2 === 0 || escolhido}
              <text class="mes-nome" class:forte={escolhido} x={centro(i)} y={A - 9} text-anchor="middle">{mesCurto(m)}</text>
            {/if}
          </g>
        {/each}
      </svg>

      {#if foco !== null && meses[foco]}
        {@const i = foco}
        <div class="dica" role="presentation" style:left={`${(centro(i) / L) * 100}%`}
          class:para-esquerda={i > meses.length / 2}>
          <p class="dica-titulo">{nomeDoMesTitulo(meses[i]!)}</p>
          {#each series as s (s.id)}
            <p><span class="linha-chave" style:background={s.cor}></span><strong>{valorTexto(s.valores[i])}</strong>
              {s.nome.toLowerCase()}</p>
          {/each}
          {#each detalhes?.(i) ?? [] as d (d)}<p class="suave">{d}</p>{/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .grafico-tempo { display: flex; flex-direction: column; gap: 10px; }
  .legenda { list-style: none; margin: 0; padding: 0; display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px;
    color: var(--texto-2); }
  .legenda li { display: flex; align-items: center; gap: 6px; }
  .chave { display: inline-block; width: 10px; height: 10px; border-radius: 3px; }
  .chave.linha { width: 14px; height: 3px; border-radius: 2px; }
  .area-desenho { position: relative; }
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .grade { stroke: #edf0f3; stroke-width: 1; }
  .zero { stroke: #b7bec9; stroke-width: 1; }
  .eixo { font-size: 12px; fill: var(--texto-3); font-variant-numeric: tabular-nums; }
  .faixa { fill: transparent; }
  .faixa.no-periodo { fill: #f1f4f8; }
  .faixa.focado { fill: #e3eaf5; opacity: 0.8; }
  .alvo { fill: transparent; }
  .mes { cursor: pointer; outline: none; }
  .mes:focus-visible .alvo { stroke: var(--acento); stroke-width: 2; rx: 6; }
  .traco { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .preenchimento { opacity: 0.1; }
  .ponto { stroke: #fff; stroke-width: 2; }
  .nome-fim { font-size: 12px; fill: var(--texto-2); font-weight: 500; }
  .mes-nome { font-size: 12px; fill: var(--texto-3); }
  .mes-nome.forte { font-weight: 600; fill: var(--texto); }
  .sem-dados { margin: 24px 0; text-align: center; }
  .dica {
    position: absolute; top: 0; transform: translateX(14px); pointer-events: none; z-index: 2; min-width: 190px;
    background: #fff; border: 1px solid var(--borda); border-radius: var(--raio); padding: 10px 12px;
    box-shadow: var(--sombra-2); font-size: 13px;
  }
  .dica.para-esquerda { transform: translateX(calc(-100% - 14px)); }
  .dica p { margin: 0; display: flex; align-items: center; gap: 8px; white-space: nowrap; line-height: 1.6; }
  .dica .dica-titulo { font-weight: 600; margin-bottom: 2px; }
  .dica strong { font-variant-numeric: tabular-nums; }
  .linha-chave { display: inline-block; width: 12px; height: 3px; border-radius: 2px; flex: none; }
  .tabela-rolavel { overflow-x: auto; }
  tr.no-periodo { background: var(--superficie-2); }
  tr.escolhido { background: var(--acento-suave); font-weight: 600; }
</style>
