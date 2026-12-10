# Sheepshead (PWA)

Phone-first, five-handed Sheepshead. Invite friends with a 4-letter room code; computer players fill empty seats and cover for anyone who drops.

- **Variants:** Jack of Diamonds (with call-up) and Call an Ace (ten call, unknown/under call, go alone)
- **No-pick:** Leaster · **Stakes:** cracking and re-cracking · **Tally:** points and cents
- **Table:** chat, quick emotes, sounds, animations, turn alerts; themes live in `src/client/themes.ts`

## Run locally
```bash
npm install
npm run dev        # http://localhost:3000 — uses an in-memory store, no database needed
npm test           # rules engine, 6,000 simulated bot hands, room server
```

## Deploy (Vercel + Neon)
1. Create a Neon project and copy its pooled connection string.
2. Import this repo in Vercel and set `DATABASE_URL` (Production + Preview). The Neon integration on Vercel can set it for you.
3. Deploy. The `rooms` table is created on first request (`db/schema.sql` for reference).

### Turn alerts (push notifications)
Generate a VAPID key pair once (`npx web-push generate-vapid-keys`) and set in Vercel:
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and optionally `VAPID_SUBJECT` (`mailto:you@example.com`).
Without them the app runs normally and the alert toggle says alerts aren't set up.
On iPhone, alerts work only after adding the app to the Home Screen (iOS 16.4+).

## Layout
| Path | What |
|---|---|
| `src/engine/` | Pure TypeScript rules engine (`rules.ts`), match + per-seat views (`game.ts`), bot (`bot.ts`), tests |
| `src/server/` | Room logic (`rooms.ts`) and store (`store.ts`: Neon, or memory when `DATABASE_URL` is unset) |
| `src/app/api/rooms` | `POST /api/rooms` create · `POST /api/rooms/:code/join` · `GET/POST /api/rooms/:code` poll/command |
| `src/client/controller.ts` | `TableController` — local (vs computer) and online implementations behind one interface |
| `src/components/` | Table, cards, lobby, settings |

## Design notes
- **Server-authoritative.** Clients only ever receive their own seat's view (`viewFor`): no other hands, the blind, the bury (unless you picked) or the hidden partner.
- **No game loop.** Vercel functions are stateless, so every poll "ticks" the room: if a bot (or a bot covering an away player) is due to move, it moves then. Bot moves are paced ~0.85s, with a pause after each trick.
- **Realtime = polling (1s)** because Vercel functions can't hold WebSockets. The `useOnlineRoom` hook is the only thing to swap for Ably/Pusher/Partykit later.
- **Concurrency:** optimistic versioning on the room row; conflicting writes retry.
- **Away:** a player who hasn't polled for 20s is played by a bot until they return (60s if they have turn alerts on, so the notification has time to bring them back).
- **Late joiners** claim a bot seat but watch until the next deal (no private cards shown); between hands they sit down at once.

## Rule choices (most common Wisconsin play)
- Deal 3-2-3 (blind after the first round); player left of the dealer acts and leads first.
- Picker needs 61. 91+ is schneider (×2), ≤30 is schneidered (×2), all/no tricks ×3. Picker 2, partner 1, defenders 1 each; alone 4.
- JD: if the picker holds J♦ they call up J♥, then J♠, then J♣; all four jacks → alone.
- Call an Ace: call a fail ace you don't hold with a hold card in that suit (which you can't bury or throw off). All three aces → call a ten. No hold card possible → "unknown": set a card face down; it's played when the called suit is first led and can't win. Partner must play the called ace on the first lead of that suit, can't throw it off, and can't lead a small card of that suit (unless holding 4+).
- Leaster: lowest points among players with ≥1 trick wins 1 from each other player; blind goes to the last trick; ties share.
- Cracking: any player who passed may crack after the bury (×2); the picker may re-crack (×2 again).
- Optional (off): losing picker pays double.
