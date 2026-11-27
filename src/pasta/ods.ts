/**
 * Planilha .ods (OpenDocument, o formato do LibreOffice Calc), gerada por nós a partir do mesmo modelo do .xlsx
 * (abasDaEmpresa): datas e mês como datas de verdade, valores como número em R$ (negativos em vermelho), cabeçalho em
 * negrito e fixo no topo, e o filtro ligado.
 *
 * Um .ods é um .zip com alguns XML dentro; o arquivo "mimetype" vem primeiro e sem compactação (é a regra do formato).
 * A compactação é do fflate (pequeno, licença MIT).
 */

import { strToU8, zipSync } from "fflate";

import type { AbaPlanilha, Celula, TipoColuna } from "./planilhas";

const MIME = "application/vnd.oasis.opendocument.spreadsheet";
const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
  + 'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" '
  + 'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
  + 'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
  + 'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" '
  + 'xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" '
  + 'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" '
  + 'xmlns:dc="http://purl.org/dc/elements/1.1/" '
  + 'xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"';
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** Texto seguro dentro do XML (sem caracteres de controle, que o XML não aceita). */
function esc(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Coluna 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function letraColuna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const real = (centavos: number) => {
  const abs = Math.abs(centavos);
  const inteiro = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${centavos < 0 ? "-" : ""}R$ ${inteiro},${String(abs % 100).padStart(2, "0")}`;
};

function celula(v: Celula, tipo: TipoColuna): string {
  if (v === null || v === "") return "<table:table-cell/>";
  const s = String(v);
  if (tipo === "data") {
    const [a, m, d] = s.split("-");
    return `<table:table-cell table:style-name="ce_data" office:value-type="date" office:date-value="${esc(s)}">`
      + `<text:p>${d}/${m}/${a}</text:p></table:table-cell>`;
  }
  if (tipo === "mes") {
    const [a, m] = s.split("-");
    return `<table:table-cell table:style-name="ce_mes" office:value-type="date" office:date-value="${esc(s)}-01">`
      + `<text:p>${m}/${a}</text:p></table:table-cell>`;
  }
  if (tipo === "dinheiro") {
    const c = Number(v);
    return `<table:table-cell table:style-name="ce_real" office:value-type="float" office:value="${c / 100}">`
      + `<text:p>${real(c)}</text:p></table:table-cell>`;
  }
  return `<table:table-cell office:value-type="string"><text:p>${esc(s)}</text:p></table:table-cell>`;
}

function conteudo(abas: AbaPlanilha[]): string {
  const larguras = [...new Set(abas.flatMap((a) => a.colunas.map((c) => c.largura)))];
  const estiloColuna = (l: number) => `co${larguras.indexOf(l)}`;
  // reais como o LibreOffice grava: número com o texto "R$" na frente (negativo em vermelho e com o sinal)
  const numero = '<number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" '
    + 'number:grouping="true"/>';
  const estilos = [
    '<number:date-style style:name="N_DATA"><number:day number:style="long"/><number:text>/</number:text>'
      + '<number:month number:style="long"/><number:text>/</number:text><number:year number:style="long"/></number:date-style>',
    '<number:date-style style:name="N_MES"><number:month number:style="long"/><number:text>/</number:text>'
      + '<number:year number:style="long"/></number:date-style>',
    `<number:number-style style:name="N_REAL_P" style:volatile="true"><number:text>R$ </number:text>${numero}`
      + "</number:number-style>",
    // a cor do negativo precisa ser uma das cores básicas do formato de número (#ff0000 = [Red] do Excel);
    // com outra cor, o LibreOffice ignora o formato inteiro
    '<number:number-style style:name="N_REAL"><style:text-properties fo:color="#ff0000"/><number:text>-R$ </number:text>'
      + `${numero}<style:map style:condition="value()&gt;=0" style:apply-style-name="N_REAL_P"/></number:number-style>`,
    ...larguras.map((l) => `<style:style style:name="${estiloColuna(l)}" style:family="table-column">`
      + `<style:table-column-properties style:column-width="${(l * 0.21).toFixed(2)}cm"/></style:style>`),
    '<style:style style:name="ro_cab" style:family="table-row"><style:table-row-properties style:row-height="0.62cm" '
      + 'style:use-optimal-row-height="false"/></style:style>',
    '<style:style style:name="ce_cab" style:family="table-cell" style:parent-style-name="Default">'
      + '<style:table-cell-properties fo:background-color="#e8ecf2" style:vertical-align="middle"/>'
      + '<style:text-properties fo:font-weight="bold"/></style:style>',
    '<style:style style:name="ce_data" style:family="table-cell" style:parent-style-name="Default" '
      + 'style:data-style-name="N_DATA"/>',
    '<style:style style:name="ce_mes" style:family="table-cell" style:parent-style-name="Default" '
      + 'style:data-style-name="N_MES"/>',
    '<style:style style:name="ce_real" style:family="table-cell" style:parent-style-name="Default" '
      + 'style:data-style-name="N_REAL"/>',
  ];
  const tabelas = abas.map((aba) => {
    const colunas = aba.colunas.map((c) => `<table:table-column table:style-name="${estiloColuna(c.largura)}"/>`).join("");
    const cab = `<table:table-row table:style-name="ro_cab">${aba.colunas.map((c) =>
      `<table:table-cell table:style-name="ce_cab" office:value-type="string"><text:p>${esc(c.titulo)}</text:p>`
      + "</table:table-cell>").join("")}</table:table-row>`;
    const linhas = aba.linhas.map((l) =>
      `<table:table-row>${l.map((v, i) => celula(v, aba.colunas[i]!.tipo)).join("")}</table:table-row>`).join("");
    return `<table:table table:name="${esc(aba.nome)}">${colunas}${cab}${linhas}</table:table>`;
  }).join("");
  // filtro (os botões de filtro no cabeçalho de cada aba)
  const filtros = abas.map((aba, i) => {
    const fim = `${letraColuna(aba.colunas.length - 1)}${aba.linhas.length + 1}`;
    const nome = `'${aba.nome.replace(/'/g, "''")}'`;
    return `<table:database-range table:name="__Anonymous_Sheet_DB__${i}" table:target-range-address="${esc(
      `${nome}.A1:${nome}.${fim}`)}" table:display-filter-buttons="true"/>`;
  }).join("");
  return `${XML}<office:document-content ${NS} office:version="1.3"><office:automatic-styles>${estilos.join("")}`
    + `</office:automatic-styles><office:body><office:spreadsheet>${tabelas}<table:database-ranges>${filtros}`
    + "</table:database-ranges></office:spreadsheet></office:body></office:document-content>";
}

