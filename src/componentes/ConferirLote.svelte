<!-- Conferência das notas de um print da lista do sistema da clínica: um cartão por nota, cada um com o recorte da
     sua linha do print e os campos daquela nota. A pessoa tira as notas que não quer e grava todas de uma vez. -->
<script lang="ts" module>
  export interface ResultadoLote {
    estado: "gravada" | "pulada";
    arquivo: string;
    nome: string | null;
    data: string | null;
    valorCentavos: number | null;
    empresaId: number | null;
    importacaoId: number | null;
  }
</script>

<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import { avisar } from "../avisos.svelte";
  import type { NotaParecida } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app, clinica, trocarEmpresa } from "../estado.svelte";
  import { formularioDaNota, type FormularioNota, gravarNota, type NotaParaConferir, OPCOES_FORMA, OPCOES_RECEBIMENTO,
    OPCOES_SITUACAO, validarFormulario } from "../importar/nota";
  import type { CampoNota } from "../regras/nota_texto";
  import { chave, formatarData, formatarDinheiro, formatarValor, parseData, parseValor } from "../regras/validacao";
  import Cabecalho from "./Cabecalho.svelte";
  import CampoConferir from "./CampoConferir.svelte";
  import CampoEscolha from "./CampoEscolha.svelte";
  import Destino from "./Destino.svelte";

  let { notas, restantes, aoConcluir, aoCancelar }: {
    notas: NotaParaConferir[];
    /** Notas e arquivos que ainda vêm depois deste print. */
    restantes: number;
    aoConcluir: (resultados: ResultadoLote[]) => void;
    aoCancelar: () => void;
  } = $props();

  interface LinhaLote {
    nota: NotaParaConferir;
    form: FormularioNota;
    confira: Partial<Record<CampoNota, string>>;
    incluir: boolean;
    parecidas: NotaParecida[];
    confirmou: boolean;
    url: string;
  }

  // as notas deste print são lidas uma vez (o componente é criado de novo para cada print)
  let linhas = $state<LinhaLote[]>(untrack(() => notas.map((n) => ({ nota: n, form: formularioDaNota(n.extraida),
    confira: { ...n.extraida.confira }, incluir: true, parecidas: [], confirmou: false,
    url: n.imagens[0] ? URL.createObjectURL(n.imagens[0]) : "" }))));
  let tentou = $state(false);
  let gravando = $state(false);
  let erroGravar = $state("");
  let titulo: HTMLHeadingElement | undefined = $state();

  onDestroy(() => { for (const l of linhas) if (l.url) URL.revokeObjectURL(l.url); });
  void tick().then(() => titulo?.focus());

  const validacoes = $derived(linhas.map((l) => validarFormulario(l.form)));
  const incluidas = $derived(linhas.filter((l) => l.incluir).length);
  const total = $derived(linhas.reduce((s, l, i) => s + (l.incluir ? validacoes[i]!.campos?.valorCentavos ?? 0 : 0), 0));
  const comErro = $derived(linhas.some((l, i) => l.incluir && !validacoes[i]!.campos));
  const bloqueado = $derived(linhas.some((l) => l.incluir && l.parecidas.length > 0 && !l.confirmou));
  const erroDe = (i: number, c: CampoNota) => (tentou && linhas[i]!.incluir ? validacoes[i]!.erros[c] ?? "" : "");

  // notas parecidas: já gravadas, ou repetidas dentro do próprio print
  let consulta = 0;
  $effect(() => {
    const id = app.ativa?.id;
    const buscas = linhas.map((l) => ({ hash: l.nota.hash, data: parseData(l.form.data.trim()),
      valorCentavos: parseValor(l.form.valor.trim()), nome: l.form.nome, cpf: l.form.cpf }));
    void app.versaoDados;
    if (!id) return;
    const minha = ++consulta;
    const espera = setTimeout(() => {
      void Promise.all(buscas.map((b) => clinica.notasParecidas(id, b))).then((r) => {
        if (minha !== consulta) return;
        r.forEach((p, i) => { linhas[i]!.parecidas = p; });
      });
    }, 250);
    return () => clearTimeout(espera);
  });
  const repetidaNoPrint = (i: number) => {
    const a = linhas[i]!.form;
    return linhas.some((b, j) => j < i && b.form.data === a.data && b.form.valor === a.valor
      && chave(b.form.nome) === chave(a.nome));
  };

  function editou(l: LinhaLote, c: CampoNota) {
    if (l.confira[c]) { const { [c]: _, ...resto } = l.confira; l.confira = resto; }
  }

  function formatar(l: LinhaLote, c: "data" | "valor") {
    if (c === "data") { const d = parseData(l.form.data); if (d) l.form.data = formatarData(d); }
    else { const v = parseValor(l.form.valor); if (v !== null && v > 0) l.form.valor = formatarValor(v); }
  }

  async function trocarDestino(e: Empresa) {
    if (e.id === app.ativa?.id) return;
    await trocarEmpresa(e);
    avisar(`As notas vão para: ${e.nome}`);
  }

  async function gravar() {
    if (!app.ativa || gravando) return;
    tentou = true;
    erroGravar = "";
    if (!incluidas) { erroGravar = "Marque pelo menos uma nota para gravar."; return; }
    if (comErro || bloqueado) {
      await tick();
      document.querySelector<HTMLElement>(".lote [aria-invalid='true'], .lote .repetida input:not(:checked)")?.focus();
      return;
    }
    gravando = true;
    const empresa = app.ativa;
    const resultados: ResultadoLote[] = [];
    try {
      for (const [i, l] of linhas.entries()) {
        const base = { arquivo: l.nota.arquivo, nome: l.form.nome || null, data: parseData(l.form.data),
          valorCentavos: parseValor(l.form.valor) };
        if (!l.incluir) { resultados.push({ ...base, estado: "pulada", empresaId: null, importacaoId: null }); continue; }
        const campos = validacoes[i]!.campos!;
        const r = await gravarNota(clinica, empresa.id!, l.nota, campos);
        resultados.push({ ...base, nome: campos.nome, data: campos.data, valorCentavos: campos.valorCentavos,
          estado: "gravada", empresaId: empresa.id!, importacaoId: r.importacaoId });
      }
      aoConcluir(resultados);
    } catch (e) {
      console.error(e);
      const gravadas = resultados.filter((r) => r.estado === "gravada").length;
      erroGravar = gravadas ? `Gravei ${gravadas} e parei por um erro. As que faltam continuam aqui; tente de novo.`
        : "Não foi possível gravar as notas. Nada foi alterado. Tente de novo.";
      if (gravadas) {
        linhas = linhas.filter((_, i) => resultados[i]?.estado !== "gravada");
        aoConcluir(resultados.filter((r) => r.estado === "gravada"));
      }
    } finally {
      gravando = false;
    }
  }

  function pularTodas() {
    aoConcluir(linhas.map((l) => ({ estado: "pulada", arquivo: l.nota.arquivo, nome: l.form.nome || null,
      data: parseData(l.form.data), valorCentavos: parseValor(l.form.valor), empresaId: null, importacaoId: null })));
  }
