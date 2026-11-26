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
