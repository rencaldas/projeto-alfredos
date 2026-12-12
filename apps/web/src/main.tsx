import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ConfirmProvider, ToastProvider } from './components/ui';
import { isNative } from './lib/native';
import './styles.css';

if (isNative) document.documentElement.classList.add('native');

// Service worker só na versão compilada: no modo dev ele atrapalharia o recarregamento.
// No app Android os arquivos já estão no aparelho: não precisa de service worker.
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2 } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <ConfirmProvider>
            <App />
          </ConfirmProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
