'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEFAULT_RULES, RuleSet, Variant } from '@/engine';
import { tokenKey } from '@/client/controller';
import { RulesSummary, SettingsSheet } from '@/components/Settings';

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [variant, setVariant] = useState<Variant>('jack');
  const [cents, setCents] = useState(10);
  const [cracking, setCracking] = useState(true);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    setName((n) => n || (localStorage.getItem('ss:name') ?? ''));
    const prefs = JSON.parse(localStorage.getItem('ss:table-prefs') ?? '{}');
    if (prefs.variant) setVariant(prefs.variant);
    if (prefs.cents !== undefined) setCents(prefs.cents);
    if (prefs.cracking !== undefined) setCracking(prefs.cracking);
  }, []);
  const save = () => {
    localStorage.setItem('ss:name', name.trim());
    localStorage.setItem('ss:table-prefs', JSON.stringify({ variant, cents, cracking }));
  };
  const rules: RuleSet = { ...DEFAULT_RULES, variant, centsPerPoint: cents, cracking };

  const needName = !name.trim();
  const create = async () => {
    save(); setBusy(true); setErr(null);
    try {
      const res = await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, rules }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      localStorage.setItem(tokenKey(d.code), d.token);
      router.push(`/room/${d.code}`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const join = () => {
    save();
    const c = code.trim().toUpperCase();
    if (c.length === 4) router.push(`/room/${c}`);
  };
  const solo = () => {
    save();
    router.push(`/play?variant=${variant}&cents=${cents}&cracking=${cracking ? 1 : 0}`);
  };

  return (
    <div className="home">
      <div className="home-hero">
        <div className="logo-cards"><span>Q♣</span><span>J♦</span><span>A♥</span></div>
        <h1>Sheepshead</h1>
        <p>Five-handed · play with friends · computer players fill empty seats</p>
      </div>

      <div className="panel">
        <label className="field">
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="e.g. Lonny" autoComplete="nickname" />
        </label>

        <div className="field">
          <span>Partner</span>
          <div className="seg">
            <button className={variant === 'jack' ? 'on' : ''} onClick={() => setVariant('jack')}>Jack of Diamonds</button>
            <button className={variant === 'ace' ? 'on' : ''} onClick={() => setVariant('ace')}>Call an Ace</button>
          </div>
        </div>
        <div className="field row2">
          <label>
            <span>Per point</span>
            <select value={cents} onChange={(e) => setCents(Number(e.target.value))}>
              {[0, 5, 10, 25, 50, 100].map((c) => <option key={c} value={c}>{c === 0 ? 'Just points' : c < 100 ? `${c}¢` : '$1'}</option>)}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={cracking} onChange={(e) => setCracking(e.target.checked)} />
            <span>Cracking</span>
          </label>
        </div>
        <button className="link" onClick={() => setShowRules((s) => !s)}>{showRules ? 'Hide rules' : 'How this table plays'}</button>
        {showRules && <RulesSummary rules={rules} />}
      </div>

      <div className="panel">
        <button className="btn primary big" disabled={needName || busy} onClick={create}>Start a table with friends</button>
        <div className="join">
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} maxLength={4}
            placeholder="CODE" inputMode="text" autoCapitalize="characters" aria-label="Room code" />
          <button className="btn" disabled={needName || code.length !== 4} onClick={join}>Join</button>
        </div>
        <button className="btn big ghost" disabled={needName} onClick={solo}>Practice vs computer</button>
        {needName && <p className="dim center">Enter your name to play</p>}
        {err && <p className="error-line">{err}</p>}
      </div>
      <button className="link center" onClick={() => setSettings(true)}>Settings &amp; themes</button>
      {settings && <SettingsSheet onClose={() => setSettings(false)} />}
    </div>
  );
}
