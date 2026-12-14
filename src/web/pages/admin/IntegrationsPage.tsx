import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, CircleCheck, CircleX, Cloud, Ellipsis, ExternalLink, HardDrive, KeyRound, Lock, Pencil, Plug, RefreshCw, Star, Trash2, TriangleAlert, Webhook } from 'lucide-react';
import { del, get, patch, post, errorText } from '../../lib/api';
import { num, timeAgo } from '../../lib/format';
import { useAction, useInvalidate } from '../../lib/hooks';
import { cn } from '../../lib/utils';
import { PROVIDER_INFO, tokenTemplateUrl, type ProviderType } from '../../../shared/constants';
import type { PermissionCheck, ProviderInfo } from '../../lib/types';
import { Button, IconButton } from '../../components/ui/button';
import { Field, Input, PasswordInput, SegmentedControl, Select } from '../../components/ui/form';
import { Alert, Badge, Card, CardHeader, Meter, PageHeader, PageSpinner, StatusDot, StatusPill } from '../../components/ui/misc';
import { ConfirmDialog, Dialog, Menu, MenuItem, MenuSeparator } from '../../components/ui/overlay';
import { PermissionList } from '../setup/SetupPage';

export function IntegrationsPage() {
  useEffect(() => {
    if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: 'smooth' }), 300);
  }, []);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Integrações" description="Provedores de envio, a sua conexão com a Cloudflare e o armazenamento opcional de anexos." />
      <ProvidersSection />
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <CloudflareSection />
        <StorageSection />
      </div>
    </div>
  );
}

const PROVIDER_ACCENT: Record<ProviderType, string> = { resend: '#111111', brevo: '#0b996e', mailjet: '#fea500', cloudflare: '#f6821f', smtp: '#6366f1' };

function ProviderMark({ type, size = 38 }: { type: ProviderType; size?: number }) {
  const letter = { resend: 'R', brevo: 'B', mailjet: 'M', cloudflare: 'C', smtp: '@' }[type];
  return (
    <div className="flex shrink-0 items-center justify-center rounded-[9px] font-bold text-white" style={{ width: size, height: size, background: PROVIDER_ACCENT[type], fontSize: size * 0.42 }}>
      {letter}
    </div>
  );
}

