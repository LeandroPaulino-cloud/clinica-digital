// Utilidades dos testes. Empresas fictícias (CNPJs de exemplo com dígitos verificadores válidos).

import { Clinica } from "../src/dados/clinica";
import { BancoClinica } from "../src/dados/db";

export const EMPRESA_1 = { nome: "Consultório Exemplo Centro", cnpj: "11.222.333/0001-81" };
export const EMPRESA_2 = { nome: "Consultório Exemplo Norte", cnpj: "45.287.196/0001-85" };

let contador = 0;

export function novaClinica(): Clinica {
  contador += 1;
  return new Clinica(new BancoClinica(`teste-${Date.now()}-${contador}`));
}

export async function clinicaConfigurada(): Promise<Clinica> {
  const c = novaClinica();
  await c.salvarEmpresas([EMPRESA_1, EMPRESA_2]);
  return c;
}

export function lanc(dia: number, valorCentavos: number, descricao: string, fitid?: string) {
  return { data: `2026-11-${String(dia).padStart(2, "0")}`, valorCentavos, descricao, fitid: fitid ?? null };
}

/** Dia de novembro de 2026 como data do Excel (sem fuso, como o ExcelJS grava). */
export function dia(d: number): Date {
  return new Date(Date.UTC(2026, 10, d));
}

/** Monta um .xlsx de verdade (ExcelJS) a partir de abas com linhas de células. */
export async function criarXlsx(abas: { nome: string; linhas: (string | number | Date | null)[][] }[]): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  for (const aba of abas) {
    const ws = wb.addWorksheet(aba.nome);
    aba.linhas.forEach((linha, i) => linha.forEach((v, j) => { if (v !== null) ws.getCell(i + 1, j + 1).value = v; }));
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
