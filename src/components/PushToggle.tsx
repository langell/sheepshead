'use client';
import { useEffect, useState } from 'react';
import { tokenKey } from '@/client/controller';
import { PUSH_PREF, getSubscription, pushSupport, sendSubscription, type PushSupport } from '@/client/push';

export function PushToggle({ code }: { code: string }) {
  const [support, setSupport] = useState<PushSupport>('unsupported');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setSupport(pushSupport());
    setOn(localStorage.getItem(PUSH_PREF) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted');
  }, []);

  const toggle = async (want: boolean) => {
    setBusy(true); setNote(null);
    try {
      const token = localStorage.getItem(tokenKey(code)) ?? '';
      if (want) {
        const sub = await getSubscription(true);
        if (!sub) { setNote('Notifications are blocked. Allow them for this site in your phone’s settings.'); setOn(false); return; }
        await sendSubscription(code, token, sub);
        localStorage.setItem(PUSH_PREF, '1');
        setOn(true);
        setNote('You’ll get a notification when it’s your turn and the app is in the background.');
      } else {
        await sendSubscription(code, token, null);
        localStorage.setItem(PUSH_PREF, '0');
        setOn(false);
      }
    } catch {
      setNote('Couldn’t turn on alerts. Try again in a moment.');
    } finally { setBusy(false); }
  };

  return (
    <div className="setting">
      <label className="toggle-row">
        <span>Notify me when it’s my turn</span>
        <input type="checkbox" checked={on} disabled={busy || support !== 'ok'} onChange={(e) => toggle(e.target.checked)} />
      </label>
      {support === 'needs-install' && <p className="dim">On iPhone, add Sheepshead to your Home Screen first: tap Share, then Add to Home Screen. Open it from there and turn this on.</p>}
      {support === 'unsupported' && <p className="dim">This browser can’t show notifications.</p>}
      {support === 'not-configured' && <p className="dim">Turn alerts aren’t set up on this server yet.</p>}
      {note && <p className="dim">{note}</p>}
    </div>
  );
}
