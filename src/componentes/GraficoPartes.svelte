<!-- Um total dividido em partes (por forma de pagamento, recebido x a receber), em barras, em rosca ou como tabela.
     Barras: uma cor só (o que não foi informado em cinza), da maior para a menor quando `ordenar`. Rosca: cada parte
     com a cor fixa dela e, ao lado, o nome, o valor e a porcentagem de cada uma (a cor nunca é a única pista). -->
<script module lang="ts">
  export type EstiloPartes = "barras" | "rosca" | "tabela";
</script>

<script lang="ts">
  import { dinheiroCurto, porcento, type Parte } from "../regras/painel";
  import { formatarDinheiro } from "../regras/validacao";
  import { CINZA, corDaParte, SERIES } from "./paleta";

  let { partes, estilo, titulo, vazio, ordenar = true }: {
    partes: Parte[];
    estilo: EstiloPartes;
    titulo: string;
    vazio: string;
    /** Barras da maior para a menor (para partes sem ordem natural). */
    ordenar?: boolean;
  } = $props();

  let foco = $state<string | null>(null);

  const total = $derived(partes.reduce((a, p) => a + p.valor, 0));
  const emBarras = $derived(ordenar ? [...partes].sort((a, b) => b.valor - a.valor) : partes);
  const maior = $derived(Math.max(1, ...partes.map((p) => p.valor)));
  const fracao = (p: Parte) => (total ? p.valor / total : 0);

  // rosca
  const R = 70;
  const ESPESSURA = 20;
  const C = 80;
  const setores = $derived.by(() => {
    let a = -Math.PI / 2;
    return partes.map((p) => {
      const ini = a;
      a += fracao(p) * Math.PI * 2;
      return { p, ini, fim: a };
    });
  });
  function ponto(ang: number, raio: number): string {
    return `${C + raio * Math.cos(ang)},${C + raio * Math.sin(ang)}`;
  }
  function setor(ini: number, fim: number): string {
    const r = R - ESPESSURA;
    if (fim - ini >= Math.PI * 2 - 1e-6) { // parte única: o anel inteiro
      return `M${ponto(-Math.PI / 2, R)}A${R},${R} 0 1 1 ${ponto(Math.PI / 2, R)}A${R},${R} 0 1 1 ${ponto(-Math.PI / 2, R)}`
        + `M${ponto(-Math.PI / 2, r)}A${r},${r} 0 1 0 ${ponto(Math.PI / 2, r)}A${r},${r} 0 1 0 ${ponto(-Math.PI / 2, r)}Z`;
    }
    const grande = fim - ini > Math.PI ? 1 : 0;
    return `M${ponto(ini, R)}A${R},${R} 0 ${grande} 1 ${ponto(fim, R)}L${ponto(fim, r)}A${r},${r} 0 ${grande} 0 ${ponto(ini, r)}Z`;
  }
  const emFoco = $derived(partes.find((p) => p.id === foco) ?? null);
</script>

{#if !partes.length}
  <p class="suave sem-dados">{vazio}</p>
{:else if estilo === "tabela"}
  <table class="tabela">
    <caption class="visualmente-escondido">{titulo}</caption>
    <thead><tr><th scope="col">Parte</th><th scope="col" class="num">Valor</th><th scope="col" class="num">Parte do total</th></tr></thead>
    <tbody>
      {#each emBarras as p (p.id)}
        <tr><th scope="row">{p.nome}</th><td class="num">{formatarDinheiro(p.valor)}</td><td class="num">{porcento(fracao(p))}</td></tr>
      {/each}
      <tr class="total"><th scope="row">Total</th><td class="num">{formatarDinheiro(total)}</td><td class="num">100%</td></tr>
    </tbody>
  </table>
{:else if estilo === "barras"}
  <ul class="barras" aria-label={titulo}>
    {#each emBarras as p (p.id)}
      <li>
        <span class="nome">{p.nome}</span>
        <span class="trilho" aria-hidden="true">
          <span class="barra" style:width={`${(p.valor / maior) * 100}%`}
            style:background={p.cor === null ? CINZA : SERIES[0]}></span>
        </span>
        <span class="valor">{formatarDinheiro(p.valor)}</span>
        <span class="pct">{porcento(fracao(p))}</span>
      </li>
    {/each}
  </ul>
{:else}
  <div class="rosca">
    <svg viewBox={`0 0 ${2 * C} ${2 * C}`} role="img" aria-label={`${titulo}: `
      + partes.map((p) => `${p.nome} ${formatarDinheiro(p.valor)} (${porcento(fracao(p))})`).join(", ")}>
      {#each setores as s (s.p.id)}
        <path d={setor(s.ini, s.fim)} style:fill={corDaParte(s.p.cor)} class="setor" class:apagado={foco !== null && foco !== s.p.id}
          fill-rule="evenodd" role="presentation" onpointerenter={() => (foco = s.p.id)} onpointerleave={() => (foco = null)} />
      {/each}
      <text class="centro-rotulo" x={C} y={C - 8} text-anchor="middle">{emFoco ? emFoco.nome : "Total"}</text>
      <text class="centro-valor" x={C} y={C + 13} text-anchor="middle">{emFoco ? porcento(fracao(emFoco))
        : dinheiroCurto(total)}</text>
    </svg>
    <ul class="legenda-rosca">
      {#each partes as p (p.id)}
        <li class:em-foco={foco === p.id} onpointerenter={() => (foco = p.id)} onpointerleave={() => (foco = null)}>
          <span class="chave" style:background={corDaParte(p.cor)} aria-hidden="true"></span>
          <span class="nome">{p.nome}</span>
          <span class="valor">{formatarDinheiro(p.valor)}</span>
          <span class="pct">{porcento(fracao(p))}</span>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .sem-dados { margin: 20px 0; text-align: center; }
  .barras { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .barras li {
    display: grid; grid-template-columns: minmax(96px, 150px) minmax(60px, 1fr) auto 44px; gap: 12px; align-items: center;
    padding: 6px 8px; margin: 0 -8px; border-radius: var(--raio-p); font-size: 13px;
  }
  .barras li:hover { background: var(--superficie-2); }
  .nome { color: var(--texto); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .trilho { height: 10px; display: flex; }
  .barra { display: block; height: 100%; min-width: 3px; border-radius: 0 4px 4px 0; }
  .valor { font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
  .pct { color: var(--texto-3); font-variant-numeric: tabular-nums; text-align: right; }
  .rosca { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
  .rosca svg { width: 150px; height: 150px; flex: none; overflow: visible; }
  .setor { stroke: #fff; stroke-width: 2; stroke-linejoin: round; transition: opacity 0.12s; }
  .setor.apagado { opacity: 0.35; }
  .centro-valor { font-size: 17px; font-weight: 600; fill: var(--texto); }
  .centro-rotulo { font-size: 11.5px; fill: var(--texto-2); }
  .legenda-rosca { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 236px; display: flex; flex-direction: column; gap: 2px; }
  .legenda-rosca li {
    display: grid; grid-template-columns: 10px minmax(90px, 1fr) auto 36px; gap: 8px; align-items: center;
    padding: 5px 8px; border-radius: var(--raio-p); font-size: 13px;
  }
  .legenda-rosca li.em-foco { background: var(--superficie-2); }
  .chave { width: 10px; height: 10px; border-radius: 3px; }
  tr.total { font-weight: 600; }
</style>
