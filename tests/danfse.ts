// DANFSe FICTÍCIO (dados inventados, CPF/CNPJ de exemplo com dígitos verificadores válidos), com a disposição dos
// quadros do DANFSe nacional: título pequeno em cima e o valor embaixo. Serve para três testes:
//   - direto como palavras com posição (tests/nota_texto.test.ts);
//   - como PDF de texto (tests/pdf_simples.ts + pdf.js, em tests/pdf_texto.test.ts);
//   - como página HTML, para o Edge tirar o print e gerar o PDF nos testes de ponta a ponta (e2e/notas.spec.ts).
// Coordenadas em pontos de uma folha A4 (595 x 842), com y crescendo para baixo.

export interface DadosDanfse {
  numero: string;
  competencia: string;
  emissao: string;
  prestador: { cnpj: string; nome: string };
  tomador: { documento: string; nome: string };
  valorServico: string;
  valorLiquido: string;
  descontoIncondicionado?: string;
  descricao: string;
  informacoes?: string;
  cancelada?: boolean;
}

export const DANFSE_PADRAO: DadosDanfse = {
  numero: "457",
  competencia: "10/11/2026",
  emissao: "12/11/2026 10:15:32",
  prestador: { cnpj: "11.222.333/0001-81", nome: "CONSULTORIO EXEMPLO CENTRO LTDA" },
  tomador: { documento: "418.329.760-50", nome: "CARLOS EDUARDO LIMA" },
  valorServico: "R$ 350,00",
  valorLiquido: "R$ 350,00",
  descricao: "Restauracao em resina - dente 26",
};

export interface ItemDanfse {
  x: number;
  y: number;
  tamanho: number;
  texto: string;
  negrito?: boolean;
}

const COL = [20, 160, 300, 440];
const ROTULO = 6.5;
const VALOR = 8;

export function itensDanfse(d: DadosDanfse = DANFSE_PADRAO): ItemDanfse[] {
  const itens: ItemDanfse[] = [];
  const t = (x: number, y: number, texto: string, tamanho = VALOR, negrito = false) =>
    itens.push({ x, y, tamanho, texto, negrito });
  const rotulos = (y: number, ...r: [number, string][]) => r.forEach(([c, s]) => t(COL[c]!, y, s, ROTULO));
  const valores = (y: number, ...v: [number, string][]) => v.forEach(([c, s]) => t(COL[c]!, y, s));
  const cabecalho = (y: number, s: string) => t(COL[0]!, y, s, 7.5, true);

  t(200, 30, "DANFSe v1.0", 12, true);
  t(200, 44, "Documento Auxiliar da NFS-e", 9);
  t(430, 30, "Prefeitura de Cidade Exemplo", 8);
  if (d.cancelada) t(200, 58, "NFS-e CANCELADA", 11, true);
  rotulos(74, [0, "Chave de Acesso da NFS-e"]);
  valores(84, [0, "35503082112223330001810000000000004571126110000000"]);
  rotulos(102, [0, "Número da NFS-e"], [1, "Competência da NFS-e"], [2, "Data e Hora da emissão da NFS-e"]);
  valores(112, [0, d.numero], [1, d.competencia], [2, d.emissao]);
  rotulos(130, [0, "Número da DPS"], [1, "Série da DPS"], [2, "Data e Hora da emissão da DPS"]);
  valores(140, [0, d.numero], [1, "00001"], [2, d.emissao]);

  cabecalho(164, "EMITENTE DA NFS-e");
  rotulos(164, [1, "CNPJ / CPF / NIF"], [2, "Inscrição Municipal"], [3, "Telefone"]);
  valores(174, [1, d.prestador.cnpj], [2, "-"], [3, "(11) 3333-4444"]);
  rotulos(192, [0, "Nome / Nome Empresarial"], [2, "E-mail"]);
  valores(202, [0, d.prestador.nome], [2, "contato@clinica.exemplo"]);
  rotulos(220, [0, "Endereço"], [2, "Município"], [3, "CEP"]);
  valores(230, [0, "Rua das Flores, 100 - Centro"], [2, "Cidade Exemplo - SP"], [3, "01000-000"]);
  rotulos(248, [0, "Simples Nacional na Data de Competência"], [2, "Regime de Apuração Tributária pelo SN"]);
  valores(258, [0, "Optante - Microempresa ou EPP"], [2, "Regime de apuração pelo SN"]);

  cabecalho(282, "TOMADOR DO SERVIÇO");
  rotulos(282, [1, "CNPJ / CPF / NIF"], [2, "Inscrição Municipal"], [3, "Telefone"]);
  valores(292, [1, d.tomador.documento], [2, "-"], [3, "(11) 98888-7777"]);
  rotulos(310, [0, "Nome / Nome Empresarial"], [2, "E-mail"]);
  valores(320, [0, d.tomador.nome], [2, "-"]);
  rotulos(338, [0, "Endereço"], [2, "Município"], [3, "CEP"]);
  valores(348, [0, "Av. Exemplo, 200, apto 31"], [2, "Cidade Exemplo - SP"], [3, "01001-000"]);

  cabecalho(372, "INTERMEDIÁRIO DO SERVIÇO");
  t(COL[2]!, 372, "NÃO IDENTIFICADO NA NFS-e", 7);

  cabecalho(396, "SERVIÇO PRESTADO");
  rotulos(396, [1, "Código de Tributação Nacional"], [2, "Código de Tributação Municipal"], [3, "Local da Prestação"]);
  valores(406, [1, "04.12.01 - Odontologia"], [2, "-"], [3, "Cidade Exemplo - SP"]);
  rotulos(424, [0, "Descrição do Serviço"]);
  valores(434, [0, d.descricao]);

  cabecalho(458, "TRIBUTAÇÃO MUNICIPAL");
  rotulos(458, [1, "Tributação do ISSQN"], [2, "Município de Incidência"], [3, "Regime Especial"]);
  valores(468, [1, "Operação Tributável"], [2, "Cidade Exemplo - SP"], [3, "Nenhum"]);
  rotulos(486, [0, "Valor do Serviço"], [1, "Desconto Incondicionado"], [2, "BC ISSQN"], [3, "Alíquota Aplicada"]);
  valores(496, [0, d.valorServico], [1, d.descontoIncondicionado ?? "-"], [2, d.valorLiquido], [3, "2,00%"]);

  cabecalho(520, "TRIBUTAÇÃO FEDERAL");
  rotulos(520, [1, "IRRF"], [2, "PIS - Débito Apuração Própria"], [3, "COFINS - Débito Apuração"]);
  valores(530, [1, "-"], [2, "-"], [3, "-"]);

  cabecalho(554, "VALOR TOTAL DA NFS-E");
  rotulos(568, [0, "Valor do Serviço"], [1, "Desconto Condicionado"], [2, "Desconto Incondicionado"], [3, "ISSQN Retido"]);
  valores(578, [0, d.valorServico], [1, "-"], [2, d.descontoIncondicionado ?? "-"], [3, "-"]);
  rotulos(596, [0, "IRRF, CP, CSLL - Retidos"], [1, "PIS/COFINS Retidos"], [2, "Valor Líquido da NFS-e"]);
  valores(606, [0, "R$ 0,00"], [1, "R$ 0,00"], [2, d.valorLiquido]);

  cabecalho(630, "INFORMAÇÕES COMPLEMENTARES");
  if (d.informacoes) valores(642, [0, d.informacoes]);
  return itens;
}

