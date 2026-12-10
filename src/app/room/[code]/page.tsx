'use client';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { tokenKey, useOnlineRoom } from '@/client/controller';
import { Table } from '@/components/Table';
import { Lobby } from '@/components/Lobby';
import type { RuleSet } from '@/engine';
import { forgetTable, rememberTable } from '@/client/recent';

interface Info {
  code: string; status: 'lobby' | 'playing'; rules: RuleSet; host: string | null; players: string[];
  openSeats: number; handInProgress: boolean; over: boolean; locked: boolean;
}

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = use(params);
  const code = raw.toUpperCase();
  const [seated, setSeated] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName((n) => n || (localStorage.getItem('ss:name') ?? ''));
    const loadInfo = () => fetch(`/api/rooms/${code}/info`, { cache: 'no-store' })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (ok) setInfo(d); else setErr(d.error === 'Room not found' ? `There’s no table with the code ${code}. Check the code and try again.` : d.error); });
    const tok = localStorage.getItem(tokenKey(code));
    if (!tok) { setSeated(false); loadInfo(); return; }
    // Rejoin only: an old saved seat that's gone sends you to the invite screen instead of seating you silently.
    fetch(`/api/rooms/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok, rejoin: true }) })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (ok) { localStorage.setItem(tokenKey(code), d.token); rememberTable(code); setSeated(true); return; }
        forgetTable(code);
        setSeated(false);
        loadInfo();
      });
  }, [code]);

  const join = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const nm = name.trim();
    if (!nm) return;
    setBusy(true); setErr(null);
    localStorage.setItem('ss:name', nm);
    const r = await fetch(`/api/rooms/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: nm }) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setErr(d.error); return; }
    localStorage.setItem(tokenKey(code), d.token);
    rememberTable(code);
    setSeated(true);
  };

  if (seated === null) return <div className="center-screen">Finding table {code}…</div>;
  if (!seated) {
    const full = info && info.openSeats === 0;
    const closed = info?.over;
    const locked = info?.locked;
    return (
      <div className="home">
        <div className="home-hero">
          <p className="tagline">You’re invited to play Sheepshead</p>
          <h1 className="logo" style={{ fontSize: 46 }}>{info?.host ? `${info.host}’s table` : `Table ${code}`}</h1>
          {info && (
            <p className="tagline">
              {info.rules.variant === 'jack' ? 'Jack of Diamonds' : 'Call an Ace'}
              {info.rules.centsPerPoint > 0 ? `, ${info.rules.centsPerPoint}¢ a point` : ''}
              {info.rules.cracking ? ', cracking on' : ''}
            </p>
          )}
        </div>
        <form className="panel" onSubmit={join}>
          {info && info.players.length > 0 && (
            <div className="seated-now">
              <span className="dim">At the table:</span>
              {info.players.map((p, i) => <span key={i} className="chip">{p}</span>)}
            </div>
          )}
          {closed ? <p className="error-line">This match is over.</p>
            : locked ? <p className="error-line">The host has locked this table, so new players can’t join right now.</p>
            : full ? <p className="error-line">This table is full.</p>
            : (
              <>
                <label className="field">
                  <span>What should we call you?</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="Your name"
                    autoFocus autoComplete="nickname" enterKeyHint="go" onFocus={(e) => e.currentTarget.select()} />
                </label>
                <p className="dim">Your name is how the others see you at the table.</p>
                {info?.status === 'playing' && info.handInProgress && (
                  <p className="dim">A hand is underway. You’ll watch the rest of it and sit in when the next hand is dealt.</p>
                )}
                <button className="btn primary big" type="submit" disabled={!name.trim() || busy}>{busy ? 'Taking your seat…' : 'Take a seat'}</button>
              </>
            )}
          {err && <p className="error-line">{err}</p>}
        </form>
        <a className="link center" href="/">Go to the home screen</a>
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
      <ForgetOnMount code={code} />
      <p>{ctl.error ?? 'This table is no longer available.'}</p>
      <button className="btn primary" onClick={() => router.push('/')}>Home</button>
    </div>
  );
  const exit = () => { if (confirm('Leave the table? A computer player will take your seat.')) { ctl.leave?.(); forgetTable(code); router.push('/'); } };
  if (ctl.status === 'lobby') return <Lobby ctl={ctl} onExit={exit} />;
  return <Table ctl={ctl} onExit={() => router.push('/')} />;
}

function ForgetOnMount({ code }: { code: string }) {
  useEffect(() => { forgetTable(code); }, [code]);
  return null;
}
