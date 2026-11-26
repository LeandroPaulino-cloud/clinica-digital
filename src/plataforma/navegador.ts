/**
 * A Clínica Digital funciona só no Microsoft Edge e no Google Chrome de computador,
 * porque precisa gravar as planilhas numa pasta (File System Access API).
 */

export interface InfoNavegador {
  suportado: boolean;
  nome: string;
  motivo: string;
}

export function verificarNavegador(nav: Navigator = navigator, win: Window = window): InfoNavegador {
  const ua = nav.userAgent ?? "";
  const marcas = (nav.userAgentData?.brands ?? []).map((b) => b.brand);
  const movel = nav.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(ua);
  const edge = marcas.includes("Microsoft Edge") || /\bEdg\//.test(ua);
  const outrosChromium = /OPR\/|Vivaldi|YaBrowser|SamsungBrowser|Brave/i.test(ua) || nav.brave !== undefined;
  const chrome = !edge && !outrosChromium && (marcas.includes("Google Chrome") || /\bChrome\//.test(ua));
  const nome = edge ? "Microsoft Edge" : chrome ? "Google Chrome" : "outro navegador";

  if (movel) {
    return { suportado: false, nome, motivo: "A Clínica Digital foi feita para computador. Abra no Edge ou no Chrome do computador da clínica." };
  }
  if (!edge && !chrome) {
    return { suportado: false, nome, motivo: "Este navegador não permite que o app grave as planilhas numa pasta do computador." };
  }
  if (typeof win.showDirectoryPicker !== "function" || typeof indexedDB === "undefined") {
    return { suportado: false, nome, motivo: "Esta versão do navegador é antiga. Atualize o Edge ou o Chrome e abra de novo." };
  }
  return { suportado: true, nome, motivo: "" };
}

/** O app está aberto como app instalado (janela própria)? */
export function abertoComoApp(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches ?? false;
}
