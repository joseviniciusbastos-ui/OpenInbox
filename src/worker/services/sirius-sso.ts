// Login único do Sirius: o OpenInbox aceita quem o Supabase do painel já confirmou. O Worker nunca
// guarda senha do Sirius nem chave de serviço: pede ao próprio Supabase que diga de quem é o token
// (GET /auth/v1/user) e só então procura a caixa liberada pelo dono.
import type { Env } from '../env';
import { first } from '../db/db';
import { newId } from '../lib/ids';
import { hashPassword } from '../lib/password';
import { randomToken } from '../lib/crypto';
import { auditStmt } from './audit';
import { assertAddressFree, domainForAddress, mailboxStatements, memberStatement } from './mailboxes';

export interface SiriusIdentity {
  // E-mail do login no painel (Google): só identifica a pessoa, não é a caixa.
  email: string;
  name: string;
  // Caixa liberada pelo dono em Permissões (perfis.caixa_email). Sem ela, a pessoa não entra.
  caixa: string | null;
  // Papel da pessoa no painel (dono, admin, interage, ve). Só decide o papel de uma conta NOVA no e-mail.
  papel: string | null;
}

export function siriusConfigured(env: Env): boolean {
  return !!env.SUPABASE_URL && !!env.SUPABASE_ANON_KEY;
}

export function siriusPublicConfig(env: Env): { url: string; anonKey: string } | null {
  return siriusConfigured(env) ? { url: env.SUPABASE_URL!.replace(/\/+$/, ''), anonKey: env.SUPABASE_ANON_KEY! } : null;
}

interface SupabaseUser {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  user_metadata?: { full_name?: string; name?: string };
}

export async function verifySiriusToken(env: Env, accessToken: string): Promise<SiriusIdentity | null> {
  const cfg = siriusPublicConfig(env);
  if (!cfg) return null;
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${accessToken}` } });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const u = (await res.json().catch(() => null)) as SupabaseUser | null;
  // E-mail não confirmado não vale: qualquer um poderia cadastrar o endereço de outra pessoa.
  if (!u?.email || !(u.email_confirmed_at || u.confirmed_at)) return null;
  const email = u.email.trim().toLowerCase();
  return { email, name: u.user_metadata?.full_name || u.user_metadata?.name || email, ...(await caixaLiberada(cfg, accessToken, u.id)) };
}

// A caixa é lida com o próprio token da pessoa: a regra do banco só entrega o perfil dela. Se a coluna ainda
// não existe ou a leitura falha, vale "sem caixa" (nunca "entra por outro caminho").
async function caixaLiberada(cfg: { url: string; anonKey: string }, accessToken: string, userId: string | undefined): Promise<{ caixa: string | null; papel: string | null }> {
  const nada = { caixa: null, papel: null };
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return nada;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/perfis?select=caixa_email,papel&user_id=eq.${userId}`, { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return nada;
    const rows = (await res.json().catch(() => null)) as { caixa_email?: string | null; papel?: string | null }[] | null;
    const caixa = rows?.[0]?.caixa_email?.trim().toLowerCase();
    return { caixa: caixa || null, papel: rows?.[0]?.papel ?? null };
  } catch {
    return nada;
  }
}

// Primeiro acesso: o dono liberou a caixa no painel, então o e-mail a cria sozinho (usuário + caixa pessoal), para
// não depender de ninguém digitar o mesmo endereço nos dois lugares. Só vale para endereço de domínio conectado e
// que ainda não seja caixa, alias ou login de outra pessoa; nesses casos devolve null e a pessoa é recusada.
// A conta nasce sem senha utilizável: entra só pelo Sirius (o dono pode redefinir a senha depois, se quiser).
// Papel no e-mail: o dono do painel vira administrador (para gerir aliases e caixas); os demais, membros.
export async function provisionSiriusUser(env: Env, who: SiriusIdentity, ip: string): Promise<{ id: number } | null> {
  if (!who.caixa) return null;
  let domain: { id: number; name: string };
  try {
    domain = await domainForAddress(env.DB, who.caixa);
    await assertAddressFree(env.DB, who.caixa);
  } catch {
    return null;
  }
  const userId = newId();
  const now = Date.now();
  const mb = mailboxStatements(env.DB, { domainId: domain.id, address: who.caixa, displayName: who.name });
  const role = who.papel === 'dono' ? 'admin' : 'member';
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, email, name, password_hash, role, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)').bind(
        userId,
        who.caixa,
        who.name,
        await hashPassword(randomToken(32)),
        role,
        now,
      ),
      ...mb.statements,
      memberStatement(env.DB, mb.mailboxId, userId, true),
      auditStmt(env.DB, { userId, action: 'user.created', target: who.caixa, details: { role, sso: 'sirius' }, ip }),
    ]);
  } catch {
    // Outra entrada simultânea já criou a conta: segue como se ela existisse.
    return (await first<{ id: number }>(env.DB, 'SELECT id FROM users WHERE email = ?', who.caixa)) ?? null;
  }
  return { id: userId };
}
