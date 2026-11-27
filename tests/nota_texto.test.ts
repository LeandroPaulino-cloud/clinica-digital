// Leitura dos campos da nota a partir do texto com posição. Tudo fictício (ver tests/danfse.ts).
import { describe, expect, it } from "vitest";

import { agruparLinhas, linhasDeTexto, type Palavra, textoDasLinhas } from "../src/regras/linhas";
import { extrairNota, formaDaLista, POUCO_NITIDO } from "../src/regras/nota_texto";
import { DANFSE_PADRAO, type DadosDanfse, palavrasDanfse } from "./danfse";

const EMPRESAS = ["11222333000181", "45287196000185"];
const danfse = (d: Partial<DadosDanfse> = {}) =>
  extrairNota(agruparLinhas(palavrasDanfse({ ...DANFSE_PADRAO, ...d }), { fragmentos: true }), EMPRESAS);

describe("linhas e trechos", () => {
  it("separa colunas por espaço grande e junta palavras próximas", () => {
    const p = (texto: string, x0: number, x1: number, y = 10): Palavra => ({ texto, x0, x1, y0: y - 8, y1: y });
    const linhas = agruparLinhas([p("CPF", 300, 320, 31), p("Nome", 10, 40), p("do", 44, 56), p("paciente", 60, 110),
      p("Telefone", 300, 350), p("Maria", 10, 40, 30)]);
    expect(linhas.map((l) => l.trechos.map((t) => t.texto))).toEqual([["Nome do paciente", "Telefone"], ["Maria", "CPF"]]);
    expect(textoDasLinhas(linhas)).toBe("Nome do paciente   Telefone\nMaria   CPF");
  });

  it("no PDF, pedaços colados da mesma palavra não ganham espaço", () => {
    const p = (texto: string, x0: number, x1: number): Palavra => ({ texto, x0, x1, y0: 2, y1: 10 });
    expect(agruparLinhas([p("Odonto", 0, 30), p("logia", 30.2, 52), p("Ltda", 55, 70)], { fragmentos: true })[0]!
      .trechos[0]!.texto).toBe("Odontologia Ltda");
  });

  it("texto sem posição: 3 espaços separam colunas", () => {
    expect(linhasDeTexto("Nome: Ana   CPF: 1\n\nData").map((l) => l.trechos.map((t) => t.texto)))
      .toEqual([["Nome: Ana", "CPF: 1"], ["Data"]]);
  });
});

describe("DANFSe nacional", () => {
  it("lê os campos do quadro do tomador, não os do emitente", () => {
    const n = danfse();
    expect(n).toMatchObject({ nome: "Carlos Eduardo Lima", cpf: "418.329.760-50", data: "2026-11-12", valorCentavos: 35000,
      numero: "457", cnpjPrestador: "11222333000181", formaPagamento: null, cancelada: false, pareceNota: true });
    expect(n.confira).toEqual({}); // nada duvidoso (a forma de pagamento a pessoa escolhe na lista)
    expect(n.cnpjs).toContain("11222333000181");
  });

  it("valor com desconto: usa o líquido e pede para conferir", () => {
    const n = danfse({ valorServico: "R$ 400,00", descontoIncondicionado: "R$ 50,00", valorLiquido: "R$ 350,00" });
    expect(n.valorCentavos).toBe(35000);
    expect(n.confira.valor).toMatch(/valor do serviço R\$ 400,00 e valor líquido R\$ 350,00/);
  });

  it("cliente empresa (CNPJ), nota cancelada e forma de pagamento nas informações complementares", () => {
    const n = danfse({ tomador: { documento: "45.287.196/0001-85", nome: "EMPRESA EXEMPLO LTDA" }, cancelada: true,
      informacoes: "Pagamento via PIX no dia do atendimento" });
    expect(n.cpf).toBe("45.287.196/0001-85");
    expect(n.confira.cpf).toBeUndefined();
    expect(n.cancelada).toBe(true);
    expect(n.formaPagamento).toBe("Pix");
    expect(n.confira.formaPagamento).toMatch(/Confira/);
  });

  it("“Débito” dos tributos federais não vira forma de pagamento", () => {
    expect(danfse().formaPagamento).toBeNull();
  });

  it("corrige confusões da leitura do print nos números (O por 0, l por 1)", () => {
    const n = danfse({ tomador: { documento: "4l8.329.76O-5O", nome: "CARLOS EDUARDO LIMA" }, valorLiquido: "R$ 35O,OO" });
    expect(n.cpf).toBe("418.329.760-50");
    expect(n.valorCentavos).toBe(35000);
  });

  it("CPF com dígito errado fica como foi lido, marcado para conferir", () => {
    const n = danfse({ tomador: { documento: "418.329.760-51", nome: "CARLOS EDUARDO LIMA" } });
    expect(n.cpf).toBe("418.329.760-51");
    expect(n.confira.cpf).toMatch(/não formam um CPF válido/);
  });

  it("leitura pouco nítida pede para conferir só aquele campo", () => {
    const palavras = palavrasDanfse().map((p) => ({ ...p, conf: p.texto === "CARLOS EDUARDO LIMA" ? 52 : 96 }));
    const n = extrairNota(agruparLinhas(palavras), EMPRESAS);
    expect(n.nome).toBe("Carlos Eduardo Lima");
    expect(n.confira).toEqual({ nome: POUCO_NITIDO });
  });

  it("cabeçalho grudado no primeiro título do quadro", () => {
    // "TOMADOR DO SERVIÇO" e "CNPJ / CPF / NIF" lidos como um trecho só; o CPF continua embaixo do título
    const palavras = palavrasDanfse().filter((p) => p.y0 < 270 || p.y0 > 300);
    const linhas = agruparLinhas([...palavras,
      { texto: "TOMADOR DO SERVIÇO CNPJ / CPF / NIF", x0: 20, x1: 165, y0: 276, y1: 283 },
      { texto: "418.329.760-50", x0: 104, x1: 160, y0: 286, y1: 293 }]);
    expect(extrairNota(linhas, EMPRESAS).cpf).toBe("418.329.760-50");
  });
});

