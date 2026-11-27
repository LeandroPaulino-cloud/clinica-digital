/**
 * Estado do app compartilhado pelas telas (Svelte 5 runes).
 * Liga o banco (IndexedDB), a pasta de trabalho e o que aparece na tela.
 */

import { Clinica } from "./dados/clinica";
import { BancoClinica, type Empresa } from "./dados/db";
import { estadoDaPasta, pastaGuardada, PREF_TIPO_PASTA, type EstadoPasta, type TipoPasta } from "./pasta/pasta";
import { Sincronizador, type EstadoSinc } from "./pasta/sincronizar";
import type { Periodo } from "./regras/painel";
import { armazenamentoPersistente } from "./plataforma/armazenamento";
import { verificarNavegador, type InfoNavegador } from "./plataforma/navegador";

export type Tela = "carregando" | "nao-suportado" | "primeiro-uso" | "inicio" | "configuracoes" | "importar-extrato"
  | "importar-nota" | "historico" | "exportar" | "erro";

export const clinica = new Clinica(new BancoClinica());
export const sincronizador = new Sincronizador(clinica);

export const app = $state({
  tela: "carregando" as Tela,
  navegador: null as InfoNavegador | null,
  empresas: [] as Empresa[],
  ativa: null as Empresa | null,
  estadoPasta: "sem-pasta" as EstadoPasta,
  nomePasta: "" as string,
  tipoPasta: null as TipoPasta | null,
  sinc: sincronizador.estado as EstadoSinc,
  persistente: null as boolean | null,
  erro: "",
  /** Mês escolhido no painel (AAAA-MM); o histórico e a exportação começam nele. */
  mes: null as string | null,
  /** Mês que o histórico abre já detalhado (o botão "Ver em detalhes" do painel); null abre a lista. */
  mesDetalhe: null as string | null,
  /** Período do painel: 1, 3, 6 ou 12 meses terminando no mês escolhido. */
  periodo: 1 as Periodo,
  /** Painel com as duas empresas somadas (as outras telas continuam na empresa ativa). */
  juntas: false,
  /** Aumenta a cada navegação: a tela é montada de novo (clicar no menu volta ao começo da tela). */
  visita: 0,
  /** Aumenta a cada gravação de dados: as telas usam para recarregar resumos e listas. */
  versaoDados: 0,
});

clinica.aoGravar(() => { app.versaoDados++; });

sincronizador.aoMudar((e) => {
  app.sinc = e;
  if (e.situacao === "sem-permissao") app.estadoPasta = "sem-permissao";
  if (e.situacao === "ok") app.estadoPasta = "ok";
});

export async function recarregarEmpresas(): Promise<void> {
  app.empresas = await clinica.empresas();
  app.ativa = await clinica.empresaAtiva();
}

export async function recarregarPasta(): Promise<void> {
  const pasta = await pastaGuardada(clinica);
  app.estadoPasta = await estadoDaPasta(pasta);
  app.nomePasta = pasta?.name ?? "";
  app.tipoPasta = (await clinica.preferencia<TipoPasta>(PREF_TIPO_PASTA)) ?? null;
}

export async function iniciar(): Promise<void> {
  try {
    app.navegador = verificarNavegador();
    if (!app.navegador.suportado) {
      app.tela = "nao-suportado";
      return;
    }
    await clinica.db.open();
    await recarregarEmpresas();
    await recarregarPasta();
    app.persistente = await armazenamentoPersistente();
    app.tela = (await clinica.configurado()) ? "inicio" : "primeiro-uso";
    if (app.tela === "inicio") void sincronizador.sincronizar(); // confere a pasta ao abrir

    // ao voltar para a janela: tenta de novo o que ficou pendente (ex.: planilha que estava aberta no Excel)
    window.addEventListener("focus", () => { void recarregarPasta().then(() => sincronizador.tentarDeNovo()); });
  } catch (e) {
    console.error(e);
    app.erro = e instanceof Error ? e.message : String(e);
    app.tela = "erro";
  }
}

export async function trocarEmpresa(empresa: Empresa): Promise<void> {
  await clinica.definirEmpresaAtiva(empresa.id!);
  app.ativa = empresa;
}

export function irPara(tela: Tela): void {
  app.tela = tela;
  app.visita++;
  window.scrollTo({ top: 0 });
}
