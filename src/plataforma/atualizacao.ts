/**
 * Service worker: guarda o app no computador para funcionar sem internet.
 * Versões novas do site são baixadas sozinhas e entram em uso na próxima vez que o app for aberto.
 */

import { registerSW } from "virtual:pwa-register";

export function registrarServiceWorker(aoFicarProntoOffline?: () => void): void {
  if (!("serviceWorker" in navigator)) return;
  registerSW({
    immediate: true,
    onOfflineReady: () => aoFicarProntoOffline?.(),
    onRegisterError: (erro) => console.error("Não foi possível preparar o modo sem internet", erro),
  });
}
