<!-- Histórico por mês: os meses com dados da empresa ativa e, em cada mês, as notas (corrigir e excluir), o extrato e
     as importações que trouxeram esses dados (desfazer). Tudo com confirmação; depois de cada mudança a planilha e o
     backup na pasta se atualizam sozinhos (os backups anteriores continuam guardados). -->
<script lang="ts">
  import { tick } from "svelte";
  import { avisar } from "../avisos.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import CampoConferir from "../componentes/CampoConferir.svelte";
  import Confirmar from "../componentes/Confirmar.svelte";
  import EscolherForma from "../componentes/EscolherForma.svelte";
  import type { ResumoMes } from "../dados/clinica";
  import type { Importacao, LancamentoExtrato, Nota, TipoImportacao } from "../dados/db";
  import { app, clinica, irPara } from "../estado.svelte";
  import { formularioDaNotaGravada, type FormularioNota, validarFormulario } from "../importar/nota";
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

  // corrigir / excluir / desfazer
  let dialogoEditar: HTMLDialogElement | undefined = $state();
  let editando = $state.raw<Nota | null>(null);
  let form = $state<FormularioNota>({ nome: "", cpf: "", data: "", valor: "", forma: "", numero: "" });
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
        valorCentavos: campos.valorCentavos, formaPagamento: campos.formaPagamento, numeroNota: campos.numero });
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
    <h1 bind:this={titulo} tabindex="-1">Histórico por mês</h1>
    <p>Empresa <strong>{app.ativa?.nome}</strong>. Escolha um mês para ver as notas e o extrato, corrigir uma nota ou
      desfazer uma importação.</p>
    {#if !meses.length}
      <p class="cartao">Ainda não há dados desta empresa. Importe um extrato ou uma nota na tela inicial.</p>
    {:else}
      <table>
        <caption class="visualmente-escondido">Meses com dados da empresa {app.ativa?.nome}</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col" class="num">Entradas</th><th scope="col" class="num">Saídas</th>
          <th scope="col" class="num">Saldo</th><th scope="col" class="num">Notas</th>
          <th scope="col"><span class="visualmente-escondido">Abrir</span></th></tr></thead>
        <tbody>
          {#each meses as m (m)}
            {@const r = resumos.get(m)!}
            <tr>
              <th scope="row">{nomeDoMesTitulo(m)}</th>
              <td class="num">{formatarDinheiro(r.entradasCentavos)}</td>
              <td class="num" class:saida={r.saidasCentavos < 0}>{formatarDinheiro(r.saidasCentavos)}</td>
              <td class="num" class:saida={r.saldoCentavos < 0}>{formatarDinheiro(r.saldoCentavos)}</td>
              <td class="num">{r.notas} · {formatarDinheiro(r.totalNotasCentavos)}</td>
              <td><button type="button" class="botao secundario" aria-label={`Ver ${nomeDoMes(m)}`}
                onclick={() => abrirMes(m)}>Ver o mês</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <AvisoPasta />

  {:else}
    <div class="navegacao">
      <button type="button" class="botao secundario" onclick={() => abrirMes(null)}>
        <span class="icone" aria-hidden="true">←</span> Todos os meses</button>
      <span class="espaco"></span>
      {#if maisVelho}<button type="button" class="botao secundario" onclick={() => abrirMes(maisVelho)}>
        <span class="icone" aria-hidden="true">‹</span> {nomeDoMesTitulo(maisVelho)}</button>{/if}
      {#if maisNovo}<button type="button" class="botao secundario" onclick={() => abrirMes(maisNovo)}>
        {nomeDoMesTitulo(maisNovo)} <span class="icone" aria-hidden="true">›</span></button>{/if}
    </div>
    <h1 bind:this={titulo} tabindex="-1">{nomeDoMesTitulo(mes)}</h1>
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

    <section class="coluna" aria-labelledby="titulo-notas">
      <h2 id="titulo-notas">Notas do mês ({notas.length})</h2>
      {#if notas.length}
        <div class="tabela-rolavel">
          <table>
            <thead><tr><th scope="col">Data</th><th scope="col">Paciente</th><th scope="col">CPF</th>
              <th scope="col">Forma de pagamento</th><th scope="col" class="num">Valor</th><th scope="col">Nº</th>
              <th scope="col">Origem</th><th scope="col"><span class="visualmente-escondido">Ações</span></th></tr></thead>
            <tbody>
              {#each notas as n (n.id)}
                <tr>
                  <td>{formatarData(n.data)}</td><td>{n.nome ?? ""}</td><td class="sem-quebra">{n.cpf ?? ""}</td>
                  <td>{n.formaPagamento ?? ""}</td><td class="num">{formatarDinheiro(n.valorCentavos)}</td>
                  <td>{n.numeroNota ?? ""}</td><td>{ORIGENS[n.origem]}</td>
                  <td class="acoes-linha">
                    <button type="button" class="botao secundario pequeno" aria-label={`Corrigir a nota de ${n.nome ?? "paciente sem nome"}`}
                      onclick={() => corrigir(n)}>Corrigir</button>
                    <button type="button" class="botao secundario pequeno" aria-label={`Excluir a nota de ${n.nome ?? "paciente sem nome"}`}
                      onclick={() => { paraExcluir = n; confirmarExcluir?.abrir(); }}>Excluir</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="suave">Nenhuma nota neste mês.</p>
      {/if}
    </section>

    <section class="coluna" aria-labelledby="titulo-extrato">
      <h2 id="titulo-extrato">Extrato do mês ({plural(lancamentos.length, "lançamento", "lançamentos")})</h2>
      {#if lancamentos.length}
        <div class="tabela-rolavel">
          <table>
            <thead><tr><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col">Conta</th>
              <th scope="col" class="num">Valor</th></tr></thead>
            <tbody>
              {#each lancamentos as l (l.id)}
                <tr><td>{formatarData(l.data)}</td><td>{l.descricao ?? ""}</td><td class="sem-quebra">{l.conta ?? ""}</td>
                  <td class="num" class:saida={l.valorCentavos < 0}>{formatarDinheiro(l.valorCentavos)}</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="suave">Nenhum lançamento do extrato neste mês.</p>
      {/if}
    </section>

    <section class="coluna" aria-labelledby="titulo-importacoes">
      <h2 id="titulo-importacoes">Importações que trouxeram dados deste mês</h2>
      {#if importacoes.length}
        <p class="suave" style="margin: 0">Desfazer uma importação remove tudo o que veio daquele arquivo, de todos os
          meses. Use se importou o arquivo errado ou na empresa errada.</p>
        <ul class="importacoes">
          {#each importacoes as i (i.id)}
            <li>
              <span><strong>{TIPOS[i.tipo]}</strong>{i.arquivo ? ` · ${i.arquivo}` : ""} · importado em {quando(i.criadoEm)}
                · {tamanho(i)}</span>
              <button type="button" class="botao secundario pequeno" aria-label={`Desfazer a importação de ${i.arquivo ?? TIPOS[i.tipo]}`}
                onclick={() => { paraDesfazer = i; confirmarDesfazer?.abrir(); }}>Desfazer</button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="suave">Os dados deste mês vieram de antes do registro de importações.</p>
      {/if}
    </section>
    <AvisoPasta />
  {/if}

  <div><button type="button" class="botao grande secundario" onclick={() => irPara("inicio")}>Voltar ao início</button></div>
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
  .navegacao { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
  .navegacao .espaco { flex: 1; }
  table { width: 100%; border-collapse: collapse; font-size: 1rem; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--borda-clara); vertical-align: middle; }
  thead th { background: var(--fundo-suave); }
  tbody th { font-weight: 700; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .sem-quebra { white-space: nowrap; }
  .saida { color: var(--erro); }
  .tabela-rolavel { overflow-x: auto; }
  .acoes-linha { white-space: nowrap; }
  .acoes-linha .botao + .botao { margin-left: 8px; }
  :global(.botao.pequeno) { min-height: 44px; padding: 6px 16px; font-size: 1rem; }
  .importacoes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .importacoes li {
    display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap;
    padding: 10px 14px; border: 2px solid var(--borda-clara); border-radius: 10px;
  }
  .editar { max-height: 92vh; overflow: auto; }
</style>
