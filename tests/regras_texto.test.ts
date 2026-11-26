// Portado de tests/test_regras_texto.py (branch fase1-desktop).
// Dados fictícios (CPF/CNPJ de exemplo com dígitos verificadores válidos, nomes inventados).
import { describe, expect, it } from "vitest";

import {
  camposRotulados, cnpjsNoTexto, datas, formaPagamentoNoTexto, pareceNotaFiscal, primeiroCpf, valorPrincipal,
} from "../src/regras/regras_texto";

describe("regras de texto", () => {
  it("vários rótulos na mesma linha", () => {
    const r = camposRotulados("CPF: 529.982.247-25    Data de emissão: 12/03/2026\nNome do paciente: Maria");
    expect(r).toEqual({ cpf: "529.982.247-25", data: "12/03/2026", nome: "Maria" });
  });

  it("rótulos de nota fiscal", () => {
    const r = camposRotulados("Nome/Razão Social: Joana Teste da Silva\nCPF/CNPJ: 529.982.247-25\n" +
      "Forma de pagamento: Cartão de crédito\nValor total do serviço: R$ 850,00");
    expect(r.nome).toBe("Joana Teste da Silva");
    expect(r.cpf).toBe("529.982.247-25");
    expect(r.formaPagamento).toBe("Cartão de crédito");
    expect(r.valor).toBe("R$ 850,00");
  });

  it("primeiro CPF ignora número inválido", () => {
    expect(primeiroCpf("Protocolo 123.456.789-00 / CPF 529.982.247-25")).toBe("529.982.247-25");
    expect(primeiroCpf("sem documento")).toBeNull();
  });

  it("CNPJs válidos no texto", () => {
    expect(cnpjsNoTexto("Prestador CNPJ 11.222.333/0001-81 e 11.222.333/0001-82")).toEqual(["11.222.333/0001-81"]);
  });

  it("valor principal prefere a linha de total", () => {
    expect(valorPrincipal("Desconto R$ 50,00\nISS R$ 900,00\nVALOR TOTAL R$ 850,00")).toBe("850,00");
    expect(valorPrincipal("Taxa R$ 10,00\nServiço R$ 99,90")).toBe("99,90");
    expect(valorPrincipal("nada aqui")).toBeNull();
  });

  it("forma de pagamento e datas", () => {
    expect(formaPagamentoNoTexto("Pago via PIX em 12/11/2026")).toBe("pix");
    expect(formaPagamentoNoTexto("Cartão de Débito")).toBe("cartao de debito");
    expect(datas("Emitida 12/11/2026, competência 01/11/2026")).toEqual(["12/11/2026", "01/11/2026"]);
  });

  it("parece nota fiscal", () => {
    expect(pareceNotaFiscal("PREFEITURA\nNOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e")).toBe(true);
    expect(pareceNotaFiscal("DANFSe v1.0")).toBe(true);
    expect(pareceNotaFiscal("Lista de compras")).toBe(false);
  });
});
