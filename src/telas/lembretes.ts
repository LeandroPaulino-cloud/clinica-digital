/** Lembrete mensal de copiar a pasta Backups para um pendrive (só para quem escolheu pasta local). */

export const PREF_ULTIMO_LEMBRETE = "ultimoLembretePendrive";
export const DIAS_ENTRE_LEMBRETES = 30;

export function lembreteVencido(ultimo: string | undefined, agora = new Date()): boolean {
  if (!ultimo) return true;
  const dias = (agora.getTime() - new Date(ultimo).getTime()) / 86_400_000;
  return !(dias < DIAS_ENTRE_LEMBRETES);
}
