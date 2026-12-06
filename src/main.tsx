import './polyfills';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error',
    };
  }

  handleResetApp = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // ignore
    }
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center bg-[#0b1120] text-slate-100 p-6"
        >
          <div className="max-w-sm w-full rounded-2xl bg-[#1e293b] border border-slate-700 p-6 text-center space-y-4">
            <h1 className="text-lg font-bold text-emerald-400">Print Amir</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              حدث خطأ غير متوقع في المتصفح. اضغط إعادة التهيئة لمسح الكاش المؤقت وتشغيل التطبيق.
            </p>
            <p className="text-[11px] font-mono text-rose-300 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleResetApp}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
            >
              إعادة التهيئة والتشغيل
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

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

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
