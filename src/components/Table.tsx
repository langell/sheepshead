'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Call, Card, SEATS, SeatView, SUIT_NAMES, cardLabel, cardPoints, isTrump, playSuit, sortHand, suitOf, Trick,
} from '@/engine';
import type { TableController } from '@/client/controller';
import { EMOTES, QUICK_LINES, type PlayerInfo } from '@/shared/protocol';
import { sfx, setSoundEnabled, unlockAudio } from '@/client/sound';
import { CardName, PlayingCard } from './Card';
import { SettingsSheet, useSettings } from './Settings';
import { PushToggle } from './PushToggle';

const moneyFmt = (cents: number) => money(cents);
export const money = (cents: number) => `${cents < 0 ? '−' : cents > 0 ? '+' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

// Where each relative seat sits, used for card fly-in and trick sweep vectors (px).
const VEC: [number, number][] = [[0, 230], [-170, 30], [-100, -190], [100, -190], [170, 30]];
const ROT = [0, -9, -4, 4, 9];
const SEAT_HUES = [42, 200, 350, 140, 270, 20];

function useNow(ms = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export function callText(c: Call): string {
  if (c.kind === 'alone') return 'is going alone';
  if (c.kind === 'jack') return c.card === 'JD' ? 'picked, partner is the J♦' : `called up the ${cardLabel(c.card)}`;
  return `called the ${cardLabel(c.card)}${c.unknown ? ' (unknown)' : ''}`;
}

interface Toast { id: number; text: string; kind?: 'big' | 'warn' | 'info' }
type Sheet = null | 'scores' | 'chat' | 'settings' | 'lastTrick';

export function Table({ ctl, onExit }: { ctl: TableController; onExit: () => void }) {
  const v = ctl.view!;
  const [settings] = useSettings();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [selected, setSelected] = useState<Card[]>([]);
  const [pendingUnder, setPendingUnder] = useState<Call | null>(null);
  const [resultOpen, setResultOpen] = useState(true);
  const [finalOpen, setFinalOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [shake, setShake] = useState<Card | null>(null);
  const [swept, setSwept] = useState(-1);
  const now = useNow();
  const me = ctl.mySeat;
  const rel = (seat: number) => (seat - me + SEATS) % SEATS;
  const watching = !!ctl.waiting;
  const myTurn = v.turn === me && !watching;
  const players = ctl.players;
  const name = (s: number) => (s === me && !watching ? 'You' : players[s]?.name ?? `Seat ${s + 1}`);
  const lastChatSeen = useRef(0);
  const [unread, setUnread] = useState(0);

  useEffect(() => { setSoundEnabled(settings.sound); }, [settings.sound]);
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const toast = (text: string, kind: Toast['kind'] = 'info', ms = 2200) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  };

  // ---- announce what changed since the last view
  const prev = useRef<SeatView | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = v;
    if (!p || p.handNo !== v.handNo) {
      if (p && p.handNo !== v.handNo) toast(`Hand ${v.handNo}: ${name(v.dealer)} ${v.dealer === me ? 'deal' : 'deals'}`);
      return;
    }
    if (p.mode !== 'leaster' && v.mode === 'leaster') toast('Everyone passed. It’s a Leaster!', 'big', 2600);
    if (p.picker === null && v.picker !== null && v.picker !== me) toast(`${name(v.picker)} picked`);
    if (!p.call && v.call && v.picker !== null) {
      if (v.picker !== me) toast(`${name(v.picker)} ${callText(v.call)}`, 'info', 2800);
      if (v.iAmPartner && !watching) setTimeout(() => toast('You’re the secret partner. Keep it quiet.', 'big', 3000), 600);
    }
    if (p.crackedBy === null && v.crackedBy !== null) { sfx.crack(); toast(`${name(v.crackedBy)} cracked! Stakes ×2`, 'warn', 2600); }
    if (!p.recracked && v.recracked) { sfx.crack(); toast(`${name(v.picker!)} re-cracked! Stakes ×4`, 'warn', 2600); }
    if (!p.partnerRevealed && v.partnerRevealed && v.phase !== 'done' && v.partner !== null && v.partner !== me) {
      sfx.reveal();
      toast(`${name(v.partner)} is the partner!`, 'big', 2600);
    }
    const pPlays = (p.current?.plays.length ?? 0) + p.trickNo * 10;
    const vPlays = (v.current?.plays.length ?? 0) + v.trickNo * 10;
    if (vPlays > pPlays || (v.phase === 'done' && p.phase === 'playing')) sfx.card();
    if (v.trickNo > p.trickNo || (v.phase === 'done' && p.phase === 'playing')) setTimeout(() => sfx.trick(), 250);
    if (v.turn === me && p.turn !== me && v.phase !== 'done' && !watching) {
      sfx.turn();
      if (settings.haptics) navigator.vibrate?.(35);
    }
    if (v.phase === 'done' && p.phase !== 'done' && v.result && !watching) setTimeout(() => (v.result!.score[me] >= 0 ? sfx.win() : sfx.lose()), 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  useEffect(() => { setSelected([]); setPendingUnder(null); }, [v.phase, v.turn, v.handNo]);
  useEffect(() => { if (v.phase === 'done') setResultOpen(true); }, [v.phase, v.handNo]);
  useEffect(() => {
    const last = ctl.chat.at(-1)?.id ?? 0;
    if (sheet === 'chat') { lastChatSeen.current = last; setUnread(0); }
    else setUnread(ctl.chat.filter((m) => m.id > lastChatSeen.current && m.seat !== me && !m.emote).length);
  }, [ctl.chat, sheet, me]);

  const hand = useMemo(() => sortHand(v.myHand), [v.myHand]);
  const legal = new Set(v.legal);

  // ---- the trick on the table; a finished trick sweeps to its winner
  const showTrick: Trick | null = v.current && v.current.plays.length > 0 ? v.current : v.lastTrick;
  const trickDone = !!showTrick && showTrick === v.lastTrick;
  const doneIdx = v.trickNo - 1;
  useEffect(() => {
    if (!trickDone || v.phase !== 'playing') return;
    const id = setTimeout(() => setSwept(doneIdx), 1000);
    return () => clearTimeout(id);
  }, [trickDone, doneIdx, v.phase]);

  // ---- hand interactions
  const illegalReason = (c: Card): string => {
    const t = v.current;
    if (t && t.plays.length > 0 && t.ledSuit) {
      const led = t.ledSuit;
      if (playSuit(c) !== led && v.myHand.some((x) => playSuit(x) === led)) return led === 'T' ? 'You have to follow trump' : `You have to follow ${SUIT_NAMES[led]}`;
    }
    return v.call && (v.call.kind === 'ace' || v.call.kind === 'ten') ? `Not yet: Call an Ace rules protect the ${cardLabel(v.call.card)} and the hold card` : 'You can’t play that card now';
  };
  const tapCard = (c: Card) => {
    if (!myTurn) return;
    if (v.phase === 'playing') {
      if (!legal.has(c)) { setShake(c); setTimeout(() => setShake(null), 400); toast(illegalReason(c), 'warn', 1800); return; }
      if (!settings.confirmPlay || selected[0] === c) { ctl.act({ type: 'play', card: c }); setSelected([]); }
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

  return (
    <div className="room">
      <header className="topbar">
        <button className="icon-btn" onClick={onExit} aria-label="Leave table">‹</button>
        <CallBanner v={v} name={name} />
        <button className="icon-btn" onClick={() => setSheet('scores')} aria-label="Scoreboard">$</button>
        {ctl.mode === 'online' && (
          <button className="icon-btn" onClick={() => setSheet('chat')} aria-label="Chat">
            ✉{unread > 0 && <span className="badge">{unread}</span>}
          </button>
        )}
        <button className="icon-btn" onClick={() => setSheet('settings')} aria-label="Settings">≡</button>
      </header>

      <main className="table-area">
        <div className="table-oval">
          <div className="felt">
            <div className="felt-mark">Sheepshead</div>
          </div>
        </div>

        {[1, 2, 3, 4].map((r) => {
          const seat = (me + r) % SEATS;
          return <SeatPlate key={seat} pos={r} seat={seat} v={v} p={players[seat]} bubble={emoteBubble(seat)} />;
        })}

        <div className="trick-area" onClick={() => v.lastTrick && setSheet('lastTrick')}>
          {v.phase === 'picking' && (
            <div className="blind">
              <PlayingCard faceDown size="md" style={{ transform: 'rotate(-6deg)' }} />
              <PlayingCard faceDown size="md" style={{ marginLeft: -34, transform: 'rotate(7deg)' }} />
            </div>
          )}
          {showTrick && v.phase !== 'picking' && showTrick.plays.map((p) => {
            const r = rel(p.seat);
            const wr = showTrick.winner !== null ? rel(showTrick.winner) : 0;
            const sweeping = trickDone && swept === doneIdx && v.phase === 'playing';
            return (
              <div
                key={`${v.handNo}-${p.card}`}
                className={`trick-card pos-${r} ${trickDone && showTrick.winner === p.seat ? 'winner' : ''} ${sweeping ? 'sweep' : ''}`}
                style={{
                  ['--fx' as string]: `${VEC[r][0]}px`, ['--fy' as string]: `${VEC[r][1]}px`, ['--rot' as string]: `${ROT[r]}deg`,
                  ['--sx' as string]: `${VEC[wr][0] * 0.8}px`, ['--sy' as string]: `${VEC[wr][1] * 0.8}px`,
                }}
              >
                <PlayingCard card={p.card} size="md" trumpHint={settings.trumpHint && !p.under} dim={p.under} label={p.under ? 'Under card' : undefined} />
                {p.under ? <span className="under-tag">under</span>
                  : p.seat === v.picker && v.mode === 'normal' ? <span className="play-tag picker">Picker</span>
                  : p.seat === v.partner && v.partner !== v.picker && (v.partnerRevealed || v.partner === me) ? <span className="play-tag partner">Partner</span>
                  : null}
              </div>
            );
          })}
          {trickDone && showTrick!.winner !== null && v.phase === 'playing' && swept !== doneIdx && (
            <div className="trick-caption">{name(showTrick!.winner)} {showTrick!.winner === me ? 'take' : 'takes'} it</div>
          )}
        </div>

        <div className="toasts" aria-live="polite">
          {toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.text}</div>)}
        </div>
      </main>

      <section className="hand-zone">
        <div className="me-row">
          <SeatPlate pos={0} seat={me} v={v} p={players[me]} bubble={emoteBubble(me)} />
          {watching
            ? <div className="status mine">You’ll take {players[me]?.name}’s seat when the next hand is dealt</div>
            : <StatusLine v={v} name={name} myTurn={myTurn} />}
        </div>
        {myTurn && !watching && (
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
          handNo={v.handNo} cards={hand} under={v.myUnder} legal={legal} selected={selected} myTurn={myTurn} phase={v.phase}
          trumpHint={settings.trumpHint} onTap={tapCard} picking={!!pendingUnder} shake={shake}
        />
        {ctl.mode === 'online' && (
          <div className="emote-row">
            {EMOTES.slice(0, 6).map((e) => <button key={e} onClick={() => ctl.say(e, true)} aria-label={`Send ${e}`}>{e}</button>)}
          </div>
        )}
      </section>

      {v.phase === 'done' && v.result && resultOpen && (
        <ResultSheet v={v} name={name} ctl={ctl} now={now} onClose={() => setResultOpen(false)} onFinal={() => { setResultOpen(false); setFinalOpen(true); }} />
      )}
      {v.matchOver && finalOpen && <FinalSheet v={v} name={name} onExit={onExit} onClose={() => setFinalOpen(false)} />}
      {v.phase === 'done' && !resultOpen && !finalOpen && (
        <button className="fab" onClick={() => (v.matchOver ? setFinalOpen(true) : setResultOpen(true))}>{v.matchOver ? 'Final standings' : 'Show results'}</button>
      )}

      {sheet === 'scores' && <ScoresSheet v={v} players={players} me={me} onClose={() => setSheet(null)} isHost={ctl.isHost} onLastRound={ctl.lastRound} />}
      {sheet === 'chat' && <ChatSheet ctl={ctl} onClose={() => setSheet(null)} />}
      {sheet === 'settings' && (
        <SettingsSheet onClose={() => setSheet(null)} rules={v.rules}
          extra={ctl.mode === 'online' && ctl.code ? <PushToggle code={ctl.code} /> : null} />
      )}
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
          <p className="dim center">{name(v.lastTrick.winner!)} took it.</p>
        </Sheet>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- pieces

function CallBanner({ v, name }: { v: SeatView; name: (s: number) => string }) {
  let main: React.ReactNode;
  let sub = '';
  if (v.mode === 'leaster') { main = 'Leaster'; sub = 'Fewest points wins'; }
  else if (v.picker !== null && v.call) {
    const c = v.call;
    main = (
      <>
        <b>{name(v.picker)}</b>{' '}
        {c.kind === 'alone' ? (v.picker === v.seat ? 'are going alone' : 'is going alone') : c.kind === 'jack' ? (c.card === 'JD' ? 'picked' : 'called up') : 'called'}
        {c.kind !== 'alone' && <MiniCard card={c.card} />}
        {c.kind !== 'alone' && 'unknown' in c && c.unknown && <span className="chip">unknown</span>}
      </>
    );
    sub = c.kind === 'jack' && c.card === 'JD' ? 'Partner holds the J♦' : v.partnerRevealed && v.partner !== null ? `Partner: ${name(v.partner)}` : c.kind === 'alone' ? 'One against four' : 'Partner unknown';
  } else if (v.picker !== null) { main = <><b>{name(v.picker)}</b> picked</>; sub = 'Choosing a partner…'; }
  else { main = v.rules.variant === 'jack' ? 'Jack of Diamonds' : 'Call an Ace'; sub = `Hand ${v.handNo}`; }
  return (
    <div className="call-banner">
      <div className="call-main">{main}{v.multiplier > 1 && <span className="chip warn">×{v.multiplier}</span>}</div>
      <div className="call-sub">{sub}{v.phase === 'playing' ? `, trick ${Math.min(v.trickNo, 6)} of 6` : ''}</div>
      {v.endAfterHand && !v.matchOver && (
        <div className="last-round">{(() => {
          const left = v.endAfterHand - v.handNo + (v.phase === 'done' ? 0 : 1);
          return left <= 1 ? (left === 1 ? 'Last hand of the match' : 'Match ends after this hand') : `Last round: ${left} hands to go`;
        })()}</div>
      )}
    </div>
  );
}

function MiniCard({ card }: { card: Card }) {
  return <span className="mini-card"><CardName card={card} /></span>;
}

function SeatPlate({ pos, seat, v, p, bubble }: { pos: number; seat: number; v: SeatView; p?: PlayerInfo; bubble: string | null }) {
  const isTurn = v.turn === seat;
  const nm = pos === 0 ? 'You' : p?.name ?? '…';
  const count = v.handCounts[seat];
  const passed = v.phase === 'picking' && v.passed.includes(seat);
  const isPicker = v.picker === seat;
  const isPartner = v.partner === seat && v.partner !== v.picker;
  return (
    <div className={`seat seat-pos-${pos} ${isTurn ? 'turn' : ''} ${isPicker ? 'role-picker' : isPartner ? 'role-partner' : ''}`} style={{ ['--hue' as string]: SEAT_HUES[seat] }}>
      {bubble && <div className="bubble">{bubble}</div>}
      <div className="avatar-wrap">
        <div className="avatar">{nm.slice(0, 1).toUpperCase()}</div>
        {v.dealer === seat && <span className="dealer-btn" title="Dealer">D</span>}
        {isPicker && <span className="role-badge picker" title="Picker">♛</span>}
        {isPartner && <span className="role-badge partner" title="Partner">✦</span>}
        {p?.bot && pos !== 0 && <span className="bot-badge" title="Computer player">CPU</span>}
      </div>
      {pos !== 0 && (
        <div className="plate">
          <span className="plate-name">{nm}{p?.away && <span className="plate-away">away</span>}</span>
          {isPicker && <span className="plate-role">{v.call?.kind === 'alone' ? 'Picker, alone' : 'Picker'}</span>}
          {isPartner && <span className="plate-role">Partner</span>}
          {p?.joining && <span className="plate-role">{p.joining} sits in next hand</span>}
        </div>
      )}
      <div className="seat-meta">
        {pos !== 0 && count > 0 && (
          <span className="mini-fan" aria-label={`${count} cards`}>
            {Array.from({ length: Math.min(count, 8) }, (_, i) => <i key={i} style={{ left: i * 4 }} />)}
          </span>
        )}
        {v.trickCounts[seat] > 0 && <span className="tricks" title="Tricks taken">{v.trickCounts[seat]} {v.trickCounts[seat] === 1 ? 'trick' : 'tricks'}</span>}
        {passed && <span className="said">pass</span>}
        {v.crackedBy === seat && <span className="said warn">crack!</span>}
      </div>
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
      calling: 'Choose your partner',
      burying: 'Choose 2 cards to bury',
      cracking: v.canRecrack ? `${name(v.crackedBy!)} cracked. Re-crack?` : 'Crack to double the stakes?',
      playing: v.current?.plays.length ? 'Your play' : 'Your lead',
    }[v.phase as 'picking'];
  } else {
    const what = { picking: 'is deciding', calling: 'is calling', burying: 'is burying', cracking: 'is thinking about a crack', playing: 'is playing' }[v.phase as 'picking'];
    text = `${who} ${what}…`;
  }
  const role = v.mode === 'normal' && v.phase !== 'picking' && v.phase !== 'done'
    ? (v.picker === v.seat ? <span className="chip picker">You’re the picker</span>
      : v.iAmPartner ? <span className="chip partner">{v.partnerRevealed ? 'You’re the partner' : 'Secret partner'}</span> : null)
    : null;
  return <div className={`status ${myTurn ? 'mine' : ''}`}>{text}{role}</div>;
}

function ActionBar({ v, selected, pendingUnder, onCall, onConfirmUnder, onCancelUnder, act }: {
  v: SeatView; selected: Card[]; pendingUnder: Call | null;
  onCall: (c: Call) => void; onConfirmUnder: () => void; onCancelUnder: () => void; act: TableController['act'];
}) {
  switch (v.phase) {
    case 'picking':
      return (
        <div className="actions">
          <button className="btn primary" onClick={() => act({ type: 'pick' })}>Pick up the blind</button>
          <button className="btn" onClick={() => act({ type: 'pass' })}>{v.seat === v.dealer ? 'Pass (Leaster)' : 'Pass'}</button>
        </div>
      );
    case 'calling':
      if (pendingUnder) {
        return (
          <div className="actions col">
            <div className="hint">Tap the card to place face down as your under card</div>
            <div className="row">
              <button className="btn primary" disabled={!selected[0]} onClick={onConfirmUnder}>Place {selected[0] ? <MiniCard card={selected[0]} /> : 'card'} under</button>
              <button className="btn" onClick={onCancelUnder}>Back</button>
            </div>
          </div>
        );
      }
      return (
        <div className="actions wrap">
          {v.calls.map((c) => (
            <button key={JSON.stringify(c)} className={`btn ${c.kind === 'alone' ? '' : 'primary'}`} onClick={() => onCall(c)}>
              {c.kind === 'alone' ? 'Go alone' : c.kind === 'jack'
                ? (c.card === 'JD' ? <>Play with the <MiniCard card="JD" /></> : <>Call up the <MiniCard card={c.card} /></>)
                : <>Call the <MiniCard card={c.card} />{c.unknown ? ' (unknown)' : ''}</>}
            </button>
          ))}
        </div>
      );
    case 'burying':
      return (
        <div className="actions">
          <button className="btn primary" disabled={selected.length !== 2} onClick={() => act({ type: 'bury', cards: [selected[0], selected[1]] })}>
            {selected.length === 2 ? <>Bury <MiniCard card={selected[0]} /> <MiniCard card={selected[1]} /></> : `Select ${2 - selected.length} more to bury`}
          </button>
        </div>
      );
    case 'cracking':
      return (
        <div className="actions">
          {v.canCrack && <button className="btn primary danger" onClick={() => act({ type: 'crack' })}>Crack (×2)</button>}
          {v.canRecrack && <button className="btn primary danger" onClick={() => act({ type: 'recrack' })}>Re-crack (×2)</button>}
          <button className="btn" onClick={() => act({ type: 'noCrack' })}>No crack</button>
        </div>
      );
    default:
      return null;
  }
}

function Hand({ handNo, cards, under, legal, selected, myTurn, phase, trumpHint, onTap, picking, shake }: {
  handNo: number; cards: Card[]; under: Card | null; legal: Set<Card>; selected: Card[]; myTurn: boolean; phase: SeatView['phase'];
  trumpHint: boolean; onTap: (c: Card) => void; picking: boolean; shake: Card | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect();
  }, []);
  const all = under ? [...cards, under] : cards;
  const cardW = Math.min(84, Math.max(56, w / 5.4));
  const n = all.length;
  const step = n > 1 ? Math.min(cardW + 4, (w - cardW - 12) / (n - 1)) : 0;
  const total = cardW + step * (n - 1);
  const playing = phase === 'playing' && myTurn;
  const tappable = myTurn && (phase === 'playing' || phase === 'burying' || picking);
  return (
    <div className="hand" ref={ref} style={{ height: cardW * 1.42 + 44 }}>
      {all.map((c, i) => {
        const mid = (n - 1) / 2;
        const rot = (i - mid) * 2.4;
        const drop = Math.pow(Math.abs(i - mid), 1.6) * 1.8;
        const sel = selected.includes(c);
        const isLegal = playing && legal.has(c);
        return (
          <div key={`${handNo}-${c}`} className={`hand-slot ${shake === c ? 'shake' : ''}`}
            style={{ left: (w - total) / 2 + i * step, width: cardW, transform: `translateY(${drop - (sel ? 20 : isLegal ? 8 : 0)}px) rotate(${rot}deg)`, ['--i' as string]: i }}>
            <PlayingCard card={c} size="lg" selected={sel} disabled={playing && !legal.has(c)} playable={isLegal} trumpHint={trumpHint}
              onClick={() => { if (tappable) onTap(c); }} style={{ width: cardW, height: cardW * 1.42 }} />
            {c === under && <span className="under-tag">under</span>}
          </div>
        );
      })}
    </div>
  );
}

function ResultSheet({ v, name, ctl, now, onClose, onFinal }: { v: SeatView; name: (s: number) => string; ctl: TableController; now: number; onClose: () => void; onFinal: () => void }) {
  const [tab, setTabState] = useState<'scores' | 'count'>(() => (typeof window !== 'undefined' && localStorage.getItem('ss:result-tab') === 'count' ? 'count' : 'scores'));
  const setTab = (t: 'scores' | 'count') => { setTabState(t); try { localStorage.setItem('ss:result-tab', t); } catch {} };
  const r = v.result!;
  const secs = ctl.nextHandAt ? Math.max(0, Math.ceil((ctl.nextHandAt - now) / 1000)) : null;
  const team = (s: number) => r.mode === 'normal' ? s === r.picker || s === r.partner : r.leasterWinners.includes(s);
  const mine = r.cents[v.seat];
  const headline = r.mode === 'leaster'
    ? `${r.leasterWinners.map(name).join(' and ')} ${r.leasterWinners.length === 1 && r.leasterWinners[0] !== v.seat ? 'wins' : 'win'} the Leaster`
    : `${name(r.picker!)} ${r.pickerWon ? (r.picker === v.seat ? 'win' : 'wins') : (r.picker === v.seat ? 'lose' : 'loses')} with ${r.pickerTeamPoints}`;
  const order = [...Array(SEATS).keys()].sort((a, b) => r.score[b] - r.score[a]);
  return (
    <Sheet title="Hand over" onClose={onClose}>
      <div className={`result-hero ${mine > 0 ? 'up' : mine < 0 ? 'down' : ''}`}>
        <div className="result-amount">{v.rules.centsPerPoint > 0 ? money(mine) : signed(r.score[v.seat])}</div>
        <div className="result-headline">{headline}</div>
        <div className="result-tags">
          {r.schneider && <span className="chip">Schneider ×2</span>}
          {r.schwarz && <span className="chip">{r.pickerWon ? 'Every trick' : 'No tricks'} ×3</span>}
          {r.multiplier > 1 && <span className="chip warn">Cracked ×{r.multiplier}</span>}
          {r.mode === 'normal' && <span className="chip">{r.partner !== null ? `Partner: ${name(r.partner)}` : 'Went alone'}</span>}
        </div>
      </div>
      <div className="actions">
        {v.matchOver
          ? <button className="btn primary wide" onClick={onFinal}>See the final standings</button>
          : <button className="btn primary wide" onClick={ctl.nextHand}>Deal the next hand{secs !== null ? ` (${secs}s)` : ''}</button>}
      </div>
      <div className="seg result-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'scores'} className={tab === 'scores' ? 'on' : ''} onClick={() => setTab('scores')}>Scores</button>
        <button role="tab" aria-selected={tab === 'count'} className={tab === 'count' ? 'on' : ''} onClick={() => setTab('count')}>The count</button>
      </div>
      {tab === 'scores' ? (
      <table className="result-table">
        <thead><tr><th>Player</th><th>Points</th><th>Tricks</th><th>Score</th>{v.rules.centsPerPoint > 0 && <th>Money</th>}</tr></thead>
        <tbody>
          {order.map((s) => (
            <tr key={s} className={`${s === v.seat ? 'me' : ''} ${team(s) ? 'team' : ''}`}>
              <td>{name(s)}{s === r.picker ? ' ♛' : s === r.partner ? ' ✦' : ''}</td>
              <td>{r.points[s]}</td>
              <td>{r.tricks[s]}</td>
              <td className={r.score[s] > 0 ? 'pos' : r.score[s] < 0 ? 'neg' : ''}>{signed(r.score[s])}</td>
              {v.rules.centsPerPoint > 0 && <td className={r.cents[s] > 0 ? 'pos' : r.cents[s] < 0 ? 'neg' : ''}>{money(r.cents[s])}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      ) : <TheCount v={v} name={name} />}
    </Sheet>
  );
}

/** Each player's pile, grouped by side, with point subtotals, like turning the piles over to count. */
function TheCount({ v, name }: { v: SeatView; name: (s: number) => string }) {
  const r = v.result!;
  const taken = v.takenCards;
  if (!taken) return null;
  const pile = (label: React.ReactNode, cards: Card[], key: string) => {
    const sorted = [...cards].sort((a, b) => cardPoints(b) - cardPoints(a) || (isTrump(b) ? 1 : 0) - (isTrump(a) ? 1 : 0));
    const pts = cards.reduce((x, c) => x + cardPoints(c), 0);
    return (
      <div className="pile" key={key}>
        <div className="pile-head"><span>{label}</span><b>{pts}</b></div>
        <div className="pile-cards">
          {sorted.length === 0 ? <span className="dim">No tricks</span>
            : sorted.map((c) => <PlayingCard key={c} card={c} size="xs" dim={cardPoints(c) === 0} />)}
        </div>
      </div>
    );
  };
  if (r.mode === 'leaster') {
    const last = v.lastTrick?.winner ?? null;
    return (
      <div className="count">
        <div className="side">
          {[...Array(SEATS).keys()].map((s) => pile(<>{name(s)}{r.leasterWinners.includes(s) ? <span className="chip">won</span> : null}</>, taken[s], `p${s}`))}
          {v.blindCards && v.blindCards.length > 0 && pile(<>Blind{last !== null ? `, to ${name(last)}` : ''}</>, v.blindCards, 'blind')}
        </div>
      </div>
    );
  }
  const team = [r.picker!, ...(r.partner !== null ? [r.partner] : [])];
  const defenders = [...Array(SEATS).keys()].filter((s) => !team.includes(s));
  const defPts = 120 - (r.pickerTeamPoints ?? 0);
  return (
    <div className="count">
      <div className="side picker-side">
        <div className="side-head"><span>Picker’s side</span><b>{r.pickerTeamPoints}</b></div>
        {team.map((s) => pile(<>{name(s)} {s === r.picker ? '♛' : '✦'}</>, taken[s], `p${s}`))}
        {v.bury && v.bury.length > 0 && pile('Buried', v.bury, 'bury')}
      </div>
      <div className="side">
        <div className="side-head"><span>Defenders</span><b>{defPts}</b></div>
        {defenders.map((s) => pile(name(s), taken[s], `p${s}`))}
      </div>
    </div>
  );
}

function FinalSheet({ v, name, onExit, onClose }: { v: SeatView; name: (s: number) => string; onExit: () => void; onClose: () => void }) {
  const order = [...Array(SEATS).keys()].sort((a, b) => v.totals[b] - v.totals[a] || v.centsTotals[b] - v.centsTotals[a]);
  const top = order[0];
  const money = v.rules.centsPerPoint > 0;
  return (
    <Sheet title="Match over" onClose={onClose}>
      <div className="result-hero up">
        <div className="result-amount">{money ? moneyFmt(v.centsTotals[top]) : signed(v.totals[top])}</div>
        <div className="result-headline">{name(top)} {top === v.seat ? 'win' : 'wins'} the night after {v.history.length} {v.history.length === 1 ? 'hand' : 'hands'}</div>
      </div>
      <table className="result-table">
        <thead><tr><th></th><th>Player</th><th>Points</th>{money && <th>Money</th>}</tr></thead>
        <tbody>
          {order.map((s, i) => (
            <tr key={s} className={s === v.seat ? 'me' : ''}>
              <td className="dim">{i + 1}</td>
              <td>{name(s)}</td>
              <td className={v.totals[s] > 0 ? 'pos' : v.totals[s] < 0 ? 'neg' : ''}>{signed(v.totals[s])}</td>
              {money && <td className={v.centsTotals[s] > 0 ? 'pos' : v.centsTotals[s] < 0 ? 'neg' : ''}>{moneyFmt(v.centsTotals[s])}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions">
        <button className="btn primary wide" onClick={onExit}>Leave the table</button>
      </div>
    </Sheet>
  );
}

function ScoresSheet({ v, players, me, onClose, isHost, onLastRound }: {
  v: SeatView; players: PlayerInfo[]; me: number; onClose: () => void; isHost: boolean; onLastRound?: (on: boolean) => void;
}) {
  const order = [...Array(SEATS).keys()].sort((a, b) => v.totals[b] - v.totals[a]);
  return (
    <Sheet title="Scoreboard" onClose={onClose}>
      <p className="dim">{v.history.length} {v.history.length === 1 ? 'hand' : 'hands'} played{v.rules.centsPerPoint > 0 ? `, ${v.rules.centsPerPoint}¢ a point` : ''}</p>
      <table className="result-table">
        <thead><tr><th>Player</th><th>Points</th>{v.rules.centsPerPoint > 0 && <th>Money</th>}</tr></thead>
        <tbody>
          {order.map((s) => (
            <tr key={s} className={s === me ? 'me' : ''}>
              <td>{s === me ? 'You' : players[s]?.name}</td>
              <td className={v.totals[s] > 0 ? 'pos' : v.totals[s] < 0 ? 'neg' : ''}>{signed(v.totals[s])}</td>
              {v.rules.centsPerPoint > 0 && <td className={v.centsTotals[s] > 0 ? 'pos' : v.centsTotals[s] < 0 ? 'neg' : ''}>{money(v.centsTotals[s])}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!v.matchOver && onLastRound && (isHost ? (
        v.endAfterHand
          ? <button className="btn wide" onClick={() => onLastRound(false)}>Cancel the last round</button>
          : <>
              <button className="btn primary wide" onClick={() => onLastRound(true)}>Call the last round</button>
              <p className="dim center">Play continues until everyone has dealt the same number of times{v.handNo % SEATS === 0 ? '. This is the last hand.' : `: ${Math.ceil(v.handNo / SEATS) * SEATS - v.handNo + 1} more hands, counting this one.`}</p>
            </>
      ) : <p className="dim center">{v.endAfterHand ? 'The host has called the last round.' : 'The host can call the last round from here.'}</p>)}
    </Sheet>
  );
}

function ChatSheet({ ctl, onClose }: { ctl: TableController; onClose: () => void }) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [ctl.chat.length]);
  const send = () => { if (text.trim()) { ctl.say(text.trim()); setText(''); } };
  return (
    <Sheet title="Table talk" onClose={onClose}>
      <div className="chat-log">
        {ctl.chat.length === 0 && <p className="dim">Nobody’s said anything yet.</p>}
        {ctl.chat.map((m) => (
          <div key={m.id} className={`chat-msg ${m.seat === ctl.mySeat ? 'mine' : ''}`}>
            <b>{m.seat === ctl.mySeat ? 'You' : m.name}</b> <span className={m.emote && m.text.length <= 3 ? 'big-emote' : ''}>{m.text}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="emote-row">
        {EMOTES.map((e) => <button key={e} onClick={() => ctl.say(e, true)} aria-label={`Send ${e}`}>{e}</button>)}
      </div>
      <div className="quick-row">
        {QUICK_LINES.map((q) => <button key={q} onClick={() => ctl.say(q, true)}>{q}</button>)}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Message the table" />
        <button className="btn primary" type="submit">Send</button>
      </form>
    </Sheet>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-grip" />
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
