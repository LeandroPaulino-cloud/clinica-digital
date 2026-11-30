// LISTA DE NOTAS FICTÍCIA (nomes e valores inventados), com a disposição da lista de notas do sistema da clínica:
// caixa de seleção, data, nome em laranja, valor com a etiqueta "A Receber"/"Recebido" embaixo, forma de pagamento,
// situação, "Valor Total", descrição e "…". Serve como palavras com posição (tests/lista_notas.test.ts) e como
// página HTML para o Edge tirar o print (e2e/notas.spec.ts).

export interface LinhaLista {
  data: string;
  nome: string;
  valor: string;
  recebimento: "A Receber" | "Recebido";
  forma: string;
  situacao: string;
  descricao?: string;
}

export const LISTA_PADRAO: LinhaLista[] = [
  { data: "20/11/2026", nome: "Marina Exemplo Duarte", valor: "6.230,00", recebimento: "A Receber",
    forma: "Cartão de Crédito", situacao: "Autorizado" },
  { data: "20/11/2026", nome: "Otávio Teste Ramos", valor: "840,00", recebimento: "A Receber",
    forma: "Cartão de Crédito", situacao: "Autorizado" },
  { data: "10/11/2026", nome: "Paula Fictícia Nunes", valor: "1.400,00", recebimento: "Recebido", forma: "Pix",
    situacao: "Processando" },
];

/** Seis notas, com nomes acentuados (para o print reduzido lido pelo OCRia-nano-1). */
export const LISTA_SEIS: LinhaLista[] = [
  ...LISTA_PADRAO.slice(0, 2),
  { data: "18/11/2026", nome: "João Antônio da Conceição", valor: "12.480,50", recebimento: "Recebido", forma: "Pix",
    situacao: "Autorizado" },
  { data: "14/11/2026", nome: "Lúcia Gonçalves Araújo", valor: "395,90", recebimento: "A Receber",
    forma: "Cartão de Débito", situacao: "Processando" },
  LISTA_PADRAO[2]!,
  { data: "03/11/2026", nome: "Inês Brandão Simões", valor: "2.075,00", recebimento: "Recebido", forma: "Dinheiro",
    situacao: "Autorizado" },
];

const ALTURA_LINHA = 66;
const LETRA = 8; // largura média de uma letra a 14px

export interface PalavraFicticia {
  texto: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  conf: number;
  laranja?: boolean;
}

/** Palavras com posição, como o OCR devolveria (cada palavra com a sua caixa; o nome em laranja). */
export function palavrasLista(linhas: LinhaLista[] = LISTA_PADRAO, opcoes: { semLaranja?: boolean; conf?: number } = {})
  : PalavraFicticia[] {
  const palavras: PalavraFicticia[] = [];
  const texto = (t: string, x: number, yc: number, laranja = false) => {
    let cx = x;
    for (const p of t.split(" ")) {
      palavras.push({ texto: p, x0: cx, x1: cx + p.length * LETRA, y0: yc - 7, y1: yc + 7, conf: opcoes.conf ?? 95,
        laranja: laranja && !opcoes.semLaranja });
      cx += (p.length + 1) * LETRA;
    }
  };
  linhas.forEach((l, i) => {
    const topo = 4 + i * ALTURA_LINHA;
    const meio = topo + 33;
    texto(l.data, 65, meio);
    texto(l.nome, 200, meio, true);
    texto(l.valor, 590 - l.valor.length * LETRA, topo + 20);
    texto(l.recebimento, 590 - l.recebimento.length * LETRA, topo + 46);
    texto(l.forma, 737, meio);
    texto(l.situacao, 965, meio);
    texto("Valor Total", 1140, meio);
    texto(l.descricao ?? "Tratamento Odontológico", 1304, meio);
    texto("...", 1551, meio);
  });
  return palavras;
}

/** Página HTML da lista (o Edge tira o print dela nos testes de ponta a ponta). */
export function htmlLista(linhas: LinhaLista[] = LISTA_PADRAO): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const chip = (t: string, fundo: string, cor: string, borda = "transparent") =>
    `<span style="display:inline-block;padding:2px 8px;border-radius:4px;background:${fundo};color:${cor};`
    + `border:1px solid ${borda};font-size:12px">${esc(t)}</span>`;
  const etiqueta = (l: LinhaLista) => (l.recebimento === "Recebido" ? chip("Recebido", "#dcfce7", "#15803d")
    : chip("A Receber", "#dbeafe", "#1d4ed8"));
  const linhasHtml = linhas.map((l) => [
    '<tr style="height:66px;border-bottom:1px solid #e5e7eb">',
    '<td style="width:40px;text-align:center"><span style="display:inline-block;width:13px;height:13px;'
      + 'border:1px solid #cbd5e1;border-radius:3px"></span></td>',
    `<td style="width:130px;color:#64748b">${esc(l.data)}</td>`,
    `<td style="width:310px;color:#e8642c;font-size:15px">${esc(l.nome)}</td>`,
    `<td style="width:110px;text-align:right"><div style="font-weight:600">${esc(l.valor)}</div>${etiqueta(l)}</td>`,
    `<td style="width:190px;padding-left:40px">${chip(l.forma, "#fff", "#111", "#d1d5db")}</td>`,
    `<td style="width:190px;text-align:center">${chip(l.situacao, "#ecfdf3", "#15803d")}</td>`,
    `<td style="width:150px;text-align:center">${chip("Valor Total", "#fff", "#111", "#d1d5db")}</td>`,
    `<td style="color:#6b7280">${esc(l.descricao ?? "Tratamento Odontológico")}</td>`,
    '<td style="width:50px;color:#6b7280">...</td></tr>',
  ].join("")).join("");
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="margin:0;background:#fff">'
    + `<table id="lista" style="width:1600px;border-collapse:collapse;font:14px Arial,Helvetica,sans-serif">${linhasHtml}`
    + "</table></body></html>";
}
