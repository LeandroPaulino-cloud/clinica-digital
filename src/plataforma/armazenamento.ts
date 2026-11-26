/**
 * Armazenamento persistente: pede ao navegador para não apagar os dados do app sozinho
 * quando o disco estiver cheio. O navegador decide (costuma aceitar quando o app está instalado).
 * Mesmo sem ele, o backup na pasta de trabalho protege os dados.
 */

export async function armazenamentoPersistente(): Promise<boolean | null> {
  if (!navigator.storage?.persisted) return null;
  try {
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

export async function pedirArmazenamentoPersistente(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return null;
  }
}
