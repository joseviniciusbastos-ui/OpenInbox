import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { renderSVG } from 'uqr';
import { Bell, KeyRound, Laptop, Monitor, Moon, Shield, Sun, Trash } from 'lucide-react';
import { del, get, patch, post, errorText } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { useAction } from '../../lib/hooks';
import { useRefreshSession, useUser } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { storageGet, storageSet } from '../../lib/utils';
import { Button } from '../../components/ui/button';
import { Field, Input, PasswordInput, SegmentedControl, Switch } from '../../components/ui/form';
import { Alert, Badge, Card, CardHeader, CopyButton, PageHeader } from '../../components/ui/misc';
import { Dialog } from '../../components/ui/overlay';
import { PasswordStrength } from '../../components/PasswordStrength';
import { SiriusAparenciaCard } from './SiriusAparencia';

// Each section is its own page in the settings sidebar.
export function ProfileSettings() {
  return (
    <div className="space-y-6">
      <PageHeader title="Perfil" description="Seu nome e o e-mail de acesso." />
      <Profile />
    </div>
  );
}

export function AppearanceSettings() {
  return (
    <div className="space-y-6">
      <PageHeader title="Aparência" description="Cores, texto e notificações deste navegador." />
      <SiriusAparenciaCard />
      <Appearance />
    </div>
  );
}

export function SecuritySettings() {
  return (
    <div className="space-y-6">
      <PageHeader title="Segurança" description="Sua senha e a verificação em duas etapas." />
      <Password />
      <TwoFactor />
    </div>
  );
}

export function DevicesSettings() {
  return (
    <div className="space-y-6">
      <PageHeader title="Dispositivos" description="Navegadores com acesso à sua conta. Encerre a sessão dos que você não reconhecer." />
      <Sessions />
    </div>
  );
}

function Profile() {
  const user = useUser();
  const refresh = useRefreshSession();
  const [name, setName] = useState(user?.name ?? '');
  const { run, busy } = useAction();
  return (
    <Card>
      <CardHeader title="Perfil" />
      <div className="space-y-4 p-5">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="E-mail de acesso" hint="Peça a um administrador para alterá-lo.">
          <Input value={user?.email ?? ''} disabled />
        </Field>
        <div className="flex justify-end">
          <Button variant="primary" loading={!!busy} onClick={() => run('save', () => patch('/account', { name }).then(refresh), 'Salvo')}>
            Salvar
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Appearance() {
  const [theme, setTheme] = useTheme();
  const [notify, setNotify] = useState(storageGet('oi.notify', false));
  const toggleNotify = async (on: boolean) => {
    if (on && 'Notification' in window && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') return;
    }
    setNotify(on);
    storageSet('oi.notify', on);
  };
  return (
    <Card>
      <CardHeader title="Tema e notificações" />
      <div className="space-y-5 p-5">
        <Field label="Tema">
          <SegmentedControl
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: <span className="flex items-center gap-1.5"><Sun className="h-3.5 w-3.5" />Claro</span> },
              { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon className="h-3.5 w-3.5" />Noturno</span> },
              { value: 'system', label: <span className="flex items-center gap-1.5"><Monitor className="h-3.5 w-3.5" />Automático</span> },
            ]}
          />
        </Field>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium">
              <Bell className="h-4 w-4" /> Notificações no computador
            </div>
            <div className="text-xs text-muted">Avisa sobre novas mensagens na caixa de entrada enquanto o Sirius E-mail está aberto em segundo plano (somente neste navegador).</div>
          </div>
          <Switch checked={notify} onChange={toggleNotify} label="Notificações no computador" />
        </div>
      </div>
    </Card>
  );
}

function Password() {
  const user = useUser();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const { run, busy } = useAction();
  return (
    <Card>
      <CardHeader icon={<KeyRound className="h-5 w-5" />} title="Senha" description="Ao alterá-la, suas outras sessões são encerradas." />
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (next !== confirm) return;
          run('pw', () => post('/account/password', { current, next }).then(() => { setCurrent(''); setNext(''); setConfirm(''); }), 'Senha alterada');
        }}
      >
        <Field label="Senha atual">
          <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required={!user?.mustChangePassword} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nova senha">
            <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required minLength={10} />
          </Field>
          <Field label="Confirmar" error={confirm && next !== confirm ? 'Não coincide' : undefined}>
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          </Field>
        </div>
        <PasswordStrength password={next} />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={!!busy}>
            Alterar senha
          </Button>
        </div>
      </form>
    </Card>
  );
}

