import { brandName } from '../../components/Logo';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { post, errorText } from '../../lib/api';
import { useRefreshSession, useSession } from '../../lib/session';
import { enterWithToken, googleUrl, passwordToken } from '../../lib/sirius-login';
import { Button } from '../../components/ui/button';
import { Field, Input, PasswordInput } from '../../components/ui/form';
import { Alert } from '../../components/ui/misc';
import { AuthLayout } from './AuthLayout';

export function LoginPage() {
  const { data: session } = useSession();
  const refresh = useRefreshSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sirius = session?.sirius ?? null;
  // Sem o Sirius configurado, ou no acesso de emergência do dono (?dono=1), vale a senha do próprio e-mail.
  const emergency = !sirius || params.get('dono') === '1';

  const finish = async () => {
    await refresh();
    const next = params.get('next');
    navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (emergency) await post('/auth/login', { email, password });
      else await enterWithToken(await passwordToken(sirius!, email, password));
      await finish();
    } catch (err) {
      setError(err instanceof Error ? errorText(err) : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={`Entrar no ${brandName(session?.instanceName)}`}
      subtitle={emergency && sirius ? 'Acesso de emergência do dono' : 'Use a mesma conta do painel do Sirius'}
      footer={
        emergency ? (
          <span className="space-x-3">
            <Link to="/recover" className="hover:text-fg">O dono perdeu o acesso?</Link>
            {sirius && <Link to="/login" className="hover:text-fg">Voltar ao login do Sirius</Link>}
          </span>
        ) : (
          <Link to="/login?dono=1" className="hover:text-fg">Acesso de emergência do dono</Link>
        )
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {!emergency && sirius && (
          <>
            <Button type="button" variant="secondary" className="w-full justify-center" size="lg" onClick={() => (window.location.href = googleUrl(sirius))}>
              Entrar com o Google
            </Button>
            <div className="flex items-center gap-3 text-xs text-muted">
              <span className="h-px flex-1 bg-border" />
              ou com e-mail e senha
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}
        <form onSubmit={submit} className="space-y-4">
          <Field label="E-mail" id="email">
            <Input id="email" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@siriusnode.com.br" />
          </Field>
          <Field label="Senha" id="password">
            <PasswordInput id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" className="w-full justify-center" size="lg" loading={busy}>
            Entrar
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