const estilosDoc = () => `${XML}<office:document-styles ${NS} office:version="1.3"><office:styles>`
  + '<style:default-style style:family="table-cell"><style:text-properties fo:font-size="11pt"/></style:default-style>'
  + '<style:style style:name="Default" style:family="table-cell"/></office:styles></office:document-styles>';

const meta = (titulo: string) => `${XML}<office:document-meta ${NS} office:version="1.3"><office:meta>`
  + `<meta:generator>Clínica Digital</meta:generator><dc:title>${esc(titulo)}</dc:title>`
  + `<meta:creation-date>${new Date().toISOString().slice(0, 19)}</meta:creation-date></office:meta></office:document-meta>`;

/** Cabeçalho fixo no topo de cada aba (como "Congelar primeira linha"). */
function configuracoes(abas: AbaPlanilha[]): string {
  const item = (nome: string, tipo: string, valor: string | number) =>
    `<config:config-item config:name="${nome}" config:type="${tipo}">${valor}</config:config-item>`;
  const tabelas = abas.map((a) => `<config:config-item-map-entry config:name="${esc(a.nome)}">`
    + item("HorizontalSplitMode", "short", 0) + item("VerticalSplitMode", "short", 2)
    + item("HorizontalSplitPosition", "int", 0) + item("VerticalSplitPosition", "int", 1)
    + item("ActiveSplitRange", "short", 2) + item("PositionLeft", "int", 0) + item("PositionRight", "int", 0)
    + item("PositionTop", "int", 0) + item("PositionBottom", "int", 1) + "</config:config-item-map-entry>").join("");
  return `${XML}<office:document-settings ${NS} office:version="1.3"><office:settings>`
    + '<config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views">'
    + `<config:config-item-map-entry>${item("ViewId", "string", "view1")}`
    + `<config:config-item-map-named config:name="Tables">${tabelas}</config:config-item-map-named>`
    + `${item("ActiveTable", "string", esc(abas[0]?.nome ?? ""))}</config:config-item-map-entry>`
    + "</config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>";
}

const manifesto = () => `${XML}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" `
  + `manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${MIME}"/>`
  + ["content.xml", "styles.xml", "meta.xml", "settings.xml"].map((f) =>
    `<manifest:file-entry manifest:full-path="${f}" manifest:media-type="text/xml"/>`).join("")
  + "</manifest:manifest>";

export function gerarOds(abas: AbaPlanilha[], titulo: string): Uint8Array {
  return zipSync({
    mimetype: [strToU8(MIME), { level: 0 }], // primeiro e sem compactação
    "content.xml": strToU8(conteudo(abas)),
    "styles.xml": strToU8(estilosDoc()),
    "meta.xml": strToU8(meta(titulo)),
    "settings.xml": strToU8(configuracoes(abas)),
    "META-INF/manifest.xml": strToU8(manifesto()),
  }, { level: 6 });
}
