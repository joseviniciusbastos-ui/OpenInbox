// Imagem da assinatura servida em link público (quem recebe o e-mail precisa carregá-la sem entrar). O código na URL é aleatório e
// muda a cada novo envio da imagem; sem ele não há como achar a imagem.
import { Hono } from 'hono';
import type { AppBindings } from '../types';
import { first } from '../db/db';
import { notFound } from '../lib/errors';

export const assinatura = new Hono<AppBindings>();

assinatura.get('/:token', async (c) => {
  const token = c.req.param('token');
  if (!/^[0-9a-f]{32}$/.test(token)) throw notFound('Imagem não encontrada.');
  const row = await first<{ mime: string; data_b64: string }>(c.env.DB, 'SELECT mime, data_b64 FROM signature_images WHERE token = ?', token);
  if (!row) throw notFound('Imagem não encontrada.');
  const bin = atob(row.data_b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    headers: {
      'Content-Type': row.mime,
      'Cache-Control': 'public, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
});
