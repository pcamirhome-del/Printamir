import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register offline-first PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration handled gracefully
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
