// Aparência do Sirius no e-mail (14/12/2026): as mesmas escolhas de personalização do painel (cor de destaque, fundo, modo, tamanho do texto, letra, contraste, animações).
// O painel fica em outro endereço e não divide o localStorage com o e-mail; por isso o botão "E-mail" do painel leva as escolhas no FRAGMENTO da URL
// (#ap_cor=verde&ap_texto=grande ...). Aqui só se aceita valor de lista fechada (nunca texto livre) e se guarda neste navegador. Nada disso é segredo e nada vai ao servidor.
import { storageGet, storageSet } from './utils';
import { applyTheme } from './theme';
import { ANIMADAS, sanitize, type SiriusAparencia } from '../../shared/aparencia';

export { sanitize };
export type { SiriusAparencia };
const KEY = 'sirius.aparencia';
const HEX = /^#[0-9a-f]{6}$/i;

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => {
    const v = x / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function setAttr(name: string, value: string | undefined): void {
  const root = document.documentElement;
  if (value) root.setAttribute(name, value);
  else root.removeAttribute(name);
}

const KEY_PROPRIA = 'sirius.fundo-propria';

// Endereço da imagem de fundo escolhida; 'propria' é a foto que a pessoa enviou (guardada só neste navegador, nunca vai ao servidor).
export function imagemUrl(id: string | undefined, animada = false): string | null {
  if (!id) return null;
  if (id === 'propria') {
    const d = storageGet<string>(KEY_PROPRIA, '');
    return /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(d) ? d : null;
  }
  return `/fundos/${id}${animada && ANIMADAS.has(id) ? '.anim' : ''}.svg`;
}

export function temImagemPropria(): boolean {
  return imagemUrl('propria') !== null;
}

// Reduz a foto (lado maior de 1920 px, JPEG) para caber no armazenamento do navegador, e a guarda.
export async function guardarImagemPropria(file: File): Promise<void> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Escolha uma imagem JPG, PNG ou WebP.');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  let q = 0.82;
  let data = c.toDataURL('image/jpeg', q);
  while (data.length > 1_400_000 && q > 0.4) {
    q -= 0.12;
    data = c.toDataURL('image/jpeg', q);
  }
  if (data.length > 2_000_000) throw new Error('A imagem é grande demais. Escolha outra.');
  storageSet(KEY_PROPRIA, data);
}

export function apagarImagemPropria(): void {
  try {
    localStorage.removeItem(KEY_PROPRIA);
  } catch {
    /* sem armazenamento: nada a apagar */
  }
}

export function applyAparencia(a: SiriusAparencia): void {
  const root = document.documentElement;
  const custom = a.corp && HEX.test(a.corp);
  setAttr('data-cor', custom ? 'custom' : a.cor);
  if (custom) {
    root.style.setProperty('--accent', a.corp!);
    root.style.setProperty('--on-accent', luminance(a.corp!) > 0.4 ? '#0b1220' : '#ffffff');
    root.style.setProperty('--accent-soft', `color-mix(in srgb, ${a.corp} 14%, var(--surface))`);
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--on-accent');
    root.style.removeProperty('--accent-soft');
  }
  setAttr('data-fundo', a.fundo);
  // Animação só se a pessoa não desligou, não pediu "menos animações" e o aparelho não pede menos movimento.
  const mexe = a.animar !== 'nao' && a.movimento !== 'reduzido' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const img = imagemUrl(a.imagem, mexe);
  setAttr('data-imagem', img ? a.imagem : undefined);
  if (img) root.style.setProperty('--fundo-img', `url("${img}")`);
  else root.style.removeProperty('--fundo-img');
  setAttr('data-texto', a.texto);
  setAttr('data-fonte', a.fonte);
  setAttr('data-contraste', a.contraste);
  setAttr('data-movimento', a.movimento);
}

export function loadAparencia(): SiriusAparencia {
  return sanitize(storageGet<Record<string, string>>(KEY, {}) as Record<string, string>);
}

export function saveAparencia(a: SiriusAparencia): void {
  const plain: Record<string, string> = {};
  if (a.tema && a.tema !== 'system') plain.tema = a.tema;
  if (a.cor) plain.cor = a.cor;
  if (a.corp) plain.corp = a.corp;
  if (a.fundo) plain.fundo = a.fundo;
  if (a.imagem) plain.imagem = a.imagem;
  if (a.animar) plain.animar = a.animar;
  if (a.texto) plain.texto = a.texto;
  if (a.fonte) plain.fonte = a.fonte;
  if (a.contraste) plain.contraste = a.contraste;
  if (a.movimento) plain.movimento = a.movimento;
  storageSet(KEY, plain);
}

// Lê as escolhas do painel no fragmento (ap_*), guarda e as tira da barra de endereço, deixando o resto do fragmento (ex.: o token do login) como está.
function takeFromHash(): SiriusAparencia | null {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return null;
  const p = new URLSearchParams(raw);
  const ap: Record<string, string> = {};
  let found = false;
  for (const key of [...p.keys()]) {
    if (!key.startsWith('ap_')) continue;
    found = true;
    ap[key.slice(3)] = p.get(key) ?? '';
    p.delete(key);
  }
  if (!found) return null;
  const rest = p.toString();
  window.history.replaceState(null, '', window.location.pathname + window.location.search + (rest ? `#${rest}` : ''));
  return sanitize(ap);
}

// Chamar antes de desenhar a tela, junto com initTheme().
export function initAparencia(): void {
  const fromHash = () => {
    const fromPanel = takeFromHash();
    if (!fromPanel) return;
    saveAparencia(fromPanel);
    storageSet('oi.theme', fromPanel.tema ?? 'system');
    applyTheme(fromPanel.tema ?? 'system');
    applyAparencia(loadAparencia());
  };
  fromHash();
  applyAparencia(loadAparencia());
  // Aba já aberta que recebe o link do painel de novo (só o fragmento muda).
  window.addEventListener('hashchange', fromHash);
}
