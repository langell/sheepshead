'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BotLevel, DEFAULT_RULES, RuleSet, Variant } from '@/engine';
import { tokenKey } from '@/client/controller';
import { forgetTable, recentTables, rememberTable } from '@/client/recent';
import { RulesSummary, SettingsSheet } from '@/components/Settings';
import { PlayingCard } from '@/components/Card';
import { Sheet } from '@/components/Table';
import { InstallTip } from '@/components/InstallTip';
import { AvatarButton, AvatarPicker } from '@/components/Avatar';
import { getAvatar, saveAvatar } from '@/client/avatar';

interface Prefs { variant: Variant; cents: number; cracking: boolean; noPick: 'leaster' | 'doublers'; bump: boolean; clock: number; level: BotLevel }
const DEFAULT_PREFS: Prefs = { variant: 'jack', cents: 0, cracking: true, noPick: 'leaster', bump: false, clock: 45, level: 'normal' };

interface TableInfo { code: string; host: string | null; status: string; over: boolean; handInProgress: boolean; players: string[] }

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'start' | 'practice' | 'settings'>(null);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [avatar, setAvatar] = useState('');
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    setName((n) => n || (localStorage.getItem('ss:name') ?? ''));
    setAvatar(getAvatar());
    try { setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem('ss:table-prefs') ?? '{}') }); } catch {}
    // Tables this phone is seated at: show the ones that are still going.
    for (const t of recentTables()) {
      fetch(`/api/rooms/${t.code}/info`, { cache: 'no-store' }).then(async (r) => {
        if (!r.ok) { forgetTable(t.code); return; }
        const d = (await r.json()) as TableInfo;
        setTables((list) => [...list.filter((x) => x.code !== d.code), d]);
      }).catch(() => {});
    }
  }, []);
  const set = (p: Partial<Prefs>) => setPrefs((x) => ({ ...x, ...p }));
  const save = () => {
    localStorage.setItem('ss:name', name.trim());
    localStorage.setItem('ss:table-prefs', JSON.stringify(prefs));
  };
  const rules: RuleSet = {
    ...DEFAULT_RULES, variant: prefs.variant, centsPerPoint: prefs.cents, cracking: prefs.cracking,
    noPick: prefs.noPick, doubleOnBump: prefs.bump, turnSeconds: prefs.clock,
  };
  const needName = !name.trim();

  const create = async () => {
    save(); setBusy(true); setErr(null);
    try {
      const res = await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, rules, avatar }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      localStorage.setItem(tokenKey(d.code), d.token);
      rememberTable(d.code);
      router.push(`/room/${d.code}`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const join = (e?: React.FormEvent) => {
    e?.preventDefault();
    save();
    const c = code.trim().toUpperCase();
    if (c.length === 4) router.push(`/room/${c}`);
  };
  const practice = () => {
    save();
    const q = new URLSearchParams({ variant: prefs.variant, cents: String(prefs.cents), cracking: prefs.cracking ? '1' : '0', nopick: prefs.noPick, bump: prefs.bump ? '1' : '0', level: prefs.level });
    router.push(`/play?${q}`);
  };
  const live = tables.filter((t) => !t.over).sort((a, b) => a.code.localeCompare(b.code));

  return (
    <div className="home">
      <div className="home-hero">
        <div className="hero-fan" aria-hidden>
          <PlayingCard card="QC" size="lg" style={{ transform: 'translateX(-50%) rotate(-16deg)' }} />
          <PlayingCard card="JD" size="lg" style={{ transform: 'translateX(-50%) rotate(0deg) translateY(-6px)' }} />
          <PlayingCard card="AH" size="lg" style={{ transform: 'translateX(-50%) rotate(16deg)' }} />
        </div>
        <h1 className="logo">Sheepshead</h1>
        <p className="tagline">Five-handed, the way it’s played back home. Computer players take any empty seats.</p>
      </div>

      <InstallTip />

      <div className="panel">
        <div className="name-row">
          <AvatarButton value={avatar} name={name} onClick={() => setPicking(true)} />
          <label className="field">
            <span>Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="Your name" autoComplete="nickname" />
          </label>
        </div>
        <button className="btn primary big" disabled={needName || busy} onClick={() => setSheet('start')}>Start a table for friends</button>
        <form className="join" onSubmit={join}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} maxLength={4}
            placeholder="Code" inputMode="text" autoCapitalize="characters" aria-label="Table code" />
          <button className="btn" type="submit" disabled={needName || code.length !== 4}>Join</button>
        </form>
        <button className="btn big ghost" disabled={needName} onClick={() => setSheet('practice')}>Practice against the computer</button>
        {needName && <p className="dim center">Enter your name to play</p>}
        {err && <p className="error-line">{err}</p>}
      </div>

      {live.length > 0 && (
        <div className="panel">
          <h3>Your tables</h3>
          {live.map((t) => (
            <div key={t.code} className="recent-row">
              <div>
                <b>{t.host ? `${t.host}’s table` : `Table ${t.code}`}</b>
                <div className="dim">{t.code}, {t.status === 'lobby' ? 'waiting to deal' : t.handInProgress ? 'hand in progress' : 'between hands'}, {t.players.length} {t.players.length === 1 ? 'player' : 'players'}</div>
              </div>
              <div className="recent-actions">
                <button className="btn primary small" onClick={() => router.push(`/room/${t.code}`)}>Rejoin</button>
                <button className="icon-btn" aria-label={`Forget table ${t.code}`} onClick={() => { forgetTable(t.code); setTables((x) => x.filter((y) => y.code !== t.code)); }}>✕</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <nav className="home-links">
        <Link className="link" href="/rules">How to play</Link>
        <Link className="link" href="/cards">Card rankings</Link>
        <button className="link" onClick={() => setSheet('settings')}>Settings</button>
      </nav>

      {sheet === 'start' && (
        <Sheet title="Start a table" onClose={() => setSheet(null)}>
          <TableOptions prefs={prefs} set={set} online />
          <RulesSummary rules={rules} />
          <button className="btn primary big" disabled={busy} onClick={create}>{busy ? 'Setting the table…' : 'Start the table'}</button>
        </Sheet>
      )}
      {sheet === 'practice' && (
        <Sheet title="Practice" onClose={() => setSheet(null)}>
          <div className="field">
            <span>Computer players</span>
            <div className="seg">
              <button className={prefs.level === 'easy' ? 'on' : ''} onClick={() => set({ level: 'easy' })}>Easy</button>
              <button className={prefs.level === 'normal' ? 'on' : ''} onClick={() => set({ level: 'normal' })}>Normal</button>
            </div>
          </div>
          <TableOptions prefs={prefs} set={set} />
          <button className="btn primary big" onClick={practice}>Deal me in</button>
        </Sheet>
      )}
      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} />}
      {picking && <AvatarPicker value={avatar} name={name} onClose={() => setPicking(false)} onPick={(a) => { setAvatar(a); saveAvatar(a); }} />}
    </div>
  );
}

function TableOptions({ prefs, set, online }: { prefs: Prefs; set: (p: Partial<Prefs>) => void; online?: boolean }) {
  return (
    <>
      <div className="field">
        <span>Partner</span>
        <div className="seg">
          <button className={prefs.variant === 'jack' ? 'on' : ''} onClick={() => set({ variant: 'jack' })}>Jack of Diamonds</button>
          <button className={prefs.variant === 'ace' ? 'on' : ''} onClick={() => set({ variant: 'ace' })}>Call an Ace</button>
        </div>
      </div>
      <div className="field">
        <span>If everyone passes</span>
        <div className="seg">
          <button className={prefs.noPick === 'leaster' ? 'on' : ''} onClick={() => set({ noPick: 'leaster' })}>Leaster</button>
          <button className={prefs.noPick === 'doublers' ? 'on' : ''} onClick={() => set({ noPick: 'doublers' })}>Doublers</button>
        </div>
      </div>
      <div className="field row2">
        <label>
          <span>Scoring</span>
          <select value={prefs.cents} onChange={(e) => set({ cents: Number(e.target.value) })}>
            {[0, 5, 10, 25, 50, 100].map((c) => <option key={c} value={c}>{c === 0 ? 'Points only' : c < 100 ? `${c}¢ a point` : '$1 a point'}</option>)}
          </select>
        </label>
        {online && (
          <label>
            <span>Turn clock</span>
            <select value={prefs.clock} onChange={(e) => set({ clock: Number(e.target.value) })}>
              {[30, 45, 60, 90, 0].map((c) => <option key={c} value={c}>{c === 0 ? 'No clock' : `${c} seconds`}</option>)}
            </select>
          </label>
        )}
      </div>
      <label className="setting toggle"><span>Cracking</span><input type="checkbox" checked={prefs.cracking} onChange={(e) => set({ cracking: e.target.checked })} /></label>
      <label className="setting toggle"><span>Losing picker pays double</span><input type="checkbox" checked={prefs.bump} onChange={(e) => set({ bump: e.target.checked })} /></label>
    </>
  );
}
