'use client';
import { useState } from 'react';
import type { TableController } from '@/client/controller';
import { RulesSummary } from './Settings';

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
        <p>Table code</p>
        <div className="room-code">{ctl.code}</div>
        <button className="btn" onClick={share}>{copied ? 'Link copied' : 'Invite friends'}</button>
      </div>
      <div className="panel">
        <h3>Seats</h3>
        <ol className="seat-list">
          {ctl.players.map((p) => (
            <li key={p.seat} className={p.bot ? 'empty' : ''}>
              {p.bot ? 'Open — computer will play' : p.name}
              {p.host && <span className="tag">host</span>}
              {p.seat === ctl.mySeat && <span className="tag picker">you</span>}
            </li>
          ))}
        </ol>
        {ctl.rules && <RulesSummary rules={ctl.rules} />}
        {ctl.isHost
          ? <button className="btn primary big" onClick={ctl.start}>Deal {humans < 5 ? `(${5 - humans} computer player${5 - humans === 1 ? '' : 's'})` : ''}</button>
          : <p className="dim center">Waiting for the host to deal…</p>}
        <button className="link center" onClick={onExit}>Leave table</button>
        {ctl.error && <p className="error-line">{ctl.error}</p>}
      </div>
    </div>
  );
}
