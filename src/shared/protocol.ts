// Types shared by the client and the API.
import type { Action, RuleSet, SeatView } from '@/engine';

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
  /** When the next hand auto-deals (ms epoch), once a hand is over. */
  nextHandAt: number | null;
}

export type ClientCommand =
  | { kind: 'action'; action: Action }
  | { kind: 'chat'; text: string; emote?: boolean }
  | { kind: 'start' }
  | { kind: 'nextHand' }
  | { kind: 'leave' }
  /** Host only: call (true) or cancel (false) the last round. */
  | { kind: 'lastRound'; on: boolean }
  /** Register (or clear, with null) this seat's Web Push subscription for turn alerts. */
  | { kind: 'push'; subscription: PushSubscriptionJSONLike | null };

export interface PushSubscriptionJSONLike { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } }
