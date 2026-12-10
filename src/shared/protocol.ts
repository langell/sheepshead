// Types shared by the client and the API.
import type { Action, RuleSet, SeatView } from '@/engine';

/** Picture avatars players can pick (id → emoji and background hue). */
export const AVATARS: { id: string; emoji: string; hue: number; label: string }[] = [
  { id: 'sheep', emoji: '🐑', hue: 42, label: 'Sheep' },
  { id: 'cheese', emoji: '🧀', hue: 48, label: 'Cheese' },
  { id: 'deer', emoji: '🦌', hue: 25, label: 'Deer' },
  { id: 'fish', emoji: '🎣', hue: 200, label: 'Fishing' },
  { id: 'beer', emoji: '🍺', hue: 38, label: 'Beer' },
  { id: 'pretzel', emoji: '🥨', hue: 30, label: 'Pretzel' },
  { id: 'cow', emoji: '🐄', hue: 120, label: 'Cow' },
  { id: 'duck', emoji: '🦆', hue: 160, label: 'Duck' },
  { id: 'owl', emoji: '🦉', hue: 270, label: 'Owl' },
  { id: 'fox', emoji: '🦊', hue: 15, label: 'Fox' },
  { id: 'bear', emoji: '🐻', hue: 20, label: 'Bear' },
  { id: 'corn', emoji: '🌽', hue: 55, label: 'Corn' },
  { id: 'golf', emoji: '⛳', hue: 110, label: 'Golf' },
  { id: 'bowling', emoji: '🎳', hue: 220, label: 'Bowling' },
  { id: 'snow', emoji: '❄️', hue: 195, label: 'Snowflake' },
  { id: 'brat', emoji: '🌭', hue: 10, label: 'Brat' },
  { id: 'crown', emoji: '👑', hue: 45, label: 'Crown' },
  { id: 'clover', emoji: '🍀', hue: 135, label: 'Clover' },
];
export const avatarById = (id?: string | null) => AVATARS.find((a) => a.id === id);

export const EMOTES = ['👍', '😂', '😮', '😬', '🔥', '🐑', '👏', '🙈'] as const;
export const QUICK_LINES = ['Nice!', 'Ouch', 'Good game', 'Hurry up!', 'Partner? 😏'] as const;

export interface ChatMessage {
  id: number;
  seat: number;
  name: string;
  text: string;
  /** Emotes show as a bubble over the seat as well as in chat. */
  emote?: boolean;
  at: number;
}

export interface PlayerInfo {
  seat: number;
  name: string;
  bot: boolean;
  /** Human whose seat is temporarily being played by a bot. */
  away: boolean;
  host: boolean;
  /** Name of someone who joined mid-hand and takes this seat next hand. */
  joining?: string;
  /** 'p:<preset id>' or 'photo:<hash>' (fetch /api/rooms/<code>/photo/<seat>?h=<hash>). */
  avatar?: string;
}

export interface RoomSnapshot {
  code: string;
  version: number;
  status: 'lobby' | 'playing';
  rules: RuleSet;
  mySeat: number;
  /** I joined mid-hand: watching until the next deal, when I take over mySeat. */
  waiting: boolean;
  players: PlayerInfo[];
  chat: ChatMessage[];
  view: SeatView | null;
  /** When the next hand deals anyway (ms epoch), if not everyone has tapped Deal by then. */
  nextHandAt: number | null;
  /** Seats that have tapped Deal the next hand. */
  readySeats: number[];
  /** People who declined the invite. */
  declined: string[];
  /** When the current player's turn clock runs out (ms epoch), if there is a clock. */
  turnDeadline: number | null;
  /** The host has locked the table to new players. */
  locked: boolean;
  /** Server clock, so countdowns are right even if the phone's clock is off. */
  serverNow: number;
}

export type ClientCommand =
  | { kind: 'action'; action: Action }
  | { kind: 'chat'; text: string; emote?: boolean }
  | { kind: 'start' }
  | { kind: 'nextHand' }
  | { kind: 'leave' }
  /** Host only: call (true) or cancel (false) the last round. */
  | { kind: 'lastRound'; on: boolean }
  /** Host only: remove a player (a computer takes the seat). */
  | { kind: 'kick'; seat: number }
  /** Host only: lock (true) or unlock the table to new players. */
  | { kind: 'lock'; on: boolean }
  /** Host only, after the match ends: same players, fresh scores. */
  | { kind: 'rematch' }
  /** Change my avatar: a preset id, a JPEG data URL, or null for my initial. */
  | { kind: 'avatar'; avatar: string | null }
  /** Register (or clear, with null) this seat's Web Push subscription for turn alerts. */
  | { kind: 'push'; subscription: PushSubscriptionJSONLike | null };

export interface PushSubscriptionJSONLike { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } }
