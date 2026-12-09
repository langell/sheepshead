'use client';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { tokenKey, useOnlineRoom } from '@/client/controller';
import { Table } from '@/components/Table';
import { Lobby } from '@/components/Lobby';

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = use(params);
  const code = raw.toUpperCase();
  const [seated, setSeated] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setName((n) => n || (localStorage.getItem('ss:name') ?? ''));
    const tok = localStorage.getItem(tokenKey(code));
    if (!tok) { setSeated(false); return; }
    // Confirm the saved seat is still ours (rejoin keeps the same seat).
    fetch(`/api/rooms/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok, name: localStorage.getItem('ss:name') }) })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (ok) { localStorage.setItem(tokenKey(code), d.token); setSeated(true); }
        else { setErr(d.error); setSeated(false); }
      });
  }, [code]);

  const join = async () => {
    localStorage.setItem('ss:name', name.trim());
    const r = await fetch(`/api/rooms/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
    const d = await r.json();
    if (!r.ok) { setErr(d.error); return; }
    localStorage.setItem(tokenKey(code), d.token);
    setSeated(true);
  };

  if (seated === null) return <div className="center-screen">Finding table {code}…</div>;
  if (!seated) {
    return (
      <div className="home">
        <div className="home-hero"><h1>Table {code}</h1><p>Join this Sheepshead table</p></div>
        <div className="panel">
          <label className="field"><span>Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="Your name" /></label>
          <button className="btn primary big" disabled={!name.trim()} onClick={join}>Take a seat</button>
          {err && <p className="error-line">{err}</p>}
        </div>
      </div>
    );
  }
  return <Room code={code} />;
}

function Room({ code }: { code: string }) {
  const router = useRouter();
  const ctl = useOnlineRoom(code);
  if (ctl.status === 'loading') return <div className="center-screen">Connecting…</div>;
  if (ctl.status === 'error') return (
    <div className="center-screen">
      <p>{ctl.error ?? 'This table is no longer available.'}</p>
      <button className="btn primary" onClick={() => router.push('/')}>Home</button>
    </div>
  );
  const exit = () => { if (confirm('Leave the table? A computer player will take your seat.')) { ctl.leave?.(); router.push('/'); } };
  if (ctl.status === 'lobby') return <Lobby ctl={ctl} onExit={exit} />;
  return <Table ctl={ctl} onExit={() => router.push('/')} />;
}
