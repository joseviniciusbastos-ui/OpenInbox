// Conferência de escrita do Sirius para e-mails (14/12/2026). Só aponta; nunca reescreve.
// As regras são as do escritório: dia do mês com dois dígitos, valor em dinheiro com extenso, números por extenso,
// nada de "(ID ...)" no meio da frase, e sem as fórmulas que parecem texto gerado por máquina.
export type Gravidade = 'pendente' | 'estilo';

export interface Aviso {
  regra: string;
  gravidade: Gravidade;
  trecho: string;
  mensagem: string;
}

const MESES = '(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';
const FORMULAS = ['vale ressaltar', 'é importante destacar', 'cumpre salientar', 'em suma', 'diante do exposto', 'nesse sentido', 'é fundamental ressaltar', 'é importante ressaltar'];

function acha(texto: string, rx: RegExp): string[] {
  return [...texto.matchAll(rx)].map((m) => m[0]);
}

export function conferirEscrita(texto: string): Aviso[] {
  const out: Aviso[] = [];
  const add = (regra: string, gravidade: Gravidade, trecho: string, mensagem: string) => out.push({ regra, gravidade, trecho: trecho.trim(), mensagem });

  for (const t of acha(texto, /\{\{[^}]{1,60}\}\}|\[\s*(?:PREENCHER|VERIFICAR)[^\]]{0,120}\]/gi)) {
    add('pendente', 'pendente', t, 'Campo ainda por preencher ou conferir.');
  }
  for (const t of acha(texto, new RegExp(`\\b0?[1-9]º? de ${MESES}\\b`, 'gi')).filter((x) => !/^0\d/.test(x))) {
    add('data', 'estilo', t, 'O dia do mês leva sempre dois dígitos (por exemplo, 06 de novembro).');
  }
  for (const t of acha(texto, /(?<![\d/])[1-9]\/(?:0?[1-9]|1[0-2])\/\d{4}\b/g)) {
    add('data', 'estilo', t, 'O dia do mês leva sempre dois dígitos (por exemplo, 06/11/2026).');
  }
  for (const m of texto.matchAll(/R\$\s?\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)(\s*\([^)]{3,}\))?/g)) {
    if (!m[1]) add('dinheiro', 'estilo', m[0], 'Valor em dinheiro vai com o extenso entre parênteses.');
  }
  for (const t of acha(texto, /\b\d{1,3} (?:dias úteis|dias|meses|anos|horas|parcelas|unidades)\b/gi)) {
    add('numero', 'estilo', t, 'Quantidades e prazos ficam por extenso (por exemplo, quinze dias úteis).');
  }
  for (const t of acha(texto, /\((?:ID|item|itens|fls?\.|folhas?|art\.|arts\.)\s[^)]{1,80}\)/gi)) {
    add('remissao', 'estilo', t, 'A referência vai no corpo da frase, e não entre parênteses.');
  }
  const baixo = texto.toLowerCase();
  for (const f of FORMULAS) {
    if (baixo.includes(f)) add('formula', 'estilo', f, 'Fórmula que soa como texto gerado por máquina. Reescreva com as suas palavras.');
  }
  return out;
}

export const temPendencia = (avisos: Aviso[]): boolean => avisos.some((a) => a.gravidade === 'pendente');
