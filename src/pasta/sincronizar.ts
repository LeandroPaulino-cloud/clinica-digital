/**
 * Depois de cada gravação: grava um backup novo na pasta (guardando os 30 automáticos mais recentes)
 * e atualiza a planilha <Empresa>.xlsx de cada empresa.
 *
 * Se a pasta não estiver disponível ou uma planilha estiver aberta no Excel/Calc, NADA se perde:
 * os dados já estão no banco do navegador. O app avisa e tenta de novo (ao voltar para a janela
 * e a cada 30 segundos) até conseguir.
 */

import { backupParaTexto, backupsParaApagar, exportarBackup, lerBackupDeTexto, nomeArquivoBackup, ordenarBackups,
  restaurarBackup, type InfoBackup, type TipoBackup } from "../dados/backup";
import type { Clinica } from "../dados/clinica";
import { apagarArquivo, ArquivoOcupado, escreverArquivo, estadoDaPasta, lerArquivo, listarArquivos, pastaGuardada,
  SUBPASTA_BACKUPS } from "./pasta";
import { gerarPlanilhaEmpresa, nomeArquivoPlanilha } from "./planilhas";

export type SituacaoSinc = "ok" | "sem-pasta" | "sem-permissao" | "arquivo-aberto" | "erro" | "sincronizando";

export interface EstadoSinc {
  situacao: SituacaoSinc;
  pendente: boolean;
  arquivosOcupados: string[];
  mensagem: string;
  ultimaVez: Date | null;
}

const ESPERA_ENTRE_TENTATIVAS_MS = 30_000;

export class Sincronizador {
  estado: EstadoSinc = { situacao: "ok", pendente: false, arquivosOcupados: [], mensagem: "", ultimaVez: null };
  private emAndamento: Promise<void> | null = null;
  private deNovo = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private ouvintes: ((e: EstadoSinc) => void)[] = [];

  /** `obterPasta`: de onde vem a pasta (por padrão, a guardada nas preferências). */
  constructor(private readonly clinica: Clinica,
    private readonly obterPasta: () => Promise<FileSystemDirectoryHandle | null> = () => pastaGuardada(clinica)) {
    clinica.aoGravar(() => { void this.houveGravacao(); });
  }

  /** Dados mudaram: se já há uma sincronização rodando, ela roda de novo no fim (o backup dela pode
   *  ter sido tirado antes da mudança); senão, começa agora. */
  private houveGravacao(): Promise<void> {
    if (this.emAndamento) {
      this.deNovo = true;
      return this.emAndamento;
    }
    return this.sincronizar();
  }

  aoMudar(fn: (e: EstadoSinc) => void): () => void {
    this.ouvintes.push(fn);
    fn(this.estado);
    return () => { this.ouvintes = this.ouvintes.filter((o) => o !== fn); };
  }

  private mudar(parcial: Partial<EstadoSinc>): void {
    this.estado = { ...this.estado, ...parcial };
    for (const o of this.ouvintes) o(this.estado);
  }

  /** Tenta de novo se ficou algo pendente (chame ao voltar para a janela). */
  tentarDeNovo(): Promise<void> {
    return this.estado.pendente ? this.sincronizar() : Promise.resolve();
  }

  /** Grava backup + planilhas. Se já houver uma sincronização rodando, espera por ela. */
  sincronizar(): Promise<void> {
    if (this.emAndamento) return this.emAndamento;
    this.emAndamento = (async () => {
      try {
        do {
          this.deNovo = false;
          await this.executar();
        } while (this.deNovo);
      } finally {
        this.emAndamento = null;
      }
    })();
    return this.emAndamento;
  }

