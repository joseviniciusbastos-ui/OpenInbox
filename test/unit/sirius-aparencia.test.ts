import { describe, expect, it } from 'vitest';
import { sanitize } from '../../src/shared/aparencia';

// As escolhas do painel chegam pela URL: só valor de lista fechada passa (nunca texto livre que vire CSS).
describe('aparência do Sirius no e-mail', () => {
  it('aceita as escolhas válidas do painel', () => {
    expect(sanitize({ tema: 'dark', cor: 'verde', fundo: 'frio', texto: 'grande', fonte: 'serifa', contr: '1', mov: '1' })).toEqual({
      tema: 'dark', cor: 'verde', fundo: 'frio', texto: 'grande', fonte: 'serifa', contraste: 'alto', movimento: 'reduzido',
    });
  });

  it('ignora o que não está na lista', () => {
    const r = sanitize({ tema: 'azul', cor: 'url(javascript:alert(1))', corp: 'red;background:url(x)', fundo: '"><x>', texto: 'gigante', fonte: 'Comic Sans', contr: 'sim', mov: 'x' });
    expect(r).toEqual({ tema: 'system' });
  });

  it('cor personalizada só em hexadecimal de seis dígitos', () => {
    expect(sanitize({ corp: '#1D5FD1' }).corp).toBe('#1d5fd1');
    expect(sanitize({ corp: '#fff' }).corp).toBeUndefined();
    expect(sanitize({ corp: '#1d5fd1; color: red' }).corp).toBeUndefined();
  });

  it('sem escolha, o modo segue o aparelho', () => {
    expect(sanitize({}).tema).toBe('system');
  });
});

describe('imagem de fundo', () => {
  it('aceita só as imagens da lista', async () => {
    const { sanitize } = await import('../../src/shared/aparencia');
    expect(sanitize({ imagem: 'aurora' }).imagem).toBe('aurora');
    expect(sanitize({ imagem: 'propria' }).imagem).toBe('propria');
    expect(sanitize({ imagem: 'http://x/y.png' }).imagem).toBeUndefined();
    expect(sanitize({ imagem: '../../etc' }).imagem).toBeUndefined();
  });
});
