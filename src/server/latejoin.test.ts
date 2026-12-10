import { describe, expect, it, vi } from 'vitest';
import { botAction } from '@/engine';
import { command, createRoom, getSnapshot, joinRoom } from './rooms';

let clock = 9_000_000;
vi.spyOn(Date, 'now').mockImplementation(() => clock);

async function playOutHand(code: string, tok: string) {
  let snap = await getSnapshot(code, tok);
  for (let i = 0; i < 400 && snap.view!.phase !== 'done'; i++) {
    clock += 2_000;
    snap = snap.view!.turn === snap.mySeat && !snap.waiting
      ? await command(code, tok, { kind: 'action', action: botAction(snap.view!) })
      : await getSnapshot(code, tok);
  }
  return snap;
}

describe('joining a game in progress', () => {
  it('waits for the next deal, sees no private cards, then takes the seat', async () => {
    const host = await createRoom('Host', {});
    await command(host.code, host.token, { kind: 'start' });
    const late = await joinRoom(host.code, 'Pat');
    const botName = (await getSnapshot(host.code, host.token)).players[late.seat].name;

    let mine = await getSnapshot(host.code, late.token);
    expect(mine.waiting).toBe(true);
    expect(mine.mySeat).toBe(late.seat);
    expect(mine.players[late.seat]).toMatchObject({ bot: true, name: botName, joining: 'Pat' });
    expect(mine.view!.myHand).toEqual([]);
    expect(mine.view!.handCounts[late.seat]).toBeGreaterThan(0); // the computer still holds the cards
    await expect(command(host.code, late.token, { kind: 'action', action: { type: 'pass' } })).rejects.toThrow(/next hand/);

    // Can chat while waiting.
    mine = await command(host.code, late.token, { kind: 'chat', text: 'hi all' });
    expect(mine.chat.at(-1)).toMatchObject({ name: 'Pat', text: 'hi all' });

    // Finish the hand (the computer plays Pat's seat).
    await playOutHand(host.code, host.token);
    mine = await getSnapshot(host.code, late.token);
    expect(mine.waiting).toBe(false);
    expect(mine.players[late.seat]).toMatchObject({ bot: false, name: 'Pat' });

    // Next deal: Pat has a full hand of their own.
    await command(host.code, host.token, { kind: 'nextHand' });
    mine = await command(host.code, late.token, { kind: 'nextHand' });
    expect(mine.view!.handNo).toBe(2);
    expect(mine.view!.myHand).toHaveLength(6);
  });

  it('sits down immediately between hands', async () => {
    const host = await createRoom('Host', {});
    await command(host.code, host.token, { kind: 'start' });
    await playOutHand(host.code, host.token);
    const late = await joinRoom(host.code, 'Sam');
    const mine = await getSnapshot(host.code, late.token);
    expect(mine.waiting).toBe(false);
    expect(mine.players[late.seat]).toMatchObject({ bot: false, name: 'Sam' });
  });

  it('two late joiners claim different seats; a sixth person is turned away', async () => {
    const host = await createRoom('Host', {});
    await command(host.code, host.token, { kind: 'start' });
    const seats = new Set<number>();
    for (const n of ['A', 'B', 'C', 'D']) seats.add((await joinRoom(host.code, n)).seat);
    expect(seats.size).toBe(4);
    await expect(joinRoom(host.code, 'E')).rejects.toThrow(/full/);
  });

  it('a waiting player who leaves frees the seat', async () => {
    const host = await createRoom('Host', {});
    await command(host.code, host.token, { kind: 'start' });
    const late = await joinRoom(host.code, 'Pat');
    await command(host.code, late.token, { kind: 'leave' });
    const snap = await getSnapshot(host.code, host.token);
    expect(snap.players[late.seat].joining).toBeUndefined();
    expect((await joinRoom(host.code, 'Other')).seat).toBe(late.seat);
  });
});

describe('last round on a table', () => {
  it('only the host can call it, and no hand is dealt after the match ends', async () => {
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, host.token, { kind: 'start' });
    await expect(command(host.code, guest.token, { kind: 'lastRound', on: true })).rejects.toThrow(/host/);
    // Play to the end: hand 1 → called now, ends after hand 5.
    let snap = await command(host.code, host.token, { kind: 'lastRound', on: true });
    expect(snap.view!.endAfterHand).toBe(5);
    for (let h = 1; h <= 5; h++) {
      snap = await playOutHand(host.code, host.token);
      if (h < 5) {
        await command(host.code, guest.token, { kind: 'nextHand' });
        snap = await command(host.code, host.token, { kind: 'nextHand' });
      }
    }
    expect(snap.view!.matchOver).toBe(true);
    expect(snap.nextHandAt).toBeNull();
    clock += 60_000;
    snap = await getSnapshot(host.code, host.token);
    expect(snap.view!.handNo).toBe(5); // nothing new dealt
  });
});