function TwoFactor() {
  const user = useUser();
  const refresh = useRefreshSession();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [disable, setDisable] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { run, busy } = useAction();
  return (
    <Card>
      <CardHeader
        icon={<Shield className="h-5 w-5" />}
        title="Verificação em duas etapas"
        description="Pede um código de um aplicativo autenticador ao entrar."
        action={user?.totpEnabled ? <Badge tone="success">Ativada</Badge> : <Badge>Desativada</Badge>}
      />
      <div className="p-5">
        {user?.totpEnabled ? (
          <Button variant="outline" onClick={() => setDisable(true)}>
            Desativar
          </Button>
        ) : (
          <Button variant="primary" loading={busy === 'start'} onClick={() => run('start', async () => setSetup(await post<{ secret: string; uri: string }>('/account/2fa/setup')))}>
            Configurar verificação em duas etapas
          </Button>
        )}
      </div>
      <Dialog
        open={!!setup && !codes}
        onClose={() => setSetup(null)}
        title="Leia com seu aplicativo autenticador"
        footer={
          <Button
            variant="primary"
            loading={busy === 'enable'}
            onClick={() =>
              run('enable', async () => {
                setError('');
                try {
                  const r = await post<{ recoveryCodes: string[] }>('/account/2fa/enable', { code });
                  setCodes(r.recoveryCodes);
                } catch (e) {
                  setError(errorText(e));
                }
              })
            }
          >
            Verificar e ativar
          </Button>
        }
      >
        {setup && (
          <div className="space-y-4">
            <div className="mx-auto w-48 rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: renderSVG(setup.uri, { border: 1 }) }} />
            <div className="text-center text-xs text-muted">
              Ou digite esta chave: <span className="font-mono text-fg">{setup.secret.match(/.{1,4}/g)?.join(' ')}</span> <CopyButton text={setup.secret} />
            </div>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="Código de 6 dígitos do aplicativo">
              <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" className="text-center font-mono text-lg tracking-widest" autoFocus />
            </Field>
          </div>
        )}
      </Dialog>
      <Dialog
        open={!!codes}
        onClose={() => {
          setCodes(null);
          setSetup(null);
          refresh();
        }}
        title="Guarde seus códigos de recuperação"
        description="Cada código permite um acesso caso você perca o celular. Eles não serão exibidos de novo."
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setCodes(null);
              setSetup(null);
              refresh();
            }}
          >
            Já guardei
          </Button>
        }
      >
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface-2 p-4 font-mono text-sm">
          {codes?.map((c) => <span key={c}>{c}</span>)}
        </div>
        <div className="mt-2 flex justify-end">
          <CopyButton text={(codes ?? []).join('\n')} label="Copiar todos" />
        </div>
      </Dialog>
      <Dialog
        open={disable}
        onClose={() => setDisable(false)}
        title="Desativar a verificação em duas etapas?"
        size="sm"
        footer={
          <Button variant="danger" loading={busy === 'disable'} onClick={() => run('disable', () => post('/account/2fa/disable', { current: password }).then(() => { setDisable(false); setPassword(''); refresh(); }), 'Verificação em duas etapas desativada')}>
            Desativar
          </Button>
        }
      >
        <Field label="Sua senha">
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </Field>
      </Dialog>
    </Card>
  );
}

function Sessions() {
  const q = useQuery({ queryKey: ['sessions'], queryFn: () => get<{ id: string; ip: string | null; userAgent: string | null; createdAt: number; lastSeenAt: number; current: boolean }[]>('/account/sessions') });
  const { run } = useAction();
  const describe = (ua: string | null) => {
    if (!ua) return 'Dispositivo desconhecido';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
    const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : '';
    return `${browser}${os ? ` em ${os}` : ''}`;
  };
  useEffect(() => undefined, []);
  return (
    <Card>
      <CardHeader
        icon={<Laptop className="h-5 w-5" />}
        title="Dispositivos conectados"
        action={
          (q.data?.length ?? 0) > 1 && (
            <Button size="sm" onClick={() => run('all', () => post('/account/sessions/revoke-others').then(() => q.refetch()), 'Sessões encerradas nos outros dispositivos')}>
              Encerrar as outras sessões
            </Button>
          )
        }
      />
      <div className="divide-y divide-border">
        {q.data?.map((s) => (
          <div key={s.id} className="flex items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">
                {describe(s.userAgent)} {s.current && <Badge tone="success">Este dispositivo</Badge>}
              </div>
              <div className="text-xs text-muted">
                {s.ip ?? 'IP desconhecido'} · ativo {timeAgo(s.lastSeenAt)} · conectado {timeAgo(s.createdAt)}
              </div>
            </div>
            {!s.current && (
              <Button size="xs" variant="ghost" icon={<Trash className="h-3.5 w-3.5" />} onClick={() => run('rm', () => del(`/account/sessions/${s.id}`).then(() => q.refetch()))}>
                Encerrar sessão
              </Button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
