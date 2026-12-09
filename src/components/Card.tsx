'use client';
import { Card as CardId, RANK_LABELS, SUIT_SYMBOLS, isTrump, rankOf, suitOf } from '@/engine';

interface Props {
  card?: CardId;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  dim?: boolean;
  trumpHint?: boolean;
  label?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
}

export function PlayingCard({ card, faceDown, size = 'md', selected, disabled, dim, trumpHint, label, onClick, style }: Props) {
  const cls = ['card', `card-${size}`];
  if (faceDown || !card) {
    cls.push('card-back');
    return <div className={cls.join(' ')} style={style} aria-label={label ?? 'Face-down card'} onClick={onClick} />;
  }
  const r = rankOf(card);
  const s = suitOf(card);
  const red = s === 'H' || s === 'D';
  if (selected) cls.push('card-selected');
  if (disabled) cls.push('card-disabled');
  if (dim) cls.push('card-dim');
  if (trumpHint && isTrump(card)) cls.push('card-trump');
  if (r === 'Q' || r === 'J') cls.push('card-court');
  const rank = RANK_LABELS[r];
  const sym = SUIT_SYMBOLS[s];
  return (
    <button
      type="button"
      className={cls.join(' ')}
      style={{ ...style, color: red ? 'var(--card-red)' : 'var(--card-black)' }}
      onClick={onClick}
      aria-label={label ?? `${rank} of ${({ C: 'clubs', S: 'spades', H: 'hearts', D: 'diamonds' } as const)[s]}`}
      aria-pressed={selected}
      tabIndex={onClick ? 0 : -1}
    >
      <span className="corner tl"><b>{rank}</b><i>{sym}</i></span>
      <span className="pip">
        {r === 'Q' || r === 'J' ? <span className="court"><b>{r}</b><i>{sym}</i></span> : sym}
      </span>
      <span className="corner br"><b>{rank}</b><i>{sym}</i></span>
    </button>
  );
}
