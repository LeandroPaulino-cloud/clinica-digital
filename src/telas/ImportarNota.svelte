<!-- Importar nota fiscal: colar o print (Ctrl+V), escolher arquivos (imagem, PDF ou XML) ou arrastar; conferir cada
     nota ao lado da imagem, sempre antes de gravar. Várias notas de uma vez entram numa fila: uma conferência por vez.
     A imagem e o texto da nota não saem do computador. -->
<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import { avisar } from "../avisos.svelte";
  import ArquivoEntrada from "../componentes/ArquivoEntrada.svelte";
  import AvisoPasta from "../componentes/AvisoPasta.svelte";
  import Cabecalho from "../componentes/Cabecalho.svelte";
  import CampoConferir from "../componentes/CampoConferir.svelte";
  import Destino from "../componentes/Destino.svelte";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import ClipboardPaste from "@lucide/svelte/icons/clipboard-paste";
  import ZoomIn from "@lucide/svelte/icons/zoom-in";
  import ZoomOut from "@lucide/svelte/icons/zoom-out";
  import Confirmar from "../componentes/Confirmar.svelte";
  import CampoEscolha from "../componentes/CampoEscolha.svelte";
  import ConferirLote, { type ResultadoLote } from "../componentes/ConferirLote.svelte";
  import EscolherForma from "../componentes/EscolherForma.svelte";
  import { cnpjFormatado, type NotaParecida } from "../dados/clinica";
  import type { Empresa } from "../dados/db";
  import { app, clinica, irPara, trocarEmpresa } from "../estado.svelte";
  import { ACEITA_NOTA, OPCOES_RECEBIMENTO, OPCOES_SITUACAO, empresaDaNota, formularioDaNota, type FormularioNota, gravarNota, lerArquivoDeNota,
    mensagemFormato, type NotaParaConferir, tipoDoArquivo, validarFormulario } from "../importar/nota";
  import { PdfInvalido } from "../leitura/pdf";
  import { ImagemInvalida } from "../ocr/imagem";
  import { XmlNaoENfse } from "../regras/nfse_xml";
  import type { CampoNota } from "../regras/nota_texto";
  import { cnpjValido, cpfValido, formatarCnpj, formatarCpf, formatarData, formatarDinheiro, formatarValor,
    parseData, parseValor } from "../regras/validacao";

  type Etapa = "escolher" | "lendo" | "conferir" | "gravando" | "conferir-lote" | "fim";
  interface Entrada { arquivo: Blob; nome: string }
  interface Concluida {
    estado: "gravada" | "pulada" | "erro" | "desfeita";
    arquivo: string;
    nome: string | null;
    data: string | null;
    valorCentavos: number | null;
    empresaId: number | null;
    importacaoId: number | null;
    mensagem: string;
  }

  let etapa = $state<Etapa>("escolher");
  let arquivos = $state.raw<Entrada[]>([]); // ainda não lidos
  let fila = $state.raw<NotaParaConferir[]>([]); // lidas, esperando a conferência
  let atual = $state.raw<NotaParaConferir | null>(null);
  /** Notas de um print da lista do sistema, conferidas juntas. */
  let lote = $state.raw<NotaParaConferir[] | null>(null);
  let concluidas = $state<Concluida[]>([]);
  let lendo = $state({ nome: "", fracao: 0, numero: 0 });
  let totalArquivos = $state(0);
  let erro = $state("");
  let erroGravar = $state("");
  let form = $state<FormularioNota>({ nome: "", cpf: "", data: "", valor: "", forma: "", numero: "", recebimento: "",
    situacao: "", descricao: "" });
  let confira = $state<Partial<Record<CampoNota, string>>>({});
  let tocados = $state<Partial<Record<CampoNota, boolean>>>({});
  let tentou = $state(false);
  let parecidas = $state.raw<NotaParecida[]>([]);
  let confirmouEmpresa = $state(false);
  let confirmouRepetida = $state(false);
  let confirmouCancelada = $state(false);
  let ampliada = $state(false);
  let zoom = $state(1);
  let urls = $state.raw<string[]>([]);
  let titulo: HTMLHeadingElement | undefined = $state();
  let confirmarDesfazer: Confirmar | undefined = $state();
  let paraDesfazer = $state<Concluida | null>(null);

  const plural = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
  const validacao = $derived(validarFormulario(form));
  const mostrarErro = (c: CampoNota) => (tentou || tocados[c] ? validacao.erros[c] ?? "" : "");
  const origem = $derived(atual ? empresaDaNota(atual.extraida, form.cpf, app.empresas) : null);
  const deOutra = $derived(origem?.empresa && app.ativa && origem.empresa.id !== app.ativa.id ? origem.empresa : null);
  const outraEmpresa = $derived(app.empresas.find((e) => e.id !== app.ativa?.id) ?? null);
  const precisaConfirmarEmpresa = $derived(!!deOutra || !!origem?.cnpjDeFora || !!origem?.tomadora);
  const bloqueado = $derived((precisaConfirmarEmpresa && !confirmouEmpresa) || (parecidas.length > 0 && !confirmouRepetida)
    || (!!atual?.extraida.cancelada && !confirmouCancelada));
  const restantes = $derived(fila.length + arquivos.length);
  const gravadas = $derived(concluidas.filter((c) => c.estado === "gravada").length);
  const sobreArquivo = $derived(atual ? [`Arquivo: ${atual.arquivo}`,
    atual.parte ? `nota ${atual.parte.numero} de ${atual.parte.total} deste arquivo` : null,
    restantes ? `depois desta, ainda há ${plural(restantes, "nota", "notas")} na fila` : null].filter(Boolean).join(" · ")
    : "");
  const anuncio = $derived(`Lendo: ${Math.floor(lendo.fracao * 4) * 25}%`); // o leitor de tela ouve só de 25 em 25

  function focarTitulo() { void tick().then(() => titulo?.focus()); }
  const nomeEmpresa = (id: number | null) => app.empresas.find((e) => e.id === id)?.nome ?? "";
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

  function limparImagens() {
    for (const u of urls) URL.revokeObjectURL(u);
    urls = [];
  }
  onDestroy(limparImagens);

  // ------------------------------------------------------------------ entrada
  function nomeDoPrint(i: number): string {
    const h = new Date();
    const hora = `${String(h.getHours()).padStart(2, "0")}h${String(h.getMinutes()).padStart(2, "0")}`;
    return `Print colado às ${hora}${i ? ` (${i + 1})` : ""}.png`;
  }

  async function adicionar(lista: Entrada[]) {
    erro = "";
    const aceitos = lista.filter((e) => tipoDoArquivo(e.nome, e.arquivo.type));
    const recusados = lista.filter((e) => !tipoDoArquivo(e.nome, e.arquivo.type));
    if (recusados.length) {
      erro = recusados.length === 1 && !aceitos.length ? mensagemFormato(recusados[0]!.nome)
        : `${plural(recusados.length, "arquivo ficou", "arquivos ficaram")} de fora (${recusados.map((r) => r.nome)
          .join(", ")}). ${mensagemFormato(recusados[0]!.nome)}`;
    }
    if (!aceitos.length) return;
    if (recusados.length) avisar(erro, "erro", 12);
    arquivos = [...arquivos, ...aceitos];
    totalArquivos += aceitos.length;
    await proxima();
  }

  function colou(e: ClipboardEvent) {
    if (etapa !== "escolher") return;
    const colados = [...(e.clipboardData?.files ?? [])];
    if (!colados.length) {
      erro = "Não há print copiado. Tire o print da nota (teclas Windows + Shift + S) e aperte Ctrl + V aqui.";
      return;
    }
    e.preventDefault();
    void adicionar(colados.map((f, i) => ({ arquivo: f, nome: f.name && f.name !== "image.png" ? f.name : nomeDoPrint(i) })));
  }

  async function colarDoBotao() {
    erro = "";
    try {
      const imagens: Blob[] = [];
      for (const item of await navigator.clipboard.read()) {
        const tipo = item.types.find((t) => t.startsWith("image/"));
        if (tipo) imagens.push(await item.getType(tipo));
      }
      if (!imagens.length) {
        erro = "Não há print copiado. Tire o print da nota (teclas Windows + Shift + S) e clique de novo em “Colar o print”.";
        return;
      }
      await adicionar(imagens.map((b, i) => ({ arquivo: b, nome: nomeDoPrint(i) })));
    } catch {
      erro = "O navegador não deixou colar por este botão. Aperte as teclas Ctrl + V nesta tela.";
    }
  }

  // ------------------------------------------------------------------ fila
  async function proxima() {
    limparImagens();
    lote = null;
    const seguinte = fila[0];
    if (seguinte?.grupo) { // várias notas do mesmo print da lista: conferência em grupo
      lote = fila.filter((n) => n.grupo === seguinte.grupo);
      fila = fila.filter((n) => n.grupo !== seguinte.grupo);
      atual = null;
      etapa = "conferir-lote";
      return;
    }
    if (seguinte) {
      fila = fila.slice(1);
      mostrar(seguinte);
      return;
    }
    const entrada = arquivos[0];
    if (!entrada) {
      atual = null;
      etapa = concluidas.length ? "fim" : "escolher";
      focarTitulo();
      return;
    }
    arquivos = arquivos.slice(1);
    lendo = { nome: entrada.nome, fracao: 0, numero: lendo.numero + 1 };
    if (etapa !== "lendo") { etapa = "lendo"; focarTitulo(); }
    try {
      fila = await lerArquivoDeNota(entrada.arquivo, entrada.nome, app.empresas.map((e) => e.cnpj),
        (f) => { lendo.fracao = f; });
    } catch (e) {
      const conhecido = e instanceof PdfInvalido || e instanceof ImagemInvalida || e instanceof XmlNaoENfse;
      if (!conhecido) console.error(e);
      const mensagem = conhecido ? (e as Error).message : "Não foi possível ler este arquivo. Ele pode estar danificado.";
      if (!arquivos.length && !concluidas.length) { // um arquivo só: mostra o problema na tela de escolher
        erro = `${entrada.nome}: ${mensagem}`;
        etapa = "escolher";
        totalArquivos = 0;
        lendo.numero = 0;
        focarTitulo();
        return;
      }
      concluidas.push({ estado: "erro", arquivo: entrada.nome, nome: null, data: null, valorCentavos: null,
        empresaId: null, importacaoId: null, mensagem });
    }
    await proxima();
  }

  function mostrar(n: NotaParaConferir) {
    atual = n;
    form = formularioDaNota(n.extraida);
    confira = { ...n.extraida.confira };
    tocados = {};
    tentou = false;
    erroGravar = "";
    parecidas = [];
    confirmouEmpresa = confirmouRepetida = confirmouCancelada = false;
    ampliada = false;
    zoom = 1;
    urls = n.imagens.map((b) => URL.createObjectURL(b));
    etapa = "conferir";
    focarTitulo();
  }

  // notas parecidas já gravadas (recalcula quando os campos mudam e depois de cada gravação)
  let consulta = 0;
  $effect(() => {
    const n = atual;
    const id = app.ativa?.id;
    const busca = { hash: n?.hash, numeroNota: form.numero, data: parseData(form.data.trim()),
      valorCentavos: parseValor(form.valor.trim()), cpf: form.cpf, nome: form.nome };
    void app.versaoDados;
    if (!n || !id) { parecidas = []; return; }
    const minha = ++consulta;
    const espera = setTimeout(() => {
      void clinica.notasParecidas(id, busca).then((r) => { if (minha === consulta) parecidas = r; });
    }, 200);
    return () => clearTimeout(espera);
  });

  // ------------------------------------------------------------------ conferência
  function editou(c: CampoNota) {
    if (confira[c]) {
      const { [c]: _, ...resto } = confira;
      confira = resto;
    }
  }

  function saiu(c: CampoNota) {
    tocados[c] = true;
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

  async function trocarDestino(e: Empresa) {
    if (e.id === app.ativa?.id) return;
    await trocarEmpresa(e);
    confirmouEmpresa = false;
    avisar(`A nota vai para: ${e.nome}`);
  }

  const ORDEM: [CampoNota, string][] = [["nome", "campo-nome"], ["cpf", "campo-cpf"], ["data", "campo-data"],
    ["valor", "campo-valor"], ["formaPagamento", "forma-0"], ["numero", "campo-numero"]];

  async function gravar() {
    if (!atual || !app.ativa || etapa === "gravando") return;
    tentou = true;
    erroGravar = "";
    const { campos, erros } = validacao;
    if (!campos) {
      await tick();
      const primeiro = ORDEM.find(([c]) => erros[c]);
      if (primeiro) document.getElementById(primeiro[1])?.focus();
      return;
    }
    if (bloqueado) {
      await tick();
      document.querySelector<HTMLInputElement>(".confirma input:not(:checked)")?.focus();
      return;
    }
    etapa = "gravando";
    const empresa = app.ativa;
    try {
      const r = await gravarNota(clinica, empresa.id!, atual, campos);
      concluidas.push({ estado: "gravada", arquivo: atual.arquivo, nome: campos.nome, data: campos.data,
        valorCentavos: campos.valorCentavos, empresaId: empresa.id!, importacaoId: r.importacaoId, mensagem: "" });
      if (restantes) avisar(`Nota gravada na empresa ${empresa.nome}. Agora a próxima.`, "sucesso", 4);
      await proxima();
    } catch (e) {
      console.error(e);
      erroGravar = "Não foi possível gravar a nota. Nada foi alterado. Tente de novo.";
      etapa = "conferir";
    }
  }

  async function pular() {
    if (!atual) return;
    concluidas.push({ estado: "pulada", arquivo: atual.arquivo, nome: form.nome || null,
      data: parseData(form.data) ?? null, valorCentavos: parseValor(form.valor), empresaId: null, importacaoId: null,
      mensagem: "" });
    await proxima();
  }

  async function parar() {
    arquivos = [];
    fila = [];
    await pular();
  }

  function terminouLote(resultados: ResultadoLote[]) {
    concluidas.push(...resultados.map((r) => ({ ...r, mensagem: "" })));
    const gravadas = resultados.filter((r) => r.estado === "gravada").length;
    if (gravadas && restantes) avisar(`${gravadas} ${gravadas === 1 ? "nota gravada" : "notas gravadas"}. Agora o próximo.`, "sucesso", 4);
    void proxima();
  }

  function recomecar() {
    lote = null;
    limparImagens();
    etapa = "escolher";
    arquivos = [];
    fila = [];
    atual = null;
    concluidas = [];
    totalArquivos = 0;
    lendo = { nome: "", fracao: 0, numero: 0 };
    erro = "";
    focarTitulo();
  }

  async function desfazer() {
    const c = paraDesfazer;
    if (!c?.importacaoId) return;
    await clinica.desfazerImportacao(c.importacaoId);
    c.estado = "desfeita";
    avisar("Nota removida. A planilha será atualizada.", "sucesso");
  }
</script>

<svelte:window onpaste={colou} />

<div class="conteudo">
  {#if etapa === "escolher"}
    <Cabecalho titulo="Importar notas" bind:elemento={titulo}
      subtitulo="Print, imagem, PDF ou XML da nota. Antes de gravar, você confere cada nota ao lado da imagem." />
    <div class="jeitos">
      <section class="cartao coluna" aria-labelledby="titulo-colar">
        <h2 id="titulo-colar">Colar o print da nota</h2>
        <ol class="passos-print">
          <li>Abra a nota no computador (PDF, e-mail ou site da prefeitura).</li>
          <li>Aperte <kbd>Windows</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> e selecione a nota com o mouse.</li>
          <li>Volte aqui e aperte <kbd>Ctrl</kbd> + <kbd>V</kbd>.</li>
        </ol>
        <div><button type="button" class="botao" onclick={colarDoBotao}>
          <ClipboardPaste size={16} strokeWidth={2} aria-hidden="true" /> Colar o print</button></div>
      </section>
      <section class="cartao coluna" aria-labelledby="titulo-arquivo">
        <h2 id="titulo-arquivo">Ou escolher o arquivo da nota</h2>
        <ArquivoEntrada aceita={ACEITA_NOTA} multiplos textoBotao="Escolher arquivos"
          dica="Imagem (.png, .jpg), PDF ou XML. Pode escolher vários de uma vez."
          aoEscolherVarios={(lista) => void adicionar(lista.map((f) => ({ arquivo: f, nome: f.name })))} />
      </section>
    </div>
    {#if erro}<p class="aviso erro" role="alert">{erro}</p>{/if}
    <p class="fraco">As notas vão para <strong>{app.ativa?.nome}</strong>; dá para trocar na conferência. O XML da nota
      (baixado no site da nota fiscal) é o jeito mais seguro: os dados vêm prontos, sem leitura de imagem.</p>

  {:else if etapa === "lendo"}
    <Cabecalho titulo="Lendo a nota…" bind:elemento={titulo} />
    <div class="cartao coluna lendo">
      <div class="lendo-topo">
        <span class="nome-arquivo">{lendo.nome}</span>
        <span class="fraco">{#if totalArquivos > 1}Arquivo {lendo.numero} de {totalArquivos} · {/if}{Math.round(lendo.fracao * 100)}%</span>
      </div>
      <div class="barra" role="progressbar" aria-label="Leitura da nota" aria-valuemin="0" aria-valuemax="100"
        aria-valuenow={Math.round(lendo.fracao * 100)}><span style:width={`${Math.round(lendo.fracao * 100)}%`}></span></div>
      <p class="visualmente-escondido" role="status">{anuncio}</p>
      <p class="fraco" style="margin: 0">A leitura de um print leva alguns segundos e acontece neste computador: a
        imagem da nota não sai dele.</p>
    </div>

  {:else if etapa === "conferir-lote" && lote}
    {#key lote}
      <ConferirLote notas={lote} {restantes} aoConcluir={terminouLote}
        aoCancelar={() => (concluidas.length ? terminouLote([]) : recomecar())} />
    {/key}

  {:else if (etapa === "conferir" || etapa === "gravando") && atual}
    <Cabecalho titulo="Confira a nota antes de gravar" subtitulo={sobreArquivo} bind:elemento={titulo} />
    <Destino aoTrocar={trocarDestino} />

    {#if atual.extraida.cancelada}
      <div class="aviso erro coluna" role="alert" style="align-items: flex-start">
        <p class="texto" style="margin: 0">Atenção: esta nota parece estar <strong>CANCELADA</strong> (a palavra
          “cancelada” aparece nela). Nota cancelada normalmente não entra na planilha.</p>
        <label class="confirma"><input type="checkbox" bind:checked={confirmouCancelada} />
          Quero gravar mesmo assim</label>
      </div>
    {/if}
    {#if deOutra}
      <div class="aviso erro coluna" role="alert" style="align-items: flex-start">
        <p class="texto" style="margin: 0">Atenção: o CNPJ de quem emitiu esta nota é da empresa
          <strong>{deOutra.nome}</strong> (CNPJ {cnpjFormatado(deOutra)}), não da empresa <strong>{app.ativa?.nome}</strong>.</p>
        <button type="button" class="botao" onclick={() => trocarDestino(deOutra)}>Gravar na empresa {deOutra.nome}</button>
        <label class="confirma"><input type="checkbox" bind:checked={confirmouEmpresa} />
          Confirmo que esta nota é da empresa {app.ativa?.nome}</label>
      </div>
    {:else if origem?.cnpjDeFora || origem?.tomadora}
      <div class="aviso coluna" role="alert" style="align-items: flex-start">
        {#if origem.tomadora}
          <p class="texto" style="margin: 0">Atenção: nesta nota, a empresa <strong>{origem.tomadora.nome}</strong>
            aparece como <strong>cliente</strong>. Parece uma nota de fornecedor. A aba Notas é para as notas que a
            clínica emite aos pacientes.</p>
        {:else}
          <p class="texto" style="margin: 0">Atenção: o CNPJ de quem emitiu esta nota
            ({formatarCnpj(origem.cnpjDeFora)}) não é de nenhuma das duas empresas
            ({app.empresas.map((e) => e.nome).join(" e ")}). Confira se esta nota é mesmo da clínica.</p>
        {/if}
        <label class="confirma"><input type="checkbox" bind:checked={confirmouEmpresa} />
          Confirmo que quero gravar esta nota na empresa {app.ativa?.nome}</label>
      </div>
    {/if}
    {#if parecidas.length}
      <div class="aviso erro coluna" role="alert" style="align-items: flex-start">
        <p class="texto" style="margin: 0">Atenção: esta nota parece já ter sido gravada:</p>
        <ul style="margin: 0">
          {#each parecidas.slice(0, 3) as p (p.nota.id)}
            <li>{p.nota.nome ?? "Sem nome"}, {formatarData(p.nota.data)}, {formatarDinheiro(p.nota.valorCentavos)}
              {#if p.nota.numeroNota}(nota nº {p.nota.numeroNota}){/if} — gravada em {quando(p.nota.criadoEm)} na empresa
              {nomeEmpresa(p.nota.empresaId)}: {p.motivo}.</li>
          {/each}
        </ul>
        <label class="confirma"><input type="checkbox" bind:checked={confirmouRepetida} />
          Não é repetida: quero gravar mesmo assim</label>
      </div>
    {/if}
    {#if !atual.extraida.pareceNota}
      <p class="aviso" role="note">Esta imagem não parece uma nota fiscal (não achei “Nota Fiscal”, “NFS-e” nem o quadro
        do tomador). Confira todos os campos com atenção.</p>
    {/if}
    {#if atual.confiancaOcr !== null && atual.confiancaOcr < 60}
      <p class="aviso" role="note">A imagem está pouco nítida. Confira todos os campos com atenção (ou tire um print
        maior da nota).</p>
    {/if}
    {#each atual.avisos as a}<p class="aviso" role="note">{a}</p>{/each}

    <div class="lado-a-lado" class:ampliada class:sem-imagem={!urls.length}>
      {#if urls.length}
        <figure class="imagem-nota cartao">
          <div class="barra-imagem">
            <span class="fraco">{urls.length > 1 ? `${urls.length} páginas` : "Imagem da nota"}</span>
            <div class="zoom" role="group" aria-label="Zoom da imagem">
              <button type="button" class="botao fantasma so-icone pequeno" aria-label="Diminuir o zoom"
                onclick={() => (zoom = Math.max(1, zoom - 0.5))} disabled={zoom <= 1}><ZoomOut size={16} /></button>
              <span class="tabular">{Math.round(zoom * 100)}%</span>
              <button type="button" class="botao fantasma so-icone pequeno" aria-label="Aumentar o zoom"
                onclick={() => (zoom = Math.min(3, zoom + 0.5))} disabled={zoom >= 3}><ZoomIn size={16} /></button>
              <button type="button" class="botao secundario pequeno" aria-pressed={ampliada}
                onclick={() => (ampliada = !ampliada)}>{ampliada ? "Diminuir a imagem" : "Ampliar a imagem"}</button>
            </div>
          </div>
          <div class="rolagem">
            {#each urls as u, i (u)}
              <img src={u} style:width={`${zoom * 100}%`}
                alt={urls.length > 1 ? `Nota fiscal, página ${i + 1}` : "Imagem da nota fiscal que foi lida"} />
            {/each}
          </div>
        </figure>
      {/if}

      <form class="cartao coluna formulario" onsubmit={(e) => { e.preventDefault(); void gravar(); }} novalidate>
        {#if !urls.length}
          <p class="aviso ok" role="note" style="margin: 0">Dados lidos do XML da nota (sem leitura de imagem).</p>
        {/if}
        <CampoConferir id="campo-nome" rotulo="Nome do paciente" bind:valor={form.nome} confira={confira.nome}
          aoEditar={() => editou("nome")} aoSair={() => saiu("nome")} />
        <CampoConferir id="campo-cpf" rotulo="CPF do paciente" bind:valor={form.cpf} confira={confira.cpf}
          erro={mostrarErro("cpf")} dica="Pode digitar só os números. Se o cliente for empresa, o CNPJ." teclado="numeric"
          aoEditar={() => editou("cpf")} aoSair={() => saiu("cpf")} />
        <div class="duas">
        <CampoConferir id="campo-data" rotulo="Data da nota" bind:valor={form.data} confira={confira.data}
          erro={mostrarErro("data")} dica="Dia/mês/ano: 12/11/2026" teclado="numeric"
          aoEditar={() => editou("data")} aoSair={() => saiu("data")} />
        <CampoConferir id="campo-valor" rotulo="Valor total (R$)" bind:valor={form.valor} confira={confira.valor}
          erro={mostrarErro("valor")} dica="Por exemplo: 350,00" teclado="decimal"
          aoEditar={() => editou("valor")} aoSair={() => saiu("valor")} />
        </div>

        <EscolherForma bind:valor={form.forma} confira={confira.formaPagamento} erro={mostrarErro("formaPagamento")}
          aoEditar={() => editou("formaPagamento")} />
        <div class="duas">
          <CampoEscolha id="campo-recebimento" rotulo="Recebimento" bind:valor={form.recebimento} vazio="Não informado"
            opcoes={OPCOES_RECEBIMENTO} confira={confira.recebimento} aoEditar={() => editou("recebimento")} />
          <CampoEscolha id="campo-situacao" rotulo="Situação da nota" bind:valor={form.situacao} vazio="Não informada"
            opcoes={OPCOES_SITUACAO} confira={confira.situacao} aoEditar={() => editou("situacao")} />
        </div>
        <CampoConferir id="campo-descricao" rotulo="Descrição do serviço (se quiser)" bind:valor={form.descricao} />

        <CampoConferir id="campo-numero" rotulo="Número da nota (se tiver)" bind:valor={form.numero}
          confira={confira.numero} teclado="numeric" aoEditar={() => editou("numero")} aoSair={() => saiu("numero")} />

        {#if tentou && !validacao.campos}
          <p class="erro-geral" role="alert">Para gravar, corrija os campos marcados em vermelho.</p>
        {:else if tentou && bloqueado}
          <p class="erro-geral" role="alert">Para gravar, leia o aviso em vermelho no alto da tela e marque a caixa de
            confirmação.</p>
        {/if}
        {#if erroGravar}<p class="aviso erro" role="alert">{erroGravar}</p>{/if}

        <div class="acoes">
          <button type="submit" class="botao" disabled={etapa === "gravando"}>
            {etapa === "gravando" ? "Gravando…" : `Gravar nota na empresa ${app.ativa?.nome}`}
          </button>
          {#if restantes || concluidas.length}
            <button type="button" class="botao secundario" onclick={pular}>Pular esta nota</button>
            {#if restantes}<button type="button" class="botao fantasma" onclick={parar}>Parar aqui</button>{/if}
          {:else}
            <button type="button" class="botao secundario" onclick={recomecar}>Cancelar</button>
          {/if}
        </div>
      </form>
    </div>

  {:else if etapa === "fim"}
    <section class="cartao resultado">
      <span class="icone-ok" class:sem={!gravadas} aria-hidden="true"><CircleCheck size={28} strokeWidth={1.75} /></span>
      <h1 bind:this={titulo} tabindex="-1">{gravadas ? (gravadas === 1 ? "Nota gravada" : `${gravadas} notas gravadas`)
        : "Nenhuma nota gravada"}</h1>
      <p class="mensagem" role="status">
        {[gravadas ? plural(gravadas, "nota gravada", "notas gravadas") : null,
          concluidas.filter((c) => c.estado === "pulada").length
            ? plural(concluidas.filter((c) => c.estado === "pulada").length, "pulada", "puladas") : null,
          concluidas.filter((c) => c.estado === "erro").length
            ? plural(concluidas.filter((c) => c.estado === "erro").length, "arquivo não pôde ser lido",
              "arquivos não puderam ser lidos") : null].filter(Boolean).join(" · ")}.</p>
      {#if gravadas && app.sinc.situacao === "ok"}
        <p class="fraco" style="margin: 0">A planilha na pasta {app.nomePasta} foi atualizada (aba Notas).</p>
      {/if}
      <div class="tabela-borda">
        <table class="tabela">
          <caption class="visualmente-escondido">Notas desta vez</caption>
          <thead><tr><th scope="col">Paciente</th><th scope="col">Data</th><th scope="col" class="num">Valor</th>
            <th scope="col">Situação</th><th scope="col"><span class="visualmente-escondido">Ação</span></th></tr></thead>
          <tbody>
            {#each concluidas as c, i (i)}
              <tr>
                <td>{c.nome ?? (c.estado === "erro" ? c.arquivo : "Sem nome")}</td>
                <td class="tabular">{c.data ? formatarData(c.data) : ""}</td>
                <td class="num">{c.valorCentavos !== null ? formatarDinheiro(c.valorCentavos) : ""}</td>
                <td>
                  {#if c.estado === "gravada"}<span class="etiqueta ok">Gravada</span> <span class="fraco">{nomeEmpresa(c.empresaId)}</span>
                  {:else if c.estado === "desfeita"}<span class="etiqueta">Removida (desfeita)</span>
                  {:else if c.estado === "pulada"}<span class="etiqueta">Pulada</span>
                  {:else}<span class="etiqueta erro">Não lida</span> <span class="fraco">{c.mensagem}</span>{/if}
                </td>
                <td class="num">
                  {#if c.estado === "gravada"}
                    <button type="button" class="botao fantasma pequeno"
                      aria-label={`Desfazer a nota de ${c.nome ?? "paciente sem nome"}`}
                      onclick={() => { paraDesfazer = c; confirmarDesfazer?.abrir(); }}>Desfazer</button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="acoes">
        <button type="button" class="botao" onclick={recomecar}>Importar mais notas</button>
        <button type="button" class="botao secundario" onclick={() => irPara("inicio")}>Ir para o painel</button>
      </div>
    </section>
    <AvisoPasta />
  {/if}
</div>

<Confirmar bind:this={confirmarDesfazer} titulo="Desfazer esta nota?" textoSim="Sim, desfazer" aoConfirmar={desfazer}>
  <p>A nota de <strong>{paraDesfazer?.nome ?? "paciente sem nome"}</strong>
    ({paraDesfazer?.valorCentavos != null ? formatarDinheiro(paraDesfazer.valorCentavos) : ""}) será removida da empresa
    <strong>{nomeEmpresa(paraDesfazer?.empresaId ?? null)}</strong> e a planilha será atualizada.</p>
</Confirmar>

<style>
  .jeitos { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  @media (max-width: 1000px) { .jeitos { grid-template-columns: 1fr; } }
  .jeitos h2 { margin: 0; }
  .passos-print { margin: 0; padding-left: 1.2rem; display: flex; flex-direction: column; gap: 8px; color: var(--texto-2); }
  .lendo { gap: 12px; }
  .lendo-topo { display: flex; justify-content: space-between; gap: 12px; }
  .nome-arquivo { font-weight: 600; }
  .barra { height: 6px; border-radius: 999px; background: #e8ebf0; overflow: hidden; }
  .barra span { display: block; height: 100%; background: var(--acento); border-radius: 999px; transition: width 0.2s; }
  .confirma { display: flex; gap: 10px; align-items: center; font-weight: 600; cursor: pointer; }
  .confirma input { width: 18px; height: 18px; flex: none; }
  .lado-a-lado { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  .lado-a-lado.ampliada, .lado-a-lado.sem-imagem { grid-template-columns: minmax(0, 1fr); }
  .lado-a-lado.sem-imagem form { max-width: 640px; }
  @media (max-width: 1000px) { .lado-a-lado { grid-template-columns: minmax(0, 1fr); } }
  .imagem-nota { margin: 0; padding: 0; display: flex; flex-direction: column; position: sticky; top: 16px; overflow: hidden; }
  .lado-a-lado.ampliada .imagem-nota { position: static; }
  .barra-imagem {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px 8px 16px;
    border-bottom: 1px solid var(--borda); font-size: 13px;
  }
  .zoom { display: flex; align-items: center; gap: 4px; }
  .zoom .tabular { min-width: 44px; text-align: center; font-size: 12px; color: var(--texto-2); }
  .rolagem { max-height: calc(100vh - 120px); overflow: auto; background: #eef0f3; }
  .lado-a-lado.ampliada .rolagem { max-height: none; }
  .rolagem img { display: block; max-width: none; height: auto; background: #fff; }
  .rolagem img + img { border-top: 6px solid #eef0f3; }
  .formulario { gap: 16px; }
  .duas { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
  .acoes { display: flex; gap: 8px; flex-wrap: wrap; padding-top: 4px; }
  .resultado { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 28px; }
  .resultado h1 { margin: 0; }
  .icone-ok {
    width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center;
    background: var(--sucesso-suave); color: var(--sucesso);
  }
  .icone-ok.sem { background: #eef0f3; color: var(--texto-3); }
  .mensagem { font-size: 15px; margin: 0; }
  .tabela-borda { border: 1px solid var(--borda); border-radius: var(--raio-p); overflow: hidden; width: 100%; margin-top: 6px; }
  .etiqueta {
    display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: #eef0f3; color: var(--texto-2);
  }
  .etiqueta.ok { background: var(--sucesso-suave); color: var(--sucesso); }
  .etiqueta.erro { background: var(--erro-suave); color: var(--erro); }
</style>