function ProvidersSection() {
  const providers = useQuery({ queryKey: ['admin', 'providers'], queryFn: () => get<ProviderInfo[]>('/admin/providers') });
  const [connect, setConnect] = useState<ProviderType | null>(null);
  const invalidate = useInvalidate();
  const refresh = () => invalidate(['admin', 'providers'], ['admin', 'overview'], ['admin', 'domains']);
  return (
    <section className="flex flex-col gap-3">
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 className="text-sm font-semibold">Provedores de envio</h2>
        <p className="text-[12.5px] text-muted text-pretty">A Cloudflare recebe seus e-mails; um provedor os envia. Eles são tentados na ordem de reserva quando um atinge o limite ou falha.</p>
      </div>
      {providers.isLoading ? <PageSpinner /> : providers.data?.map((p) => <ProviderCard key={p.id} provider={p} onChanged={refresh} />)}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(Object.keys(PROVIDER_INFO) as ProviderType[]).map((t) => {
          const connected = providers.data?.some((p) => p.type === t);
          return (
            <button key={t} type="button" onClick={() => setConnect(t)} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 text-left shadow-card transition-colors hover:border-border-strong">
              <div className="flex w-full items-center gap-3">
                <ProviderMark type={t} />
                <div className="min-w-0 flex-1 leading-snug">
                  <div className="text-sm font-semibold">{PROVIDER_INFO[t].label}</div>
                  <div className="text-xs text-muted">{PROVIDER_INFO[t].freeTier}</div>
                </div>
              </div>
              <div className="mt-auto flex w-full items-center justify-between gap-2">
                <StatusPill tone={connected ? 'success' : 'neutral'}>{connected ? 'Conectado' : 'Não conectado'}</StatusPill>
                <span className="flex h-7 items-center gap-1.5 rounded-[7px] border border-border px-2.5 text-[12.5px] font-medium whitespace-nowrap shadow-card">
                  <Plug className="h-3.5 w-3.5" />
                  {connected ? 'Adicionar outro' : 'Conectar'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      {connect && (
        <ConnectDialog
          type={connect}
          onClose={() => setConnect(null)}
          onConnected={() => {
            setConnect(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  return (
    <>
      <div className="flex text-[12.5px]">
        <span className="flex-1 text-muted">{label}</span>
        <span className="tabular-nums">
          <b className="font-semibold">{num(used)}</b>
          <span className="text-faint"> / {limit !== null ? num(limit) : 'sem limite'}</span>
        </span>
      </div>
      {limit !== null && <Meter value={used} max={limit} />}
    </>
  );
}

function ProviderCard({ provider: p, onChanged }: { provider: ProviderInfo; onChanged: () => void }) {
  const { run, busy } = useAction();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const domains = useQuery({ queryKey: ['admin', 'domains'], queryFn: () => get<{ id: number; name: string }[]>('/admin/domains') });
  const unconfigured = (domains.data ?? []).filter((d) => !p.domains.some((x) => x.domainId === d.id));
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4 px-5 py-4">
        <ProviderMark type={p.type} />
        <div className="min-w-48 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{p.name}</span>
            <StatusPill tone={p.status === 'connected' ? 'success' : p.status === 'error' ? 'danger' : 'neutral'}>{p.status === 'connected' ? 'Conectado' : p.status === 'error' ? 'Erro' : 'Não verificado'}</StatusPill>
            {p.isDefault && (
              <Badge tone="primary">
                <Star /> Padrão
              </Badge>
            )}
          </div>
          <div className="mt-0.5 text-xs text-muted">
            Ordem de reserva {p.priority}
            {Object.entries(p.config)
              .filter(([k]) => k !== 'password' && k !== 'apiSecret')
              .map(([k, v]) => ` · ${k}: ${v}`)
              .join('')}
            {p.checkedAt ? ` · verificado ${timeAgo(p.checkedAt)}` : ''}
          </div>
          {p.lastError && <div className="mt-1 text-xs text-danger">{p.lastError}</div>}
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-56">
          <Usage label="Hoje" used={p.usedToday} limit={p.dailyLimit} />
          {p.monthlyLimit !== null && (
            <div className="mt-1 flex flex-col gap-1.5">
              <Usage label="Neste mês" used={p.usedMonth} limit={p.monthlyLimit} />
            </div>
          )}
        </div>
        <Menu className="w-[260px]" trigger={({ onClick }) => <IconButton label="Ações do provedor" onClick={onClick} icon={<Ellipsis />} />}>
          <MenuItem
            icon={<RefreshCw />}
            onClick={() =>
              run(
                'test',
                async () => {
                  const r = await post<{ ok: boolean; message: string }>(`/admin/providers/${p.id}/test`);
                  onChanged();
                  if (!r.ok) throw new Error(r.message);
                },
                'A conexão funciona',
              )
            }
          >
            Testar a conexão
          </MenuItem>
          {!p.isDefault && (
            <MenuItem icon={<Star />} onClick={() => run('default', () => patch(`/admin/providers/${p.id}`, { isDefault: true }).then(onChanged), 'Provedor padrão alterado')}>
              Tornar padrão
            </MenuItem>
          )}
          <MenuItem icon={<Pencil />} onClick={() => setEditing(true)}>
            Editar limites e credenciais
          </MenuItem>
          {PROVIDER_INFO[p.type].hasWebhookApi && (
            <MenuItem
              icon={<Webhook />}
              onClick={() =>
                run(
                  'webhook',
                  async () => {
                    const r = await post<{ ok: boolean }>(`/admin/providers/${p.id}/webhook`);
                    onChanged();
                    if (!r.ok) throw new Error('O provedor não aceitou o webhook. Registre-o no painel dele.');
                  },
                  'Webhook de entrega registrado',
                )
              }
            >
              {p.webhook ? 'Registrar o webhook de entrega de novo' : 'Registrar o webhook de entrega'}
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} danger onClick={() => setRemoving(true)}>
            Remover
          </MenuItem>
        </Menu>
      </div>
      {PROVIDER_INFO[p.type].hasDomainApi && (p.domains.length > 0 || unconfigured.length > 0) && (
        <div className="border-t border-border">
          {p.domains.map((d) => (
            <div key={d.domainId} className="border-b border-border last:border-0">
              <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5">
                <StatusDot tone={d.status === 'verified' ? 'success' : d.status === 'failed' ? 'danger' : 'warning'} />
                <span className="text-[13px] font-medium">{d.name}</span>
                <span className="text-xs text-muted">{d.status === 'verified' ? 'Verificado para envio' : d.lastError || 'Aguardando verificação'}</span>
                <div className="flex-1" />
                <Button size="xs" variant="ghost" onClick={() => setExpanded(expanded === d.domainId ? null : d.domainId)}>
                  {expanded === d.domainId ? 'Ocultar' : 'Registros DNS'}
                </Button>
                {d.status !== 'verified' && (
                  <Button size="xs" loading={busy === `check-${d.domainId}`} onClick={() => run(`check-${d.domainId}`, () => post(`/admin/providers/${p.id}/domains/${d.domainId}/check`).then(onChanged))}>
                    Verificar agora
                  </Button>
                )}
                <Button size="xs" variant="ghost" loading={busy === `sync-${d.domainId}`} onClick={() => run(`sync-${d.domainId}`, () => post(`/admin/providers/${p.id}/domains/${d.domainId}`).then(onChanged), 'Registros DNS gravados')}>
                  Regravar o DNS
                </Button>
              </div>
              {expanded === d.domainId && (
                <div className="mx-5 mb-3 overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-surface-2 text-left text-faint">
                      <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                        <th>Tipo</th>
                        <th>Nome</th>
                        <th>Valor</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.records.map((r, i) => (
                        <tr key={i} className="border-t border-border align-top [&>td]:px-3 [&>td]:py-1.5">
                          <td className="font-mono">{r.type}</td>
                          <td className="font-mono">{r.name}</td>
                          <td className="max-w-md font-mono break-all">
                            {r.priority !== undefined ? `${r.priority} ` : ''}
                            {r.content}
                          </td>
                          <td>{r.status ?? '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
          {unconfigured.map((d) => (
            <div key={d.id} className="flex items-center gap-2.5 border-b border-border px-5 py-2.5 last:border-0">
              <StatusDot tone="neutral" />
              <span className="text-[13px] font-medium">{d.name}</span>
              <span className="text-xs text-muted">Não configurado com {p.name}</span>
              <div className="flex-1" />
              <Button size="xs" variant="primary" loading={busy === `sync-${d.id}`} onClick={() => run(`sync-${d.id}`, () => post(`/admin/providers/${p.id}/domains/${d.id}`).then(onChanged), 'Domínio configurado')}>
                Configurar o envio
              </Button>
            </div>
          ))}
        </div>
      )}
      {!PROVIDER_INFO[p.type].hasDomainApi && (
        <div className="border-t border-border px-5 py-3 text-xs text-muted text-pretty">
          {p.type === 'cloudflare'
            ? 'A Cloudflare não tem uma API de domínios de envio: ative o Email Sending de cada domínio no painel da Cloudflare (Email Service > Email Sending). A Cloudflare gerencia o SPF e o DKIM depois que o domínio é cadastrado lá.'
            : 'O SMTP não tem uma API de domínios: publique você mesmo os registros SPF e DKIM do seu provedor SMTP em cada domínio. A saúde do domínio mostra se o SPF os inclui.'}
        </div>
      )}
      {editing && (
        <EditProviderDialog
          provider={p}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      )}
      <ConfirmDialog
        open={removing}
        danger
        icon={<Trash2 />}
        onClose={() => setRemoving(false)}
        title={`Remover ${p.name}?`}
        confirmLabel="Remover"
        loading={busy === 'remove'}
        onConfirm={() =>
          run(
            'remove',
            () =>
              del(`/admin/providers/${p.id}`).then(() => {
                setRemoving(false);
                onChanged();
              }),
            'Provedor removido',
          )
        }
      >
        O Sirius E-mail deixa de enviar por ele. Os registros DNS permanecem. Os domínios configurados para enviar por ele precisam ser trocados antes.
      </ConfirmDialog>
    </Card>
  );
}

function credentialFields(type: ProviderType) {
  if (type === 'cloudflare') return [];
  if (type === 'smtp')
    return [
      { key: 'host', label: 'Servidor SMTP', placeholder: 'smtp.example.com' },
      { key: 'port', label: 'Porta', placeholder: '587' },
      { key: 'username', label: 'Nome de usuário', placeholder: '' },
      { key: 'password', label: 'Senha', placeholder: '', secret: true },
    ];
  if (type === 'mailjet')
    return [
      { key: 'apiKey', label: 'Chave de API', placeholder: '' },
      { key: 'apiSecret', label: 'Chave secreta', placeholder: '', secret: true },
    ];
  return [{ key: 'apiKey', label: 'Chave de API', placeholder: type === 'resend' ? 're_...' : 'xkeysib-...', secret: true }];
}

const KEY_HELP: Record<ProviderType, { href: string; text: string }> = {
  cloudflare: { href: 'https://developers.cloudflare.com/email-service/', text: 'Envia com o token de API da Cloudflare que o Sirius E-mail já usa, então não há chave para colar. A Cloudflare exige o plano Workers Paid, e cada domínio de envio precisa ser cadastrado antes no painel.' },
  resend: { href: 'https://resend.com/api-keys', text: 'Crie uma chave com acesso total (Full access) em Resend → API Keys (o acesso total permite que o Sirius E-mail verifique os domínios por você).' },
  brevo: { href: 'https://app.brevo.com/settings/keys/api', text: 'Crie uma chave de API em Brevo → SMTP & API → API Keys.' },
  mailjet: { href: 'https://app.mailjet.com/account/apikeys', text: 'Encontre sua chave de API e sua chave secreta em Mailjet → Account settings → API Key Management.' },
  smtp: { href: '', text: 'Use a porta 587 (STARTTLS) ou 465 (TLS). A porta 25 é bloqueada no Cloudflare Workers.' },
};

const encrypted: ReactNode = (
  <>
    <Lock className="h-[13px] w-[13px]" />
    Criptografado em repouso
  </>
);

function ConnectDialog({ type, onClose, onConnected }: { type: ProviderType; onClose: () => void; onConnected: () => void }) {
  const info = PROVIDER_INFO[type];
  const [values, setValues] = useState<Record<string, string>>({ port: '587' });
  const [security, setSecurity] = useState<'starttls' | 'tls'>('starttls');
  const [daily, setDaily] = useState(info.dailyLimit?.toString() ?? '');
  const [monthly, setMonthly] = useState(info.monthlyLimit?.toString() ?? '');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ note?: string; domains: { domainId: number; status: string; error?: string; message?: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = credentialFields(type);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const config: Record<string, unknown> = { ...values };
      if (type === 'smtp') {
        config.port = Number(values.port);
        config.security = security;
      }
      const r = await post<{ note?: string; domains: { domainId: number; status: string; error?: string }[] }>('/admin/providers', {
        type,
        config,
        dailyLimit: daily ? Number(daily) : null,
        monthlyLimit: monthly ? Number(monthly) : null,
      });
      setResult(r);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={result ? onConnected : onClose}
      title={`Conectar ${info.label}`}
      description={type === 'smtp' ? 'Qualquer provedor que ofereça credenciais SMTP.' : type === 'cloudflare' ? 'Envia pela Cloudflare com o token de API que você conectou. Sem credenciais separadas.' : `Plano gratuito: ${info.freeTier}.`}
      footerStart={!result && encrypted}
      footer={
        result ? (
          <Button variant="primary" onClick={onConnected}>
            Concluído
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" type="submit" form="connect-provider" loading={busy}>
              Conectar
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3">
          <Alert tone="success" title={`${info.label} conectado`}>
            {result.note ?? 'As credenciais funcionam. Resultado da configuração dos domínios:'}
          </Alert>
          {result.domains.map((d) => (
            <div key={d.domainId} className="flex items-center gap-2 text-[13px]">
              {d.status === 'verified' ? <CircleCheck className="h-4 w-4 text-success" /> : d.status === 'failed' ? <CircleX className="h-4 w-4 text-danger" /> : <TriangleAlert className="h-4 w-4 text-warning" />}
              <span>{d.status === 'verified' ? 'Verificado' : d.status === 'failed' ? (d.error ?? 'Falhou') : 'DNS gravado; aguardando o provedor verificar (geralmente alguns minutos)'}</span>
            </div>
          ))}
        </div>
      ) : (
        <form id="connect-provider" onSubmit={submit} className="space-y-4">
          {error && <Alert tone="danger">{error}</Alert>}
          <p className="text-[13px] text-muted text-pretty">
            {KEY_HELP[type].text}{' '}
            {KEY_HELP[type].href && (
              <a href={KEY_HELP[type].href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary-text hover:underline">
                Abrir <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </p>
          <div className="grid gap-3.5 sm:grid-cols-2">
            {fields.map((f) => (
              <Field key={f.key} label={f.label} id={f.key} className={cn(fields.length === 1 && 'sm:col-span-2')}>
                {f.secret ? (
                  <PasswordInput id={f.key} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} placeholder={f.placeholder} required={f.key !== 'password'} />
                ) : (
                  <Input id={f.key} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} placeholder={f.placeholder} required={f.key !== 'username'} />
                )}
              </Field>
            ))}
            {type === 'smtp' && (
              <Field label="Segurança" className="sm:col-span-2">
                <div className="grid">
                  <SegmentedControl
                    value={security}
                    onChange={setSecurity}
                    options={[
                      { value: 'starttls', label: 'STARTTLS (587)' },
                      { value: 'tls', label: 'TLS (465)' },
                    ]}
                  />
                </div>
              </Field>
            )}
            <Field label="Limite diário">
              <Input type="number" min={0} value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="Sem limite" />
            </Field>
            <Field label="Limite mensal">
              <Input type="number" min={0} value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="Sem limite" />
            </Field>
            <p className="-mt-1.5 text-xs text-muted sm:col-span-2">Deixe em branco para não ter limite.</p>
          </div>
          {info.hasDomainApi && <p className="text-xs text-muted text-pretty">Depois de conectar, o Sirius E-mail registra cada um dos seus domínios no {info.label} e grava os registros DNS que ele pedir.</p>}
        </form>
      )}
    </Dialog>
  );
}

function EditProviderDialog({ provider: p, onClose, onSaved }: { provider: ProviderInfo; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(p.name);
  const [daily, setDaily] = useState(p.dailyLimit?.toString() ?? '');
  const [monthly, setMonthly] = useState(p.monthlyLimit?.toString() ?? '');
  const [priority, setPriority] = useState(String(p.priority));
  const [config, setConfig] = useState<Record<string, string>>(Object.fromEntries(Object.entries(p.config).map(([k, v]) => [k, String(v)])));
  const [secret, setSecret] = useState('');
  const { run, busy } = useAction();
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Editar ${p.name}`}
      footerStart={encrypted}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={!!busy}
            onClick={() =>
              run(
                'save',
                async () => {
                  await patch(`/admin/providers/${p.id}`, {
                    name,
                    dailyLimit: daily ? Number(daily) : null,
                    monthlyLimit: monthly ? Number(monthly) : null,
                    priority: Number(priority) || 0,
                    config: p.type === 'smtp' ? { ...config, port: Number(config.port) } : config,
                  });
                  if (secret) await post(`/admin/providers/${p.id}/webhook-secret`, { secret });
                  onSaved();
                },
                'Salvo',
              )
            }
          >
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Limite diário">
            <Input type="number" value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="Sem limite" />
          </Field>
          <Field label="Limite mensal">
            <Input type="number" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="Sem limite" />
          </Field>
          <Field label="Ordem de reserva" hint="O menor número vai primeiro.">
            <Input type="number" value={priority} onChange={(e) => setPriority(e.target.value)} />
          </Field>
        </div>
        {credentialFields(p.type).length > 0 && <div className="space-y-3 rounded-[10px] border border-border p-3.5">
          <div className="text-xs font-medium text-muted">Credenciais (deixe os valores mascarados para mantê-los)</div>
          {credentialFields(p.type).map((f) => (
            <Field key={f.key} label={f.label}>
              <Input value={config[f.key] ?? ''} onChange={(e) => setConfig({ ...config, [f.key]: e.target.value })} />
            </Field>
          ))}
          {p.type === 'smtp' && (
            <Field label="Segurança">
              <Select value={config.security ?? 'starttls'} onChange={(e) => setConfig({ ...config, security: e.target.value })}>
                <option value="starttls">STARTTLS (587)</option>
                <option value="tls">TLS (465)</option>
              </Select>
            </Field>
          )}
        </div>}
        {p.type === 'resend' && (
          <Field label="Segredo de assinatura do webhook" hint="Só se você registrou o webhook por conta própria no painel do Resend (whsec_…).">
            <Input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="whsec_..." className="font-mono" />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

interface CloudflareInfo {
  connected: boolean;
  message?: string;
  source: 'secret' | 'stored' | null;
  account?: { id: string | null; name: string | null };
  worker?: { name: string | null; subdomain: string | null; d1Id: string | null };
  permissions: PermissionCheck[];
}

function CloudflareSection() {
  const cf = useQuery({ queryKey: ['admin', 'cloudflare'], queryFn: () => get<CloudflareInfo>('/admin/cloudflare') });
  const [token, setToken] = useState('');
  const [replacing, setReplacing] = useState(false);
  const { run, busy } = useAction();
  const data = cf.data;
  const source = data?.source === 'secret' ? 'token do segredo CF_API_TOKEN' : data?.source === 'stored' ? 'token colado no Sirius E-mail' : 'sem token';
  return (
    <Card>
      <CardHeader
        icon={<Cloud />}
        title="Conexão com a Cloudflare"
        description={data ? `${data.connected ? (data.account?.name ?? 'Conectado') : (data.message ?? 'Sem token de API')} · ${source}` : undefined}
        action={
          data?.source !== 'secret' ? (
            <Button size="xs" icon={<KeyRound />} onClick={() => setReplacing((r) => !r)}>
              Substituir o token de API
            </Button>
          ) : undefined
        }
      />
      {cf.isLoading ? (
        <PageSpinner />
      ) : (
        <div className="flex flex-col gap-4 px-5 pt-3.5 pb-4">
          {replacing && (
            <form
              className="space-y-2 rounded-[10px] bg-surface-2 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  'token',
                  () =>
                    post('/admin/cloudflare/token', { token }).then(() => {
                      setToken('');
                      setReplacing(false);
                      cf.refetch();
                    }),
                  'Token salvo',
                );
              }}
            >
              <Field label="Substituir o token de API">
                <div className="flex gap-2">
                  <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Novo token de API da Cloudflare" required autoFocus />
                  <Button type="submit" variant="primary" loading={busy === 'token'} className="h-9">
                    Salvar
                  </Button>
                </div>
              </Field>
              <a href={tokenTemplateUrl()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs font-medium text-primary-text hover:underline">
                Criar um token com todas as permissões preenchidas <ExternalLink className="h-3 w-3" />
              </a>
            </form>
          )}
          <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[12.5px]">
            <dt className="text-faint">Situação</dt>
            <dd className="flex items-center gap-1.5">
              {data?.connected ? <CircleCheck className="h-3.5 w-3.5 text-success" /> : <CircleX className="h-3.5 w-3.5 text-danger" />}
              {data?.connected ? 'Token de API conectado' : (data?.message ?? 'Sem token de API')}
            </dd>
            <dt className="text-faint">Conta</dt>
            <dd>{data?.account?.name ?? '–'}</dd>
            <dt className="text-faint">Worker</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span className="truncate">{data?.worker?.name ? `${data.worker.name}${data.worker.subdomain ? ` (${data.worker.name}.${data.worker.subdomain}.workers.dev)` : ''}` : '–'}</span>
              <button type="button" className="shrink-0 text-xs font-medium text-primary-text hover:underline" onClick={() => run('detect', () => post('/admin/cloudflare/detect').then(() => cf.refetch()), 'Worker detectado')}>
                {busy === 'detect' ? 'Detectando…' : 'Detectar de novo'}
              </button>
            </dd>
            <dt className="text-faint">Banco de dados D1</dt>
            <dd className="truncate font-mono text-xs">{data?.worker?.d1Id ?? '–'}</dd>
          </dl>
          <div className="border-t border-border pt-3">
            <div className="mb-1 text-xs font-medium text-faint">Permissões</div>
            {data?.permissions.length ? <PermissionList permissions={data.permissions} compact /> : <div className="text-[13px] text-muted">Indisponível.</div>}
          </div>
        </div>
      )}
    </Card>
  );
}

interface StorageInfo {
  mode: 'text' | 'r2';
  configured: boolean;
  bucket: string | null;
  accessKeyId: string | null;
  r2Enabled: boolean | null;
  bucketPermission: boolean;
  buckets?: string[];
  accountId: string | null;
  summary: { d1Bytes: number | null; messages: number };
}

function StorageSection() {
  const storage = useQuery({ queryKey: ['admin', 'storage'], queryFn: () => get<StorageInfo>('/admin/storage') });
  const [bucket, setBucket] = useState('openinbox-mail');
  const [keyId, setKeyId] = useState('');
  const [secret, setSecret] = useState('');
  const { run, busy } = useAction();
  const invalidate = useInvalidate();
  const s = storage.data;
  const refresh = () => invalidate(['admin', 'storage'], ['admin', 'overview'], ['session']);
  const dash = s?.accountId ? `https://dash.cloudflare.com/${s.accountId}/r2` : 'https://dash.cloudflare.com/?to=/:account/r2';
  const link = 'inline-flex items-center gap-0.5 font-medium text-primary-text hover:underline';

  return (
    <section id="storage" className="scroll-mt-6">
      <Card>
        <CardHeader icon={<HardDrive />} title="Armazenamento de anexos" description={s?.mode === 'r2' ? 'Anexos ativados' : 'Modo somente texto'} />
        {storage.isLoading ? (
          <PageSpinner />
        ) : (
          <div className="flex flex-col gap-4 px-5 py-[18px]">
            {s?.configured && (
              <div className="grid">
                <SegmentedControl
                  value={s.mode}
                  onChange={(mode) => run('mode', () => post('/admin/storage/mode', { mode }).then(refresh), mode === 'r2' ? 'Anexos ativados' : 'Modo somente texto ativado')}
                  options={[
                    { value: 'text', label: 'Somente texto' },
                    { value: 'r2', label: 'R2' },
                  ]}
                />
              </div>
            )}
            <p className="text-[13px] leading-relaxed text-muted text-pretty">
              {s?.mode === 'r2'
                ? `Os e-mails novos são guardados por inteiro no bucket R2 "${s.bucket}". Você pode anexar arquivos ao escrever.`
                : 'O texto das mensagens fica no D1. Os anexos são listados, mas não guardados (exceto em mensagens pequenas), e não é possível anexar arquivos ao escrever. O plano gratuito do R2 inclui 10 GB.'}
            </p>
            {s?.configured && (
              <div className="flex flex-wrap items-center gap-2.5 text-[12.5px]">
                <StatusPill tone="success">Conectado</StatusPill>
                <span className="min-w-0 flex-1 truncate text-muted">
                  Bucket {s.bucket} · chave {s.accessKeyId}
                </span>
                <Button
                  size="xs"
                  loading={busy === 'test'}
                  onClick={() =>
                    run(
                      'test',
                      async () => {
                        const r = await post<{ ok: boolean; message?: string }>('/admin/storage/test');
                        if (!r.ok) throw new Error(r.message);
                      },
                      'O R2 funciona',
                    )
                  }
                >
                  Testar
                </Button>
              </div>
            )}
            <ol className="flex flex-col gap-4">
              <SetupStep n={1} title="Ative o R2 na sua conta da Cloudflare" done={s?.r2Enabled === true}>
                O R2 tem um plano gratuito (10 GB), mas a Cloudflare pede uma forma de pagamento antes de ativá-lo.{' '}
                <a href={dash} target="_blank" rel="noreferrer" className={link}>
                  Abrir o R2 <ExternalLink className="h-3 w-3" />
                </a>
                {s?.r2Enabled === false && <div className="mt-1 text-warning">O R2 ainda não está ativado nesta conta.</div>}
              </SetupStep>
              <SetupStep n={2} title="Crie um bucket" done={s?.configured || s?.buckets?.includes(bucket)}>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Input value={bucket} onChange={(e) => setBucket(e.target.value.toLowerCase())} className="max-w-60 font-mono text-xs" aria-label="Nome do bucket" />
                  {s?.buckets?.includes(bucket) ? (
                    <span className="self-center text-xs text-muted">Este bucket já existe. Agora, as chaves dele.</span>
                  ) : s?.bucketPermission ? (
                    <Button size="sm" className="h-9" loading={busy === 'bucket'} onClick={() => run('bucket', () => post('/admin/storage/bucket', { bucket }).then(refresh), `O bucket ${bucket} está pronto`)}>
                      Criar para mim
                    </Button>
                  ) : (
                    <span className="self-center text-xs text-muted">Crie-o no painel do R2 (o token não tem permissão para o R2) e depois informe o nome dele aqui.</span>
                  )}
                </div>
              </SetupStep>
              <SetupStep n={3} title="Crie um token de API do R2 e cole as chaves S3" done={s?.configured}>
                Permissão: <b className="font-medium text-fg">Object Read &amp; Write</b>, restrita a esse bucket.{' '}
                <a href={`${dash}/api-tokens`} target="_blank" rel="noreferrer" className={link}>
                  Abrir os tokens de API do R2 <ExternalLink className="h-3 w-3" />
                </a>
                <form
                  className="mt-3 grid gap-2.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(
                      'connect',
                      () =>
                        post('/admin/storage/r2', { bucket, accessKeyId: keyId, secretAccessKey: secret }).then(() => {
                          setSecret('');
                          refresh();
                        }),
                      'Anexos ativados',
                    );
                  }}
                >
                  <Input value={keyId} onChange={(e) => setKeyId(e.target.value)} placeholder="Access Key ID" className="font-mono text-xs" required />
                  <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Secret Access Key" required />
                  <div>
                    <Button type="submit" variant="primary" loading={busy === 'connect'}>
                      Verificar e ativar
                    </Button>
                  </div>
                </form>
              </SetupStep>
            </ol>
            <p className="text-xs text-faint text-pretty">As chaves ficam criptografadas no D1 e são usadas pela API S3 do R2, então novas implantações nunca desfazem isto. Os e-mails que chegaram no modo somente texto continuam somente texto.</p>
          </div>
        )}
      </Card>
    </section>
  );
}

function SetupStep({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', done ? 'bg-success-soft text-success' : 'bg-primary text-primary-fg')}>{done ? <Check className="h-3.5 w-3.5" /> : n}</span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className={cn('text-[13px]', done ? 'text-muted' : 'font-semibold')}>{title}</div>
        <div className="mt-0.5 text-[12.5px] text-muted text-pretty">{children}</div>
      </div>
    </li>
  );
}
