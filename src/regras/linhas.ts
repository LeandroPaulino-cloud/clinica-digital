/**
 * Texto com posição na página (vindo do PDF ou da leitura da imagem), organizado em linhas e trechos.
 *
 * Um "trecho" é um pedaço contínuo de texto numa linha. Um espaço grande separa colunas: no DANFSe, cada quadro
 * da nota vira um trecho, e o valor do quadro fica logo ABAIXO do título dele. É isso que permite saber que o
 * número embaixo de "CNPJ / CPF / NIF" é o CPF, mesmo quando a linha tem outros quadros ao lado.
 *
 * Coordenadas: x cresce para a direita e y para baixo (como na tela), em qualquer unidade.
 */

export interface Palavra {
  texto: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Confiança da leitura (0 a 100). Texto do PDF é 100. */
  conf?: number;
  /** Letras em laranja (o nome do paciente na lista de notas do sistema da clínica). */
  laranja?: boolean;
}

export interface Trecho {
  texto: string;
  x0: number;
  x1: number;
  /** A menor confiança entre as palavras do trecho. */
  conf: number;
  /** A maior parte das palavras do trecho está em laranja. */
  laranja?: boolean;
}

export interface Linha {
  y0: number;
  y1: number;
  /** Altura típica das letras da linha (serve de régua para "perto" e "longe"). */
  altura: number;
  trechos: Trecho[];
}

export interface OpcoesAgrupar {
  /** O PDF às vezes quebra uma palavra em pedaços colados: só põe espaço quando há distância de verdade. */
  fragmentos?: boolean;
}

const mediana = (ns: number[]) => {
  const s = [...ns].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

/** Junta as palavras em linhas (pela altura na página) e cada linha em trechos (pelos espaços grandes). */
export function agruparLinhas(palavras: Palavra[], opcoes: OpcoesAgrupar = {}): Linha[] {
  const ps = palavras
    .map((p) => ({ ...p, texto: p.texto.replace(/\s+/g, " ").trim(), conf: p.conf ?? 100 }))
    .filter((p) => p.texto && p.y1 > p.y0 && p.x1 >= p.x0)
    .sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1) || a.x0 - b.x0);

  // 1. linhas: a palavra entra na linha cujo centro está a menos de meia altura do centro dela
  const grupos: { centro: number; altura: number; palavras: typeof ps }[] = [];
  for (const p of ps) {
    const centro = (p.y0 + p.y1) / 2;
    const altura = p.y1 - p.y0;
    let alvo = null;
    for (let i = grupos.length - 1; i >= Math.max(0, grupos.length - 4); i--) {
      const g = grupos[i]!;
      if (Math.abs(centro - g.centro) <= Math.max(altura, g.altura) * 0.5) { alvo = g; break; }
    }
    if (alvo) {
      alvo.palavras.push(p);
      alvo.centro = alvo.palavras.reduce((s, q) => s + (q.y0 + q.y1) / 2, 0) / alvo.palavras.length;
      alvo.altura = Math.max(alvo.altura, altura);
    } else {
      grupos.push({ centro, altura, palavras: [p] });
    }
  }

  // 2. trechos: dentro da linha, um espaço maior que ~1,5 letra separa colunas
  const linhas: Linha[] = grupos.map((g) => {
    const altura = mediana(g.palavras.map((p) => p.y1 - p.y0)) || g.altura;
    const ordenadas = [...g.palavras].sort((a, b) => a.x0 - b.x0);
    const trechos: Trecho[] = [];
    const laranjas = new Map<Trecho, [number, number]>(); // [palavras em laranja, total]
    let atual: Trecho | null = null;
    for (const p of ordenadas) {
      const distancia = atual ? p.x0 - atual.x1 : Infinity;
      if (atual && distancia <= altura * 1.5) {
        const espaco = !opcoes.fragmentos || distancia > altura * 0.12;
        atual.texto += (espaco ? " " : "") + p.texto;
        atual.x1 = Math.max(atual.x1, p.x1);
        atual.conf = Math.min(atual.conf, p.conf);
      } else {
        atual = { texto: p.texto, x0: p.x0, x1: p.x1, conf: p.conf };
        trechos.push(atual);
      }
      const [l, t] = laranjas.get(atual) ?? [0, 0];
      laranjas.set(atual, [l + (p.laranja ? 1 : 0), t + 1]);
    }
    for (const [t, [l, total]] of laranjas) if (l > 0 && l * 2 >= total) t.laranja = true;
    return {
      y0: Math.min(...g.palavras.map((p) => p.y0)),
      y1: Math.max(...g.palavras.map((p) => p.y1)),
      altura,
      trechos,
    };
  });
  return linhas.sort((a, b) => a.y0 + a.y1 - (b.y0 + b.y1));
}

/**
 * Junta duas leituras da mesma imagem (feitas de jeitos diferentes): onde as duas acharam a mesma palavra (caixas
 * que se sobrepõem), fica a de maior confiança; o que só uma das leituras achou entra também.
 */
export function juntarLeituras(a: Palavra[], b: Palavra[]): Palavra[] {
  const area = (p: Palavra) => Math.max(1, (p.x1 - p.x0) * (p.y1 - p.y0));
  const sobreposicao = (p: Palavra, q: Palavra) => {
    const l = Math.max(0, Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0));
    const h = Math.max(0, Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0));
    return (l * h) / Math.min(area(p), area(q));
  };
  const resultado = [...a];
  for (const q of b) {
    const iguais = resultado.filter((p) => sobreposicao(p, q) >= 0.5);
    if (!iguais.length) { resultado.push(q); continue; }
    if (iguais.every((p) => (q.conf ?? 0) > (p.conf ?? 0))) {
      for (const p of iguais) resultado.splice(resultado.indexOf(p), 1);
      resultado.push(q);
    }
  }
  return resultado;
}

/** Texto corrido (uma linha por linha; colunas separadas por 3 espaços), para as regras que não usam posição. */
export function textoDasLinhas(linhas: Linha[]): string {
  return linhas.map((l) => l.trechos.map((t) => t.texto).join("   ")).join("\n");
}

/**
 * Linhas a partir de texto sem posição (por exemplo, colado de um e-mail): cada linha do texto vira uma linha,
 * e 3 espaços ou um TAB separam colunas. A posição horizontal é a da letra (como numa fonte de largura fixa).
 */
export function linhasDeTexto(texto: string): Linha[] {
  return texto.split(/\r?\n/).map((linha, i) => {
    const trechos: Trecho[] = [];
    for (const m of linha.matchAll(/\S+(?:[ ]{1,2}\S+)*/g)) {
      trechos.push({ texto: m[0], x0: m.index ?? 0, x1: (m.index ?? 0) + m[0].length, conf: 100 });
    }
    return { y0: i * 2, y1: i * 2 + 1, altura: 1, trechos };
  }).filter((l) => l.trechos.length);
}
