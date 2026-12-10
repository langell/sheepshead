'use client';
import { useEffect, useState } from 'react';
import { RuleSet } from '@/engine';
import { THEMES, themeById } from '@/client/themes';
import { Sheet } from './Table';

export interface Settings { theme: string; trumpHint: boolean; confirmPlay: boolean; haptics: boolean; sound: boolean; fourColor: boolean }
const DEFAULTS: Settings = { theme: 'supper-club', trumpHint: true, confirmPlay: false, haptics: true, sound: true, fourColor: false };
const KEY = 'ss:settings';
const EVT = 'ss:settings-changed';

function read(): Settings {
  if (typeof window === 'undefined') return DEFAULTS;
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULTS; }
}

export function useSettings(): [Settings, (p: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    setS(read());
    const on = () => setS(read());
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  const update = (p: Partial<Settings>) => {
    const next = { ...read(), ...p };
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVT));
  };
  return [s, update];
}

/** Applies the chosen theme's CSS variables to the page. */
export function ThemeApplier() {
  const [s] = useSettings();
  useEffect(() => {
    const t = themeById(s.theme);
    for (const [k, v] of Object.entries(t.vars)) document.documentElement.style.setProperty(k, v);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.vars['--room']);
  }, [s.theme]);
  useEffect(() => { document.documentElement.classList.toggle('four-color', s.fourColor); }, [s.fourColor]);
  return null;
}

export function RulesSummary({ rules }: { rules: RuleSet }) {
  const clock = rules.turnSeconds ?? 45;
  return (
    <ul className="rules-list">
      <li><b>{rules.variant === 'jack' ? 'Jack of Diamonds' : 'Call an Ace'}</b>{rules.variant === 'jack'
        ? ': the J♦ is partner. If the picker holds it, they call up the next jack (J♥, then J♠, then J♣) or go alone.'
        : ': the picker calls a fail ace they don’t hold and must keep a card of that suit. Holding all three aces: call a ten. No hold card: an “unknown” call with a card face down.'}</li>
      <li>{rules.noPick === 'doublers'
        ? <>If everyone passes: <b>doubler</b>. The cards are thrown in and the next hand counts double (doublers stack).</>
        : <>If everyone passes: <b>Leaster</b>. Lowest points with at least one trick wins; the blind goes to the last trick.</>}</li>
      <li>Picker needs 61. With 91 or more the picker schneiders the defenders (×2); with 30 or less the picker is schneidered (×2). Taking every trick, or none, is ×3. Going alone doubles the picker’s share.</li>
      <li>{rules.cracking ? 'Cracking on: a player who passed can crack (×2); the picker can re-crack (×2 again).' : 'No cracking.'}</li>
      {rules.doubleOnBump && <li>A losing picker pays double (double on the bump).</li>}
      <li>{rules.centsPerPoint > 0 ? `${rules.centsPerPoint}¢ a point.` : 'Scored in points only.'}</li>
      <li>{clock > 0 ? `${clock} seconds a turn online; then the computer plays for you.` : 'No turn clock.'}</li>
    </ul>
  );
}

export function SettingsSheet({ onClose, rules, extra }: { onClose: () => void; rules?: RuleSet; extra?: React.ReactNode }) {
  const [s, update] = useSettings();
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="setting">
        <span>Table</span>
        <div className="seg">
          {THEMES.map((t) => (
            <button key={t.id} className={s.theme === t.id ? 'on' : ''} onClick={() => update({ theme: t.id })}>{t.name}</button>
          ))}
        </div>
      </div>
      <Toggle label="Highlight trump cards" value={s.trumpHint} onChange={(v) => update({ trumpHint: v })} />
      <Toggle label="Four-colour suits (green clubs, blue diamonds)" value={s.fourColor} onChange={(v) => update({ fourColor: v })} />
      <Toggle label="Tap twice to play a card" value={s.confirmPlay} onChange={(v) => update({ confirmPlay: v })} />
      <Toggle label="Sound effects" value={s.sound} onChange={(v) => update({ sound: v })} />
      <Toggle label="Vibrate on my turn" value={s.haptics} onChange={(v) => update({ haptics: v })} />
      {extra}
      {rules && (<><h3>How this table plays</h3><RulesSummary rules={rules} /></>)}
      <a className="link" href="/cards" target="_blank" rel="noopener">See the card rankings</a>
    </Sheet>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setting toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
