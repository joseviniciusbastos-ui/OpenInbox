import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, CircleCheck, CircleDashed, CircleX, Ellipsis, ExternalLink, Globe, ImageUp, ListChecks, LoaderCircle, Lock, Plus, RefreshCw, RotateCw, Trash2, TriangleAlert, Wrench, X } from 'lucide-react';
import { del, get, patch, post, put, errorText } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { useAction, useInvalidate } from '../../lib/hooks';
import { cn } from '../../lib/utils';
import { runDomainSetup } from '../../lib/domain-setup';
import { PROVIDER_INFO } from '../../../shared/constants';
import type { DomainInfo, DomainSetupStep, MailboxAdmin, ProviderInfo, SenderLogo, ZoneInspection } from '../../lib/types';
import { Button, IconButton } from '../../components/ui/button';
import { Checkbox, Field, Input, Select } from '../../components/ui/form';
import { Alert, Card, EmptyState, IconTile, PageHeader, PageSpinner } from '../../components/ui/misc';
import { ConfirmDialog, Dialog, Menu, MenuItem } from '../../components/ui/overlay';

export function DomainsPage() {
  const domains = useQuery({ queryKey: ['admin', 'domains'], queryFn: () => get<DomainInfo[]>('/admin/domains') });
  const mailboxes = useQuery({ queryKey: ['admin', 'mailboxes'], queryFn: () => get<MailboxAdmin[]>('/admin/mailboxes') });
  const providers = useQuery({ queryKey: ['admin', 'providers'], queryFn: () => get<ProviderInfo[]>('/admin/providers') });
  const [adding, setAdding] = useState(false);
  const invalidate = useInvalidate();
  const refresh = () => invalidate(['admin', 'domains'], ['admin', 'overview'], ['admin', 'providers']);
  if (domains.isLoading) return <PageSpinner />;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Domínios"
        description="Domínios da sua conta da Cloudflare que recebem e-mails aqui. Tudo é configurado pela API da Cloudflare, e você pode repetir ou reparar a instalação por esta página a qualquer momento."
        actions={
          <Button variant="primary" icon={<Plus className="h-[15px] w-[15px]" />} onClick={() => setAdding(true)}>
            Adicionar um domínio
          </Button>
        }
      />
      {domains.data?.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Globe />}
            title="Nenhum domínio ainda"
            action={
              <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAdding(true)}>
                Adicionar um domínio
              </Button>
            }
          >
            Adicione um domínio da sua conta da Cloudflare para começar a receber e-mails.
          </EmptyState>
        </Card>
      ) : (
        domains.data?.map((d) => <DomainCard key={d.id} domain={d} mailboxes={mailboxes.data ?? []} providers={providers.data ?? []} onChanged={refresh} />)
      )}
      {adding && (
        <AddDomainDialog
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function StepList({ steps, running }: { steps: DomainSetupStep[]; running?: boolean }) {
  const active = steps.findIndex((s) => s.status !== 'done' && s.status !== 'skipped');
  return (
    <div className="flex flex-col">
      {steps.map((s, i) => {
        const state = s.status === 'done' || s.status === 'skipped' ? 'done' : s.status === 'error' ? 'err' : running && i === active ? 'run' : 'wait';
        const tile = { done: 'bg-success-soft text-success', err: 'bg-danger-soft text-danger', run: 'bg-primary-soft text-primary-text', wait: 'bg-surface-2 text-faint' }[state];
        return (
          <div key={s.id} className="relative flex gap-3 pb-3.5 last:pb-0">
            {i < steps.length - 1 && <span className="absolute top-[24px] bottom-0.5 left-[10.5px] w-px bg-border" />}
            <span className={cn('relative grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full [&>svg]:h-[13px] [&>svg]:w-[13px]', tile)}>
              {state === 'done' ? <Check /> : state === 'err' ? <X /> : state === 'run' ? <LoaderCircle className="animate-spin" /> : <CircleDashed />}
            </span>
            <div className="min-w-0 flex-1 pt-px leading-snug">
              <div className={cn('text-[13px]', state === 'run' || state === 'err' ? 'font-semibold' : 'font-[450]', state === 'wait' && 'text-faint')}>{s.label}</div>
              {s.message && <div className={cn('mt-0.5 text-xs break-words', state === 'err' ? 'text-danger' : 'text-muted')}>{s.message}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Status({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-[5px] whitespace-nowrap [&>svg]:h-[13px] [&>svg]:w-[13px]">
      {icon}
      {children}
    </span>
  );
}

function DomainCard({ domain: d, mailboxes, providers, onChanged }: { domain: DomainInfo; mailboxes: MailboxAdmin[]; providers: ProviderInfo[]; onChanged: () => void }) {
  const { run, busy } = useAction();
  const [steps, setSteps] = useState<DomainSetupStep[] | null>(null);
  const [running, setRunning] = useState(false);
  const [appDomain, setAppDomain] = useState(false);
  const [logoOpen, setLogoOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [showHealth, setShowHealth] = useState(false);
  const health = d.health;
  const shownSteps = steps ?? d.setup.steps;

  const finish = async () => {
    setRunning(true);
    try {
      await runDomainSetup(d.id, setSteps);
    } finally {
      setRunning(false);
      onChanged();
    }
  };

  // Sending is verified per provider; the domain sends once any provider has verified it, or once a
  // provider that has no domain API (Cloudflare, SMTP) is connected.
  const sending = providers.flatMap((p) => p.domains.filter((x) => x.domainId === d.id));
  const noDomainApi = providers.some((p) => !PROVIDER_INFO[p.type].hasDomainApi);
  const sendState = sending.some((x) => x.status === 'verified') ? 'ok' : sending.some((x) => x.status === 'pending') ? 'pending' : noDomainApi ? 'ok' : 'off';
  const issues = health?.items.filter((h) => h.status !== 'ok') ?? [];
  const errors = issues.filter((h) => h.status === 'error');
  const tone = d.status === 'error' || errors.length ? 'danger' : !d.setup.done || d.status === 'pending' || issues.length ? 'warning' : d.status === 'active' ? 'success' : 'neutral';

  return (
    <Card className={cn(tone === 'warning' && 'border-[color-mix(in_oklch,var(--warning)_35%,var(--border))]', tone === 'danger' && 'border-[color-mix(in_oklch,var(--danger)_35%,var(--border))]')}>
      <div className="flex flex-wrap items-center gap-3.5 px-5 py-[18px]">
        <IconTile tone={tone} size={36}>
          <Globe />
        </IconTile>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{d.name}</div>
          <div className="mt-[3px] flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-muted">
            <Status icon={d.status === 'active' ? <CircleCheck className="text-success" /> : d.status === 'error' ? <CircleX className="text-danger" /> : <CircleDashed className="text-warning" />}>
              {d.status === 'active' ? 'Recebendo e-mails' : d.status === 'error' ? 'Sem receber' : d.status === 'disabled' ? 'Desativado' : 'Recebimento pendente'}
            </Status>
            <Status icon={sendState === 'ok' ? <CircleCheck className="text-success" /> : sendState === 'pending' ? <CircleDashed className="text-warning" /> : <CircleX className="text-faint" />}>
              {sendState === 'ok' ? 'Enviando' : sendState === 'pending' ? 'Envio pendente' : 'Sem enviar'}
            </Status>
            {health && (
              <Status icon={!issues.length ? <CircleCheck className="text-success" /> : errors.length ? <CircleX className="text-danger" /> : <TriangleAlert className="text-warning" />}>
                {!issues.length ? 'Registros DNS' : `${issues.length} ${issues.length === 1 ? 'problema' : 'problemas'}`}
              </Status>
            )}
            <span>
              {d.addresses} {d.addresses === 1 ? 'endereço' : 'endereços'}
              {d.healthCheckedAt ? ` · verificado ${timeAgo(d.healthCheckedAt)}` : ''}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="xs" icon={<ListChecks />} onClick={() => setShowHealth((s) => !s)} className={cn(showHealth && 'bg-surface-2')}>
            Registros DNS
          </Button>
          <Button size="xs" icon={<Wrench />} loading={busy === 'repair'} onClick={() => run('repair', () => post(`/admin/domains/${d.id}/repair`).then(onChanged), 'Reparo concluído')}>
            Reparar
          </Button>
          <Menu trigger={({ onClick }) => <IconButton label="Mais" onClick={onClick} icon={<Ellipsis />} />}>
            <MenuItem icon={<RefreshCw />} onClick={() => run('check', () => post(`/admin/domains/${d.id}/check`).then(onChanged), 'Verificado')}>
              Verificar a saúde agora
            </MenuItem>
            <MenuItem icon={<Trash2 />} danger disabled={d.addresses > 0} onClick={() => setRemoving(true)}>
              {d.addresses > 0 ? 'Remover (exclua as caixas dele antes)' : 'Remover domínio'}
            </MenuItem>
          </Menu>
        </div>
      </div>

      {!d.setup.done && (
        <div className="mx-5 mb-[18px] flex flex-col gap-3 rounded-lg bg-warning-soft px-3.5 py-3">
          <div className="flex items-start gap-2.5 text-[12.5px]">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <span className="flex-1">
              <b className="font-semibold">A instalação não foi concluída.</b> Você pode repetir ou reparar a instalação por esta página a qualquer momento.
            </span>
            <Button size="xs" variant="primary" icon={<RotateCw />} loading={running} onClick={finish}>
              Repetir a instalação
            </Button>
          </div>
          <div className="rounded-lg bg-surface px-3.5 py-3">
            <StepList steps={shownSteps} running={running} />
          </div>
        </div>
      )}

      {showHealth && (
        <div className="mx-5 mb-[18px] overflow-hidden rounded-lg border border-border">
          {health?.items?.length ? (
            health.items.map((h) => (
              <div key={h.key} className="flex gap-2.5 border-b border-border px-3.5 py-2.5 last:border-b-0">
                {h.status === 'ok' ? <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> : h.status === 'warn' ? <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> : <CircleX className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />}
                <div className="min-w-0">
                  <div className="text-[13px] font-medium">{h.label}</div>
                  <div className="text-xs break-words text-muted">{h.detail}</div>
                </div>
              </div>
            ))
          ) : (
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 text-[13px] text-muted">
              Ainda não verificado.
              <Button size="xs" loading={busy === 'check'} onClick={() => run('check', () => post(`/admin/domains/${d.id}/check`).then(onChanged))}>
                Verificar agora
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-x-6 gap-y-[18px] border-t border-border px-5 pt-[18px] pb-5 md:grid-cols-2">
        <Field label="Enviar por" hint="Os outros são usados como reserva quando ele atingir o limite.">
          <Select value={d.providerId ?? ''} onChange={(e) => run('provider', () => patch(`/admin/domains/${d.id}`, { providerId: e.target.value ? Number(e.target.value) : null }).then(onChanged), 'Salvo')}>
            <option value="">O provedor padrão</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Receber tudo (catch-all)" hint="Os e-mails enviados a endereços que não existem chegam aqui em vez de serem rejeitados. O catch-all atrai spam.">
          <Select
            value={d.catchAllMailboxId ?? ''}
            onChange={(e) => run('catchall', () => patch(`/admin/domains/${d.id}`, { catchAllMailboxId: e.target.value ? Number(e.target.value) : null }).then(onChanged), 'Catch-all atualizado')}
          >
            <option value="">Desativado: rejeitar endereços desconhecidos</option>
            {mailboxes.map((m) => (
              <option key={m.id} value={m.id}>
                Entregar em {m.address}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Usar seu próprio endereço para o aplicativo web" hint="A Cloudflare cria o registro DNS e o certificado. O endereço workers.dev continua funcionando.">
          {d.appHostname ? (
            <div className="flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-[13px]">
              <a href={`https://${d.appHostname}`} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5 truncate hover:underline">
                {d.appHostname}
                <ExternalLink className="h-3 w-3 shrink-0 text-faint" />
              </a>
              <span className="flex items-center gap-[5px] text-xs font-medium text-success">
                <Lock className="h-3 w-3" />
                Ativo
              </span>
            </div>
          ) : (
            <div>
              <Button size="sm" onClick={() => setAppDomain(true)}>
                Usar mail.{d.name}
              </Button>
            </div>
          )}
        </Field>
        <Field label="Logotipo do remetente" hint="Exibido ao lado dos seus e-mails nos aplicativos de e-mail que oferecem suporte a BIMI.">
          <div className="flex items-center gap-2.5">
            {d.logoUpdatedAt && <img src={`/api/bimi/${d.name}/logo-${d.logoUpdatedAt}.svg`} alt="" className="h-9 w-9 rounded-md border border-border bg-white object-contain" />}
            <Button size="sm" icon={d.logoUpdatedAt ? undefined : <ImageUp />} onClick={() => setLogoOpen(true)}>
              {d.logoUpdatedAt ? 'Alterar' : 'Adicionar um logotipo'}
            </Button>
          </div>
        </Field>
        <Field label="Endereços que ignoram o Sirius E-mail" hint="Os e-mails para estes continuam seguindo a regra do Email Routing que já existe.">
          {health?.conflicts?.length ? (
            <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border px-2 py-[5px]">
              {health.conflicts.map((c) => (
                <span key={c.address} title={`${c.address} → ${c.action}`} className="inline-flex h-6 items-center gap-[5px] rounded-md bg-surface-2 pr-1 pl-2 text-[12.5px]">
                  {c.address}
                  <button
                    type="button"
                    aria-label={`Enviar ${c.address} ao Sirius E-mail`}
                    title="Desativar esta regra para que os e-mails cheguem ao Sirius E-mail"
                    className="grid h-4 w-4 place-items-center rounded text-faint hover:text-fg"
                    onClick={() => run('rule', () => post(`/admin/domains/${d.id}/disable-rule`, { address: c.address }).then(() => post(`/admin/domains/${d.id}/check`)).then(onChanged), 'Regra desativada')}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <div className="flex h-9 items-center rounded-lg border border-dashed border-border px-3 text-[13px] text-faint">Nenhum</div>
          )}
        </Field>
      </div>
      {logoOpen && (
        <SenderLogoDialog
          domain={d}
          onClose={() => {
            setLogoOpen(false);
            onChanged();
          }}
        />
      )}
      {appDomain && (
        <AppDomainDialog
          domain={d}
          onClose={() => setAppDomain(false)}
          onDone={() => {
            setAppDomain(false);
            onChanged();
          }}
        />
      )}
      <ConfirmDialog
        open={removing}
        danger
        icon={<Trash2 />}
        onClose={() => setRemoving(false)}
        title={`Remover ${d.name}?`}
        confirmLabel="Remover domínio"
        loading={busy === 'remove'}
        onConfirm={() =>
          run(
            'remove',
            () =>
              del(`/admin/domains/${d.id}`).then(() => {
                setRemoving(false);
                onChanged();
              }),
            'Domínio removido',
          )
        }
      >
        O Sirius E-mail desativa a regra de catch-all deste domínio. O Email Routing e os registros DNS permanecem como estão.
      </ConfirmDialog>
    </Card>
  );
}

const readFile = (f: File) => f.text();

// BIMI: the domain's logo, its optional mark certificate, and what still keeps mail apps from
// showing it.
function SenderLogoDialog({ domain, onClose }: { domain: DomainInfo; onClose: () => void }) {
  const status = useQuery({ queryKey: ['admin', 'logo', domain.id], queryFn: () => get<SenderLogo>(`/admin/domains/${domain.id}/logo`) });
  const [svg, setSvg] = useState<{ name: string; text: string; preview: string } | null>(null);
  // undefined keeps the stored certificate, null removes it.
  const [cert, setCert] = useState<{ name: string; text: string } | null | undefined>(undefined);
  const [error, setError] = useState('');
  const svgInput = useRef<HTMLInputElement>(null);
  const certInput = useRef<HTMLInputElement>(null);
  const { run, busy } = useAction();
  const invalidate = useInvalidate();
  const [enforcing, setEnforcing] = useState(false);
  const s = status.data;
  const preview = svg?.preview ?? s?.logo?.url;
  const refresh = () => invalidate(['admin', 'logo', domain.id]);
  // One click for each problem the checks find. The record is written again as Save does.
  const rewriteRecord = () => put(`/admin/domains/${domain.id}/logo`, {});
  const enforceDmarc = () =>
    run(
      'dmarc',
      async () => {
        await post(`/admin/domains/${domain.id}/dmarc/enforce`);
        setEnforcing(false);
        await refresh();
      },
      'DMARC aplicado',
    );
  // Only when this page itself is served over HTTPS: that address is known to work.
  const httpsOrigin = location.protocol === 'https:' ? location.origin : null;
  const switchToHttps = () =>
    run(
      'https',
      async () => {
        await patch('/admin/settings', { appUrl: httpsOrigin });
        if (s?.logo) await rewriteRecord();
        await refresh();
      },
      `Endereço do aplicativo definido como ${httpsOrigin}`,
    );
  const hasCert = cert === undefined ? !!s?.logo?.certificateUrl : !!cert;

  useEffect(() => () => (svg ? URL.revokeObjectURL(svg.preview) : undefined), [svg]);

  const takeSvg = (name: string, text: string) => setSvg({ name, text, preview: URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })) });
  const pickSvg = async (f: File | undefined) => {
    if (f) takeSvg(f.name, await readFile(f));
  };
  // A logo at an address: the server fetches and checks it; Save then stores it like a file.
  const [logoUrl, setLogoUrl] = useState('');
  const loadUrl = () =>
    run('url', async () => {
      setError('');
      try {
        const r = await post<{ svg: string }>(`/admin/domains/${domain.id}/logo/fetch`, { url: logoUrl.trim() });
        takeSvg(logoUrl.trim(), r.svg);
        setLogoUrl('');
      } catch (e) {
        setError(errorText(e));
      }
    });
  const save = () =>
    run('save', async () => {
      setError('');
      try {
        await put(`/admin/domains/${domain.id}/logo`, { ...(svg ? { svg: svg.text } : {}), ...(cert !== undefined ? { certificate: cert?.text ?? null } : {}) });
        onClose();
      } catch (e) {
        setError(errorText(e));
      }
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Logotipo do remetente de ${domain.name}`}
      description="Os aplicativos de e-mail com suporte a BIMI, como o Yahoo Mail, mostram este logotipo ao lado dos seus e-mails depois de confiarem nos envios do seu domínio. O Gmail e o Apple Mail também exigem um certificado de marca (VMC ou CMC) emitido por uma autoridade certificadora."
      footerStart={
        s?.logo ? (
          <Button variant="ghost" icon={<Trash2 />} loading={busy === 'remove'} onClick={() => run('remove', () => del(`/admin/domains/${domain.id}/logo`).then(onClose), 'Logotipo removido')}>
            Remover
          </Button>
        ) : undefined
      }
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy === 'save'} disabled={!svg && cert === undefined} onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      {status.isLoading ? (
        <PageSpinner />
      ) : (
        <div className="flex flex-col gap-4">
          {status.error ? <Alert tone="danger">{errorText(status.error)}</Alert> : null}
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex items-center gap-3.5">
            <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-white">
              {preview ? <img src={preview} alt="Pré-visualização do logotipo" className="h-full w-full object-contain" /> : <ImageUp className="h-5 w-5 text-faint" />}
            </div>
            <div className="min-w-0 flex-1 text-[12.5px] text-muted">
              Um SVG quadrado no perfil <b className="font-medium text-fg">SVG Tiny PS</b>, com menos de 32 KB e com título. A maioria das ferramentas de design exporta SVG comum; converta-o antes com um conversor de SVG para BIMI.
              {svg && <div className="mt-1 truncate text-fg">{svg.name}</div>}
            </div>
            <Button size="sm" onClick={() => svgInput.current?.click()}>
              {preview ? 'Substituir' : 'Escolher SVG'}
            </Button>
            <input ref={svgInput} type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(e) => pickSvg(e.target.files?.[0])} />
          </div>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (logoUrl.trim()) loadUrl();
            }}
          >
            <Input type="url" aria-label="Endereço do logotipo" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="Ou carregue de um endereço: https://exemplo.com/logo.svg" className="flex-1" />
            <Button size="sm" type="submit" loading={busy === 'url'} disabled={!logoUrl.trim()}>
              Carregar
            </Button>
          </form>
          <div className="flex items-center gap-3 rounded-lg border border-border px-3.5 py-2.5 text-[12.5px]">
            <span className="min-w-0 flex-1 text-muted">
              <b className="font-medium text-fg">Certificado de marca</b> (opcional): o arquivo .pem do seu VMC ou CMC.
              {hasCert && <span className="ml-1 text-fg">{cert ? cert.name : 'Já enviado.'}</span>}
            </span>
            {hasCert && (
              <Button size="xs" variant="ghost" onClick={() => setCert(null)}>
                Remover
              </Button>
            )}
            <Button size="xs" onClick={() => certInput.current?.click()}>
              {hasCert ? 'Substituir' : 'Adicionar'}
            </Button>
            <input
              ref={certInput}
              type="file"
              accept=".pem,.crt,application/x-pem-file"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setCert({ name: f.name, text: await readFile(f) });
              }}
            />
          </div>
          {s && (
            <div className="overflow-hidden rounded-lg border border-border">
              <LogoCheck
                ok={s.dmarc.enforced}
                label={s.dmarc.enforced ? 'O DMARC está aplicado' : 'O DMARC não está aplicado'}
                action={
                  !s.dmarc.enforced &&
                  !enforcing && (
                    <Button size="xs" icon={<Wrench />} onClick={() => setEnforcing(true)}>
                      Corrigir
                    </Button>
                  )
                }
              >
                {s.dmarc.enforced
                  ? s.dmarc.record
                  : `Os aplicativos de e-mail só mostram o logotipo com p=quarantine ou p=reject. ${s.dmarc.record ? `O registro atual é ${s.dmarc.record}.` : 'Não há registro DMARC.'}`}
                {enforcing && s.dmarc.fix && (
                  <div className="mt-2 flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-2.5">
                    <div>
                      _dmarc.{domain.name} passa a ser <span className="font-mono text-fg">{s.dmarc.fix}</span>
                    </div>
                    <div>
                      Depois disso, os e-mails que falham no DMARC vão para o spam. Antes, confira se tudo o que envia como {domain.name} passa no DMARC: os provedores do Sirius E-mail e qualquer outro serviço, como uma ferramenta de newsletter.
                      {s.dmarc.record && /rua=/i.test(s.dmarc.record) ? ' Os relatórios DMARC que o seu registro já solicita mostram quais e-mails passam.' : ''}
                    </div>
                    <div className="flex gap-2">
                      <Button size="xs" variant="primary" loading={busy === 'dmarc'} onClick={enforceDmarc}>
                        Aplicar o DMARC
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => setEnforcing(false)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}
              </LogoCheck>
              <LogoCheck
                ok={s.https}
                label={s.https ? 'Servido por HTTPS' : 'Não servido por HTTPS'}
                action={
                  !s.https &&
                  httpsOrigin && (
                    <Button size="xs" icon={<Wrench />} loading={busy === 'https'} onClick={switchToHttps}>
                      Corrigir
                    </Button>
                  )
                }
              >
                {s.https
                  ? (s.logo?.url ?? 'Do endereço deste aplicativo.')
                  : httpsOrigin
                    ? `Os aplicativos de e-mail só buscam logotipos por HTTPS. Corrigir define o endereço do aplicativo como ${httpsOrigin}.`
                    : 'Os aplicativos de e-mail só buscam logotipos por HTTPS. Defina o endereço https do aplicativo em Administração → Configurações.'}
              </LogoCheck>
              {s.logo && (
                <LogoCheck
                  ok={s.record.current === s.record.expected}
                  label={s.record.current === s.record.expected ? `${s.record.name} está no lugar` : `${s.record.name} não confere`}
                  action={
                    s.record.current !== s.record.expected && (
                      <Button size="xs" icon={<Wrench />} loading={busy === 'record'} onClick={() => run('record', () => rewriteRecord().then(refresh), `${s.record.name} regravado`)}>
                        Corrigir
                      </Button>
                    )
                  }
                >
                  {s.record.current === s.record.expected ? s.record.current : `Esperado: ${s.record.expected}; encontrado: ${s.record.current ?? 'nenhum'}.`}
                </LogoCheck>
              )}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

function LogoCheck({ ok, label, action, children }: { ok: boolean; label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-2.5 border-b border-border px-3.5 py-2.5 last:border-b-0">
      {ok ? <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> : <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />}
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{label}</div>
        <div className="text-xs break-words text-muted">{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function AppDomainDialog({ domain, onClose, onDone }: { domain: DomainInfo; onClose: () => void; onDone: () => void }) {
  const [sub, setSub] = useState('mail');
  const [result, setResult] = useState<string | null>(null);
  const { run, busy } = useAction();
  return (
    <Dialog
      open
      onClose={result ? onDone : onClose}
      title="Usar seu próprio endereço para o aplicativo web"
      description="A Cloudflare cria o registro DNS e o certificado. O endereço workers.dev continua funcionando."
      footer={
        result ? (
          <Button variant="primary" onClick={onDone}>
            Concluído
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" loading={!!busy} onClick={() => run('attach', async () => setResult((await post<{ url: string }>(`/admin/domains/${domain.id}/app-domain`, { subdomain: sub })).url))}>
              Anexar
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Alert tone="success" title="Vinculado">
          O Sirius E-mail passará a responder em{' '}
          <a href={result} className="font-medium underline" target="_blank" rel="noreferrer">
            {result}
          </a>{' '}
          em um ou dois minutos, assim que a Cloudflare emitir o certificado. Entre de novo por lá (as sessões são por endereço).
        </Alert>
      ) : (
        <Field label="Endereço">
          <div className="flex h-9 overflow-hidden rounded-lg border border-border text-[13px] focus-within:border-primary focus-within:ring-3 focus-within:ring-[var(--ring)]">
            <input className="min-w-0 flex-1 bg-surface px-3 outline-none" value={sub} onChange={(e) => setSub(e.target.value.trim())} aria-label="Subdomínio" />
            <span className="flex items-center border-l border-border bg-surface-2 px-3 text-muted">.{domain.name}</span>
          </div>
        </Field>
      )}
    </Dialog>
  );
}

function AddDomainDialog({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const zones = useQuery({ queryKey: ['admin', 'zones'], queryFn: () => get<{ id: string; name: string; status: string; connected: boolean; usable: boolean | null }[]>('/admin/zones') });
  const all = zones.data ?? [];
  const available = all.filter((z) => !z.connected && z.usable !== false);
  const [zoneId, setZoneId] = useState('');
  const [replaceMx, setReplaceMx] = useState(false);
  const [domainId, setDomainId] = useState<number | null>(null);
  const [steps, setSteps] = useState<DomainSetupStep[] | null>(null);
  const [error, setError] = useState<{ message: string; step?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!zoneId && available[0]) setZoneId(available[0].id);
  }, [available, zoneId]);
  const inspection = useQuery({ queryKey: ['admin', 'zone', zoneId], queryFn: () => get<ZoneInspection>(`/admin/zones/${zoneId}`), enabled: !!zoneId && !steps });
  const mx = inspection.data;
  const zone = all.find((z) => z.id === zoneId);

  const setup = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      const r = await runDomainSetup(id, setSteps);
      if (r.done) setDone(true);
      else if (r.error) setError({ message: r.error, step: r.step });
    } catch (e) {
      setError({ message: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await post<{ id: number }>('/admin/domains', { zoneId, replaceMx });
      setDomainId(id);
      await setup(id);
    } catch (e) {
      setError({ message: errorText(e) });
      setBusy(false);
    }
  };

  if (steps)
    return (
      <Dialog
        open
        onClose={onAdded}
        title={done ? `${zone?.name ?? 'O domínio'} está pronto` : `Instalando ${zone?.name ?? 'o domínio'}`}
        description={done ? 'Os e-mails deste domínio agora chegam ao Sirius E-mail. Crie caixas para ele na página Caixas.' : 'Mantenha esta janela aberta. Leva cerca de 30 segundos.'}
        footer={
          <Button variant="primary" onClick={onAdded} disabled={busy}>
            {done ? 'Concluído' : 'Fechar'}
          </Button>
        }
      >
        <StepList steps={steps} running={busy} />
        {error && (
          <div className="mt-4 flex items-center gap-2.5 rounded-lg bg-danger-soft px-3 py-2.5 text-[12.5px]">
            <CircleX className="h-[15px] w-[15px] shrink-0 text-danger" />
            <span className="min-w-0 flex-1">
              <b className="font-semibold">A instalação parou</b>
              {error.step ? ` em “${error.step}”` : ''}. {error.message}
            </span>
            {domainId && (
              <Button size="xs" icon={<RotateCw />} onClick={() => setup(domainId)}>
                Tentar de novo
              </Button>
            )}
          </div>
        )}
      </Dialog>
    );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Adicionar um domínio"
      description="Escolha uma das zonas da sua conta da Cloudflare. O Sirius E-mail ativa o Email Routing, direciona os e-mails do domínio para cá e adiciona o DMARC se ele estiver ausente."
      footer={
        available.length ? (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" loading={busy} disabled={!zoneId || (mx?.mxState === 'other' && !replaceMx)} onClick={add}>
              Instalar {zone?.name ?? 'domínio'}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Fechar</Button>
        )
      }
    >
      {zones.isLoading ? (
        <PageSpinner />
      ) : available.length === 0 ? (
        <EmptyState icon={<Globe />} tone="warning" title="Nenhum outro domínio">
          {all.some((z) => !z.connected)
            ? `O token da Cloudflare não consegue gerenciar ${all.filter((z) => !z.connected).map((z) => z.name).join(', ')}. Adicione ${all.filter((z) => !z.connected).length === 1 ? 'esse domínio' : 'esses domínios'} aos recursos de zona do token na Cloudflare e depois volte aqui.`
            : 'Todas as zonas desta conta da Cloudflare já estão conectadas. Adicione primeiro um novo domínio à Cloudflare e depois volte aqui.'}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {error && <Alert tone="danger">{error.message}</Alert>}
          {all.map((z) => {
            const on = z.id === zoneId;
            const desc = z.connected ? 'Já instalado' : z.usable === false ? 'O token da Cloudflare não consegue gerenciar este domínio. Adicione-o aos recursos de zona do token.' : on ? (inspection.isLoading ? 'Verificando os registros de e-mail…' : mx?.mxState === 'none' ? 'Este domínio ainda não recebe e-mails.' : mx?.mxState === 'cloudflare' ? 'O Email Routing já está ativado neste domínio.' : mx?.mxState === 'other' ? `O MX aponta para ${mx.mx[0]?.host}` : '') : '';
            return (
              <button
                key={z.id}
                type="button"
                disabled={z.connected || z.usable === false}
                onClick={() => {
                  setZoneId(z.id);
                  setReplaceMx(false);
                }}
                className={cn('flex items-center gap-3 rounded-[10px] border px-3.5 py-3 text-left transition-colors disabled:opacity-50', on ? 'border-primary bg-primary-soft' : 'border-border enabled:hover:bg-surface-2')}
              >
                <span className={cn('h-4 w-4 shrink-0 rounded-full', on ? 'border-[5px] border-primary' : 'border-[1.5px] border-border-strong')} />
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="block text-[13.5px] font-medium">{z.name}</span>
                  {desc && <span className="block truncate text-xs text-muted">{desc}</span>}
                </span>
                {on && mx?.mxState === 'other' && <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11.5px] font-medium text-warning">MX em outro lugar</span>}
              </button>
            );
          })}
          {mx?.mxState === 'other' && (
            <div className="mt-2 flex flex-col gap-3 rounded-[10px] border border-[color-mix(in_oklch,var(--warning)_35%,var(--border))] p-3.5">
              <div className="text-[13px]">
                <b className="font-semibold text-warning">Este domínio recebe e-mails em outro lugar.</b> <span className="text-muted">Os e-mails continuam indo para lá até você substituir estes registros MX.</span>
              </div>
              <div className="overflow-hidden rounded-lg border border-border font-mono text-[12.5px]">
                <div className="grid grid-cols-[60px_70px_1fr] bg-surface-2 px-3 py-2 font-sans text-xs font-medium text-faint">
                  <span>Tipo</span>
                  <span>Prioridade</span>
                  <span>Valor</span>
                </div>
                {mx.mx.map((r) => (
                  <div key={r.host} className="grid grid-cols-[60px_70px_1fr] border-t border-border px-3 py-2">
                    <span>MX</span>
                    <span>{r.priority ?? '–'}</span>
                    <span className="truncate">{r.host}</span>
                  </div>
                ))}
              </div>
              <Checkbox checked={replaceMx} onChange={setReplaceMx} label="Substituí-los e mover os e-mails deste domínio para o Sirius E-mail" />
            </div>
          )}
          {!!mx?.conflicts.length && <Alert tone="neutral">{mx.conflicts.map((c) => c.address).join(', ')} têm regras de roteamento próprias e vão ignorar o Sirius E-mail até que sejam desativadas.</Alert>}
          <p className="mt-1 text-xs text-faint">Você pode repetir ou reparar a instalação por esta página a qualquer momento.</p>
        </div>
      )}
    </Dialog>
  );
}
