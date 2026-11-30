// Print da lista de notas do sistema da clínica: várias notas por imagem. Dados fictícios (ver tests/lista_ficticia.ts).
import { describe, expect, it } from "vitest";

import { agruparLinhas, juntarLeituras } from "../src/regras/linhas";
import { etiquetaParecida, extrairListaDeNotas } from "../src/regras/lista_notas";
import { palavrasDoOcria } from "../src/regras/ocria_palavras";
import { DANFSE_PADRAO, palavrasDanfse } from "./danfse";
import { LISTA_PADRAO, type PalavraFicticia, palavrasLista } from "./lista_ficticia";

const ler = (palavras: PalavraFicticia[]) => extrairListaDeNotas(agruparLinhas(palavras));

describe("lista de notas", () => {
  it("acha as 3 notas e os campos de cada uma", () => {
    const notas = ler(palavrasLista())!;
    expect(notas).toHaveLength(3);
    expect(notas.map(({ data, nome, valorCentavos, formaPagamento, recebimento, situacao, descricao }) =>
      ({ data, nome, valorCentavos, formaPagamento, recebimento, situacao, descricao }))).toEqual([
      { data: "2026-11-20", nome: "Marina Exemplo Duarte", valorCentavos: 623000, formaPagamento: "Cartão de crédito",
        recebimento: "a-receber", situacao: "autorizada", descricao: "Tratamento Odontológico" },
      { data: "2026-11-20", nome: "Otávio Teste Ramos", valorCentavos: 84000, formaPagamento: "Cartão de crédito",
        recebimento: "a-receber", situacao: "autorizada", descricao: "Tratamento Odontológico" },
      { data: "2026-11-10", nome: "Paula Fictícia Nunes", valorCentavos: 140000, formaPagamento: "Pix",
        recebimento: "recebido", situacao: "processando", descricao: "Tratamento Odontológico" },
    ]);
    expect(notas.every((n) => Object.keys(n.confira).length === 0)).toBe(true);
    // faixas em ordem, sem sobrepor, cobrindo o valor (acima) e a etiqueta (abaixo) de cada linha
    expect(notas[0]!.y1).toBeLessThanOrEqual(notas[1]!.y0 + 0.001);
    expect(notas[0]!.y0).toBeLessThan(17);
    expect(notas[2]!.y1).toBeGreaterThan(4 + 2 * 66 + 53);
  });

  it("uma nota só no print, com nome em letra minúscula", () => {
    const [n, ...resto] = ler(palavrasLista([{ ...LISTA_PADRAO[2]!, nome: "Gustavo exemplo" }]))!;
    expect(resto).toEqual([]);
    expect(n).toMatchObject({ nome: "Gustavo exemplo", valorCentavos: 140000, recebimento: "recebido" });
  });

  it("sem a cor (PDF ou imagem em preto e branco): acha o nome pela posição", () => {
    const notas = ler(palavrasLista(LISTA_PADRAO, { semLaranja: true }))!;
    expect(notas.map((n) => n.nome)).toEqual(["Marina Exemplo Duarte", "Otávio Teste Ramos", "Paula Fictícia Nunes"]);
    expect(notas[0]!.confira.nome).toBeUndefined(); // sem cor nenhuma, não há por que desconfiar
  });

  it("um nome sem laranja no meio de nomes em laranja pede para conferir", () => {
    const palavras = palavrasLista().map((p) => (["Otávio", "Teste", "Ramos"].includes(p.texto) ? { ...p, laranja: false } : p));
    expect(ler(palavras)![1]!.confira.nome).toMatch(/não veio em laranja/);
  });

  it("estragos de leitura: data grudada no nome, etiqueta pela metade, letras trocadas no valor", () => {
    const palavras = palavrasLista().flatMap((p): PalavraFicticia[] => {
      if (p.texto === "Receber" && p.y0 > 100 && p.y0 < 130) return [{ ...p, texto: "eceber" }]; // "A Receber" da 2ª linha
      if (p.texto === "A" && p.y0 > 100 && p.y0 < 130) return [];
      if (p.texto === "1.400,00") return [{ ...p, texto: "1.4OO,OO" }];
      if (p.texto === "Marina") return [{ ...p, x0: 152, x1: 200 }]; // grudada na data
      return [p];
    });
    const notas = ler(palavras)!;
    expect(notas[0]!.nome).toBe("Marina Exemplo Duarte");
    expect(notas[0]!.data).toBe("2026-11-20");
    expect(notas[1]!.recebimento).toBe("a-receber");
    expect(notas[2]!.valorCentavos).toBe(140000);
  });

  it("leitura pouco nítida e campos faltando ficam para conferir", () => {
    const palavras = palavrasLista([LISTA_PADRAO[0]!], { conf: 60 })
      .filter((p) => !["Autorizado", "Cartão", "de", "Crédito"].includes(p.texto));
    const [n] = ler([...palavras, { texto: "Pix", x0: 737, x1: 760, y0: 30, y1: 44, conf: 95 }])!;
    expect(n!.confira).toMatchObject({ data: expect.stringMatching(/pouco nítida/), valor: expect.any(String),
      situacao: "Não encontrei a situação da nota." });
    expect(n!.formaPagamento).toBe("Pix");
  });

  it("duas leituras juntas: fica a palavra de maior confiança e entra o que só uma achou", () => {
    const p = (texto: string, x0: number, x1: number, conf: number) => ({ texto, x0, x1, y0: 0, y1: 10, conf });
    const normal = [p("20/11/2026", 0, 80, 96), p("eceber", 300, 340, 20)];
    const esparsa = [p("2U/", 0, 24, 86), p("2026", 40, 80, 96), p("A Receber", 290, 340, 96), p("840,00", 300, 340, 96)]
      .map((q, i) => (i === 3 ? { ...q, y0: -20, y1: -10 } : q));
    expect(juntarLeituras(normal, esparsa).map((q) => q.texto).sort()).toEqual(["20/11/2026", "840,00", "A Receber"]);
  });

  it("etiquetas com letras trocadas (print reduzido) viram a etiqueta certa; nomes e descrições não mudam", () => {
    expect(["Recabido", "A Recaber", "Plx", "Cartio de Crodto", "Cartão de Ddbito", "Procossando", "Autorizado"]
      .map(etiquetaParecida)).toEqual(["Recebido", "A Receber", "Pix", "Cartão de Crédito", "Cartão de Débito",
      "Processando", "Autorizado"]);
    expect(["Tratamento Odontológico", "Ana", "Bia", "Dinheiros e mais", "Pia Teste"].map(etiquetaParecida))
      .toEqual(["Tratamento Odontológico", "Ana", "Bia", "Dinheiros e mais", "Pia Teste"]);
  });

  it("print reduzido lido pelo OCRia (frases inteiras, etiquetas com letras trocadas): as 3 notas certas", () => {
    // o OCRia devolve frases com a caixa em pontos (a imagem de 1600 px vira uma página de 768 pt)
    const f = 768 / 1600;
    const itens = palavrasLista().reduce<{ text: string; x: number; y: number; width: number; height: number;
      confidence: number }[]>((acc, p) => {
      const ultimo = acc[acc.length - 1];
      const troca: Record<string, string> = { Recebido: "Recabido", Pix: "Plx", "Crédito": "Crodto", Processando: "Procossando" };
      const texto = troca[p.texto] ?? p.texto;
      if (ultimo && Math.abs(ultimo.y - p.y0 * f) < 0.01 && p.x0 * f - (ultimo.x + ultimo.width) < 6) {
        ultimo.text += ` ${texto}`;
        ultimo.width = p.x1 * f - ultimo.x;
      } else acc.push({ text: texto, x: p.x0 * f, y: p.y0 * f, width: (p.x1 - p.x0) * f, height: (p.y1 - p.y0) * f,
        confidence: 0.97 });
      return acc;
    }, []);
    const palavras = palavrasDoOcria(itens, { width: 768, height: 96 }, { largura: 1600, altura: 200 }, 1)
      .map((p) => ({ ...p, laranja: palavrasLista().some((q) => q.laranja && Math.abs(q.x0 - p.x0) < 2 && q.texto === p.texto) }));
    const notas = extrairListaDeNotas(agruparLinhas(palavras))!;
    expect(notas.map((n) => [n.nome, n.valorCentavos, n.formaPagamento, n.recebimento, n.situacao])).toEqual([
      ["Marina Exemplo Duarte", 623000, "Cartão de crédito", "a-receber", "autorizada"],
      ["Otávio Teste Ramos", 84000, "Cartão de crédito", "a-receber", "autorizada"],
      ["Paula Fictícia Nunes", 140000, "Pix", "recebido", "processando"],
    ]);
  });

  it("DANFSe e texto qualquer não são lista", () => {
    expect(extrairListaDeNotas(agruparLinhas(palavrasDanfse(DANFSE_PADRAO)))).toBeNull();
    expect(extrairListaDeNotas(agruparLinhas([{ texto: "20/11/2026", x0: 0, x1: 80, y0: 0, y1: 10 }]))).toBeNull();
    expect(extrairListaDeNotas([])).toBeNull();
  });
});
