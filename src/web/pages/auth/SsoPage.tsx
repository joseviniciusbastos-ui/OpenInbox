import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { errorText } from '../../lib/api';
import { useRefreshSession } from '../../lib/session';
import { enterWithToken, takeTokenFromHash } from '../../lib/sirius-login';
import { Alert, PageSpinner } from '../../components/ui/misc';
import { AuthLayout } from './AuthLayout';

// Entrada direta: chega aqui vindo do botão "E-mail" do painel ou do retorno do Google.
export function SsoPage() {
  const refresh = useRefreshSession();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const { token, error: hashError } = takeTokenFromHash();
    if (!token) {
      setError(hashError ? `O login não foi concluído: ${hashError}` : 'Entre pelo painel do Sirius ou use a tela de login.');
      return;
    }
    enterWithToken(token)
      .then(async () => {
        await refresh();
        navigate('/', { replace: true });
      })
      .catch((e) => setError(errorText(e)));
  }, [navigate, refresh]);

  if (!error) return <PageSpinner />;
  return (
    <AuthLayout title="Não foi possível entrar" footer={<Link to="/login" className="hover:text-fg">Ir para a tela de login</Link>}>
      <Alert tone="danger">{error}</Alert>
    </AuthLayout>
  );
}
