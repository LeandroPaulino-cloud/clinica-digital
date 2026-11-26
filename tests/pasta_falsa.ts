// Pasta falsa, em memória, com o pedaço da File System Access API que o app usa.
// Permite simular permissão negada e arquivo travado (aberto no Excel).

class ArquivoFalso {
  readonly kind = "file";
  conteudo: Blob = new Blob([]);
  travado = false;
  constructor(readonly name: string) {}

  async getFile(): Promise<File> {
    return new File([this.conteudo], this.name);
  }

  async createWritable() {
    const partes: BlobPart[] = [];
    return {
      write: async (dados: BlobPart) => { partes.push(dados); },
      close: async () => {
        if (this.travado) throw new DOMException("arquivo em uso", "NoModificationAllowedError");
        this.conteudo = new Blob(partes);
      },
      abort: async () => undefined,
    };
  }
}

export class PastaFalsa {
  readonly kind = "directory";
  permissao: PermissionState = "granted";
  permissaoAoPedir: PermissionState = "granted";
  readonly itens = new Map<string, ArquivoFalso | PastaFalsa>();
  constructor(readonly name = "Planilhas Clinica") {}

  async queryPermission(): Promise<PermissionState> { return this.permissao; }
  async requestPermission(): Promise<PermissionState> { this.permissao = this.permissaoAoPedir; return this.permissao; }

  private verificar() {
    if (this.permissao !== "granted") throw new DOMException("sem permissão", "NotAllowedError");
  }

  async getDirectoryHandle(nome: string, opcoes?: { create?: boolean }): Promise<PastaFalsa> {
    this.verificar();
    let item = this.itens.get(nome);
    if (!item) {
      if (!opcoes?.create) throw new DOMException("não existe", "NotFoundError");
      item = new PastaFalsa(nome);
      item.permissao = this.permissao;
      this.itens.set(nome, item);
    }
    if (!(item instanceof PastaFalsa)) throw new DOMException("não é pasta", "TypeMismatchError");
    return item;
  }

  async getFileHandle(nome: string, opcoes?: { create?: boolean }): Promise<ArquivoFalso> {
    this.verificar();
    let item = this.itens.get(nome);
    if (!item) {
      if (!opcoes?.create) throw new DOMException("não existe", "NotFoundError");
      item = new ArquivoFalso(nome);
      this.itens.set(nome, item);
    }
    if (!(item instanceof ArquivoFalso)) throw new DOMException("não é arquivo", "TypeMismatchError");
    return item;
  }

  async removeEntry(nome: string): Promise<void> {
    this.verificar();
    if (!this.itens.delete(nome)) throw new DOMException("não existe", "NotFoundError");
  }

  async *values() {
    yield* this.itens.values();
  }

  /** Para os testes: lista de nomes de arquivos (opcionalmente dentro de uma subpasta). */
  nomes(subpasta?: string): string[] {
    const alvo = subpasta ? this.itens.get(subpasta) : this;
    return alvo instanceof PastaFalsa ? [...alvo.itens.keys()].sort() : [];
  }

  arquivo(nome: string): ArquivoFalso {
    const a = this.itens.get(nome);
    if (!(a instanceof ArquivoFalso)) throw new Error(`sem arquivo ${nome}`);
    return a;
  }

  comoHandle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle;
  }
}
