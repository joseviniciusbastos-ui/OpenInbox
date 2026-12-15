import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { zipSync } from 'fflate';
import { CalendarClock, Download, FileUp, Funnel, PenLine, Plus, Tag, Trash, Forward } from 'lucide-react';
import { del, get, patch, post, put, api, errorText } from '../../lib/api';
import { useAction, useInvalidate } from '../../lib/hooks';
import { cleanSignature } from '../../lib/sanitize';
import { signatureWithImage } from '../../../shared/signature';
import { cn, downloadBlob } from '../../lib/utils';
import { LABEL_COLORS } from '../../../shared/constants';
import type { Label, Mailbox } from '../../lib/types';
import { Button } from '../../components/ui/button';
import { Checkbox, Field, Input, Select, Switch, Textarea } from '../../components/ui/form';
import { Alert, Card, CardHeader, EmptyState, PageHeader, PageSpinner } from '../../components/ui/misc';
import { Dialog } from '../../components/ui/overlay';
import { labelChip, labelDot } from '../mail/labels';

interface BoxSettings {
  signature: string;
  autoReply: { enabled: boolean; subject: string; body: string; startAt?: number | null; endAt?: number | null } | null;
  forwardTo: string[];
  displayName: string;
  destinations: { address: string; verified: boolean }[];
}

interface Filter {
  id: number;
  name: string;
  conditions: { match?: 'all' | 'any'; from?: string; to?: string; subject?: string; body?: string; hasAttachment?: boolean; isList?: boolean };
  actions: { labelIds?: number[]; folder?: 'inbox' | 'archive' | 'spam' | 'trash'; markRead?: boolean; star?: boolean; forwardTo?: string; neverSpam?: boolean };
  enabled: boolean;
}

export type MailSection = 'signature' | 'auto-reply' | 'forwarding' | 'labels' | 'filters' | 'import-export';

export const MAIL_SECTIONS: { id: MailSection; label: string; description: string }[] = [
  { id: 'signature', label: 'Assinatura', description: 'Seu nome de remetente e a assinatura adicionada às novas mensagens e respostas.' },
  { id: 'auto-reply', label: 'Resposta automática', description: 'Responde automaticamente às mensagens recebidas, por exemplo enquanto você estiver ausente. Cada remetente recebe a resposta no máximo uma vez a cada 4 dias; listas de e-mail nunca recebem.' },
  { id: 'forwarding', label: 'Encaminhamento', description: 'Mantém uma cópia aqui e encaminha cada mensagem para outro endereço. O encaminhamento passa pela Cloudflare e não consome sua cota de envio.' },
  { id: 'labels', label: 'Etiquetas', description: 'Organize as conversas. Os filtros podem aplicar etiquetas automaticamente.' },
  { id: 'filters', label: 'Filtros', description: 'Regras aplicadas às novas mensagens assim que chegam, em ordem.' },
  { id: 'import-export', label: 'Importar e exportar', description: 'Traga mensagens de outra conta como arquivos .eml ou baixe tudo desta caixa em um zip de arquivos .eml.' },
];

// One mail section for one inbox. The inbox comes from ?inbox= so the choice survives switching
// sections.
export function MailboxSettings({ section }: { section: MailSection }) {
  const boxes = useQuery({ queryKey: ['mailboxes'], queryFn: () => get<Mailbox[]>('/mailboxes') });
  const [params, setParams] = useSearchParams();
  const meta = MAIL_SECTIONS.find((s) => s.id === section)!;
  if (boxes.isLoading) return <PageSpinner />;
  if (!boxes.data?.length) return <EmptyState title="Nenhuma caixa">Peça a um administrador para liberar seu acesso a uma caixa.</EmptyState>;
  const box = boxes.data.find((b) => b.id === Number(params.get('inbox'))) ?? boxes.data[0];
  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.label}
        description={meta.description}
        actions={
          boxes.data.length > 1 && (
            <Select value={box.id} onChange={(e) => setParams({ inbox: e.target.value }, { replace: true })} className="min-w-64" aria-label="Caixa">
              {boxes.data.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.address}
                </option>
              ))}
            </Select>
          )
        }
      />
      {section === 'signature' && <Signature box={box} key={box.id} />}
      {section === 'auto-reply' && <AutoReply box={box} key={box.id} />}
      {section === 'forwarding' && <Forwarding box={box} key={box.id} />}
      {section === 'labels' && <Labels box={box} key={box.id} />}
      {section === 'filters' && <Filters box={box} key={box.id} />}
      {section === 'import-export' && <ImportExport box={box} key={box.id} />}
    </div>
  );
}

