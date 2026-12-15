// First-run setup API. Every endpoint here stops working once the instance is claimed.
import { Hono } from 'hono';
import type { AppBindings } from '../types';
import { body } from '../lib/validate';
import { claimSchema, setupTokenSchema } from '../../shared/schemas';
import { isSetupComplete, loadSettings } from '../db/settings';
import { conflict, HttpError } from '../lib/errors';
import { safeEqual } from '../lib/crypto';
import { connectToken, keyState, setupStatus } from '../services/setup';
import { claimInstance } from '../services/users';
import { inspectZone } from '../services/domains';
import { cfFromEnv } from '../cloudflare/client';
import { createSession } from '../auth/session';
import { assertNotLimited, clientIpKey, KEY_CHECK_PER_IP, recordFailure } from '../auth/rate-limit';
import { clientIp } from '../auth/middleware';

export const setup = new Hono<AppBindings>();

setup.use('*', async (c, next) => {
  if (await isSetupComplete(c.env.DB)) throw conflict('Esta instalação já foi configurada.', 'already_setup');
  return next();
});

setup.get('/status', async (c) => {
  const status = await setupStatus(c.env, new URL(c.req.url).host, c.req.query('refresh') === '1');
  return c.json(status);
});

// Returns the generated recovery key (ENCRYPTION_KEY) when connecting the token created one. This
// is the only time it is shown.
setup.post('/token', async (c) => {
  const { token, newKey } = await body(c, setupTokenSchema);
  const { recoveryKey } = await connectToken(c.env, new URL(c.req.url).host, token, newKey);
  return c.json({ ok: true, recoveryKey });
});

setup.get('/zones/:zoneId', async (c) => {
  const settings = await loadSettings(c.env.DB, true);
  const cf = await cfFromEnv(c.env, settings);
  if (!cf) throw new HttpError(409, 'no_cf_token', 'Conecte antes um token da Cloudflare.');
  return c.json(await inspectZone(cf, c.req.param('zoneId'), settings.cfWorkerName));
});

setup.post('/claim', async (c) => {
  const input = await body(c, claimSchema);
  const ip = clientIp(c);
  await assertNotLimited(c.env.DB, clientIpKey('setup', ip), KEY_CHECK_PER_IP);
  const settings = await loadSettings(c.env.DB, true);
  const state = await keyState(c.env, settings);
  if (state === 'missing') throw new HttpError(409, 'no_key', 'Conecte antes a Cloudflare: é isso que cria a sua chave de recuperação.');
  if (state === 'activating') throw new HttpError(409, 'key_pending', 'A chave de recuperação ainda está sendo salva no Worker. Tente de novo em alguns segundos.');
  if (!(await safeEqual(input.setupKey.trim(), c.env.ENCRYPTION_KEY ?? ''))) {
    await recordFailure(c.env.DB, clientIpKey('setup', ip), KEY_CHECK_PER_IP);
    throw new HttpError(403, 'bad_setup_key', state === 'generated' ? 'Essa não é a chave de recuperação mostrada na instalação.' : 'Essa não é a ENCRYPTION_KEY desta instalação.');
  }
  if (!settings.cfWorkerName) throw new HttpError(409, 'worker_unknown', 'Conclua antes as verificações acima.');
  const cf = await cfFromEnv(c.env, settings);
  if (!cf) throw new HttpError(409, 'no_cf_token', 'Conecte antes um token da Cloudflare.');
  const inspection = await inspectZone(cf, input.zoneId, settings.cfWorkerName);
  if (inspection.mxState === 'other' && !input.replaceMx) {
    throw new HttpError(409, 'mx_conflict', `${inspection.name} já recebe e-mail em outro lugar. Confirme que o Sirius E-mail deve assumir o e-mail dele.`, {
      mx: inspection.mx,
    });
  }
  const origin = new URL(c.req.url).origin;
  const { userId, domainId } = await claimInstance(c.env, cf, input, origin, ip);
  await createSession(c, userId);
  return c.json({ ok: true, domainId });
});
