// Login do Sirius pelo navegador: as mesmas formas do painel (Google e e-mail com senha), via Supabase.
// Só usamos a API REST pública do Supabase; nada de senha passa pelo nosso servidor.
import { post } from './api';

export interface SiriusConfig {
  url: string;
  anonKey: string;
}

export function googleUrl(cfg: SiriusConfig): string {
  const redirect = encodeURIComponent(`${window.location.origin}/sso`);
  return `${cfg.url}/auth/v1/authorize?provider=google&redirect_to=${redirect}`;
}

function friendly(code: string | undefined, fallback: string): string {
  if (code === 'invalid_credentials') return 'E-mail ou senha incorretos.';
  if (code === 'email_not_confirmed') return 'Confirme o seu e-mail antes de entrar.';
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') return 'Muitas tentativas. Espere um minuto e tente de novo.';
  return fallback;
}

export async function passwordToken(cfg: SiriusConfig, email: string, password: string): Promise<string> {
  const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_code?: string; msg?: string };
  if (!res.ok || !data.access_token) throw new Error(friendly(data.error_code, 'Não foi possível entrar. Confira os dados e tente de novo.'));
  return data.access_token;
}

// Troca o token do Supabase por uma sessão do e-mail (o servidor confere com o Supabase e com a caixa liberada).
export async function enterWithToken(accessToken: string): Promise<void> {
  await post('/auth/sirius', { accessToken });
}

// O token chega no fragmento da URL (#access_token=...), nunca na consulta: o fragmento não vai ao servidor
// nem ao cabeçalho Referer. Lemos e apagamos da barra de endereço na hora.
export function takeTokenFromHash(): { token: string | null; error: string | null } {
  const raw = window.location.hash.replace(/^#/, '');
  window.history.replaceState(null, '', window.location.pathname);
  if (!raw) return { token: null, error: null };
  const p = new URLSearchParams(raw);
  const token = p.get('access_token');
  if (token) return { token, error: null };
  return { token: null, error: p.get('error_description') || p.get('error') };
}
