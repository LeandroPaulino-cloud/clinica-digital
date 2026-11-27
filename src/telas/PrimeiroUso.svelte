<!-- Primeiro uso: cadastrar as 2 empresas e escolher a pasta — ou restaurar tudo a partir do backup da pasta. -->
<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import EscolherPasta from "../componentes/EscolherPasta.svelte";
  import FormEmpresas from "../componentes/FormEmpresas.svelte";
  import RestaurarBackup from "../componentes/RestaurarBackup.svelte";
  import { app, clinica, irPara, recarregarEmpresas, recarregarPasta, sincronizador } from "../estado.svelte";
  import { guardarPasta, PREF_PASTA, type TipoPasta } from "../pasta/pasta";
  import { pedirArmazenamentoPersistente } from "../plataforma/armazenamento";
  import { PREF_ULTIMO_LEMBRETE } from "./lembretes";

  type Passo = "boas-vindas" | "empresas" | "pasta" | "restaurar";
  let passo = $state<Passo>(app.empresas.length === 2 ? "pasta" : "boas-vindas");
  let titulo: HTMLHeadingElement | undefined = $state();

  function ir(p: Passo) {
    passo = p;
    queueMicrotask(() => titulo?.focus()); // leitor de tela e teclado começam do título do passo
  }

  async function salvarEmpresas(dados: { nome: string; cnpj: string }[]) {
    await clinica.salvarEmpresas(dados);
    await recarregarEmpresas();
    ir("pasta");
  }

  async function concluir(mensagem: string) {
    await recarregarPasta();
    app.persistente = await pedirArmazenamentoPersistente();
    await sincronizador.sincronizar();
    irPara("inicio");
    avisar(mensagem, "sucesso", 10);
  }

  async function pastaEscolhida(pasta: FileSystemDirectoryHandle, tipo: TipoPasta) {
    await guardarPasta(clinica, pasta, tipo);
    await clinica.definirPreferencia(PREF_ULTIMO_LEMBRETE, new Date().toISOString());
    await concluir(`Tudo pronto! As planilhas ficam na pasta “${pasta.name}”.`);
  }

  async function restaurou(origem: FileSystemDirectoryHandle, eraPastaDeTrabalho: boolean) {
    await recarregarEmpresas();
    if (eraPastaDeTrabalho) {
      await clinica.definirPreferencia(PREF_PASTA, origem);
      await concluir("Dados restaurados. A pasta de trabalho continua a mesma.");
    } else {
      avisar("Dados restaurados. Agora escolha a pasta de trabalho, onde ficam as planilhas.", "sucesso", 10);
      ir("pasta");
    }
  }
</script>

<div class="conteudo assistente">
  {#if passo === "boas-vindas"}
    <h1 bind:this={titulo} tabindex="-1" class="titulo-grande">Bem-vindo à Clínica Digital!</h1>
    <p class="introducao">Este app organiza os extratos do banco e as notas fiscais em planilhas, separadas por
      empresa e por mês. <strong>Tudo fica neste computador</strong>: nada é enviado para a internet.</p>
    <div class="opcoes">
      <section class="cartao destaque opcao">
        <h2>É a primeira vez?</h2>
        <p>Cadastre as duas empresas do consultório e escolha a pasta das planilhas. Leva 2 minutos.</p>
        <div><button type="button" class="botao" onclick={() => ir("empresas")}>Começar</button></div>
      </section>
      <section class="cartao opcao">
        <h2>Já usava antes?</h2>
        <p>Se os dados do navegador foram apagados, ou se este é um computador novo, recupere tudo a partir do backup
          que fica na pasta de trabalho.</p>
        <div><button type="button" class="botao secundario" onclick={() => ir("restaurar")}>
          Restaurar a partir do backup da pasta</button></div>
      </section>
    </div>
  {:else}
    <ol class="passos" aria-label="Etapas">
      {#if passo === "restaurar"}
        <li aria-current="step">Restaurar o backup</li>
      {:else}
        <li aria-current={passo === "empresas" ? "step" : undefined}>1. As duas empresas</li>
        <li aria-current={passo === "pasta" ? "step" : undefined}>2. A pasta das planilhas</li>
      {/if}
    </ol>

    {#if passo === "empresas"}
      <h1 bind:this={titulo} tabindex="-1">Cadastre as duas empresas</h1>
      <p>Tudo o que você salvar vai para a planilha da empresa que estiver ativa. Você poderá corrigir esses dados
        depois, em Configurações.</p>
      <FormEmpresas textoBotao="Continuar" aoSalvar={salvarEmpresas} iniciais={app.empresas} />
    {:else if passo === "pasta"}
      <h1 bind:this={titulo} tabindex="-1">Onde guardar as planilhas e os backups?</h1>
      <p>O app vai gravar nesta pasta uma planilha de cada empresa e, depois de cada mudança, um backup com todos os
        dados. Escolha uma das opções:</p>
      <EscolherPasta aoEscolher={pastaEscolhida} />
    {:else if passo === "restaurar"}
      <h1 bind:this={titulo} tabindex="-1">Restaurar a partir do backup da pasta</h1>
      <p>Escolha a pasta de trabalho (a que tem as planilhas das empresas e a subpasta “Backups”). Se o navegador
        perguntar, clique em <strong>Permitir</strong> ou <strong>Editar arquivos</strong>.</p>
      <RestaurarBackup aoRestaurar={restaurou} />
    {/if}

    <div>
      <button type="button" class="botao secundario" onclick={() => ir("boas-vindas")}>Voltar</button>
    </div>
  {/if}
</div>


<style>
  .assistente { max-width: 920px; padding-top: 40px; }
  .titulo-grande { font-size: 28px; margin: 0; }
  .introducao { font-size: 15px; color: var(--texto-2); max-width: 720px; margin: 0; }
  .assistente :global(.opcao h2) { margin: 0; }
  .assistente :global(.opcao p) { margin: 0; color: var(--texto-2); }
</style>
