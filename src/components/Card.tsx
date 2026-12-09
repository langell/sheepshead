'use client';
import { Card as CardId, RANK_LABELS, SUIT_SYMBOLS, isTrump, rankOf, suitOf } from '@/engine';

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
  const red = s === 'H' || s === 'D';
  if (selected) cls.push('card-selected');
  if (disabled) cls.push('card-disabled');
  if (playable) cls.push('card-playable');
  if (dim) cls.push('card-dim');
  if (trumpHint && isTrump(card)) cls.push('card-trump');
  const rank = RANK_LABELS[r];
  const sym = SUIT_SYMBOLS[s];
  const court = r === 'Q' || r === 'J' || r === 'K';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={cls.join(' ')}
      style={{ ...style, color: red ? 'var(--card-red)' : 'var(--card-black)' }}
      onClick={onClick}
      aria-label={label ?? `${rank} of ${SUIT_WORD[s]}`}
      aria-pressed={onClick ? selected : undefined}
      aria-disabled={disabled || undefined}
    >
      <span className="corner tl"><b>{rank}</b><i>{sym}</i></span>
      <span className="corner br"><b>{rank}</b><i>{sym}</i></span>
      {r === 'A' && <span className="ace-pip">{sym}</span>}
      {PIPS[r] && (
        <span className="pips">
          {PIPS[r]!.map(([x, y], i) => (
            <span key={i} style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%,-50%)${y > 50 ? ' rotate(180deg)' : ''}` }}>{sym}</span>
          ))}
        </span>
      )}
      {court && (
        <span className={`court court-${r}`}>
          <span className="court-glyph">{r === 'Q' ? '♛' : r === 'K' ? '♚' : '⚜'}</span>
          <span className="court-rank">{rank}</span>
          <span className="court-suit">{sym}</span>
        </span>
      )}
    </Tag>
  );
}