describe("outros modelos", () => {
  it("nota de prefeitura no formato “Rótulo: valor”", () => {
    const n = extrairNota(linhasDeTexto([
      "PREFEITURA DO MUNICÍPIO DE CIDADE EXEMPLO",
      "NOTA FISCAL ELETRÔNICA DE SERVIÇOS - NFS-e",
      "Número da Nota: 00000123      Data e Hora de Emissão: 05/10/2026 09:00:00",
      "PRESTADOR DE SERVIÇOS",
      "CPF/CNPJ: 45.287.196/0001-85      Inscrição Municipal: 1234567",
      "Nome/Razão Social: CONSULTORIO EXEMPLO NORTE LTDA",
      "TOMADOR DE SERVIÇOS",
      "Nome/Razão Social: JOANA TESTE DA SILVA",
      "CPF/CNPJ: 529.982.247-25",
      "DISCRIMINAÇÃO DOS SERVIÇOS",
      "Limpeza e profilaxia. Pagamento em cartão de débito.",
      "VALOR TOTAL DO SERVIÇO = R$ 1.200,50",
    ].join("\n")), EMPRESAS);
    expect(n).toMatchObject({ numero: "123", data: "2026-10-05", cnpjPrestador: "45287196000185",
      nome: "Joana Teste da Silva", cpf: "529.982.247-25", valorCentavos: 120050, formaPagamento: "Cartão de débito",
      pareceNota: true });
    expect(Object.keys(n.confira)).toEqual(["formaPagamento"]);
  });

  it("recibo simples: não confunde o CNPJ da clínica com o CPF do paciente", () => {
    const n = extrairNota(linhasDeTexto(["RECIBO", "CNPJ: 11.222.333/0001-81", "Paciente: ANA TESTE",
      "CPF: 529.982.247-25", "Data: 03/11/2026", "Forma de pagamento: Pix", "Recebi a quantia de R$ 200,00"].join("\n")),
    EMPRESAS);
    expect(n).toMatchObject({ nome: "Ana Teste", cpf: "529.982.247-25", data: "2026-11-03", valorCentavos: 20000,
      formaPagamento: "Pix", pareceNota: false });
    expect(n.confira.valor).toMatch(/Confira se é o valor total/);
  });

  it("imagem que não é nota: nada inventado, tudo para conferir", () => {
    const n = extrairNota(linhasDeTexto("Lista de compras\nArroz e feijão"), EMPRESAS);
    expect(n).toMatchObject({ nome: null, cpf: null, data: null, valorCentavos: null, pareceNota: false });
    expect(Object.keys(n.confira).sort()).toEqual(["cpf", "data", "nome", "valor"]);
  });

  it("forma de pagamento da lista", () => {
    expect(formaDaLista("PIX")).toBe("Pix");
    expect(formaDaLista("Cartão de Crédito")).toBe("Cartão de crédito");
    expect(formaDaLista("cartão")).toBeNull(); // não diz se é crédito ou débito
    expect(formaDaLista("cheque")).toBe("Outro");
    expect(formaDaLista("")).toBeNull();
  });
});