  private agendarNovaTentativa(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => { this.temporizador = null; void this.tentarDeNovo(); },
      ESPERA_ENTRE_TENTATIVAS_MS);
  }

  private async executar(): Promise<void> {
    if (!(await this.clinica.configurado())) return;
    const pasta = await this.obterPasta();
    const estadoPasta = await estadoDaPasta(pasta);
    if (!pasta || estadoPasta !== "ok") {
      this.mudar({
        situacao: estadoPasta === "sem-pasta" ? "sem-pasta" : "sem-permissao", pendente: true, arquivosOcupados: [],
        mensagem: estadoPasta === "sem-pasta" ? "Escolha a pasta onde ficam as planilhas e os backups."
          : "O navegador precisa da sua autorização para usar a pasta de novo.",
      });
      return;
    }
    this.mudar({ situacao: "sincronizando", mensagem: "Atualizando as planilhas…" });
    try {
      // 1) backup primeiro (é o que protege os dados)
      await gravarBackupNaPasta(this.clinica, pasta, "auto");
      // 2) planilhas de cada empresa
      const empresas = await this.clinica.empresas();
      const ocupados: string[] = [];
      for (const e of empresas) {
        const [extrato, notas] = await Promise.all([
          this.clinica.db.extrato.where("empresaId").equals(e.id!).toArray(),
          this.clinica.db.notas.where("empresaId").equals(e.id!).toArray(),
        ]);
        const nome = nomeArquivoPlanilha(e, empresas);
        try {
          await escreverArquivo(pasta, nome, await gerarPlanilhaEmpresa(e, extrato, notas));
        } catch (erro) {
          if (erro instanceof ArquivoOcupado) ocupados.push(nome);
          else throw erro;
        }
      }
      if (ocupados.length) {
        this.mudar({
          situacao: "arquivo-aberto", pendente: true, arquivosOcupados: ocupados,
          mensagem: `Feche ${ocupados.length === 1 ? "a planilha" : "as planilhas"} ${ocupados.join(" e ")} no Excel ou `
            + "no Calc para o app atualizar. Os dados já estão salvos.",
        });
        this.agendarNovaTentativa();
      } else {
        this.mudar({ situacao: "ok", pendente: false, arquivosOcupados: [], mensagem: "", ultimaVez: new Date() });
      }
    } catch (erro) {
      console.error("Erro ao atualizar a pasta", erro);
      const semPermissao = erro instanceof DOMException && (erro.name === "NotAllowedError" || erro.name === "SecurityError");
      this.mudar({
        situacao: semPermissao ? "sem-permissao" : "erro", pendente: true, arquivosOcupados: [],
        mensagem: semPermissao ? "O navegador precisa da sua autorização para usar a pasta de novo."
          : "Não foi possível atualizar a pasta. Os dados estão salvos e o app vai tentar de novo.",
      });
      if (!semPermissao) this.agendarNovaTentativa();
    }
  }
}

// --------------------------------------------------------------------------- backups na pasta
export async function gravarBackupNaPasta(clinica: Clinica, pasta: FileSystemDirectoryHandle, tipo: TipoBackup)
  : Promise<string> {
  const nome = nomeArquivoBackup(tipo);
  await escreverArquivo(pasta, nome, backupParaTexto(await exportarBackup(clinica.db)), SUBPASTA_BACKUPS);
  if (tipo === "auto") {
    for (const antigo of backupsParaApagar(await listarArquivos(pasta, SUBPASTA_BACKUPS))) {
      await apagarArquivo(pasta, antigo, SUBPASTA_BACKUPS).catch(() => undefined);
    }
  }
  return nome;
}

export async function listarBackupsDaPasta(pasta: FileSystemDirectoryHandle): Promise<InfoBackup[]> {
  return ordenarBackups(await listarArquivos(pasta, SUBPASTA_BACKUPS));
}

export interface BackupsEncontrados {
  backups: InfoBackup[];
  /** "Backups" quando estão na subpasta da pasta de trabalho; null quando estão direto na pasta escolhida
   *  (a pessoa escolheu a própria subpasta Backups ou uma cópia num pendrive). */
  dentroDe: string | null;
}

/** Procura backups na subpasta "Backups" e, se não houver, direto na pasta escolhida. */
export async function encontrarBackups(pasta: FileSystemDirectoryHandle): Promise<BackupsEncontrados> {
  const naSubpasta = await listarBackupsDaPasta(pasta);
  if (naSubpasta.length) return { backups: naSubpasta, dentroDe: SUBPASTA_BACKUPS };
  return { backups: ordenarBackups(await listarArquivos(pasta)), dentroDe: null };
}

/** Restaura um backup. Antes, se já houver dados, guarda o estado atual como "antes de restaurar"
 *  na pasta de trabalho (ou, se não houver, na própria pasta de origem). */
export async function restaurarDaPasta(clinica: Clinica, origem: FileSystemDirectoryHandle, nome: string,
  opcoes: { dentroDe?: string | null; pastaTrabalho?: FileSystemDirectoryHandle | null } = {}): Promise<void> {
  const dentroDe = opcoes.dentroDe === undefined ? SUBPASTA_BACKUPS : opcoes.dentroDe;
  const backup = lerBackupDeTexto(await lerArquivo(origem, nome, dentroDe)); // valida antes de mexer
  if (await clinica.configurado()) {
    await gravarBackupNaPasta(clinica, opcoes.pastaTrabalho ?? origem, "antes-de-restaurar");
  }
  await restaurarBackup(clinica.db, backup);
  clinica.avisarGravacao();
}
