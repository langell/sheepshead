'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Call, Card, SEATS, SeatView, callLabel, cardLabel, isTrump, sortHand, Trick,
} from '@/engine';
import type { TableController } from '@/client/controller';
import { EMOTES, QUICK_LINES, type PlayerInfo } from '@/shared/protocol';
import { PlayingCard } from './Card';
import { useSettings } from './Settings';
import { SettingsSheet } from './Settings';

export const money = (cents: number) => `${cents < 0 ? '−' : cents > 0 ? '+' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

function useNow(ms = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

type Sheet = null | 'scores' | 'chat' | 'settings' | 'lastTrick' | 'rules';

export function Table({ ctl, onExit }: { ctl: TableController; onExit: () => void }) {
  const v = ctl.view!;
  const [settings] = useSettings();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [selected, setSelected] = useState<Card[]>([]);
  const [pendingUnder, setPendingUnder] = useState<Call | null>(null);
  const [resultOpen, setResultOpen] = useState(true);
  const now = useNow();
  const me = ctl.mySeat;
  const rel = (seat: number) => (seat - me + SEATS) % SEATS;
  const myTurn = v.turn === me;
  const lastChatSeen = useRef(0);
  const [unread, setUnread] = useState(0);

  // Reset selections whenever the phase/turn changes.
  useEffect(() => { setSelected([]); setPendingUnder(null); }, [v.phase, v.turn, v.handNo]);
  useEffect(() => { if (v.phase === 'done') setResultOpen(true); }, [v.phase, v.handNo]);
  useEffect(() => { if (myTurn && settings.haptics) navigator.vibrate?.(30); }, [myTurn, v.phase, settings.haptics]);
  useEffect(() => {
    const last = ctl.chat.at(-1)?.id ?? 0;
    if (sheet === 'chat') { lastChatSeen.current = last; setUnread(0); }
    else setUnread(ctl.chat.filter((m) => m.id > lastChatSeen.current && m.seat !== me && !m.emote).length);
  }, [ctl.chat, sheet, me]);

  const hand = useMemo(() => sortHand(v.myHand), [v.myHand]);
  const legal = new Set(v.legal);

  // ---- hand interactions
  const tapCard = (c: Card) => {
    if (!myTurn) return;
    if (v.phase === 'playing') {
      if (!legal.has(c)) return;
      if (settings.oneTapPlay || selected[0] === c) { ctl.act({ type: 'play', card: c }); setSelected([]); }
      else setSelected([c]);
    } else if (v.phase === 'burying') {
      setSelected((s) => (s.includes(c) ? s.filter((x) => x !== c) : s.length >= 2 ? [s[1], c] : [...s, c]));
    } else if (v.phase === 'calling' && pendingUnder) {
      setSelected([c]);
    }
  };

  const emoteBubble = (seat: number) => {
    const m = [...ctl.chat].reverse().find((x) => x.seat === seat && now - x.at < 3500 && x.text.length <= 14);
    return m ? m.text : null;
  };

  const showTrick: Trick | null = v.current && v.current.plays.length > 0 ? v.current : v.lastTrick;
  const trickDone = showTrick && showTrick === v.lastTrick;
  const players = ctl.players;
  const name = (s: number) => (s === me ? 'You' : players[s]?.name ?? `Seat ${s + 1}`);

  return (
    <div className="table-root">
      <header className="topbar">
        <button className="icon-btn" onClick={onExit} aria-label="Leave table">‹</button>
        <div className="topbar-mid">
          <div className="topbar-title">
            {v.mode === 'leaster' ? 'Leaster' : v.call ? callLabel(v.call) : v.rules.variant === 'jack' ? 'Jack of Diamonds' : 'Call an Ace'}
            {v.multiplier > 1 && <span className="pill warn">×{v.multiplier}</span>}
          </div>
          <div className="topbar-sub">
            Hand {v.handNo}{ctl.code ? ` · Table ${ctl.code}` : ''}{v.phase === 'playing' ? ` · Trick ${Math.min(v.trickNo, 6)}/6` : ''}
          </div>
        </div>
        <button className="icon-btn" onClick={() => setSheet('scores')} aria-label="Scores">$</button>
        {ctl.mode === 'online' && (
          <button className="icon-btn" onClick={() => setSheet('chat')} aria-label="Chat">
            💬{unread > 0 && <span className="badge">{unread}</span>}
          </button>
        )}
        <button className="icon-btn" onClick={() => setSheet('settings')} aria-label="Settings">⚙︎</button>
      </header>

      <main className="felt">
        {[1, 2, 3, 4].map((r) => {
          const seat = (me + r) % SEATS;
          return <SeatBadge key={seat} pos={r} seat={seat} v={v} p={players[seat]} bubble={emoteBubble(seat)} />;
        })}

        <div className="trick-area" onClick={() => v.lastTrick && setSheet('lastTrick')}>
          {v.phase === 'picking' && (
            <div className="blind">
              <PlayingCard faceDown size="md" />
              <PlayingCard faceDown size="md" style={{ marginLeft: -40, transform: 'rotate(8deg)' }} />
              <div className="blind-label">Blind</div>
            </div>
          )}
          {showTrick && v.phase !== 'picking' && showTrick.plays.map((p) => (
            <div key={p.seat + p.card} className={`trick-card pos-${rel(p.seat)} ${trickDone && showTrick.winner === p.seat ? 'winner' : ''}`}>
              {p.under ? <PlayingCard card={p.card} size="md" label="Under card" dim /> : <PlayingCard card={p.card} size="md" trumpHint={settings.trumpHint} />}
              {p.under && <span className="under-tag">under</span>}
            </div>
          ))}
          {trickDone && showTrick!.winner !== null && v.phase === 'playing' && (
            <div className="trick-caption">{name(showTrick!.winner)} took it</div>
          )}
        </div>

        <SeatBadge pos={0} seat={me} v={v} p={players[me]} bubble={emoteBubble(me)} />
      </main>

      <section className="hand-zone">
        <StatusLine v={v} name={name} myTurn={myTurn} />
        {myTurn && (
          <ActionBar
            v={v} selected={selected} pendingUnder={pendingUnder}
            onCall={(c) => {
              if ('unknown' in c && c.unknown) { setPendingUnder(c); setSelected([]); }
              else ctl.act({ type: 'call', call: c });
            }}
            onConfirmUnder={() => { if (pendingUnder && selected[0]) ctl.act({ type: 'call', call: pendingUnder, under: selected[0] }); }}
            onCancelUnder={() => { setPendingUnder(null); setSelected([]); }}
            act={ctl.act}
          />
        )}
        {ctl.error && <div className="error-line">{ctl.error}</div>}
        <Hand
          cards={hand} under={v.myUnder} legal={legal} selected={selected} myTurn={myTurn} phase={v.phase}
          trumpHint={settings.trumpHint} onTap={tapCard}
          picking={!!pendingUnder}
        />
        {ctl.mode === 'online' && (
          <div className="emote-row">
            {EMOTES.slice(0, 6).map((e) => <button key={e} onClick={() => ctl.say(e, true)}>{e}</button>)}
          </div>
        )}
      </section>

      {v.phase === 'done' && v.result && resultOpen && (
        <ResultSheet v={v} name={name} ctl={ctl} now={now} onClose={() => setResultOpen(false)} />
      )}
      {v.phase === 'done' && !resultOpen && (
        <button className="fab" onClick={() => setResultOpen(true)}>Results</button>
      )}

      {sheet === 'scores' && <ScoresSheet v={v} players={players} me={me} onClose={() => setSheet(null)} />}
      {sheet === 'chat' && <ChatSheet ctl={ctl} onClose={() => setSheet(null)} />}
      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} rules={v.rules} />}
      {sheet === 'lastTrick' && v.lastTrick && (
        <Sheet title="Last trick" onClose={() => setSheet(null)}>
          <div className="last-trick">
            {v.lastTrick.plays.map((p) => (
              <div key={p.card} className={v.lastTrick!.winner === p.seat ? 'winner' : ''}>
                <PlayingCard card={p.card} size="md" />
                <small>{name(p.seat)}</small>
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- pieces

function SeatBadge({ pos, seat, v, p, bubble }: { pos: number; seat: number; v: SeatView; p?: PlayerInfo; bubble: string | null }) {
  const isTurn = v.turn === seat;
  const tags: { t: string; cls?: string }[] = [];
  if (v.dealer === seat) tags.push({ t: 'D', cls: 'dealer' });
  if (v.picker === seat) tags.push({ t: 'Picker', cls: 'picker' });
  if (v.partner === seat && v.partner !== v.picker) tags.push({ t: 'Partner', cls: 'partner' });
  if (v.crackedBy === seat) tags.push({ t: 'Cracked', cls: 'warn' });
  if (v.phase === 'picking' && v.passed.includes(seat)) tags.push({ t: 'Pass' });
  const nm = pos === 0 ? 'You' : p?.name ?? '…';
  return (
    <div className={`seat seat-pos-${pos} ${isTurn ? 'turn' : ''}`}>
      {bubble && <div className="bubble">{bubble}</div>}
      <div className="avatar">{nm.slice(0, 1).toUpperCase()}{p?.bot && pos !== 0 && <span className="bot-dot" title="Computer">🤖</span>}</div>
      <div className="seat-name">{nm}{p?.away && <span className="away"> (away)</span>}</div>
      <div className="seat-meta">
        {pos !== 0 && <span className="count">{v.handCounts[seat]}🂠</span>}
        <span className="count">{v.trickCounts[seat]} tk</span>
      </div>
      <div className="tags">{tags.map((x) => <span key={x.t} className={`tag ${x.cls ?? ''}`}>{x.t}</span>)}</div>
    </div>
  );
}

function StatusLine({ v, name, myTurn }: { v: SeatView; name: (s: number) => string; myTurn: boolean }) {
  let text = '';
  const who = v.turn !== null ? name(v.turn) : '';
  if (v.phase === 'done') text = v.result?.summary ?? 'Hand over';
  else if (myTurn) {
    text = {
      picking: v.seat === v.dealer ? 'Pick, or pass into a Leaster' : 'Pick up the blind?',
      calling: 'Choose your partner call',
      burying: 'Choose 2 cards to bury',
      cracking: v.canRecrack ? `${name(v.crackedBy!)} cracked! Re-crack?` : 'Crack (double the stakes)?',
      playing: v.current?.plays.length ? 'Your play' : 'Your lead',
    }[v.phase as 'picking'];
    if (v.iAmPartner && v.phase === 'playing' && !v.partnerRevealed) text += ' · you’re the secret partner';
  } else {
    const what = { picking: 'deciding', calling: 'calling', burying: 'burying', cracking: 'deciding on a crack', playing: 'playing' }[v.phase as 'picking'];
    text = `${who} ${who === 'You' ? 'are' : 'is'} ${what}…`;
  }
  return <div className={`status ${myTurn ? 'mine' : ''}`}>{text}</div>;
}

function ActionBar({ v, selected, pendingUnder, onCall, onConfirmUnder, onCancelUnder, act }: {
  v: SeatView; selected: Card[]; pendingUnder: Call | null;
  onCall: (c: Call) => void; onConfirmUnder: () => void; onCancelUnder: () => void; act: TableController['act'];
}) {
  switch (v.phase) {
    case 'picking':
      return (
        <div className="actions">
          <button className="btn primary" onClick={() => act({ type: 'pick' })}>Pick</button>
          <button className="btn" onClick={() => act({ type: 'pass' })}>{v.seat === v.dealer ? 'Pass → Leaster' : 'Pass'}</button>
        </div>
      );
    case 'calling':
      if (pendingUnder) {
        return (
          <div className="actions col">
            <div className="hint">Tap a card to place face down as your “under” card</div>
            <div className="row">
              <button className="btn primary" disabled={!selected[0]} onClick={onConfirmUnder}>Set under {selected[0] ? cardLabel(selected[0]) : ''}</button>
              <button className="btn" onClick={onCancelUnder}>Back</button>
            </div>
          </div>
        );
      }
      return (
        <div className="actions wrap">
          {v.calls.map((c) => (
            <button key={JSON.stringify(c)} className={`btn ${c.kind === 'alone' ? '' : 'primary'}`} onClick={() => onCall(c)}>
              {c.kind === 'alone' ? 'Go alone' : c.kind === 'jack' ? `Partner: ${cardLabel(c.card)}` : `Call ${cardLabel(c.card)}${c.unknown ? ' (unknown)' : ''}`}
            </button>
          ))}
        </div>
      );
    case 'burying':
      return (
        <div className="actions">
          <button className="btn primary" disabled={selected.length !== 2} onClick={() => act({ type: 'bury', cards: [selected[0], selected[1]] })}>
            Bury {selected.map(cardLabel).join(' ') || '2 cards'}
          </button>
        </div>
      );
    case 'cracking':
      return (
        <div className="actions">
          {v.canCrack && <button className="btn primary" onClick={() => act({ type: 'crack' })}>Crack ×2</button>}
          {v.canRecrack && <button className="btn primary" onClick={() => act({ type: 'recrack' })}>Re-crack ×2</button>}
          <button className="btn" onClick={() => act({ type: 'noCrack' })}>No thanks</button>
        </div>
      );
    default:
      return null;
  }
}

function Hand({ cards, under, legal, selected, myTurn, phase, trumpHint, onTap, picking }: {
  cards: Card[]; under: Card | null; legal: Set<Card>; selected: Card[]; myTurn: boolean; phase: SeatView['phase'];
  trumpHint: boolean; onTap: (c: Card) => void; picking: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect();
  }, []);
  const all = under ? [...cards, under] : cards;
  const cardW = Math.min(78, Math.max(54, w / 5.6));
  const n = all.length;
  const step = n > 1 ? Math.min(cardW + 6, (w - cardW - 8) / (n - 1)) : 0;
  const total = cardW + step * (n - 1);
  const playing = phase === 'playing' && myTurn;
  return (
    <div className="hand" ref={ref} style={{ height: cardW * 1.45 + 34 }}>
      {all.map((c, i) => {
        const isUnder = c === under;
        const mid = (n - 1) / 2;
        const rot = (i - mid) * 2.2;
        const lift = Math.abs(i - mid) * 1.6;
        const sel = selected.includes(c);
        const disabled = playing && !legal.has(c);
        const selectable = (myTurn && (phase === 'burying' || picking)) || (playing && legal.has(c));
        return (
          <div key={c} className="hand-slot" style={{ left: (w - total) / 2 + i * step, transform: `translateY(${lift - (sel ? 18 : 0)}px) rotate(${rot}deg)`, width: cardW }}>
            <PlayingCard card={c} size="lg" selected={sel} disabled={disabled} trumpHint={trumpHint}
              onClick={selectable ? () => onTap(c) : undefined} style={{ width: cardW, height: cardW * 1.45 }} />
            {isUnder && <span className="under-tag">under</span>}
          </div>
        );
      })}
    </div>
  );
}

function ResultSheet({ v, name, ctl, now, onClose }: { v: SeatView; name: (s: number) => string; ctl: TableController; now: number; onClose: () => void }) {
  const r = v.result!;
  const secs = ctl.nextHandAt ? Math.max(0, Math.ceil((ctl.nextHandAt - now) / 1000)) : null;
  const team = (s: number) => s === r.picker || s === r.partner;
  const order = [...Array(SEATS).keys()];
  return (
    <Sheet title={r.mode === 'leaster' ? 'Leaster' : r.pickerWon ? 'Picker wins' : 'Picker loses'} onClose={onClose}>
      <p className="result-summary">
        {r.summary}.{' '}
        {r.mode === 'normal' && <>{name(r.picker!)} picked{r.partner !== null ? `; ${name(r.partner)} ${r.partner === v.seat ? 'were' : 'was'} partner` : ' and went alone'}.</>}
      </p>
      <table className="result-table">
        <thead><tr><th>Player</th><th>Pts</th><th>Tricks</th><th>Score</th><th>$</th></tr></thead>
        <tbody>
          {order.map((s) => (
            <tr key={s} className={`${s === v.seat ? 'me' : ''} ${r.mode === 'normal' && team(s) ? 'team' : ''} ${r.leasterWinners.includes(s) ? 'team' : ''}`}>
              <td>{name(s)}{s === r.picker ? ' ★' : s === r.partner ? ' ☆' : ''}</td>
              <td>{r.points[s]}</td>
              <td>{r.tricks[s]}</td>
              <td className={r.score[s] > 0 ? 'pos' : r.score[s] < 0 ? 'neg' : ''}>{signed(r.score[s])}</td>
              <td className={r.cents[s] > 0 ? 'pos' : r.cents[s] < 0 ? 'neg' : ''}>{money(r.cents[s])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {v.bury && v.bury.length > 0 && <p className="dim">Bury: {v.bury.map(cardLabel).join(' ')}</p>}
      <div className="actions">
        <button className="btn primary" onClick={ctl.nextHand}>Next hand{secs !== null ? ` (${secs}s)` : ''}</button>
      </div>
    </Sheet>
  );
}

function ScoresSheet({ v, players, me, onClose }: { v: SeatView; players: PlayerInfo[]; me: number; onClose: () => void }) {
  const order = [...Array(SEATS).keys()].sort((a, b) => v.totals[b] - v.totals[a]);
  return (
    <Sheet title="Scoreboard" onClose={onClose}>
      <p className="dim">{v.history.length} hand{v.history.length === 1 ? '' : 's'} played · {v.rules.centsPerPoint}¢ a point</p>
      <table className="result-table">
        <thead><tr><th>Player</th><th>Points</th><th>Money</th></tr></thead>
        <tbody>
          {order.map((s) => (
            <tr key={s} className={s === me ? 'me' : ''}>
              <td>{s === me ? 'You' : players[s]?.name}</td>
              <td className={v.totals[s] > 0 ? 'pos' : v.totals[s] < 0 ? 'neg' : ''}>{signed(v.totals[s])}</td>
              <td className={v.centsTotals[s] > 0 ? 'pos' : v.centsTotals[s] < 0 ? 'neg' : ''}>{money(v.centsTotals[s])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Sheet>
  );
}

function ChatSheet({ ctl, onClose }: { ctl: TableController; onClose: () => void }) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [ctl.chat.length]);
  const send = () => { if (text.trim()) { ctl.say(text.trim()); setText(''); } };
  return (
    <Sheet title="Table chat" onClose={onClose}>
      <div className="chat-log">
        {ctl.chat.length === 0 && <p className="dim">No messages yet.</p>}
        {ctl.chat.map((m) => (
          <div key={m.id} className={`chat-msg ${m.seat === ctl.mySeat ? 'mine' : ''}`}>
            <b>{m.seat === ctl.mySeat ? 'You' : m.name}</b> <span className={m.emote && m.text.length <= 3 ? 'big-emote' : ''}>{m.text}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="emote-row">
        {EMOTES.map((e) => <button key={e} onClick={() => ctl.say(e, true)}>{e}</button>)}
      </div>
      <div className="quick-row">
        {QUICK_LINES.map((q) => <button key={q} onClick={() => ctl.say(q, true)}>{q}</button>)}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Say something…" />
        <button className="btn primary" type="submit">Send</button>
      </form>
    </Sheet>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export { isTrump };
