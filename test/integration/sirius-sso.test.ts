// Login único do Sirius: o token do Supabase do painel vira sessão, só para quem tem caixa liberada.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { Client, setupInstance } from '../helpers/client';
import { useFakeApis } from '../helpers/fake';

const SB = { SUPABASE_URL: 'https://sb.sirius.test', SUPABASE_ANON_KEY: 'sb_publishable_teste' };

// Supabase de mentira: cada token conhece um usuário (ou nenhum).
function fakeSupabase(users: Record<string, object>, caixas: Record<string, string | null> = {}, papel = 'interage') {
  const calls: { apikey: string | null; auth: string | null }[] = [];
  // Já existe um fetch simulado (Cloudflare e provedores de mentira): o do Supabase vai na frente dele.
  const previous = (globalThis.fetch as unknown as { getMockImplementation?: () => typeof fetch | undefined }).getMockImplementation?.() ?? globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    if (req.url === 'https://sb.sirius.test/auth/v1/user') {
      calls.push({ apikey: req.headers.get('apikey'), auth: req.headers.get('authorization') });
      const u = users[(req.headers.get('authorization') ?? '').replace('Bearer ', '')];
      return u ? Response.json(u) : Response.json({ msg: 'invalid JWT' }, { status: 401 });
    }
    if (req.url.startsWith('https://sb.sirius.test/rest/v1/perfis')) {
      // Só entrega a caixa do dono do token, como a regra do banco faz.
      const id = new URL(req.url).searchParams.get('user_id')?.replace('eq.', '') ?? '';
      const u = users[(req.headers.get('authorization') ?? '').replace('Bearer ', '')] as { id?: string } | undefined;
      if (!u || u.id !== id || req.headers.get('apikey') !== 'sb_publishable_teste') return Response.json([], { status: 200 });
      return Response.json(caixas[id] ? [{ caixa_email: caixas[id], papel }] : []);
    }
    return previous(input as RequestInfo, init);
  });
  return calls;
}

const ID = '11111111-1111-4111-8111-111111111111';
const confirmed = (email: string) => ({ id: ID, email, email_confirmed_at: '2026-12-01T10:00:00Z', user_metadata: { full_name: 'Pessoa Teste' } });
const TOKEN = 'a'.repeat(40);