function useBoxSettings(box: Mailbox, watchPending = false) {
  const q = useQuery({
    queryKey: ['box-settings', box.id],
    queryFn: () => get<BoxSettings>(`/mailboxes/${box.id}/settings`),
    // Forwarding: the owner of a new address clicks the verification link in another tab or app.
    refetchOnWindowFocus: watchPending ? (query) => !!query.state.data?.destinations.some((d) => !d.verified) : false,
  });
  const [s, setS] = useState<BoxSettings | null>(null);
  const { run, busy } = useAction();
  const invalidate = useInvalidate();
  useEffect(() => {
    if (q.data) setS(q.data);
  }, [q.data]);
  const save = (key: string, body: Partial<BoxSettings>, msg: string) =>
    run(key, () => patch(`/mailboxes/${box.id}/settings`, body).then(() => invalidate(['box-settings', box.id], ['mailboxes'])), msg);
  return { s, setS, save, busy };
}

function Signature({ box }: { box: Mailbox }) {
  const { s, setS, save, busy } = useBoxSettings(box);
  if (!s) return <PageSpinner />;
  return (
    <Card>
      <CardHeader icon={<PenLine className="h-5 w-5" />} title="Nome e assinatura" description={box.canSend ? undefined : 'Você pode ler esta caixa, mas não pode enviar por ela.'} />
      <div className="space-y-4 p-5">
        <Field label="Nome do remetente">
          <Input value={s.displayName} onChange={(e) => setS({ ...s, displayName: e.target.value })} disabled={!box.canSend} />
        </Field>
        <Field label="Assinatura" hint="Texto simples ou HTML, como uma assinatura de um gerador. Tabelas, imagens, links e estilos são mantidos; scripts e posicionamento são removidos.">
          <Textarea value={s.signature} onChange={(e) => setS({ ...s, signature: e.target.value })} rows={4} className="font-mono text-[13px]" disabled={!box.canSend} />
        </Field>
        {s.signature && (
          <div>
            <div className="mb-1.5 text-[12.5px] font-medium">Pré-visualização</div>
            <div className="rounded-lg border border-border bg-surface-2 p-3 text-[13px]" dangerouslySetInnerHTML={{ __html: cleanSignature(s.signature) }} />
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="primary" disabled={!box.canSend} loading={busy === 'sig'} onClick={() => save('sig', { displayName: s.displayName, signature: cleanSignature(s.signature) }, 'Salvo')}>
            Salvar nome e texto
          </Button>
        </div>
      </div>
      <SignatureImageEditor box={box} text={s.signature} displayName={s.displayName} />
    </Card>
  );
}

// Reduz a imagem escolhida para caber na assinatura (até 600 px de largura e uns 200 KB): PNG se couber (logos com fundo transparente), senão JPG.
async function prepararImagem(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Escolha uma imagem PNG, JPG, WebP ou GIF.');
  if (file.type === 'image/gif') {
    // GIF animado não pode ser reduzido aqui sem perder o movimento: vai como está, se couber.
    if (file.size > 200_000) throw new Error('O GIF passa de 200 KB. Reduza o tamanho ou o número de quadros e tente de novo.');
    return await new Promise<string>((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => no(new Error('Não foi possível ler o GIF.'));
      r.readAsDataURL(file);
    });
  }
  const bmp = await createImageBitmap(file);
  const limite = 270_000; // base64 de ~200 KB
  for (let largura = Math.min(600, bmp.width); largura >= 160; largura = Math.round(largura * 0.8)) {
    const c = document.createElement('canvas');
    c.width = largura;
    c.height = Math.round((bmp.height * largura) / bmp.width);
    const ctx = c.getContext('2d')!;
    if (file.type !== 'image/jpeg') {
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const png = c.toDataURL('image/png');
      if (png.length <= limite) return png;
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    for (let q = 0.9; q >= 0.5; q -= 0.1) {
      const jpg = c.toDataURL('image/jpeg', q);
      if (jpg.length <= limite) return jpg;
    }
  }
  throw new Error('Não consegui reduzir a imagem o bastante. Escolha uma mais simples.');
}

// Imagem da assinatura: escolher o arquivo, posição, tamanho e texto alternativo, e uma simulação de como o e-mail chega para quem recebe.
function SignatureImageEditor({ box, text, displayName }: { box: Mailbox; text: string; displayName: string }) {
  const atual = box.signatureImage ?? null;
  const [novo, setNovo] = useState<string | null>(null); // imagem escolhida e ainda não enviada
  const [remover, setRemover] = useState(false);
  const [position, setPosition] = useState<'above' | 'below'>(atual?.position ?? 'below');
  const [width, setWidth] = useState(atual?.width ?? 300);
  const [alt, setAlt] = useState(atual?.alt ?? '');
  const [bloqueada, setBloqueada] = useState(false);
  const [erro, setErro] = useState('');
  const arquivo = useRef<HTMLInputElement>(null);
  const { run, busy } = useAction();
  const invalidate = useInvalidate();
  const url = remover ? null : (novo ?? atual?.url ?? null);
  const mudou = novo !== null || remover || (atual !== null && (position !== atual.position || width !== atual.width || alt !== atual.alt));

  const escolher = async (file: File | undefined) => {
    if (!file) return;
    setErro('');
    try {
      setNovo(await prepararImagem(file));
      setRemover(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível usar esta imagem.');
    }
  };
  const salvar = () =>
    run(
      'sigimg',
      async () => {
        if (remover) await del(`/mailboxes/${box.id}/signature-image`);
        else if (novo) await put(`/mailboxes/${box.id}/signature-image`, { data: novo, position, width, alt });
        else await patch(`/mailboxes/${box.id}/signature-image`, { position, width, alt });
        setNovo(null);
        setRemover(false);
        await invalidate(['mailboxes'], ['box-settings', box.id]);
      },
      'Imagem da assinatura salva',
    );

  // Simulação: o mesmo HTML que o e-mail vai montar, num cartão que imita uma mensagem recebida.
  const textoLimpo = cleanSignature(text);
  const blocoImagem = !url
    ? null
    : bloqueada
      ? `<p><span style="display:inline-block;border:1px dashed #9aa4b2;padding:10px 14px;color:#6b7684;font-size:12px">${(alt || 'Imagem bloqueada').replace(/</g, '&lt;')}</span></p>`
      : null;
  const html = bloqueada
    ? position === 'above'
      ? `${blocoImagem ?? ''}${textoLimpo}`
      : `${textoLimpo}${blocoImagem ?? ''}`
    : cleanSignature(signatureWithImage(textoLimpo, url ? { url, position, width, alt } : null));
  const nomeRemetente = displayName || box.displayName || box.address;

  return (
    <div className="space-y-4 border-t border-border p-5">
      <div>
        <h4 className="text-[14px] font-bold">Imagem da assinatura</h4>
        <p className="text-[12.5px] text-muted">Logo, assinatura escaneada, cartão de visita ou um GIF animado. Até 600 px de largura e 200 KB; PNG e JPG o e-mail reduz sozinho, GIF precisa já estar pequeno. Quem receber vê a imagem por um link público (se o programa de e-mail dele deixar carregar imagens).</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button variant="secondary" disabled={!box.canSend} onClick={() => arquivo.current?.click()}>
          <FileUp className="h-4 w-4" /> {url ? 'Trocar a imagem' : 'Escolher a imagem'}
        </Button>
        {url && (
          <Button variant="ghost" disabled={!box.canSend} onClick={() => { setRemover(true); setNovo(null); }}>
            <Trash className="h-4 w-4" /> Remover
          </Button>
        )}
        <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ''; }} />
        {erro && <span role="alert" className="text-[13px] font-bold text-danger">{erro}</span>}
      </div>
      {url && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Posição">
            <Select value={position} onChange={(e) => setPosition(e.target.value as 'above' | 'below')} disabled={!box.canSend}>
              <option value="below">Abaixo do texto</option>
              <option value="above">Acima do texto</option>
            </Select>
          </Field>
          <Field label={`Largura: ${width} px`}>
            <input type="range" min={80} max={600} step={10} value={width} onChange={(e) => setWidth(Number(e.target.value))} disabled={!box.canSend} className="h-10 w-full" aria-label="Largura da imagem" />
          </Field>
          <Field label="Texto alternativo" hint="Aparece quando a imagem é bloqueada.">
            <Input value={alt} maxLength={160} onChange={(e) => setAlt(e.target.value)} placeholder="Ex.: Dr. José Vinícius, OAB/DF 69.309" disabled={!box.canSend} />
          </Field>
        </div>
      )}
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12.5px] font-bold">Simulação: como vai aparecer no e-mail de quem recebe</div>
          <div role="group" aria-label="Imagens no programa de e-mail" className="flex gap-1.5">
            <button type="button" aria-pressed={!bloqueada} onClick={() => setBloqueada(false)} className={cn('min-h-[34px] rounded-full border-2 px-3 text-[12.5px] font-bold', !bloqueada ? 'border-primary bg-primary-soft' : 'border-border')}>Imagens liberadas</button>
            <button type="button" aria-pressed={bloqueada} onClick={() => setBloqueada(true)} className={cn('min-h-[34px] rounded-full border-2 px-3 text-[12.5px] font-bold', bloqueada ? 'border-primary bg-primary-soft' : 'border-border')}>Imagens bloqueadas</button>
          </div>
        </div>
        {/* Cartão sempre claro e com texto escuro, como a maioria dos programas de e-mail mostra a mensagem. */}
        <div className="rounded-xl border border-border bg-white p-4 text-[13.5px] text-[#1f2a37] shadow-card">
          <div className="mb-3 border-b border-[#e5e7eb] pb-2 text-[12.5px] text-[#54606f]">
            <div><b className="text-[#1f2a37]">De:</b> {nomeRemetente} &lt;{box.address}&gt;</div>
            <div><b className="text-[#1f2a37]">Para:</b> cliente@exemplo.com.br</div>
            <div><b className="text-[#1f2a37]">Assunto:</b> Exemplo de mensagem</div>
          </div>
          <p>Prezado(a),</p>
          <p className="mt-2">Segue a resposta que combinamos. Fico à disposição para qualquer dúvida.</p>
          <p className="mt-2">Atenciosamente,</p>
          <div className="mt-2 border-t border-[#e5e7eb] pt-2" dangerouslySetInnerHTML={{ __html: html || '<span style="color:#9aa4b2">(sem assinatura)</span>' }} />
        </div>
      </div>
      <div className="flex justify-end gap-2.5">
        <Button variant="primary" disabled={!box.canSend || !mudou} loading={busy === 'sigimg'} onClick={salvar}>Salvar imagem</Button>
      </div>
    </div>
  );
}

