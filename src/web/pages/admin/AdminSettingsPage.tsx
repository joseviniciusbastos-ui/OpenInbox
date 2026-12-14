import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, Key, Plus, Settings, X } from 'lucide-react';
import { del, get, patch, post } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { useAction, useInvalidate } from '../../lib/hooks';
import { Button, IconButton } from '../../components/ui/button';
import { Field, Input, Select } from '../../components/ui/form';
import { Alert, Card, CardHeader, PageHeader, PageSpinner, StatusPill } from '../../components/ui/misc';
import { ConfirmDialog } from '../../components/ui/overlay';

interface InstanceSettings {
  instanceName: string;
  maxInboundMb: number;
  trashRetentionDays: number;
  spamRetentionDays: number;
  spamPolicy: 'spam' | 'reject' | 'off';
  remoteImages: 'block' | 'allow';
  senderLogos: 'off' | 'on';
  appUrl: string | null;
  version: string;
  keyRotation: boolean;
}

export function AdminSettingsPage() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Configurações" description="Comportamento geral da instância, encaminhamento, remetentes bloqueados e manutenção." />
      <GeneralSettings />
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <ForwardingSettings />
        <BlockedSenders />
        <Suppressions />
        <Maintenance />
      </div>
    </div>
  );
}

// A number input with its unit inside the field: 30 days.
function WithUnit({ unit, children }: { unit: string; children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12.5px] text-faint">{unit}</span>
    </div>
  );
}

