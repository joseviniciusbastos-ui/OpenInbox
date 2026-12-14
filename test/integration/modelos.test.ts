// Modelos de texto: pessoais e do escritório (compartilhados).
import { beforeEach, describe, expect, it } from 'vitest';
import { Client, setupInstance } from '../helpers/client';
import { useFakeApis } from '../helpers/fake';

describe('modelos de texto', () => {
  let admin: Client;
  let bob: Client;
  beforeEach(async () => {
    useFakeApis();
    admin = new Client();
    await setupInstance(admin);
    const boxes = await admin.get('/api/admin/mailboxes');
    const created = await admin.post('/api/admin/users', { name: 'Bob', role: 'member', newMailbox: { localPart: 'bob', domainId: boxes[0].domainId } });
    bob = new Client();
    await bob.init();
    await bob.post('/api/auth/login', { email: 'bob@example.com', password: created.password });
    await bob.post('/api/account/password', { next: 'bobs new password 1' });
  });

  it('cada pessoa vê só os próprios modelos e os do escritório', async () => {
    const meu = await bob.post('/api/modelos', { name: 'Meu', subject: 'Assunto', html: '<p>Olá</p>' });
    await admin.post('/api/modelos', { name: 'Do escritório', subject: '', html: '<p>Atenciosamente</p>', shared: true });
    await admin.post('/api/modelos', { name: 'Só do admin', html: '<p>x</p>' });
    const deBob = (await bob.get('/api/modelos')).modelos;
    expect(deBob.map((m: { nome: string }) => m.nome)).toEqual(['Do escritório', 'Meu']);
    expect(deBob.find((m: { id: number }) => m.id === meu.id)).toMatchObject({ mine: true, shared: false, html: '<p>Olá</p>' });
    const doAdmin = (await admin.get('/api/modelos')).modelos;
    expect(doAdmin.map((m: { nome: string }) => m.nome)).toEqual(['Do escritório', 'Só do admin']);
  });

  it('membro não cria nem altera modelo do escritório', async () => {
    expect(await bob.status('POST', '/api/modelos', { name: 'X', shared: true })).toBe(403);
    const doEscritorio = await admin.post('/api/modelos', { name: 'Padrão', html: '<p>a</p>', shared: true });
    expect(await bob.status('PUT', `/api/modelos/${doEscritorio.id}`, { name: 'Roubado', html: '<p>b</p>' })).toBe(403);
    expect(await bob.status('DELETE', `/api/modelos/${doEscritorio.id}`)).toBe(403);
    // um modelo pessoal do admin é invisível para o Bob
    const pessoal = await admin.post('/api/modelos', { name: 'Privado', html: '<p>c</p>' });
    expect(await bob.status('PUT', `/api/modelos/${pessoal.id}`, { name: 'Y', html: '' })).toBe(404);
    expect(await bob.status('DELETE', `/api/modelos/${pessoal.id}`)).toBe(404);
  });

  it('a pessoa edita e exclui os próprios', async () => {
    const m = await bob.post('/api/modelos', { name: 'A', html: '<p>1</p>' });
    expect(await bob.status('PUT', `/api/modelos/${m.id}`, { name: 'B', subject: 'S', html: '<p>2</p>' })).toBe(200);
    expect((await bob.get('/api/modelos')).modelos[0]).toMatchObject({ nome: 'B', assunto: 'S', html: '<p>2</p>' });
    expect(await bob.status('PUT', `/api/modelos/${m.id}`, { name: 'B', shared: true })).toBe(403);
    expect(await bob.status('DELETE', `/api/modelos/${m.id}`)).toBe(200);
    expect((await bob.get('/api/modelos')).modelos).toEqual([]);
  });

  it('valida nome e tamanho', async () => {
    expect(await bob.status('POST', '/api/modelos', { name: '   ' })).toBe(400);
    expect(await bob.status('POST', '/api/modelos', { name: 'x'.repeat(81) })).toBe(400);
    expect(await bob.status('POST', '/api/modelos', { name: 'ok', html: 'x'.repeat(100_001) })).toBe(400);
  });

  it('exige login', async () => {
    const anon = new Client();
    await anon.init();
    expect(await anon.status('GET', '/api/modelos')).toBe(401);
  });
});
