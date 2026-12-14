// Aviso "um administrador liberou uma caixa para você": o painel pede, o Worker confere no Supabase e envia.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, setupInstance } from '../helpers/client';
import { useFakeApis } from '../helpers/fake';
import { textoAviso } from '../../src/worker/routes/sirius-aviso';

const SB = { SUPABASE_URL: 'https://sb.sirius.test', SUPABASE_ANON_KEY: 'sb_publishable_teste' };
const DONO = '11111111-1111-4111-8111-111111111111';
const ALVO = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'a'.repeat(40);

// Supabase de mentira: o token é do dono (ou de um "interage", conforme o caso).
function fakeSupabase(papel: string, alvo: object | null) {
  const previous = (globalThis.fetch as unknown as { getMockImplementation?: () => typeof fetch | undefined }).getMockImplementation?.() ?? globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    if (req.url === 'https://sb.sirius.test/auth/v1/user') {
      return Response.json({ id: DONO, email: 'dono@gmail.com', email_confirmed_at: '2026-12-01T10:00:00Z', user_metadata: { full_name: 'Dr. José Vinícius' } });
    }
    if (req.url.startsWith('https://sb.sirius.test/rest/v1/perfis')) {
      const q = new URL(req.url).searchParams.get('user_id');
      if (q === `eq.${DONO}`) return Response.json([{ caixa_email: 'admin@example.com', papel }]);
      if (q === `eq.${ALVO}`) return Response.json(alvo ? [alvo] : []);
      return Response.json([]);
    }
    return previous(input as RequestInfo, init);
  });
}

describe('aviso de caixa liberada', () => {
  let fake: ReturnType<typeof useFakeApis>;
  let c: Client;
  beforeEach(async () => {
    fake = useFakeApis();
    const owner = new Client();
    await setupInstance(owner);
    await owner.post('/api/admin/providers', { type: 'resend', config: { apiKey: 're_test_key_123' } });
    c = new Client(SB);
    await c.init();
  });
  afterEach(() => vi.restoreAllMocks());

  const pedir = (corpo: object, origem = 'https://painel.siriusnode.com.br') =>
    c.request('POST', '/api/sirius/aviso-caixa', corpo, { Origin: origem });

  it('o texto diz quem liberou, qual caixa e como entrar', () => {
    const t = textoAviso('Maria', 'Dr. José Vinícius', 'maria@example.com');
    expect(t.assunto).toContain('caixa de e-mail');
    expect(t.texto).toContain('Dr. José Vinícius liberou para você a caixa maria@example.com');
    expect(t.texto).toContain('https://painel.siriusnode.com.br');
  });

  it('dono libera: a pessoa recebe o aviso no e-mail de contato', async () => {
    fakeSupabase('dono', { nome: 'Maria Souza', email: 'maria@gmail.com', caixa_email: 'maria@example.com', ativo: true });
    const res = await pedir({ accessToken: TOKEN, userId: ALVO });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { enviado: boolean }).enviado).toBe(true);
    const out = fake.state.resend.emails[0] as { to: string[]; from: string; subject: string; text: string };
    expect(out.to).toEqual(['Maria Souza <maria@gmail.com>']);
    expect(out.from).toBe('Sirius E-mail <admin@example.com>');
    expect(out.text).toContain('maria@example.com');
  });

  it('quem não é dono nem administrador não avisa ninguém', async () => {
    fakeSupabase('interage', { nome: 'Maria', email: 'maria@gmail.com', caixa_email: 'maria@example.com', ativo: true });
    const res = await pedir({ accessToken: TOKEN, userId: ALVO });
    expect(res.status).toBe(403);
    expect(fake.state.resend.emails).toHaveLength(0);
  });

  it('pessoa sem caixa liberada não recebe nada', async () => {
    fakeSupabase('dono', { nome: 'Maria', email: 'maria@gmail.com', caixa_email: null, ativo: true });
    const res = await pedir({ accessToken: TOKEN, userId: ALVO });
    expect(((await res.json()) as { enviado: boolean }).enviado).toBe(false);
    expect(fake.state.resend.emails).toHaveLength(0);
  });

  it('pedido sem token ou com id inválido é recusado', async () => {
    fakeSupabase('dono', null);
    expect((await pedir({ userId: ALVO })).status).toBe(400);
    expect((await pedir({ accessToken: TOKEN, userId: 'x' })).status).toBe(400);
  });

  it('só o painel do escritório passa pelo CORS', async () => {
    fakeSupabase('dono', null);
    const ok = await c.request('OPTIONS', '/api/sirius/aviso-caixa', undefined, { Origin: 'https://painel.siriusnode.com.br', 'Access-Control-Request-Method': 'POST' });
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://painel.siriusnode.com.br');
    const ruim = await c.request('OPTIONS', '/api/sirius/aviso-caixa', undefined, { Origin: 'https://outro.exemplo', 'Access-Control-Request-Method': 'POST' });
    expect(ruim.headers.get('access-control-allow-origin')).toBeNull();
  });
});
