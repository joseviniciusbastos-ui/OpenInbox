// Login único do Sirius: o OpenInbox aceita quem o Supabase do painel já confirmou. O Worker nunca
// guarda senha do Sirius nem chave de serviço: pede ao próprio Supabase que diga de quem é o token
// (GET /auth/v1/user) e só então procura a caixa liberada pelo dono.
import type { Env } from '../env';

export interface SiriusIdentity {
  // E-mail do login no painel (Google): só identifica a pessoa, não é a caixa.
  email: string;
  name: string;
  // Caixa liberada pelo dono em Permissões (perfis.caixa_email). Sem ela, a pessoa não entra.
  caixa: string | null;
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
  return { email, name: u.user_metadata?.full_name || u.user_metadata?.name || email, caixa: await caixaLiberada(cfg, accessToken, u.id) };
}

// A caixa é lida com o próprio token da pessoa: a regra do banco só entrega o perfil dela. Se a coluna ainda
// não existe ou a leitura falha, vale "sem caixa" (nunca "entra por outro caminho").
async function caixaLiberada(cfg: { url: string; anonKey: string }, accessToken: string, userId: string | undefined): Promise<string | null> {
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/perfis?select=caixa_email&user_id=eq.${userId}`, { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return null;
    const rows = (await res.json().catch(() => null)) as { caixa_email?: string | null }[] | null;
    const caixa = rows?.[0]?.caixa_email?.trim().toLowerCase();
    return caixa || null;
  } catch {
    return null;
  }
}
