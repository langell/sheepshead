'use client';
import { useEffect } from 'react';

let sent = 0;
export function reportError(message: string, stack?: string) {
  if (sent++ > 5) return; // don't flood the logs from one page
  try {
    navigator.sendBeacon?.('/api/log', new Blob([JSON.stringify({ message, stack, url: location.pathname })], { type: 'application/json' }))
      || fetch('/api/log', { method: 'POST', body: JSON.stringify({ message, stack, url: location.pathname }), keepalive: true });
  } catch { /* never let reporting break the app */ }
}

export function ErrorReporter() {
  useEffect(() => {
    const onErr = (e: ErrorEvent) => reportError(e.message, e.error?.stack);
    const onRej = (e: PromiseRejectionEvent) => reportError(String(e.reason?.message ?? e.reason), e.reason?.stack);
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onRej); };
  }, []);
  return null;
}
