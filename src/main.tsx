import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Silent autoUpdate Service Worker registration in Production; clean up dev SWs in Development
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.PROD) {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          registration.update().catch(() => {});
        })
        .catch(() => {});
    } else {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          registrations.forEach((reg) => reg.unregister());
        })
        .catch(() => {});
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
