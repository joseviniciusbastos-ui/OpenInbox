// Escolhas de aparência do Sirius (14/12/2026): só a validação, sem nada de navegador, para valer igual no teste e na tela.
export interface SiriusAparencia {
  tema?: 'light' | 'dark' | 'system';
  cor?: string;
  corp?: string;
  fundo?: string;
  imagem?: string;
  animar?: 'nao'; // imagem de fundo parada (por padrão ela se mexe devagar, quando tem movimento)
  texto?: string;
  fonte?: string;
  contraste?: string;
  movimento?: string;
}

const COR = new Set(['verde', 'turquesa', 'ceu', 'indigo', 'roxo', 'rosa', 'vinho', 'vermelho', 'laranja', 'marrom', 'oliva', 'dourado', 'grafite']);
const FUNDO = new Set(['branco', 'frio', 'verde', 'rosado']);
// Imagens de fundo prontas (arquivos em /fundos/<id>.svg) e 'propria' (a foto que a pessoa escolheu, guardada só neste navegador).
export const IMAGENS = ['aurora', 'dunas', 'montanhas', 'mar', 'floresta', 'noite-sirius', 'cidade', 'ondas', 'geometrico', 'papel', 'grafite', 'propria'] as const;
// As que têm versão animada (/fundos/<id>.anim.svg): movimento pequeno e lento, só em volta do que já existe na cena.
export const ANIMADAS = new Set<string>(['aurora', 'dunas', 'montanhas', 'mar', 'floresta', 'noite-sirius', 'cidade', 'ondas', 'grafite']);
const IMAGEM = new Set<string>(IMAGENS);
const TEXTO = new Set(['pequeno', 'grande', 'muito', 'enorme']);
const FONTE = new Set(['sistema', 'serifa']);
const HEX = /^#[0-9a-f]{6}$/i;

// Aceita só o que está nas listas acima; o resto é ignorado.
export function sanitize(raw: Record<string, string | null | undefined>): SiriusAparencia {
  const out: SiriusAparencia = {};
  const tema = raw.tema ?? '';
  if (tema === 'light' || tema === 'dark') out.tema = tema;
  else out.tema = 'system';
  if (raw.cor && COR.has(raw.cor)) out.cor = raw.cor;
  if (raw.corp && HEX.test(raw.corp)) out.corp = raw.corp.toLowerCase();
  if (raw.fundo && FUNDO.has(raw.fundo)) out.fundo = raw.fundo;
  if (raw.imagem && IMAGEM.has(raw.imagem)) out.imagem = raw.imagem;
  if (raw.animar === 'nao') out.animar = 'nao';
  if (raw.texto && TEXTO.has(raw.texto)) out.texto = raw.texto;
  if (raw.fonte && FONTE.has(raw.fonte)) out.fonte = raw.fonte;
  if (raw.contr === '1' || raw.contraste === 'alto') out.contraste = 'alto';
  if (raw.mov === '1' || raw.movimento === 'reduzido') out.movimento = 'reduzido';
  return out;
}