describe('sirius sso', () => {
  let owner: Client;
  beforeEach(async () => {
    useFakeApis();
    owner = new Client();
    await setupInstance(owner); // cria admin@example.com
  });
  afterEach(() => vi.restoreAllMocks());

  it('entra direto quando o Supabase confirma e a caixa existe', async () => {
    const calls = fakeSupabase({ [TOKEN]: confirmed('Dono@Gmail.com') }, { [ID]: 'Admin@Example.com' });
    const c = new Client(SB);
    await c.init();
    expect(await c.post('/api/auth/sirius', { accessToken: TOKEN })).toEqual({ ok: true });
    expect(calls).toEqual([{ apikey: 'sb_publishable_teste', auth: `Bearer ${TOKEN}` }]);
    const s = await c.get('/api/auth/session');
    expect(s.user.email).toBe('admin@example.com'); // entrou pela caixa liberada, não pelo Gmail
    expect(s.user.mfaPending).toBe(false);
    const log = await env.DB.prepare("SELECT details FROM audit_log WHERE action = 'auth.login' ORDER BY created_at DESC LIMIT 1").first<{ details: string }>();
    expect(JSON.parse(log!.details)).toEqual({ sso: 'sirius' });
  });

  it('recusa token que o Supabase não reconhece', async () => {
    fakeSupabase({});
    const c = new Client(SB);
    await c.init();
    expect(await c.status('POST', '/api/auth/sirius', { accessToken: TOKEN })).toBe(401);
    expect((await c.get('/api/auth/session')).user).toBeNull();
  });

  it('recusa e-mail que o Supabase não confirmou', async () => {
    fakeSupabase({ [TOKEN]: { email: 'admin@example.com', email_confirmed_at: null } });
    const c = new Client(SB);
    await c.init();
    expect(await c.status('POST', '/api/auth/sirius', { accessToken: TOKEN })).toBe(401);
  });

  it('recusa quem não tem caixa liberada e registra a tentativa', async () => {
    fakeSupabase({ [TOKEN]: confirmed('sem.caixa@siriusnode.com.br') });
    const c = new Client(SB);
    await c.init();
    const res = await c.request('POST', '/api/auth/sirius', { accessToken: TOKEN });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('no_mailbox');
    const log = await env.DB.prepare("SELECT details FROM audit_log WHERE action = 'auth.sirius_denied'").first<{ details: string }>();
    expect(JSON.parse(log!.details).email).toBe('sem.caixa@siriusnode.com.br');
    expect((await c.get('/api/auth/session')).user).toBeNull();
  });

  it('e-mail do login igual a uma caixa não basta: só vale a caixa liberada no painel', async () => {
    fakeSupabase({ [TOKEN]: confirmed('admin@example.com') }, {});
    const c = new Client(SB);
    await c.init();
    expect(await c.status('POST', '/api/auth/sirius', { accessToken: TOKEN })).toBe(403);
    expect((await c.get('/api/auth/session')).user).toBeNull();
  });

  it('caixa liberada que não existe no e-mail é recusada', async () => {
    fakeSupabase({ [TOKEN]: confirmed('dono@gmail.com') }, { [ID]: 'fantasma@siriusnode.com.br' });
    const c = new Client(SB);
    await c.init();
    const res = await c.request('POST', '/api/auth/sirius', { accessToken: TOKEN });
    expect(res.status).toBe(403);
    const log = await env.DB.prepare("SELECT details FROM audit_log WHERE action = 'auth.sirius_denied'").first<{ details: string }>();
    expect(JSON.parse(log!.details)).toEqual({ email: 'dono@gmail.com', caixa: 'fantasma@siriusnode.com.br' });
  });

  it('caixa liberada sem conta no e-mail é criada no primeiro acesso (dono vira administrador)', async () => {
    fakeSupabase({ [TOKEN]: confirmed('dono@gmail.com') }, { [ID]: 'novo.dono@example.com' }, 'dono');
    const c = new Client(SB);
    await c.init();
    const res = await c.request('POST', '/api/auth/sirius', { accessToken: TOKEN });
    expect(res.status).toBe(200);
    const u = await env.DB.prepare("SELECT id, role, must_change_password FROM users WHERE email = 'novo.dono@example.com'").first<{ id: number; role: string; must_change_password: number }>();
    expect(u?.role).toBe('admin');
    expect(u?.must_change_password).toBe(0);
    const mb = await env.DB.prepare("SELECT m.kind FROM mailboxes m JOIN mailbox_members x ON x.mailbox_id = m.id WHERE m.address = 'novo.dono@example.com' AND x.user_id = ?").bind(u!.id).first<{ kind: string }>();
    expect(mb?.kind).toBe('personal');
  });

  it('quem não é dono nasce como membro; segundo acesso não cria de novo', async () => {
    fakeSupabase({ [TOKEN]: confirmed('colega@gmail.com') }, { [ID]: 'colega@example.com' }, 'interage');
    for (let i = 0; i < 2; i++) {
      const c = new Client(SB);
      await c.init();
      expect((await c.request('POST', '/api/auth/sirius', { accessToken: TOKEN })).status).toBe(200);
    }
    const rows = await env.DB.prepare("SELECT role FROM users WHERE email = 'colega@example.com'").all<{ role: string }>();
    expect(rows.results.map((r) => r.role)).toEqual(['member']);
  });

  it('caixa já usada como alias de outra caixa não é criada', async () => {
    const adm = new Client(SB);
    await adm.init();
    fakeSupabase({ [TOKEN]: confirmed('x@gmail.com') }, { [ID]: 'admin@example.com' }, 'interage');
    // admin@example.com já é caixa: entra nela (conta existente), sem duplicar.
    const res = await adm.request('POST', '/api/auth/sirius', { accessToken: TOKEN });
    expect(res.status).toBe(200);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'admin@example.com'").first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it('recusa usuário desativado', async () => {
    fakeSupabase({ [TOKEN]: confirmed('dono@gmail.com') }, { [ID]: 'admin@example.com' });
    await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE email = 'admin@example.com'").run();
    const c = new Client(SB);
    await c.init();
    expect(await c.status('POST', '/api/auth/sirius', { accessToken: TOKEN })).toBe(403);
  });

  it('sem configuração do Supabase o login único fica desligado', async () => {
    const calls = fakeSupabase({ [TOKEN]: confirmed('admin@example.com') });
    const c = new Client();
    await c.init();
    expect((await c.get('/api/auth/session')).sirius ?? null).toBeNull();
    expect(await c.status('POST', '/api/auth/sirius', { accessToken: TOKEN })).toBe(401);
    expect(calls).toEqual([]);
  });

  it('a sessão expõe só o endereço e a chave pública', async () => {
    const c = new Client(SB);
    await c.init();
    expect((await c.get('/api/auth/session')).sirius).toEqual({ url: 'https://sb.sirius.test', anonKey: 'sb_publishable_teste' });
  });

  it('o login por senha do próprio e-mail continua valendo como acesso de emergência', async () => {
    const c = new Client(SB);
    await c.init();
    expect(await c.post('/api/auth/login', { email: 'admin@example.com', password: 'correct horse battery' })).toMatchObject({ ok: true });
  });
});
