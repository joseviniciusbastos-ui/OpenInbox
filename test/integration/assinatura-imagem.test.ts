// Imagem da assinatura: guardar, aparecer na assinatura da caixa, servir em link público e remover.
import { beforeEach, describe, expect, it } from 'vitest';
import { SELF } from 'cloudflare:test';
import { Client, setupInstance } from '../helpers/client';
import { useFakeApis } from '../helpers/fake';

// PNG mínimo (1x1) válido.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('imagem da assinatura', () => {
  let admin: Client;
  let boxId: number;
  beforeEach(async () => {
    useFakeApis();
    admin = new Client();
    await setupInstance(admin);
    boxId = (await admin.get('/api/mailboxes'))[0].id;
  });

  it('guarda, entra na assinatura, serve no link público e remove', async () => {
    expect(await admin.status('PUT', `/api/mailboxes/${boxId}/signature-image`, { data: `data:image/png;base64,${PNG}`, position: 'above', width: 240, alt: 'Logo' })).toBe(200);
    const caixa = (await admin.get('/api/mailboxes')).find((b: { id: number }) => b.id === boxId);
    expect(caixa.signatureImage).toMatchObject({ position: 'above', width: 240, alt: 'Logo' });
    expect(caixa.signature.startsWith('<p><img src="')).toBe(true);
    const url = new URL(caixa.signatureImage.url);
    const publico = await SELF.fetch(`https://example.com${url.pathname}`); // sem login
    expect(publico.status).toBe(200);
    expect(publico.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await publico.arrayBuffer())[1]).toBe(0x50);
    expect(await admin.status('PATCH', `/api/mailboxes/${boxId}/signature-image`, { position: 'below' })).toBe(200);
    expect((await admin.get('/api/mailboxes')).find((b: { id: number }) => b.id === boxId).signature.endsWith('></p>')).toBe(true);
    expect(await admin.status('DELETE', `/api/mailboxes/${boxId}/signature-image`)).toBe(200);
    expect((await admin.get('/api/mailboxes')).find((b: { id: number }) => b.id === boxId).signatureImage).toBeNull();
    expect((await SELF.fetch(`https://example.com${url.pathname}`)).status).toBe(404);
  });

  it('aceita GIF (assinatura animada)', async () => {
    const gif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // GIF 1x1
    expect(await admin.status('PUT', `/api/mailboxes/${boxId}/signature-image`, { data: `data:image/gif;base64,${gif}`, width: 400 })).toBe(200);
    const caixa = (await admin.get('/api/mailboxes')).find((b: { id: number }) => b.id === boxId);
    const r = await SELF.fetch(`https://example.com${new URL(caixa.signatureImage.url).pathname}`);
    expect(r.headers.get('content-type')).toBe('image/gif');
  });

  it('recusa arquivo que não é imagem de verdade e código inventado', async () => {
    const falso = btoa('isto nao e uma imagem');
    expect(await admin.status('PUT', `/api/mailboxes/${boxId}/signature-image`, { data: `data:image/png;base64,${falso}` })).toBe(400);
    expect((await SELF.fetch('https://example.com/api/assinatura/00000000000000000000000000000000')).status).toBe(404);
    expect((await SELF.fetch('https://example.com/api/assinatura/../x')).status).toBeGreaterThanOrEqual(400);
  });
});
