// Modelos de texto do Sirius E-mail: respostas prontas, pessoais ou do escritório (compartilhadas).
import { Hono } from 'hono';
import type { AppBindings } from '../types';
import { body, intParam } from '../lib/validate';
import { modeloSchema } from '../../shared/schemas';
import { all, first, run } from '../db/db';
import { currentUser } from '../auth/middleware';
import { badRequest, forbidden, notFound } from '../lib/errors';

export const modelos = new Hono<AppBindings>();

const MAX_POR_PESSOA = 100;

interface Row {
  id: number;
  user_id: number;
  nome: string;
  assunto: string;
  corpo_html: string;
  compartilhado: number;
  updated_at: number;
}

const view = (r: Row, userId: number) => ({
  id: r.id,
  nome: r.nome,
  assunto: r.assunto,
  html: r.corpo_html,
  shared: r.compartilhado === 1,
  mine: r.user_id === userId,
  updatedAt: r.updated_at,
});

const isAdmin = (role: string) => role === 'owner' || role === 'admin';

modelos.get('/modelos', async (c) => {
  const user = currentUser(c);
  const rows = await all<Row>(c.env.DB, 'SELECT * FROM modelos WHERE user_id = ? OR compartilhado = 1 ORDER BY compartilhado DESC, nome COLLATE NOCASE', user.id);
  return c.json({ modelos: rows.map((r) => view(r, user.id)) });
});

modelos.post('/modelos', async (c) => {
  const user = currentUser(c);
  const input = await body(c, modeloSchema);
  if (input.shared && !isAdmin(user.role)) throw forbidden('Só o dono e os administradores criam modelos do escritório.');
  const n = await first<{ n: number }>(c.env.DB, 'SELECT COUNT(*) AS n FROM modelos WHERE user_id = ?', user.id);
  if ((n?.n ?? 0) >= MAX_POR_PESSOA) throw badRequest(`Cada pessoa pode ter até ${MAX_POR_PESSOA} modelos.`);
  const now = Date.now();
  const r = await run(c.env.DB, 'INSERT INTO modelos (user_id, nome, assunto, corpo_html, compartilhado, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', user.id, input.name, input.subject, input.html, input.shared ? 1 : 0, now, now);
  return c.json({ id: r.meta.last_row_id });
});

// A pessoa edita os próprios modelos; os do escritório, só dono e administradores.
async function editable(c: Parameters<typeof currentUser>[0], id: number): Promise<Row> {
  const user = currentUser(c);
  const row = await first<Row>(c.env.DB, 'SELECT * FROM modelos WHERE id = ?', id);
  if (!row || (row.user_id !== user.id && row.compartilhado !== 1)) throw notFound();
  if (row.user_id !== user.id && !isAdmin(user.role)) throw forbidden('Este modelo é do escritório: só dono e administradores o alteram.');
  return row;
}

modelos.put('/modelos/:id', async (c) => {
  const user = currentUser(c);
  const row = await editable(c, intParam(c, 'id'));
  const input = await body(c, modeloSchema);
  if (input.shared !== (row.compartilhado === 1) && !isAdmin(user.role)) throw forbidden('Só o dono e os administradores mudam um modelo para o escritório.');
  await run(c.env.DB, 'UPDATE modelos SET nome = ?, assunto = ?, corpo_html = ?, compartilhado = ?, updated_at = ? WHERE id = ?', input.name, input.subject, input.html, input.shared ? 1 : 0, Date.now(), row.id);
  return c.json({ ok: true });
});

modelos.delete('/modelos/:id', async (c) => {
  const row = await editable(c, intParam(c, 'id'));
  await run(c.env.DB, 'DELETE FROM modelos WHERE id = ?', row.id);
  return c.json({ ok: true });
});
