// Gera um PDF de texto bem simples (Helvetica, sem fontes embutidas), suficiente para testar a leitura do PDF
// sem navegador. Os textos precisam caber no Latin-1 (os acentos do português cabem).
import type { ItemDanfse } from "./danfse";

export function pdfDeTextos(itens: ItemDanfse[], largura = 595, altura = 842): Uint8Array {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const conteudo = itens.map((i) => `BT /${i.negrito ? "F2" : "F1"} ${i.tamanho} Tf 1 0 0 1 ${i.x} `
    + `${(altura - i.y).toFixed(2)} Tm (${esc(i.texto)}) Tj ET`).join("\n");
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${largura} ${altura}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >>`
      + " /Contents 4 0 R >>",
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  let corpo = "%PDF-1.4\n";
  const posicoes: number[] = [];
  objetos.forEach((o, i) => {
    posicoes.push(corpo.length);
    corpo += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = corpo.length;
  corpo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
    + posicoes.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")
    + `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  if (/[^\x00-\xff]/.test(corpo)) throw new Error("Texto fora do Latin-1 no PDF de teste");
  return Uint8Array.from(corpo, (c) => c.charCodeAt(0));
}