function GeneralSettings() {
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => get<InstanceSettings>('/admin/settings') });
  const [s, setS] = useState<InstanceSettings | null>(null);
  const { run, busy } = useAction();
  const invalidate = useInvalidate();
  useEffect(() => {
    if (q.data) setS(q.data);
  }, [q.data]);
  if (!s) return <PageSpinner />;
  const set = <K extends keyof InstanceSettings>(k: K, v: InstanceSettings[K]) => setS({ ...s, [k]: v });
  return (
    <Card>
      <CardHeader icon={<Settings />} title="Geral" />
      <div className="grid gap-x-6 gap-y-[18px] px-5 pt-[18px] pb-5 md:grid-cols-2">
        <Field label="Nome da instância" hint="Exibido no cabeçalho e na página de entrada.">
          <Input value={s.instanceName} onChange={(e) => set('instanceName', e.target.value)} />
        </Field>
        <Field label="Endereço do aplicativo" hint="Usado em URLs de webhook e em links. Definido automaticamente na instalação.">
          <Input value={s.appUrl ?? ''} onChange={(e) => set('appUrl', e.target.value)} placeholder="https://mail.example.com" />
        </Field>
        <Field label="Maior mensagem aceita" hint="O Email Routing permite até 25 MB. E-mails maiores são rejeitados e o remetente é avisado.">
          <Select value={s.maxInboundMb} onChange={(e) => set('maxInboundMb', Number(e.target.value))}>
            {[5, 10, 15, 20, 25].map((n) => (
              <option key={n} value={n}>
                {n} MB
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Falha no SPF / DKIM / DMARC" hint="O que fazer com e-mails que falham na autenticação do remetente.">
          <Select value={s.spamPolicy} onChange={(e) => set('spamPolicy', e.target.value as InstanceSettings['spamPolicy'])}>
            <option value="off">Entregar normalmente</option>
            <option value="spam">Mover para Spam</option>
            <option value="reject">Rejeitar</option>
          </Select>
        </Field>
        <Field label="Esvaziar a Lixeira após" hint="As conversas na Lixeira são excluídas permanentemente depois desta quantidade de dias.">
          <WithUnit unit="dias">
            <Input type="number" min={1} value={s.trashRetentionDays} onChange={(e) => set('trashRetentionDays', Number(e.target.value))} className="pr-12" />
          </WithUnit>
        </Field>
        <Field label="Esvaziar o Spam após" hint="O spam é excluído permanentemente depois desta quantidade de dias.">
          <WithUnit unit="dias">
            <Input type="number" min={1} value={s.spamRetentionDays} onChange={(e) => set('spamRetentionDays', Number(e.target.value))} className="pr-12" />
          </WithUnit>
        </Field>
        <Field label="Imagens remotas nos e-mails" hint="Imagens remotas podem rastrear quando você abre uma mensagem. Os usuários sempre podem carregá-las em cada mensagem.">
          <Select value={s.remoteImages} onChange={(e) => set('remoteImages', e.target.value as InstanceSettings['remoteImages'])}>
            <option value="block">Bloquear até permitir</option>
            <option value="allow">Sempre carregar</option>
          </Select>
        </Field>
        <Field
          label="Logotipos dos remetentes"
          hint="Mostra o logotipo BIMI que um domínio publica ao lado dos seus e-mails, quando o e-mail passa no DMARC e o domínio aplica DMARC. Os logotipos são buscados pelo servidor e não são conferidos com um certificado de marca, então um domínio parecido pode publicar um logotipo parecido."
        >
          <Select value={s.senderLogos} onChange={(e) => set('senderLogos', e.target.value as InstanceSettings['senderLogos'])}>
            <option value="off">Desativado: mostrar iniciais</option>
            <option value="on">Mostrar logotipos dos remetentes</option>
          </Select>
        </Field>
      </div>
      <div className="flex justify-end border-t border-border px-5 py-3">
        <Button
          variant="primary"
          size="sm"
          loading={busy === 'save'}
          onClick={() =>
            run(
              'save',
              async () => {
                const { version: _v, keyRotation: _k, appUrl, ...rest } = s;
                await patch('/admin/settings', { ...rest, ...(appUrl ? { appUrl } : {}) });
                await invalidate(['admin', 'settings'], ['session']);
              },
              'Configurações salvas',
            )
          }
        >
          Salvar alterações
        </Button>
      </div>
    </Card>
  );
}

const row = 'flex items-center gap-2.5 border-b border-border px-5 py-2.5 text-[13px]';

function ForwardingSettings() {
  const q = useQuery({
    queryKey: ['admin', 'forwarding'],
    queryFn: () => get<{ address: string; verified: boolean }[]>('/admin/forwarding'),
    // The owner clicks the verification link in their own mail, then comes back to this tab.
    refetchOnWindowFocus: (query) => !!query.state.data?.some((d) => !d.verified),
  });
  const [email, setEmail] = useState('');
  const { run, busy } = useAction();
  return (
    <Card>
      <CardHeader title="Endereços de encaminhamento" description="Os membros escolhem, nas configurações de e-mail, para qual endereço verificado a caixa deles encaminha." />
      {q.data?.map((d) => (
        <div key={d.address} className={row}>
          <span className="min-w-0 flex-1 truncate">{d.address}</span>
          <StatusPill tone={d.verified ? 'success' : 'warning'}>{d.verified ? 'Verificado' : 'Pendente'}</StatusPill>
          <IconButton label="Remover" onClick={() => run('rm', () => del(`/admin/forwarding/${encodeURIComponent(d.address)}`).then(() => q.refetch()))} icon={<X />} className="h-7 w-7 [&>svg]:h-3.5 [&>svg]:w-3.5" />
        </div>
      ))}
      <form
        className="flex gap-2 px-5 py-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            'add',
            () =>
              post('/admin/forwarding', { email }).then(() => {
                setEmail('');
                q.refetch();
              }),
            'E-mail de verificação enviado',
          );
        }}
      >
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="eu@gmail.com" required aria-label="Endereço de encaminhamento" />
        <Button type="submit" icon={<Plus className="h-3.5 w-3.5" />} loading={busy === 'add'} className="h-9">
          Adicionar
        </Button>
      </form>
      <p className="px-5 pb-4 text-xs text-faint text-pretty">A Cloudflare envia um link de verificação por e-mail a cada endereço. O encaminhamento é gratuito e não consome sua cota de envio.</p>
    </Card>
  );
}

function BlockedSenders() {
  const q = useQuery({ queryKey: ['admin', 'blocked'], queryFn: () => get<{ id: number; pattern: string; address: string | null; created_at: number }[]>('/admin/blocked') });
  const [pattern, setPattern] = useState('');
  const { run } = useAction();
  return (
    <Card>
      <CardHeader title="Remetentes bloqueados" description="Os e-mails destes endereços ou @domínios são rejeitados." />
      <form
        className="flex gap-2 border-b border-border px-5 py-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          run('add', () =>
            post('/admin/blocked', { pattern }).then(() => {
              setPattern('');
              q.refetch();
            }),
          );
        }}
      >
        <Input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="spammer@exemplo.com ou @exemplo.com" required aria-label="Endereço ou domínio a bloquear" />
        <Button type="submit" className="h-9">
          Bloquear
        </Button>
      </form>
      {q.data?.length === 0 && <div className="px-5 py-5 text-center text-[13px] text-muted">Nenhum remetente bloqueado.</div>}
      {q.data?.map((b) => (
        <div key={b.id} className={row}>
          <Ban className="h-3.5 w-3.5 shrink-0 text-faint" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-mono text-[12.5px]">{b.pattern}</span> <span className="text-xs text-faint">{b.address ? `para ${b.address}` : 'para todas as caixas'}</span>
          </span>
          <button type="button" className="text-[12.5px] text-muted hover:text-fg" onClick={() => run('rm', () => del(`/admin/blocked/${b.id}`).then(() => q.refetch()))}>
            Remover
          </button>
        </div>
      ))}
    </Card>
  );
}

