/** Avisos rápidos no topo da tela (lidos pelos leitores de tela por estarem numa região "status"). */

export type TipoAviso = "info" | "sucesso" | "erro";

export interface Aviso {
  id: number;
  texto: string;
  tipo: TipoAviso;
}

export const avisos = $state<Aviso[]>([]);
let proximo = 1;

export function avisar(texto: string, tipo: TipoAviso = "info", segundos = 7): void {
  const id = proximo++;
  avisos.push({ id, texto, tipo });
  if (segundos > 0) setTimeout(() => fecharAviso(id), segundos * 1000);
}

export function fecharAviso(id: number): void {
  const i = avisos.findIndex((a) => a.id === id);
  if (i >= 0) avisos.splice(i, 1);
}