</script>

<div class="lote coluna">
  <Cabecalho titulo="Confira as notas antes de gravar" bind:elemento={titulo}
    subtitulo={`Encontrei ${linhas.length} ${linhas.length === 1 ? "nota" : "notas"} neste print · Arquivo: ${notas[0]?.arquivo ?? ""}`} />
  <Destino aoTrocar={trocarDestino} />

  {#each linhas as l, i (l.nota.hash)}
    <article class="cartao nota" class:fora={!l.incluir} aria-labelledby={`nota-${i}-titulo`}>
      <header class="topo-nota">
        <label class="incluir">
          <input type="checkbox" bind:checked={l.incluir} />
          <span id={`nota-${i}-titulo`}>Nota {i + 1} de {linhas.length}</span>
        </label>
        {#if l.form.situacao === "processando"}<span class="etiqueta aviso-etq">Processando</span>{/if}
        {#if l.form.situacao === "cancelada"}<span class="etiqueta erro-etq">Cancelada</span>{/if}
        {#if !l.incluir}<span class="fraco">Não será gravada</span>{/if}
      </header>
      {#if l.url}
        <img class="recorte" src={l.url} alt={`Linha ${i + 1} do print`} />
      {/if}
      {#if l.incluir}
        <div class="campos">
          <CampoConferir id={`l${i}-data`} rotulo="Data" bind:valor={l.form.data} confira={l.confira.data}
            erro={erroDe(i, "data")} teclado="numeric" aoEditar={() => editou(l, "data")} aoSair={() => formatar(l, "data")} />
          <div class="largo">
            <CampoConferir id={`l${i}-nome`} rotulo="Paciente" bind:valor={l.form.nome} confira={l.confira.nome}
              aoEditar={() => editou(l, "nome")} />
          </div>
          <CampoConferir id={`l${i}-valor`} rotulo="Valor (R$)" bind:valor={l.form.valor} confira={l.confira.valor}
            erro={erroDe(i, "valor")} teclado="decimal" aoEditar={() => editou(l, "valor")} aoSair={() => formatar(l, "valor")} />
          <CampoEscolha id={`l${i}-forma`} rotulo="Forma de pagamento" bind:valor={l.form.forma} opcoes={OPCOES_FORMA}
            confira={l.confira.formaPagamento} erro={erroDe(i, "formaPagamento")} aoEditar={() => editou(l, "formaPagamento")} />
          <CampoEscolha id={`l${i}-recebimento`} rotulo="Recebimento" bind:valor={l.form.recebimento} vazio="Não informado"
            opcoes={OPCOES_RECEBIMENTO} confira={l.confira.recebimento} aoEditar={() => editou(l, "recebimento")} />
          <CampoEscolha id={`l${i}-situacao`} rotulo="Situação da nota" bind:valor={l.form.situacao} vazio="Não informada"
            opcoes={OPCOES_SITUACAO} confira={l.confira.situacao} aoEditar={() => editou(l, "situacao")} />
          <div class="largo">
            <CampoConferir id={`l${i}-descricao`} rotulo="Descrição" bind:valor={l.form.descricao} />
          </div>
        </div>
        {#if l.parecidas.length || repetidaNoPrint(i)}
          <div class="aviso erro repetida" role="alert">
            <p class="texto">
              {#if repetidaNoPrint(i)}Esta nota aparece duas vezes neste print.{:else}Parece já ter sido gravada:
                {l.parecidas[0]!.nota.nome ?? "sem nome"}, {formatarData(l.parecidas[0]!.nota.data)},
                {formatarDinheiro(l.parecidas[0]!.nota.valorCentavos)} ({l.parecidas[0]!.motivo}).{/if}</p>
            {#if l.parecidas.length}
              <label class="incluir"><input type="checkbox" bind:checked={l.confirmou} /> Não é repetida: gravar mesmo assim</label>
            {/if}
          </div>
        {/if}
      {/if}
    </article>
  {/each}

  <div class="rodape-lote cartao">
    <div class="resumo">
      <strong>{incluidas} de {linhas.length} {linhas.length === 1 ? "nota" : "notas"}</strong>
      <span class="fraco">· total {formatarDinheiro(total)}</span>
      {#if tentou && comErro}<span class="erro-geral">Corrija os campos marcados em vermelho.</span>
      {:else if tentou && bloqueado}<span class="erro-geral">Confirme as notas marcadas como repetidas.</span>{/if}
      {#if erroGravar}<span class="erro-geral">{erroGravar}</span>{/if}
    </div>
    <div class="botoes">
      {#if restantes}
        <button type="button" class="botao fantasma" onclick={pularTodas}>Pular este print</button>
      {:else}
        <button type="button" class="botao secundario" onclick={aoCancelar}>Cancelar</button>
      {/if}
      <button type="button" class="botao" disabled={gravando} onclick={gravar}>
        {gravando ? "Gravando…" : `Gravar ${incluidas} ${incluidas === 1 ? "nota" : "notas"} na empresa ${app.ativa?.nome}`}</button>
    </div>
  </div>
</div>

<style>
  .lote { gap: 16px; }
  .nota { display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; }
  .nota.fora { background: var(--superficie-2); }
  .nota.fora .recorte { opacity: 0.45; }
  .topo-nota { display: flex; align-items: center; gap: 10px; }
  .incluir { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; cursor: pointer; }
  .incluir input { width: 16px; height: 16px; accent-color: var(--acento); }
  .recorte {
    display: block; width: 100%; max-height: 120px; object-fit: contain; object-position: left center;
    border: 1px solid var(--borda); border-radius: var(--raio-p); background: #fff;
  }
  .campos { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; align-items: start; }
  .campos .largo { grid-column: span 2; }
  @media (max-width: 1100px) { .campos { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .etiqueta { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
  .aviso-etq { background: var(--aviso-suave); color: var(--aviso); border: 1px solid var(--aviso-borda); }
  .erro-etq { background: var(--erro-suave); color: var(--erro); }
  .rodape-lote {
    position: sticky; bottom: 12px; display: flex; align-items: center; justify-content: space-between; gap: 12px;
    flex-wrap: wrap; padding: 12px 16px; box-shadow: var(--sombra-2); z-index: 3;
  }
  .resumo { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .botoes { display: flex; gap: 8px; }
</style>