/** Largura aproximada do texto em Helvetica (média de meia letra por ponto). */
export const larguraTexto = (i: Pick<ItemDanfse, "texto" | "tamanho" | "negrito">) =>
  i.texto.length * i.tamanho * (i.negrito ? 0.58 : 0.52);

/** As palavras com posição, como viriam do PDF (cada item é um pedaço de texto da linha de base para cima). */
export function palavrasDanfse(d: DadosDanfse = DANFSE_PADRAO) {
  return itensDanfse(d).map((i) => ({ texto: i.texto, x0: i.x, x1: i.x + larguraTexto(i), y0: i.y - i.tamanho * 0.8,
    y1: i.y + i.tamanho * 0.2 }));
}

/** Página HTML do DANFSe (para o Edge tirar o print ou gerar o PDF). 1 ponto = `escala` pixels. */
export function htmlDanfse(d: DadosDanfse = DANFSE_PADRAO, escala = 1.5): string {
  const px = (v: number) => `${(v * escala).toFixed(2)}px`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const linhas = [158, 276, 366, 390, 452, 514, 548, 624].map((y) =>
    `<div style="position:absolute;left:${px(14)};top:${px(y - 8)};width:${px(567)};border-top:1px solid #999"></div>`);
  const textos = itensDanfse(d).map((i) => `<div style="position:absolute;left:${px(i.x)};top:${px(i.y - i.tamanho)};`
    + `font:${i.negrito ? "bold " : ""}${px(i.tamanho)} Arial,Helvetica,sans-serif;white-space:nowrap">${esc(i.texto)}</div>`);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>@page{size:A4;margin:0}`
    + `body{margin:0;background:#fff;color:#000}</style></head><body><div id="nota" style="position:relative;`
    + `width:${px(595)};height:${px(680)};background:#fff">${linhas.join("")}${textos.join("")}</div></body></html>`;
}
