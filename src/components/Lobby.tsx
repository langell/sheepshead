'use client';
import { useState } from 'react';
import type { TableController } from '@/client/controller';
import { RulesSummary } from './Settings';
import { AvatarFace } from './Avatar';

export function Lobby({ ctl, onExit }: { ctl: TableController; onExit: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== 'undefined' ? `${window.location.origin}/room/${ctl.code}` : '';
  const share = async () => {
    const data = { title: 'Sheepshead', text: `Join my Sheepshead table — code ${ctl.code}`, url };
    if (navigator.share) { try { await navigator.share(data); return; } catch { /* cancelled */ } }
    await navigator.clipboard?.writeText(url);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const humans = ctl.players.filter((p) => !p.bot).length;
  return (
    <div className="home">
      <div className="home-hero">
        <p className="tagline">Friends join with this code</p>
        <div className="room-code">{ctl.code}</div>
        <button className="btn" onClick={share}>{copied ? 'Link copied' : 'Send an invite'}</button>
      </div>
      <div className="panel">
        <h3>Seats</h3>
        <ol className="seat-list">
          {ctl.players.map((p) => (
            <li key={p.seat} className={p.bot ? 'empty' : ''} style={{ ['--hue' as string]: [42, 200, 350, 140, 270][p.seat] }}>
              {p.bot ? <span className="dot" /> : (
                <AvatarFace className="dot" value={p.avatar} initial={p.name} hue={[42, 200, 350, 140, 270][p.seat]}
                  photoUrl={p.avatar?.startsWith('photo:') ? `/api/rooms/${ctl.code}/photo/${p.seat}?h=${p.avatar.slice(6)}` : undefined} />
              )}
              <span>{p.bot ? 'Open seat, the computer plays' : p.name}</span>
              {p.host && <span className="chip">host</span>}
              {p.seat === ctl.mySeat && <span className="chip partner">you</span>}
              {ctl.isHost && !p.bot && p.seat !== ctl.mySeat && (
                <button className="btn small push-right" onClick={() => { if (confirm(`Remove ${p.name} from the table?`)) ctl.kick?.(p.seat); }}>Remove</button>
              )}
            </li>
          ))}
        </ol>
        {ctl.declined && ctl.declined.length > 0 && (
          <div className="declined">{ctl.declined.map((n) => <p key={n} className="dim">{n} can’t make it this time.</p>)}</div>
        )}
        {ctl.isHost && (
          <label className="setting toggle">
            <span>Lock the table to new players</span>
            <input type="checkbox" checked={ctl.locked} onChange={(e) => ctl.lock?.(e.target.checked)} />
          </label>
        )}
        {!ctl.isHost && ctl.locked && <p className="dim">The host has locked this table.</p>}
        {ctl.rules && <RulesSummary rules={ctl.rules} />}
        {ctl.isHost
          ? <button className="btn primary big" onClick={ctl.start}>{humans < 5 ? `Deal with ${5 - humans} computer player${5 - humans === 1 ? '' : 's'}` : 'Deal'}</button>
          : <p className="dim center">Waiting for the host to deal…</p>}
        <button className="link center" onClick={onExit}>Leave table</button>
        {ctl.error && <p className="error-line">{ctl.error}</p>}
      </div>
    </div>
  );
}
