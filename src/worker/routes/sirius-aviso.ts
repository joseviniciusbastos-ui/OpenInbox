// Aviso "um administrador liberou uma caixa para você". Chamado pelo painel do Sirius (outro endereço) logo
// depois de o dono ou o administrador gravar a caixa de alguém. Não usa cookie: quem pede prova quem é com o token
// do Supabase, e o Worker confere no próprio banco (com o token dele) que a pessoa avisada tem mesmo aquela caixa.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppBindings } from '../types';
import { HttpError } from '../lib/errors';
import { audit } from '../services/audit';
import { clientIp } from '../auth/middleware';
import { siriusPublicConfig, verifySiriusToken } from '../services/sirius-sso';
import { enviarAviso } from '../services/avisos';
import { domainOf } from '../mail/address';

// Só o painel do escritório pode chamar de outro endereço.
export const ORIGENS_PAINEL = ['https://painel.siriusnode.com.br', 'https://sirius-painel.pages.dev'];

export const siriusAviso = new Hono<AppBindings>();

siriusAviso.use(
  '*',
  cors({ origin: (o) => (ORIGENS_PAINEL.includes(o) ? o : null), allowMethods: ['POST', 'OPTIONS'], allowHeaders: ['Content-Type'], maxAge: 600 }),
);

export function textoAviso(nome: string, quem: string, caixa: string): { assunto: string; texto: string } {
  return {
    assunto: 'O Sirius liberou uma caixa de e-mail para você',
    texto: [
      `Olá, ${nome}.`,
      '',
      `${quem} liberou para você a caixa ${caixa} no Sirius E-mail.`,
      '',
      'Para usar, entre no painel do Sirius com o seu login Google e clique no botão E-mail, no alto da tela. Na primeira vez a caixa é criada sozinha, e você não precisa de outra senha.',
      '',
      'Painel: https://painel.siriusnode.com.br',
      'E-mail: https://mail.siriusnode.com.br',
      '',
      'Se você não esperava esta mensagem, avise o escritório.',
    ].join('\n'),
  };
}

siriusAviso.post('/', async (c) => {
  const cfg = siriusPublicConfig(c.env);
  const b = (await c.req.json().catch(() => null)) as { accessToken?: unknown; userId?: unknown } | null;
  const token = typeof b?.accessToken === 'string' ? b.accessToken : '';
  const alvoId = typeof b?.userId === 'string' ? b.userId : '';
  if (!cfg || !token || !/^[0-9a-f-]{36}$/i.test(alvoId)) throw new HttpError(400, 'bad_request', 'Pedido incompleto.');
  const quem = await verifySiriusToken(c.env, token);
  if (!quem) throw new HttpError(401, 'unauthorized', 'Entre de novo no painel.');
  if (quem.papel !== 'dono' && quem.papel !== 'admin') throw new HttpError(403, 'forbidden', 'Só o dono ou o administrador avisa.');
  // A pessoa avisada é lida com o token de quem pede: a regra do banco decide se ele pode ver esse perfil.
  const res = await fetch(`${cfg.url}/rest/v1/perfis?select=nome,email,caixa_email,ativo&user_id=eq.${alvoId}`, {
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}` },
  }).catch(() => null);
  const rows = res?.ok ? ((await res.json().catch(() => null)) as { nome?: string; email?: string; caixa_email?: string | null; ativo?: boolean }[] | null) : null;
  const alvo = rows?.[0];
  const caixa = alvo?.caixa_email?.trim().toLowerCase();
  const destino = alvo?.email?.trim().toLowerCase();
  if (!alvo || alvo.ativo === false || !caixa || !destino || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destino)) {
    return c.json({ enviado: false, motivo: 'A pessoa não tem caixa liberada ou e-mail de contato.' });
  }
  // Remetente: a caixa de quem liberou (domínio já conectado); sem ela, "avisos" no domínio da caixa liberada.
  const remetente = quem.caixa || `avisos@${domainOf(caixa)}`;
  const nome = (alvo.nome || destino).trim();
  const t = textoAviso(nome, quem.name, caixa);
  const r = await enviarAviso(c.env, { de: { name: 'Sirius E-mail', address: remetente }, para: { name: nome, address: destino }, assunto: t.assunto, texto: t.texto });
  await audit(c.env.DB, { userId: null, action: r.enviado ? 'caixa.aviso_enviado' : 'caixa.aviso_falhou', target: caixa, details: { por: quem.email, motivo: r.motivo ?? null }, ip: clientIp(c) });
  return c.json(r);
});
