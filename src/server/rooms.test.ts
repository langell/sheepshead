import { afterEach, describe, expect, it, vi } from 'vitest';
import { botAction } from '@/engine';
import { command, createRoom, getSnapshot, joinRoom } from './rooms';

let clock = 1_000_000;
vi.spyOn(Date, 'now').mockImplementation(() => clock);
afterEach(() => { clock += 1; });

describe('rooms', () => {
  it('create → join → start fills empty seats with bots and plays a full hand', async () => {
    const host = await createRoom('Lonny', { variant: 'ace', centsPerPoint: 25 });
    expect(host.code).toMatch(/^[A-Z]{4}$/);
    const guest = await joinRoom(host.code.toLowerCase(), 'Pat');
    expect(guest.seat).toBe(1);

    // Rejoining with the same token keeps the seat.
    expect((await joinRoom(host.code, 'Pat', guest.token)).seat).toBe(1);

    await expect(command(host.code, guest.token, { kind: 'start' })).rejects.toThrow(/host/);
    let snap = await command(host.code, host.token, { kind: 'start' });
    expect(snap.status).toBe('playing');
    expect(snap.players.filter((p) => p.bot)).toHaveLength(3);
    expect(snap.rules.variant).toBe('ace');

    // Views never contain anyone else's cards.
    expect(snap.view!.myHand).toHaveLength(6);
    expect(snap.view!.handCounts).toEqual([6, 6, 6, 6, 6]);

    // Drive the hand: humans act via the bot brain; bots move on polls once their delay passes.
    const tokens = [host.token, guest.token];
    for (let i = 0; i < 400 && snap.view!.phase !== 'done'; i++) {
      clock += 2_000;
      const turn = snap.view!.turn!;
      if (turn <= 1) {
        const mine = await getSnapshot(host.code, tokens[turn]);
        snap = await command(host.code, tokens[turn], { kind: 'action', action: botAction(mine.view!) });
      } else {
        // keep both humans present
        await getSnapshot(host.code, tokens[1]);
        snap = await getSnapshot(host.code, tokens[0]);
      }
    }
    expect(snap.view!.phase).toBe('done');
    expect(snap.view!.result!.cents.reduce((a, b) => a + b, 0)).toBe(0);
    expect(snap.nextHandAt).not.toBeNull();

    // Both humans ready → next hand deals.
    await command(host.code, host.token, { kind: 'nextHand' });
    snap = await command(host.code, guest.token, { kind: 'nextHand' });
    expect(snap.view!.handNo).toBe(2);
  });

  it('a bot covers an away player, and chat is shared', async () => {
    const host = await createRoom('A', {});
    const guest = await joinRoom(host.code, 'B');
    await command(host.code, host.token, { kind: 'start' });
    await command(host.code, guest.token, { kind: 'chat', text: '🐑', emote: true });
    clock += 25_000; // guest goes quiet
    const snap = await getSnapshot(host.code, host.token);
    expect(snap.players[1].away).toBe(true);
    expect(snap.chat.at(-1)).toMatchObject({ text: '🐑', emote: true, seat: 1 });
    // The hand can only finish if a bot plays seat 1's cards while they're away.
    let moved = false;
    for (let i = 0; i < 300; i++) {
      clock += 2_000;
      const s = await getSnapshot(host.code, host.token);
      if (s.view!.phase === 'done') { moved = true; break; }
      if (s.view!.turn === 0) { await command(host.code, host.token, { kind: 'action', action: botAction(s.view!) }); }
    }
    expect(moved).toBe(true);
  });

  it('a late joiner takes over a bot seat', async () => {
    const host = await createRoom('A', {});
    await command(host.code, host.token, { kind: 'start' });
    const late = await joinRoom(host.code, 'Late');
    const snap = await getSnapshot(host.code, late.token);
    expect(snap.players[late.seat]).toMatchObject({ name: 'Late', bot: false });
  });

  it('rejects unknown rooms and strangers', async () => {
    await expect(getSnapshot('ZZZZ', 'x')).rejects.toThrow(/not found/);
    const host = await createRoom('A', {});
    await expect(getSnapshot(host.code, 'nope')).rejects.toThrow(/not seated/);
  });
});
