<!-- Histórico por mês: os meses com dados da empresa ativa e, em cada mês, as notas (corrigir e excluir), o extrato e
     as importações que trouxeram esses dados (desfazer). Tudo com confirmação; depois de cada mudança a planilha e o
     backup na pasta se atualizam sozinhos (os backups anteriores continuam guardados). -->
<script lang="ts">
  import { tick } from "svelte";
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash from "@lucide/svelte/icons/trash";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import CampoConferir from "../componentes/CampoConferir.svelte";
  import CampoEscolha from "../componentes/CampoEscolha.svelte";
  import Confirmar from "../componentes/Confirmar.svelte";
  import EscolherForma from "../componentes/EscolherForma.svelte";
  import type { ResumoMes } from "../dados/clinica";
  import { type Importacao, type LancamentoExtrato, NOMES_RECEBIMENTO, NOMES_SITUACAO, type Nota,
    type TipoImportacao } from "../dados/db";
  import { app, clinica, irPara } from "../estado.svelte";
  import { formularioDaNotaGravada, type FormularioNota, OPCOES_RECEBIMENTO, OPCOES_SITUACAO, validarFormulario }
    from "../importar/nota";
  import { nomeDoMes, nomeDoMesTitulo } from "../regras/meses";
  import type { CampoNota } from "../regras/nota_texto";
  import { cnpjValido, cpfValido, formatarCnpj, formatarCpf, formatarData, formatarDinheiro, formatarValor,
    parseData, parseValor } from "../regras/validacao";

  const TIPOS: Record<TipoImportacao, string> = { ofx: "Extrato .ofx", xlsx: "Extrato em planilha", print: "Print de nota",
    pdf: "PDF de nota", xml: "XML de nota" };
  const ORIGENS: Record<Nota["origem"], string> = { print: "Print", pdf: "PDF", xml: "XML", manual: "Digitada" };

  let mes = $state<string | null>(app.mesDetalhe);
  let resumos = $state.raw<Map<string, ResumoMes>>(new Map());
  let lancamentos = $state.raw<LancamentoExtrato[]>([]);
  let notas = $state.raw<Nota[]>([]);
  let importacoes = $state.raw<(Importacao & { lancamentosAgora: number; notasAgora: number })[]>([]);
  let titulo: HTMLHeadingElement | undefined = $state();
  let aba = $state<"notas" | "extrato" | "importacoes">("notas");

  // corrigir / excluir / desfazer
  let dialogoEditar: HTMLDialogElement | undefined = $state();
  let editando = $state.raw<Nota | null>(null);
  let form = $state<FormularioNota>({ nome: "", cpf: "", data: "", valor: "", forma: "", numero: "", recebimento: "",
    situacao: "", descricao: "" });
  let tentou = $state(false);
  let erroEditar = $state("");
  let confirmarExcluir: Confirmar | undefined = $state();
  let paraExcluir = $state.raw<Nota | null>(null);
  let confirmarDesfazer: Confirmar | undefined = $state();
  let paraDesfazer = $state.raw<(Importacao & { lancamentosAgora: number; notasAgora: number }) | null>(null);

  const meses = $derived([...resumos.keys()].sort().reverse());
  const resumo = $derived(mes ? resumos.get(mes) ?? null : null);
  const indice = $derived(mes ? meses.indexOf(mes) : -1);
  const maisNovo = $derived(indice > 0 ? meses[indice - 1]! : null);
  const maisVelho = $derived(indice >= 0 && indice < meses.length - 1 ? meses[indice + 1]! : null);
  const validacao = $derived(validarFormulario(form));
  const erroDe = (c: CampoNota) => (tentou ? validacao.erros[c] ?? "" : "");
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const plural = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

  $effect(() => {
    const id = app.ativa?.id;
    void app.versaoDados;
    if (id) void clinica.resumosPorMes(id).then((r) => { resumos = r; });
  });

  $effect(() => {
    const id = app.ativa?.id;
    const m = mes;
    void app.versaoDados;
    if (!id || !m) return;
    void (async () => {
      const [l, n, imps] = await Promise.all([clinica.lancamentosDoMes(id, m), clinica.notasDoMes(id, m),
        clinica.importacoesDoMes(id, m)]);
      const comTamanho = await Promise.all(imps.map(async (i) => {
        const t = await clinica.tamanhoDaImportacao(i.id!);
        return { ...i, lancamentosAgora: t.lancamentos, notasAgora: t.notas };
      }));
      if (mes === m) { lancamentos = l; notas = n; importacoes = comTamanho; }
    })();
  });

  function abrirMes(m: string | null) {
    mes = m;
    if (m) app.mes = m;
    window.scrollTo({ top: 0 });
    void tick().then(() => titulo?.focus());
  }

  // ------------------------------------------------------------------ corrigir nota
  function corrigir(n: Nota) {
    editando = n;
    form = formularioDaNotaGravada(n);
    tentou = false;
    erroEditar = "";
    dialogoEditar?.showModal();
  }

  function saiu(c: CampoNota) {
    if (c === "cpf") {
      if (cpfValido(form.cpf)) form.cpf = formatarCpf(form.cpf);
      else if (cnpjValido(form.cpf)) form.cpf = formatarCnpj(form.cpf);
    } else if (c === "valor") {
      const v = parseValor(form.valor);
      if (v !== null && v > 0) form.valor = formatarValor(v);
    } else if (c === "data") {
      const d = parseData(form.data);
      if (d) form.data = formatarData(d);
    }
  }

  async function gravarCorrecao() {
    tentou = true;
    const { campos, erros } = validacao;
    if (!editando) return;
    if (!campos) {
      await tick();
      const ids: [CampoNota, string][] = [["cpf", "editar-cpf"], ["data", "editar-data"], ["valor", "editar-valor"],
        ["formaPagamento", "editar-forma-0"]];
      const primeiro = ids.find(([c]) => erros[c]);
      if (primeiro) document.getElementById(primeiro[1])?.focus();
      return;
    }
    try {
      await clinica.atualizarNota(editando.id!, { nome: campos.nome, cpf: campos.cpf, data: campos.data,
        valorCentavos: campos.valorCentavos, formaPagamento: campos.formaPagamento, numeroNota: campos.numero,
        recebimento: campos.recebimento, situacao: campos.situacao, descricao: campos.descricao });
      dialogoEditar?.close();
      avisar(campos.data.slice(0, 7) === mes ? "Nota corrigida." : `Nota corrigida. Ela passou para ${
        nomeDoMes(campos.data.slice(0, 7))}.`, "sucesso");
    } catch (e) {
      console.error(e);
      erroEditar = "Não foi possível gravar a correção. Nada foi alterado. Tente de novo.";
    }
  }

  // ------------------------------------------------------------------ excluir / desfazer
  async function excluir() {
    if (!paraExcluir) return;
    await clinica.excluirNota(paraExcluir.id!);
    avisar("Nota excluída. A planilha será atualizada.", "sucesso");
  }

  async function desfazer() {
    if (!paraDesfazer) return;
    const r = await clinica.desfazerImportacao(paraDesfazer.id!);
    const partes = [r.lancamentos ? plural(r.lancamentos, "lançamento removido", "lançamentos removidos") : null,
      r.notas ? plural(r.notas, "nota removida", "notas removidas") : null].filter(Boolean);
    avisar(`Importação desfeita${partes.length ? `: ${partes.join(" e ")}` : ""}${r.mantidos
      ? ` (${r.mantidos} continuam, porque também estão num extrato importado depois)` : ""}.`, "sucesso", 10);
  }

  const tamanho = (i: { lancamentosAgora: number; notasAgora: number }) => [
    i.lancamentosAgora ? plural(i.lancamentosAgora, "lançamento", "lançamentos") : null,
    i.notasAgora ? plural(i.notasAgora, "nota", "notas") : null].filter(Boolean).join(" e ") || "nada";