function AutoReply({ box }: { box: Mailbox }) {
  const { s, setS, save, busy } = useBoxSettings(box);
  if (!s) return <PageSpinner />;
  const reply = s.autoReply ?? { enabled: false, subject: '', body: '' };
  const toLocal = (ms?: number | null) => (ms ? new Date(ms - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
  return (
    <Card>
      <CardHeader
        icon={<CalendarClock className="h-5 w-5" />}
        title="Enviar resposta automática"
        description={reply.enabled ? 'Ativada. Salve para aplicar as alterações.' : 'Desativada'}
        action={<Switch checked={reply.enabled} onChange={(v) => setS({ ...s, autoReply: { ...reply, enabled: v } })} disabled={!box.canSend} label="Resposta automática" />}
      />
      <div className="space-y-4 p-5">
        <Field label="Assunto" hint="Deixe em branco para usar “Re: <assunto da mensagem recebida>”.">
          <Input value={reply.subject} onChange={(e) => setS({ ...s, autoReply: { ...reply, subject: e.target.value } })} />
        </Field>
        <Field label="Mensagem">
          <Textarea value={reply.body} onChange={(e) => setS({ ...s, autoReply: { ...reply, body: e.target.value } })} rows={4} placeholder="Obrigado pela mensagem. Estou ausente até segunda-feira e responderei assim que voltar." />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Início (opcional)">
            <Input type="datetime-local" value={toLocal(reply.startAt)} onChange={(e) => setS({ ...s, autoReply: { ...reply, startAt: e.target.value ? new Date(e.target.value).getTime() : null } })} />
          </Field>
          <Field label="Fim (opcional)">
            <Input type="datetime-local" value={toLocal(reply.endAt)} onChange={(e) => setS({ ...s, autoReply: { ...reply, endAt: e.target.value ? new Date(e.target.value).getTime() : null } })} />
          </Field>
        </div>
        <p className="text-xs text-muted">As respostas automáticas são enviadas pelo seu provedor de envio e contam para os limites dele.</p>
        <div className="flex justify-end">
          <Button variant="primary" disabled={!box.canSend} loading={busy === 'auto'} onClick={() => save('auto', { autoReply: { ...reply, body: reply.body } }, reply.enabled ? 'Resposta automática ativada' : 'Salvo')}>
            Salvar
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Forwarding({ box }: { box: Mailbox }) {
  const { s, setS, save, busy } = useBoxSettings(box, true);
  if (!s) return <PageSpinner />;
  return (
    <Card>
      <CardHeader icon={<Forward className="h-5 w-5" />} title="Encaminhar uma cópia para" />
      <div className="space-y-3 p-5">
        {s.destinations.length === 0 ? (
          <Alert tone="neutral">Ainda não há endereços de encaminhamento. Um administrador os adiciona e verifica em Administração → Configurações → Endereços de encaminhamento.</Alert>
        ) : (
          s.destinations.map((d) => (
            <Checkbox
              key={d.address}
              disabled={!d.verified}
              label={d.address}
              hint={d.verified ? undefined : 'Aguardando o titular clicar no link de verificação'}
              checked={s.forwardTo.includes(d.address)}
              onChange={(v) => setS({ ...s, forwardTo: v ? [...s.forwardTo, d.address] : s.forwardTo.filter((x) => x !== d.address) })}
            />
          ))
        )}
        {s.destinations.length > 0 && (
          <div className="flex justify-end">
            <Button variant="primary" disabled={!box.canSend} loading={busy === 'fwd'} onClick={() => save('fwd', { forwardTo: s.forwardTo }, 'Encaminhamento salvo')}>
              Salvar
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Labels({ box }: { box: Mailbox }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>('blue');
  const [editing, setEditing] = useState<Label | null>(null);
  const { run } = useAction();
  const invalidate = useInvalidate();
  const refresh = () => invalidate(['mailboxes'], ['threads']);
  return (
    <Card>
      <CardHeader icon={<Tag className="h-5 w-5" />} title="Suas etiquetas" description="Clique em uma etiqueta para renomeá-la, mudar a cor ou excluí-la." />
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          {box.labels.length === 0 && <span className="text-[13px] text-muted">Ainda não há etiquetas.</span>}
          {box.labels.map((l) => (
            <button key={l.id} type="button" onClick={() => setEditing(l)} className="label-chip rounded-md px-2.5 py-1 text-xs font-medium" style={labelChip(l.color)}>
              {l.name}
            </button>
          ))}
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run('add', () => post(`/mailboxes/${box.id}/labels`, { name, color }).then(() => { setName(''); refresh(); }), 'Etiqueta criada');
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova etiqueta" required className="max-w-56" />
          <ColorPicker value={color} onChange={setColor} />
          <Button type="submit" icon={<Plus className="h-4 w-4" />}>
            Adicionar
          </Button>
        </form>
      </div>
      {editing && (
        <Dialog
          open
          onClose={() => setEditing(null)}
          title="Editar etiqueta"
          size="sm"
          footer={
            <>
              <Button variant="ghost" icon={<Trash className="h-4 w-4" />} onClick={() => run('del', () => del(`/labels/${editing.id}`).then(() => { setEditing(null); refresh(); }), 'Etiqueta excluída')}>
                Excluir
              </Button>
              <Button variant="primary" onClick={() => run('save', () => patch(`/labels/${editing.id}`, { name: editing.name, color: editing.color }).then(() => { setEditing(null); refresh(); }), 'Salvo')}>
                Salvar
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <ColorPicker value={editing.color} onChange={(c) => setEditing({ ...editing, color: c })} />
          </div>
        </Dialog>
      )}
    </Card>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      {LABEL_COLORS.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-label={c} className={cn('h-6 w-6 rounded-full ring-2 ring-offset-2 ring-offset-surface', value === c ? 'ring-fg' : 'ring-transparent')} style={labelDot(c)} />
      ))}
    </div>
  );
}

function Filters({ box }: { box: Mailbox }) {
  const q = useQuery({ queryKey: ['filters', box.id], queryFn: () => get<Filter[]>(`/mailboxes/${box.id}/filters`) });
  const [editing, setEditing] = useState<Partial<Filter> | null>(null);
  const { run } = useAction();
  const describe = (f: Filter) => {
    const c = f.conditions;
    const conds = [c.from && `remetente contém “${c.from}”`, c.to && `destinatário contém “${c.to}”`, c.subject && `assunto contém “${c.subject}”`, c.body && `corpo contém “${c.body}”`, c.hasAttachment && 'tem anexo', c.isList && 'é de lista de e-mail']
      .filter(Boolean)
      .join(c.match === 'any' ? ' ou ' : ' e ');
    const a = f.actions;
    const acts = [
      a.labelIds?.length && `etiquetar ${a.labelIds.map((id) => box.labels.find((l) => l.id === id)?.name).filter(Boolean).join(', ')}`,
      a.folder && `mover para ${a.folder}`,
      a.markRead && 'marcar como lida',
      a.star && 'marcar com estrela',
      a.neverSpam && 'nunca enviar para spam',
      a.forwardTo && `encaminhar para ${a.forwardTo}`,
    ]
      .filter(Boolean)
      .join(', ');
    return `Se ${conds || '…'} → ${acts || '…'}`;
  };
  return (
    <Card>
      <CardHeader icon={<Funnel className="h-5 w-5" />} title="Regras" action={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ conditions: { match: 'all' }, actions: {}, enabled: true, name: '' })}>Novo filtro</Button>} />
      <div className="divide-y divide-border">
        {q.data?.length === 0 && <div className="px-5 py-4 text-[13px] text-muted">Ainda não há filtros.</div>}
        {q.data?.map((f) => (
          <div key={f.id} className="flex items-center gap-3 px-5 py-3">
            <Switch checked={f.enabled} onChange={(v) => run('t', () => put(`/filters/${f.id}`, { ...f, enabled: v }).then(() => q.refetch()))} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{f.name || 'Filtro sem nome'}</div>
              <div className="truncate text-xs text-muted">{describe(f)}</div>
            </div>
            <Button size="xs" variant="ghost" onClick={() => setEditing(f)}>
              Editar
            </Button>
            <Button size="xs" variant="ghost" icon={<Trash className="h-3.5 w-3.5" />} onClick={() => run('d', () => del(`/filters/${f.id}`).then(() => q.refetch()))} />
          </div>
        ))}
      </div>
      {editing && <FilterDialog box={box} filter={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); q.refetch(); }} />}
    </Card>
  );
}

function FilterDialog({ box, filter, onClose, onSaved }: { box: Mailbox; filter: Partial<Filter>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<Filter>>(filter);
  const { run, busy } = useAction();
  const c = f.conditions ?? {};
  const a = f.actions ?? {};
  const setC = (patch: Partial<Filter['conditions']>) => setF({ ...f, conditions: { ...c, ...patch } });
  const setA = (patch: Partial<Filter['actions']>) => setF({ ...f, actions: { ...a, ...patch } });
  const save = () => run('save', () => (f.id ? put(`/filters/${f.id}`, f) : post(`/mailboxes/${box.id}/filters`, f)).then(onSaved), 'Filtro salvo');
  return (
    <Dialog open onClose={onClose} title={f.id ? 'Editar filtro' : 'Novo filtro'} size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={!!busy} onClick={save}>Salvar filtro</Button></>}>
      <div className="space-y-5">
        <Field label="Nome">
          <Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Recibos" />
        </Field>
        <div className="space-y-3 rounded-lg border border-border p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            Quando a mensagem corresponder a
            <Select value={c.match ?? 'all'} onChange={(e) => setC({ match: e.target.value as 'all' | 'any' })} className="h-8 w-auto">
              <option value="all">todos</option>
              <option value="any">qualquer um</option>
            </Select>
            destes critérios:
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Remetente contém"><Input value={c.from ?? ''} onChange={(e) => setC({ from: e.target.value || undefined })} /></Field>
            <Field label="Destinatário contém"><Input value={c.to ?? ''} onChange={(e) => setC({ to: e.target.value || undefined })} /></Field>
            <Field label="Assunto contém"><Input value={c.subject ?? ''} onChange={(e) => setC({ subject: e.target.value || undefined })} /></Field>
            <Field label="Corpo contém"><Input value={c.body ?? ''} onChange={(e) => setC({ body: e.target.value || undefined })} /></Field>
          </div>
          <div className="flex flex-wrap gap-5">
            <Checkbox label="Tem anexos" checked={!!c.hasAttachment} onChange={(v) => setC({ hasAttachment: v || undefined })} />
            <Checkbox label="É de uma lista de e-mail" checked={!!c.isList} onChange={(v) => setC({ isList: v || undefined })} />
          </div>
        </div>
        <div className="space-y-3 rounded-lg border border-border p-4">
          <div className="text-[13px] font-medium">Fazer o seguinte:</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mover para">
              <Select value={a.folder ?? ''} onChange={(e) => setA({ folder: (e.target.value || undefined) as Filter['actions']['folder'] })}>
                <option value="">Manter na Caixa de entrada</option>
                <option value="archive">Arquivados (pular a caixa de entrada)</option>
                <option value="spam">Spam</option>
                <option value="trash">Lixeira</option>
              </Select>
            </Field>
            <Field label="Aplicar etiqueta">
              <Select value={a.labelIds?.[0] ?? ''} onChange={(e) => setA({ labelIds: e.target.value ? [Number(e.target.value)] : undefined })}>
                <option value="">Nenhuma</option>
                {box.labels.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-5">
            <Checkbox label="Marcar como lida" checked={!!a.markRead} onChange={(v) => setA({ markRead: v || undefined })} />
            <Checkbox label="Marcar com estrela" checked={!!a.star} onChange={(v) => setA({ star: v || undefined })} />
            <Checkbox label="Nunca enviar para spam" checked={!!a.neverSpam} onChange={(v) => setA({ neverSpam: v || undefined })} />
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function ImportExport({ box }: { box: Mailbox }) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState('');
  const invalidate = useInvalidate();

  const importFiles = async (files: FileList) => {
    setError('');
    let done = 0;
    let dupes = 0;
    for (const file of Array.from(files)) {
      setProgress(`Importando ${done + 1} de ${files.length}…`);
      try {
        const r = await api<{ status: string }>(`/mailboxes/${box.id}/import`, { raw: file, headers: { 'Content-Type': 'message/rfc822' } });
        if (r.status === 'duplicate') dupes++;
      } catch (e) {
        setError(`${file.name}: ${errorText(e)}`);
      }
      done++;
    }
    setProgress(`${done - dupes} ${done - dupes === 1 ? 'mensagem importada' : 'mensagens importadas'}${dupes ? ` (${dupes} já ${dupes === 1 ? 'existia' : 'existiam'})` : ''} para Arquivados.`);
    invalidate(['threads'], ['mailboxes']);
  };

  const exportAll = async () => {
    setError('');
    const files: Record<string, Uint8Array> = {};
    let after = 0;
    let count = 0;
    try {
      for (;;) {
        const page = await get<{ messages: { id: number; subject: string; sent_at: number }[]; next: number | null }>(`/mailboxes/${box.id}/export?after=${after}`);
        for (const m of page.messages) {
          setProgress(`Baixando a mensagem ${++count}…`);
          const res = await fetch(`/api/messages/${m.id}/raw`, { credentials: 'same-origin' });
          if (!res.ok) continue;
          const date = new Date(m.sent_at).toISOString().slice(0, 10);
          const name = `${date}-${m.id}-${(m.subject || 'message').replace(/[^\w -]+/g, '').trim().slice(0, 50)}.eml`;
          files[name] = new Uint8Array(await res.arrayBuffer());
        }
        if (!page.next) break;
        after = page.next;
      }
      setProgress('Criando o zip…');
      const zip = zipSync(files, { level: 6 });
      downloadBlob(new Blob([zip as BlobPart], { type: 'application/zip' }), `${box.address}-${new Date().toISOString().slice(0, 10)}.zip`);
      setProgress(`${count} ${count === 1 ? 'mensagem exportada' : 'mensagens exportadas'}.`);
    } catch (e) {
      setError(errorText(e));
      setProgress(null);
    }
  };

  return (
    <Card>
      <CardHeader icon={<Download className="h-5 w-5" />} title="Suas mensagens como arquivos .eml" description="As mensagens importadas vão para Arquivados." />
      <div className="space-y-4 p-5">
        {error && <Alert tone="danger">{error}</Alert>}
        {progress && <Alert tone="neutral">{progress}</Alert>}
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-2 px-3.5 py-2 text-sm font-medium hover:bg-surface-3">
            <FileUp className="h-4 w-4" /> Importar arquivos .eml
            <input type="file" accept=".eml,message/rfc822" multiple hidden onChange={(e) => e.target.files && importFiles(e.target.files)} />
          </label>
          <Button icon={<Download className="h-4 w-4" />} onClick={exportAll}>
            Exportar como zip
          </Button>
        </div>
        <p className="text-xs text-muted">A exportação roda no seu navegador, uma mensagem por vez, então funciona no plano gratuito para caixas de qualquer tamanho.</p>
      </div>
    </Card>
  );
}
