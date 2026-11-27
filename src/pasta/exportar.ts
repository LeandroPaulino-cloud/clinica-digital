/**
 * Exportar a planilha de uma empresa (.xlsx ou .ods), com todos os meses ou um mês só, para onde a pessoa escolher
 * (por exemplo, para mandar ao contador). A planilha da pasta de trabalho continua sendo atualizada sozinha.
 */

import type { Clinica } from "../dados/clinica";
import type { Empresa } from "../dados/db";
import { nomeDoMes } from "../regras/meses";
import { abasDaEmpresa, gerarXlsx, nomeArquivoPlanilha, tituloDaPlanilha } from "./planilhas";

export type FormatoExportacao = "xlsx" | "ods";

const TIPOS: Record<FormatoExportacao, { mime: string; descricao: string }> = {
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", descricao: "Planilha do Excel" },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", descricao: "Planilha do LibreOffice" },
};

/** "Consultório Centro - novembro de 2026.ods" ou "Consultório Centro - todos os meses.xlsx". */
export function nomeExportacao(empresa: Pick<Empresa, "nome" | "posicao">, todas: Pick<Empresa, "nome" | "posicao">[],
  competencia: string | null, formato: FormatoExportacao): string {
  const base = nomeArquivoPlanilha(empresa, todas).replace(/\.xlsx$/, "");
  return `${base} - ${competencia ? nomeDoMes(competencia) : "todos os meses"}.${formato}`;
}

export async function gerarExportacao(clinica: Clinica, empresa: Empresa, todas: Empresa[], competencia: string | null,
  formato: FormatoExportacao): Promise<{ blob: Blob; nome: string }> {
  const { extrato, notas } = await clinica.dadosParaExportar(empresa.id!, competencia);
  const abas = abasDaEmpresa(extrato, notas);
  const titulo = tituloDaPlanilha(empresa);
  const dados = formato === "xlsx" ? await gerarXlsx(abas, titulo) : (await import("./ods")).gerarOds(abas, titulo);
  return { blob: new Blob([dados as BlobPart], { type: TIPOS[formato].mime }),
    nome: nomeExportacao(empresa, todas, competencia, formato) };
}

/** Pergunta onde salvar (janela do Windows) e grava. Sem essa janela no navegador, baixa para a pasta Downloads. */
export async function salvarArquivo(blob: Blob, nome: string, formato: FormatoExportacao)
  : Promise<"salvo" | "cancelado" | "baixado"> {
  if (window.showSaveFilePicker) {
    let arquivo: FileSystemFileHandle;
    try {
      arquivo = await window.showSaveFilePicker({ suggestedName: nome, id: "exportar", startIn: "documents",
        types: [{ description: TIPOS[formato].descricao, accept: { [TIPOS[formato].mime]: [`.${formato}`] } }] });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelado";
      throw e;
    }
    const escritor = await arquivo.createWritable();
    await escritor.write(blob);
    await escritor.close();
    return "salvo";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "baixado";
}
