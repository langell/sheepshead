import type { Metadata } from 'next';
import Link from 'next/link';
import { TRUMP_ORDER } from '@/engine';
import { PlayingCard } from '@/components/Card';

export const metadata: Metadata = {
  title: 'How to play Sheepshead (five-handed, Wisconsin rules)',
  description: 'Rules for five-handed Sheepshead: trump order, picking and burying, Jack of Diamonds and Call an Ace partners, Leasters and doublers, schneider scoring and cracking.',
};

export default function RulesPage() {
  return (
    <div className="home rules-page">
      <div className="home-hero">
        <h1 className="logo" style={{ fontSize: 52 }}>How to play</h1>
        <p className="tagline">Five-handed Sheepshead, the way it’s played around Wisconsin kitchen tables.</p>
      </div>

      <section className="panel">
        <h2>The deck and trump</h2>
        <p>Sheepshead uses 32 cards: the sevens through aces. Each player gets six cards and two go face down as the <b>blind</b>.</p>
        <p>There are 14 trump: every queen, every jack and every diamond. From highest to lowest:</p>
        <div className="rank-row">{TRUMP_ORDER.map((c) => <PlayingCard key={c} card={c} size="xs" trumpHint />)}</div>
        <p>Clubs, spades and hearts are the <b>fail</b> suits. In each, the ace is high, then the ten, king, nine, eight and seven.</p>
        <p>Card points: ace 11, ten 10, king 4, queen 3, jack 2. Nines, eights and sevens are worth nothing. The deck holds 120 points.</p>
        <Link className="link" href="/cards">See every card in order</Link>
      </section>

      <section className="panel">
        <h2>Picking</h2>
        <p>Starting left of the dealer, each player may <b>pick</b> up the blind or pass. The picker adds the blind to their hand and <b>buries</b> two cards face down. Points in the bury count for the picker.</p>
        <p>The picker and a partner play against the other three. They need <b>61 points</b> to win.</p>
      </section>

      <section className="panel">
        <h2>Finding a partner</h2>
        <p><b>Jack of Diamonds:</b> whoever holds the J♦ is the partner, kept secret until it’s played. If the picker has it, they call up the next jack (J♥, then J♠, then J♣), or go alone.</p>
        <p><b>Call an Ace:</b> the picker names a fail ace they don’t hold, and must keep a card of that suit (the hold card). Whoever has that ace is the partner, and must play it the first time the suit is led. Holding all three fail aces, the picker calls a ten. With no possible hold card, the picker makes an “unknown” call, placing one card face down to stand in for the suit.</p>
      </section>

      <section className="panel">
        <h2>Playing</h2>
        <p>The player left of the dealer leads. You must follow suit if you can, and trump counts as its own suit. If you can’t follow, play anything. The highest trump wins the trick; with no trump in it, the highest card of the suit led wins. The winner leads next.</p>
      </section>

      <section className="panel">
        <h2>Scoring</h2>
        <ul className="rules-list">
          <li>Picker wins (61 or more): picker +2, partner +1, each defender −1. A loss reverses it.</li>
          <li><b>Schneider:</b> with 91 or more, the picker’s side wins double. With 30 or less, the picker is schneidered and loses double.</li>
          <li>Taking every trick, or none, is triple.</li>
          <li>Going alone doubles the picker’s share.</li>
          <li><b>Cracking:</b> a player who passed can crack to double the stakes, and the picker can re-crack to double again.</li>
        </ul>
      </section>

      <section className="panel">
        <h2>When everyone passes</h2>
        <p><b>Leaster:</b> everyone plays for themselves and the lowest score wins, as long as you took at least one trick. The blind goes to whoever takes the last trick.</p>
        <p><b>Doublers</b> (a house rule): the cards are thrown in and the next hand counts double.</p>
      </section>

      <Link className="btn primary big center-btn" href="/">Play Sheepshead</Link>
    </div>
  );
}
