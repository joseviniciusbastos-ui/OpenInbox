// Login único do Sirius: o OpenInbox aceita quem o Supabase do painel já confirmou. O Worker nunca
// guarda senha do Sirius nem chave de serviço: pede ao próprio Supabase que diga de quem é o token
// (GET /auth/v1/user) e só então procura a caixa liberada pelo dono.
import type { Env } from '../env';

export interface SiriusIdentity {
  email: string;
  name: string;
}

export function siriusConfigured(env: Env): boolean {
  return !!env.SUPABASE_URL && !!env.SUPABASE_ANON_KEY;
}

export function siriusPublicConfig(env: Env): { url: string; anonKey: string } | null {
  return siriusConfigured(env) ? { url: env.SUPABASE_URL!.replace(/\/+$/, ''), anonKey: env.SUPABASE_ANON_KEY! } : null;
}

interface SupabaseUser {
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
  return { email, name: u.user_metadata?.full_name || u.user_metadata?.name || email };
}