</script>

<div class="conteudo">
  {#if !mes}
    <Cabecalho titulo="Histórico" subtitulo="Escolha um mês para ver as notas e o extrato, corrigir uma nota ou desfazer uma importação."
      bind:elemento={titulo} />
    <AvisoPasta />
    {#if !meses.length}
      <div class="cartao vazio"><p><strong>Nenhum dado ainda</strong></p>
        <p class="suave">Importe um extrato ou uma nota para começar o histórico.</p></div>
    {:else}
      <div class="cartao sem-padding">
        <table class="tabela">
          <caption class="visualmente-escondido">Meses com dados da empresa {app.ativa?.nome}</caption>
          <thead><tr><th scope="col">Mês</th><th scope="col" class="num">Entradas</th><th scope="col" class="num">Saídas</th>
            <th scope="col" class="num">Saldo</th><th scope="col" class="num">Notas</th>
            <th scope="col"><span class="visualmente-escondido">Abrir</span></th></tr></thead>
          <tbody>
            {#each meses as m (m)}
              {@const r = resumos.get(m)!}
              <tr class="clicavel" onclick={() => abrirMes(m)}>
                <th scope="row">{nomeDoMesTitulo(m)}</th>
                <td class="num">{formatarDinheiro(r.entradasCentavos)}</td>
                <td class="num" class:valor-negativo={r.saidasCentavos < 0}>{formatarDinheiro(r.saidasCentavos)}</td>
                <td class="num" class:valor-negativo={r.saldoCentavos < 0}>{formatarDinheiro(r.saldoCentavos)}</td>
                <td class="num">{r.notas} · {formatarDinheiro(r.totalNotasCentavos)}</td>
                <td class="num"><button type="button" class="botao fantasma pequeno" aria-label={`Ver ${nomeDoMes(m)}`}
                  onclick={(e) => { e.stopPropagation(); abrirMes(m); }}>Ver o mês <ChevronRight size={14} aria-hidden="true" /></button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

  {:else}
    <Cabecalho titulo={nomeDoMesTitulo(mes)} bind:elemento={titulo}>
      {#snippet acoes()}
        <button type="button" class="botao secundario" onclick={() => abrirMes(null)}>Todos os meses</button>
        <div class="navegacao" role="group" aria-label="Outros meses">
          {#if maisVelho}<button type="button" class="botao secundario" onclick={() => abrirMes(maisVelho)}>
            <ChevronLeft size={16} aria-hidden="true" /> {nomeDoMesTitulo(maisVelho)}</button>{/if}
          {#if maisNovo}<button type="button" class="botao secundario" onclick={() => abrirMes(maisNovo)}>
            {nomeDoMesTitulo(maisNovo)} <ChevronRight size={16} aria-hidden="true" /></button>{/if}
        </div>
      {/snippet}
    </Cabecalho>
    <AvisoPasta />
    <div class="indicadores">
      <div class="indicador"><div class="rotulo">Entradas no extrato</div>
        <div class="valor">{formatarDinheiro(resumo?.entradasCentavos ?? 0)}</div></div>
      <div class="indicador"><div class="rotulo">Saídas no extrato</div>
        <div class="valor">{formatarDinheiro(resumo?.saidasCentavos ?? 0)}</div></div>
      <div class="indicador"><div class="rotulo">Saldo do mês</div>
        <div class="valor">{formatarDinheiro(resumo?.saldoCentavos ?? 0)}</div></div>
      <div class="indicador"><div class="rotulo">Notas do mês</div>
        <div class="valor">{formatarDinheiro(resumo?.totalNotasCentavos ?? 0)}</div></div>
    </div>

    <section class="cartao sem-padding">
      <div class="abas" role="tablist" aria-label="Dados do mês">
        <button type="button" role="tab" aria-selected={aba === "notas"} onclick={() => (aba = "notas")}>
          Notas <span class="contagem">{notas.length}</span></button>
        <button type="button" role="tab" aria-selected={aba === "extrato"} onclick={() => (aba = "extrato")}>
          Extrato <span class="contagem">{lancamentos.length}</span></button>
        <button type="button" role="tab" aria-selected={aba === "importacoes"} onclick={() => (aba = "importacoes")}>
          Importações <span class="contagem">{importacoes.length}</span></button>
      </div>

      {#if aba === "notas"}
        <h2 class="visualmente-escondido">Notas do mês ({notas.length})</h2>
        {#if notas.length}
          <div class="tabela-rolavel">
            <table class="tabela">
              <thead><tr><th scope="col">Data</th><th scope="col">Paciente</th><th scope="col">CPF</th>
                <th scope="col">Forma</th><th scope="col" class="num">Valor</th><th scope="col">Recebimento</th>
                <th scope="col">Situação</th><th scope="col">Origem</th><th scope="col"><span class="visualmente-escondido">Ações</span></th></tr></thead>
              <tbody>
                {#each notas as n (n.id)}
                  <tr>
                    <td class="tabular">{formatarData(n.data)}</td><td>{n.nome ?? "—"}</td><td class="sem-quebra tabular">{n.cpf ?? "—"}</td>
                    <td>{n.formaPagamento ?? "—"}</td><td class="num">{formatarDinheiro(n.valorCentavos)}</td>
                    <td>{#if n.recebimento}<span class={`etiqueta ${n.recebimento}`}>{NOMES_RECEBIMENTO[n.recebimento]}</span>{:else}—{/if}</td>
                    <td>{#if n.situacao}<span class={`etiqueta ${n.situacao}`}>{NOMES_SITUACAO[n.situacao]}</span>{:else}—{/if}</td>
                    <td><span class="etiqueta">{ORIGENS[n.origem]}</span></td>
                    <td class="acoes-linha">
                      <button type="button" class="botao fantasma so-icone pequeno" title="Corrigir"
                        aria-label={`Corrigir a nota de ${n.nome ?? "paciente sem nome"}`} onclick={() => corrigir(n)}>
                        <Pencil size={15} /></button>
                      <button type="button" class="botao fantasma so-icone pequeno" title="Excluir"
                        aria-label={`Excluir a nota de ${n.nome ?? "paciente sem nome"}`}
                        onclick={() => { paraExcluir = n; confirmarExcluir?.abrir(); }}><Trash size={15} /></button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <p class="suave vazio-aba">Nenhuma nota neste mês.</p>
        {/if}
      {:else if aba === "extrato"}
        <h2 class="visualmente-escondido">Extrato do mês ({plural(lancamentos.length, "lançamento", "lançamentos")})</h2>
        {#if lancamentos.length}
          <div class="tabela-rolavel">
            <table class="tabela">
              <thead><tr><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col">Conta</th>
                <th scope="col" class="num">Valor</th></tr></thead>
              <tbody>
                {#each lancamentos as l (l.id)}
                  <tr><td class="tabular">{formatarData(l.data)}</td><td>{l.descricao ?? ""}</td>
                    <td class="sem-quebra tabular">{l.conta ?? ""}</td>
                    <td class="num" class:valor-negativo={l.valorCentavos < 0}>{formatarDinheiro(l.valorCentavos)}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <p class="suave vazio-aba">Nenhum lançamento do extrato neste mês.</p>
        {/if}
      {:else}
        <h2 class="visualmente-escondido">Importações que trouxeram dados deste mês</h2>
        {#if importacoes.length}
          <p class="fraco nota-aba">Desfazer uma importação remove tudo o que veio daquele arquivo, de todos os meses. Use
            se importou o arquivo errado ou na empresa errada.</p>
          <ul class="importacoes">
            {#each importacoes as i (i.id)}
              <li>
                <span class="textos"><strong>{i.arquivo ?? TIPOS[i.tipo]}</strong>
                  <span class="fraco">{TIPOS[i.tipo]} · importado em {quando(i.criadoEm)} · {tamanho(i)}</span></span>
                <button type="button" class="botao secundario pequeno"
                  aria-label={`Desfazer a importação de ${i.arquivo ?? TIPOS[i.tipo]}`}
                  onclick={() => { paraDesfazer = i; confirmarDesfazer?.abrir(); }}><Undo2 size={14} aria-hidden="true" /> Desfazer</button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="suave vazio-aba">Os dados deste mês vieram de antes do registro de importações.</p>
        {/if}
      {/if}
    </section>
  {/if}
</div>

<dialog bind:this={dialogoEditar} aria-labelledby="titulo-editar" class="editar">
  <form class="coluna" style="gap: 18px" novalidate onsubmit={(e) => { e.preventDefault(); void gravarCorrecao(); }}>
    <h2 id="titulo-editar">Corrigir a nota</h2>
    <CampoConferir id="editar-nome" rotulo="Nome do paciente" bind:valor={form.nome} />
    <CampoConferir id="editar-cpf" rotulo="CPF do paciente" bind:valor={form.cpf} erro={erroDe("cpf")} teclado="numeric"
      aoSair={() => saiu("cpf")} />
    <CampoConferir id="editar-data" rotulo="Data da nota" bind:valor={form.data} erro={erroDe("data")}
      dica="Dia/mês/ano, por exemplo 12/11/2026." teclado="numeric" aoSair={() => saiu("data")} />
    <CampoConferir id="editar-valor" rotulo="Valor total (R$)" bind:valor={form.valor} erro={erroDe("valor")}
      teclado="decimal" aoSair={() => saiu("valor")} />
    <EscolherForma bind:valor={form.forma} erro={erroDe("formaPagamento")} prefixo="editar-forma" />
    <div class="duas-editar">
      <CampoEscolha id="editar-recebimento" rotulo="Recebimento" bind:valor={form.recebimento} vazio="Não informado"
        opcoes={OPCOES_RECEBIMENTO} />
      <CampoEscolha id="editar-situacao" rotulo="Situação da nota" bind:valor={form.situacao} vazio="Não informada"
        opcoes={OPCOES_SITUACAO} />
    </div>
    <CampoConferir id="editar-descricao" rotulo="Descrição do serviço" bind:valor={form.descricao} />
    <CampoConferir id="editar-numero" rotulo="Número da nota (se tiver)" bind:valor={form.numero} teclado="numeric" />
    {#if erroEditar}<p class="aviso erro" role="alert">{erroEditar}</p>{/if}
    <div style="display: flex; gap: 16px; justify-content: flex-end; flex-wrap: wrap">
      <button type="button" class="botao secundario" onclick={() => dialogoEditar?.close()}>Cancelar</button>
      <button type="submit" class="botao">Gravar a correção</button>
    </div>
  </form>
</dialog>

<Confirmar bind:this={confirmarExcluir} titulo="Excluir esta nota?" textoSim="Sim, excluir" aoConfirmar={excluir}>
  <p>A nota de <strong>{paraExcluir?.nome ?? "paciente sem nome"}</strong>, de {paraExcluir ? formatarData(paraExcluir.data) : ""},
    no valor de {paraExcluir ? formatarDinheiro(paraExcluir.valorCentavos) : ""}, será excluída e a planilha será
    atualizada. Os backups anteriores continuam guardados na pasta Backups.</p>
</Confirmar>

<Confirmar bind:this={confirmarDesfazer} titulo="Desfazer esta importação?" textoSim="Sim, desfazer" aoConfirmar={desfazer}>
  <p>Vão sair <strong>{paraDesfazer ? tamanho(paraDesfazer) : ""}</strong> que vieram de
    <strong>{paraDesfazer?.arquivo ?? (paraDesfazer ? TIPOS[paraDesfazer.tipo] : "")}</strong>, de todos os meses.
    A planilha será atualizada. Os backups anteriores continuam guardados na pasta Backups.</p>
</Confirmar>

<style>
  .sem-padding { padding: 0; overflow: hidden; }
  .vazio { text-align: center; padding: 40px; }
  .vazio p { margin: 0 0 4px; }
  .clicavel { cursor: pointer; }
  tbody th { font-weight: 600; }
  .navegacao { display: flex; gap: 8px; }
  .abas { display: flex; gap: 4px; padding: 0 12px; border-bottom: 1px solid var(--borda); }
  .abas button {
    display: inline-flex; align-items: center; gap: 8px; height: 46px; padding: 0 12px; border: 0; background: none;
    cursor: pointer; font-size: 14px; font-weight: 500; color: var(--texto-2); border-bottom: 2px solid transparent;
    margin-bottom: -1px;
  }
  .abas button:hover { color: var(--texto); }
  .abas button[aria-selected="true"] { color: var(--acento-texto); border-bottom-color: var(--acento); font-weight: 600; }
  .contagem {
    min-width: 20px; padding: 0 6px; border-radius: 999px; background: #eef0f3; color: var(--texto-2); font-size: 12px;
    font-weight: 600; text-align: center;
  }
  .abas button[aria-selected="true"] .contagem { background: var(--acento-suave); color: var(--acento-texto); }
  .tabela-rolavel { overflow-x: auto; }
  .tabela th:first-child, .tabela td:first-child { padding-left: 20px; }
  .tabela th:last-child, .tabela td:last-child { padding-right: 20px; }
  .sem-quebra { white-space: nowrap; }
  .acoes-linha { white-space: nowrap; text-align: right; }
  .etiqueta {
    display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: #eef0f3; color: var(--texto-2);
  }
  .vazio-aba { padding: 24px 20px; margin: 0; }
  .etiqueta.a-receber { background: #e8f0fd; color: #1d4ed8; }
  .etiqueta.recebido, .etiqueta.autorizada { background: var(--sucesso-suave); color: var(--sucesso); }
  .etiqueta.processando { background: var(--aviso-suave); color: var(--aviso); }
  .etiqueta.cancelada { background: var(--erro-suave); color: var(--erro); }
  .duas-editar { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .nota-aba { margin: 0; padding: 14px 20px 4px; font-size: 13px; }
  .importacoes { list-style: none; margin: 0; padding: 8px 0; }
  .importacoes li {
    display: flex; gap: 16px; align-items: center; justify-content: space-between; padding: 12px 20px;
    border-top: 1px solid var(--borda);
  }
  .importacoes li:first-child { border-top: 0; }
  .importacoes .textos { display: flex; flex-direction: column; font-size: 13px; }
  .editar { max-height: 92vh; overflow: auto; max-width: 620px; }
</style>
