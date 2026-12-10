import Link from 'next/link';
import { Card, FAIL_ORDER, TRUMP_ORDER } from '@/engine';
import { PlayingCard } from '@/components/Card';

export const metadata = { title: 'Card rankings · Sheepshead' };

const fail = (suit: 'C' | 'S' | 'H') => FAIL_ORDER.map((r) => `${r}${suit}` as Card);

export default function CardsPage() {
  return (
    <div className="home">
      <div className="home-hero">
        <h1 className="logo" style={{ fontSize: 48 }}>Card rankings</h1>
        <p className="tagline">Highest to lowest. Every queen, jack and diamond is trump.</p>
      </div>
      <div className="panel">
        <h3>Trump (14 cards)</h3>
        <div className="rank-row">{TRUMP_ORDER.map((c) => <PlayingCard key={c} card={c} size="md" trumpHint />)}</div>
      </div>
      {(['C', 'S', 'H'] as const).map((s) => (
        <div className="panel" key={s}>
          <h3>{({ C: 'Clubs', S: 'Spades', H: 'Hearts' } as const)[s]}</h3>
          <div className="rank-row">{fail(s).map((c) => <PlayingCard key={c} card={c} size="md" />)}</div>
        </div>
      ))}
      <div className="panel">
        <h3>Points</h3>
        <p className="rank-note">Ace 11, ten 10, king 4, queen 3, jack 2. Nines, eights and sevens are worth nothing. There are 120 points in the deck; the picker needs 61.</p>
      </div>
      <Link className="link center" href="/">Back to the table</Link>
    </div>
  );
}
