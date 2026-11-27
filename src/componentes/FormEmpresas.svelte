<!-- Nome e CNPJ das 2 empresas, com validação. Usado no primeiro uso e nas Configurações. -->
<script lang="ts">
  import { DadosInvalidos } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { cnpjValido, formatarCnpj } from "../regras/validacao";

  let { iniciais = [], textoBotao, aoSalvar }: {
    iniciais?: Empresa[];
    textoBotao: string;
    aoSalvar: (dados: { nome: string; cnpj: string }[]) => Promise<void>;
  } = $props();

  type Campos = { nome: string; cnpj: string; erroNome: string; erroCnpj: string };
  const inicial = (p: 1 | 2): Campos => {
    const e = iniciais.find((x) => x.posicao === p);
    return { nome: e?.nome ?? "", cnpj: e ? formatarCnpj(e.cnpj) : "", erroNome: "", erroCnpj: "" };
  };
  let empresas = $state<Campos[]>([inicial(1), inicial(2)]);
  let erroGeral = $state("");
  let salvando = $state(false);

  function validarNome(c: Campos) { c.erroNome = c.nome.trim() ? "" : "Escreva o nome."; }
  function validarCnpj(c: Campos) {
    if (!c.cnpj.trim()) c.erroCnpj = "Escreva o CNPJ.";
    else if (!cnpjValido(c.cnpj)) c.erroCnpj = "CNPJ inválido. Confira os 14 números.";
    else { c.erroCnpj = ""; c.cnpj = formatarCnpj(c.cnpj); }
  }

  async function salvar(ev: SubmitEvent) {
    ev.preventDefault();
    empresas.forEach((c) => { validarNome(c); validarCnpj(c); });
    if (empresas.some((c) => c.erroNome || c.erroCnpj)) {
      erroGeral = "Confira os campos marcados em vermelho.";
      document.querySelector<HTMLInputElement>("[aria-invalid='true']")?.focus();
      return;
    }
    salvando = true;
    try {
      await aoSalvar(empresas.map((c) => ({ nome: c.nome, cnpj: c.cnpj })));
      erroGeral = "";
    } catch (e) {
      erroGeral = e instanceof DadosInvalidos ? e.message : "Não foi possível salvar. Tente de novo.";
      if (!(e instanceof DadosInvalidos)) console.error(e);
    } finally {
      salvando = false;
    }
  }
</script>

<form class="coluna" style="gap: 16px" onsubmit={salvar} novalidate>
  <div class="linha">
    {#each empresas as c, i (i)}
      <fieldset class="cartao coluna">
        <legend>Empresa {i + 1}</legend>
        <div class="campo">
          <label for={`nome-${i}`}>Nome da empresa</label>
          <input id={`nome-${i}`} type="text" autocomplete="organization" placeholder="Ex.: Consultório Sorriso"
            bind:value={c.nome} onblur={() => validarNome(c)}
            aria-invalid={c.erroNome ? "true" : undefined} aria-describedby={c.erroNome ? `nome-${i}-erro` : undefined} />
          {#if c.erroNome}<span class="erro" id={`nome-${i}-erro`}>{c.erroNome}</span>{/if}
        </div>
        <div class="campo">
          <label for={`cnpj-${i}`}>CNPJ (pode digitar só os números)</label>
          <input id={`cnpj-${i}`} type="text" inputmode="text" autocomplete="off" placeholder="00.000.000/0000-00"
            bind:value={c.cnpj} onblur={() => validarCnpj(c)}
            aria-invalid={c.erroCnpj ? "true" : undefined} aria-describedby={c.erroCnpj ? `cnpj-${i}-erro` : undefined} />
          {#if c.erroCnpj}<span class="erro" id={`cnpj-${i}-erro`}>{c.erroCnpj}</span>{/if}
        </div>
      </fieldset>
    {/each}
  </div>
  {#if erroGeral}<p class="erro-geral" role="alert">{erroGeral}</p>{/if}
  <div><button type="submit" class="botao" disabled={salvando}>{salvando ? "Salvando…" : textoBotao}</button></div>
</form>

<style>
  fieldset { margin: 0; min-width: 0; }
  legend { padding: 0 6px; font-size: 13px; font-weight: 600; color: var(--texto-2); }
</style>