function Suppressions() {
  const q = useQuery({ queryKey: ['admin', 'suppressions'], queryFn: () => get<{ address: string; reason: string; detail: string | null; created_at: number }[]>('/admin/suppressions') });
  const { run } = useAction();
  return (
    <Card>
      <CardHeader title="Destinatários suprimidos" description="Endereços que devolveram ou marcaram seus e-mails como spam. Os envios para eles são ignorados, o que protege a reputação do seu remetente." />
      {q.data?.length === 0 && <div className="px-5 py-[22px] text-center text-[13px] text-muted">Nenhum. Os webhooks de entrega adicionam endereços aqui automaticamente.</div>}
      {q.data?.map((s) => (
        <div key={s.address} className={row}>
          <div className="min-w-0 flex-1">
            <div className="truncate">{s.address}</div>
            <div className="truncate text-xs text-muted">
              {s.reason} · {timeAgo(s.created_at)} {s.detail ? `· ${s.detail}` : ''}
            </div>
          </div>
          <button type="button" className="text-[12.5px] text-muted hover:text-fg" onClick={() => run('rm', () => del(`/admin/suppressions/${encodeURIComponent(s.address)}`).then(() => q.refetch()))}>
            Remover
          </button>
        </div>
      ))}
    </Card>
  );
}

function Maintenance() {
  const settings = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => get<InstanceSettings>('/admin/settings') });
  const [confirm, setConfirm] = useState(false);
  const { run, busy } = useAction();
  const code = (t: string) => <code className="rounded bg-surface-2 px-1 font-mono text-[12px] text-fg">{t}</code>;
  const steps: ReactNode[] = [
    <>
      Nas configurações do Worker, adicione a chave atual como um novo segredo {code('ENCRYPTION_KEY_PREVIOUS')}, e então defina {code('ENCRYPTION_KEY')} com um novo valor aleatório.
    </>,
    'Volte aqui e recriptografe tudo com a nova chave.',
    <>Exclua {code('ENCRYPTION_KEY_PREVIOUS')}.</>,
  ];
  return (
    <Card>
      <CardHeader title="Rotação da chave de criptografia" description="As credenciais armazenadas (chaves de provedores, o token da Cloudflare, chaves do R2 e segredos da verificação em duas etapas) são criptografadas com a ENCRYPTION_KEY." />
      <div className="flex flex-col gap-2.5 px-5 py-3.5 text-[13px]">
        {steps.map((t, i) => (
          <div key={i} className="flex gap-2.5">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-semibold text-muted">{i + 1}</span>
            <span className="leading-normal text-muted text-pretty">{t}</span>
          </div>
        ))}
        {settings.data?.keyRotation && <Alert tone="warning">ENCRYPTION_KEY_PREVIOUS está definida: há uma rotação em andamento.</Alert>}
        <div className="mt-1 flex items-center justify-between gap-3">
          <Button size="sm" onClick={() => setConfirm(true)} icon={<Key className="h-3.5 w-3.5" />}>
            Recriptografar agora
          </Button>
          <span className="text-xs text-faint">Sirius E-mail {settings.data?.version}</span>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        icon={<Key />}
        title="Recriptografar com a chave atual?"
        confirmLabel="Recriptografar"
        loading={!!busy}
        onConfirm={() => run('re', () => post('/admin/reencrypt').then(() => setConfirm(false)), 'Segredos recriptografados')}
      >
        Todos os segredos armazenados são descriptografados (com qualquer uma das chaves) e salvos de novo com a ENCRYPTION_KEY. Os e-mails não são afetados.
      </ConfirmDialog>
    </Card>
  );
}
