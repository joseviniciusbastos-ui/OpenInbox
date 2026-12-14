// Avisos do sistema (sem caixa, sem conversa): mensagens curtas enviadas pelo provedor de envio, como o aviso
// de que um administrador liberou uma caixa para a pessoa. Não ficam gravadas em nenhuma caixa.
import type { Env } from '../env';
import { buildMime } from '../mail/mime';
import { domainOf } from '../mail/address';
import { newMessageId } from '../mail/threading';
import { adapterFor } from '../providers';
import { providerCandidates } from './send';
import { ProviderError, type OutgoingMessage } from '../providers/types';
import { errorMessage } from '../lib/errors';

export interface Aviso {
  de: { name: string; address: string };
  para: { name: string; address: string };
  assunto: string;
  texto: string;
}

export async function enviarAviso(env: Env, a: Aviso): Promise<{ enviado: boolean; motivo?: string }> {
  let candidatos;
  try {
    candidatos = await providerCandidates(env.DB, domainOf(a.de.address));
  } catch (e) {
    return { enviado: false, motivo: errorMessage(e) };
  }
  const messageId = newMessageId(domainOf(a.de.address));
  const headers = { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' };
  const base = { from: a.de, to: [a.para], cc: [], subject: a.assunto, text: a.texto, messageId, inReplyTo: null, references: [messageId], date: new Date(), headers, attachments: [] };
  const raw = buildMime(base);
  const msg: OutgoingMessage = { from: a.de, to: [a.para], cc: [], bcc: [], subject: a.assunto, text: a.texto, html: null, messageId, inReplyTo: null, references: [messageId], headers, attachments: [], raw };
  let motivo = 'Nenhum provedor de envio conseguiu enviar.';
  for (const p of candidatos) {
    try {
      await (await adapterFor(env, p)).send(msg);
      return { enviado: true };
    } catch (e) {
      motivo = errorMessage(e);
      if (!(e instanceof ProviderError) || !e.retryable) break;
    }
  }
  return { enviado: false, motivo };
}
