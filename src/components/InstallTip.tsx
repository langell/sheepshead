'use client';
import { useEffect, useState } from 'react';

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const KEY = 'ss:install-tip-dismissed';

/** One-time tip: iPhone users add to the Home Screen by hand; Chrome/Android get a real Install button. */
export function InstallTip() {
  const [mode, setMode] = useState<'ios' | 'prompt' | null>(null);
  const [evt, setEvt] = useState<Prompt | null>(null);
  useEffect(() => {
    if (localStorage.getItem(KEY)) return;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
    if (standalone) return;
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { setMode('ios'); return; }
    const on = (e: Event) => { e.preventDefault(); setEvt(e as Prompt); setMode('prompt'); };
    window.addEventListener('beforeinstallprompt', on);
    return () => window.removeEventListener('beforeinstallprompt', on);
  }, []);
  if (!mode) return null;
  const dismiss = () => { localStorage.setItem(KEY, '1'); setMode(null); };
  return (
    <div className="install-tip" role="note">
      <div>
        <b>Put Sheepshead on your Home Screen</b>
        <p>{mode === 'ios'
          ? 'Tap the Share button, then “Add to Home Screen”. You get a full-screen table and alerts when it’s your turn.'
          : 'Install it like an app for a full-screen table and alerts when it’s your turn.'}</p>
      </div>
      <div className="install-actions">
        {mode === 'prompt' && evt && <button className="btn primary small" onClick={async () => { await evt.prompt(); dismiss(); }}>Install</button>}
        <button className="btn small" onClick={dismiss}>{mode === 'ios' ? 'Got it' : 'Not now'}</button>
      </div>
    </div>
  );
}
