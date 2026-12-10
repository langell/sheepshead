'use client';
import { Card as CardId, RANK_LABELS, Suit, isTrump, rankOf, suitOf } from '@/engine';

interface Props {
  card?: CardId;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  playable?: boolean;
  dim?: boolean;
  trumpHint?: boolean;
  label?: string;
  className?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
}

// Drawn suit shapes (viewBox 0 0 100 100). Text glyphs ♠/♣ render tiny and alike on phones;
// these keep a pointed spade and a three-lobed club distinct at any size.
const SUIT_PATHS: Record<Suit, React.ReactNode> = {
  H: <path d="M50 90C22 68 4 51 4 31C4 15 15 6 28 6c10 0 18 6 22 14C54 12 62 6 72 6c13 0 24 9 24 25 0 20-18 37-46 59Z" />,
  D: <path d="M50 3C60 20 74 36 91 50 74 64 60 80 50 97 40 80 26 64 9 50 26 36 40 20 50 3Z" />,
  S: <path d="M50 4C34 27 7 40 7 61c0 14 10 22 22 22 8 0 14-3 18-9-1 9-6 16-14 21h34c-8-5-13-12-14-21 4 6 10 9 18 9 12 0 22-8 22-22C93 40 66 27 50 4Z" />,
  C: (
    <>
      <circle cx="50" cy="27" r="21" />
      <circle cx="26" cy="58" r="21" />
      <circle cx="74" cy="58" r="21" />
      <circle cx="50" cy="52" r="12" />
      <path d="M46 55c0 18-5 30-14 40h36c-9-10-14-22-14-40Z" />
    </>
  ),
};

export function SuitIcon({ suit, className }: { suit: Suit; className?: string }) {
  return (
    <svg className={`suit-icon ${className ?? ''}`} viewBox="0 0 100 100" fill="currentColor" aria-hidden focusable="false">
      {SUIT_PATHS[suit]}
    </svg>
  );
}

/** Inline card name with a drawn suit, e.g. for banners: "A♠". */
export function CardName({ card }: { card: CardId }) {
  return <span className={`card-name suit-${suitOf(card)}`}>{RANK_LABELS[rankOf(card)]}<SuitIcon suit={suitOf(card)} /></span>;
}

// Pip positions (x%, y%) for the number cards; pips below the middle are drawn upside down.
const L = 30, M = 50, R = 70;
const PIPS: Partial<Record<string, [number, number][]>> = {
  '7': [[L, 20], [R, 20], [M, 35], [L, 50], [R, 50], [L, 80], [R, 80]],
  '8': [[L, 20], [R, 20], [M, 35], [L, 50], [R, 50], [M, 65], [L, 80], [R, 80]],
  '9': [[L, 20], [R, 20], [L, 40], [R, 40], [M, 50], [L, 60], [R, 60], [L, 80], [R, 80]],
  T: [[L, 20], [R, 20], [M, 30], [L, 40], [R, 40], [L, 60], [R, 60], [M, 70], [L, 80], [R, 80]],
};

const SUIT_WORD = { C: 'clubs', S: 'spades', H: 'hearts', D: 'diamonds' } as const;

export function PlayingCard({ card, faceDown, size = 'md', selected, disabled, playable, dim, trumpHint, label, className, onClick, style }: Props) {
  const cls = ['card', `card-${size}`];
  if (className) cls.push(className);
  if (faceDown || !card) {
    cls.push('card-back');
    return (
      <div className={cls.join(' ')} style={style} aria-label={label ?? 'Face-down card'} onClick={onClick}>
        <span className="back-medallion">S</span>
      </div>
    );
  }
  const r = rankOf(card);
  const s = suitOf(card);
  cls.push(`suit-${s}`);
  if (selected) cls.push('card-selected');
  if (disabled) cls.push('card-disabled');
  if (playable) cls.push('card-playable');
  if (dim) cls.push('card-dim');
  if (trumpHint && isTrump(card)) cls.push('card-trump');
  const rank = RANK_LABELS[r];
  const court = r === 'Q' || r === 'J' || r === 'K';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={cls.join(' ')}
      style={style}
      onClick={onClick}
      aria-label={label ?? `${rank} of ${SUIT_WORD[s]}`}
      aria-pressed={onClick ? selected : undefined}
      aria-disabled={disabled || undefined}
    >
      <span className="corner tl"><b>{rank}</b><SuitIcon suit={s} /></span>
      <span className="corner br"><b>{rank}</b><SuitIcon suit={s} /></span>
      {r === 'A' && <span className="ace-pip"><SuitIcon suit={s} /></span>}
      {PIPS[r] && (
        <span className="pips">
          {PIPS[r]!.map(([x, y], i) => (
            <span key={i} style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%,-50%)${y > 50 ? ' rotate(180deg)' : ''}` }}>
              <SuitIcon suit={s} />
            </span>
          ))}
        </span>
      )}
      {court && (
        <span className={`court court-${r}`}>
          <span className="court-glyph">{r === 'Q' ? '♛' : r === 'K' ? '♚' : '⚜'}</span>
          <span className="court-rank">{rank}</span>
          <SuitIcon suit={s} className="court-suit" />
        </span>
      )}
    </Tag>
  );
}
