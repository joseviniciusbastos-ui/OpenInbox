import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, onApiError } from './lib/api';
import { initTheme } from './lib/theme';
import { initAparencia } from './lib/sirius-aparencia';
import { ToastProvider } from './components/ui/overlay';
import { App } from './App';
import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-ext-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import '@fontsource/atkinson-hyperlegible/latin-ext-700.css';
import '@fontsource-variable/nunito/wght.css';
import './index.css';
import './sirius-tema.css';

initAparencia();
initTheme();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

// A lost session or an unclaimed instance sends the app back to sign-in or setup.
onApiError((e) => {
  if ((e.status === 401 && e.code !== 'invalid_login' && e.code !== 'invalid_code') || e.code === 'setup_required' || e.code === 'password_change_required') {
    queryClient.invalidateQueries({ queryKey: ['session'] });
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
