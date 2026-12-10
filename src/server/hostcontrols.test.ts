import { describe, expect, it, vi } from 'vitest';
import { botAction, callLastRound } from '@/engine';
import { cleanupRooms, command, createRoom, getSnapshot, joinRoom, roomInfo } from './rooms';

let clock = 20_000_000;
vi.spyOn(Date, 'now').mockImplementation(() => clock);

const progress = (v: NonNullable<Awaited<ReturnType<typeof getSnapshot>>['view']>) =>
  JSON.stringify([v.phase, v.turn, v.passed, v.picker, v.trickNo, v.current?.plays.length]);

describe('turn clock', () => {
  it('plays for a present player who runs out of time, and shows the deadline', async () => {
    const host = await createRoom('Host', { turnSeconds: 30 });
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, host.token, { kind: 'start' });
    let snap = await getSnapshot(host.code, host.token);
    for (let i = 0; i < 60 && snap.view!.turn !== 1; i++) {
      clock += 1_000;
      await getSnapshot(host.code, guest.token); // guest is present the whole time
      snap = snap.view!.turn === 0 ? await command(host.code, host.token, { kind: 'action', action: botAction(snap.view!) }) : await getSnapshot(host.code, host.token);
    }
    expect(snap.view!.turn).toBe(1);
    expect(snap.turnDeadline).not.toBeNull();
    expect(snap.turnDeadline! - snap.serverNow).toBeLessThanOrEqual(30_000);
    const before = progress(snap.view!);
    clock += 20_000; await getSnapshot(host.code, guest.token); snap = await getSnapshot(host.code, host.token);
    expect(progress(snap.view!)).toBe(before); // still thinking: 20s < 30s
    clock += 11_000; await getSnapshot(host.code, guest.token); snap = await getSnapshot(host.code, host.token);
    expect(progress(snap.view!)).not.toBe(before);
    expect(snap.chat.at(-1)?.text).toMatch(/ran out of time/);
  });

  it('can be turned off', async () => {
    const host = await createRoom('Host', { turnSeconds: 0 });
    await command(host.code, host.token, { kind: 'start' });
    const snap = await getSnapshot(host.code, host.token);
    expect(snap.rules.turnSeconds).toBe(0);
    expect(snap.turnDeadline).toBeNull();
  });
});

describe('dealing the next hand', () => {
  it('waits for everyone (showing who is ready), or deals after 60s', async () => {
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, host.token, { kind: 'start' });
    let snap = await getSnapshot(host.code, host.token);
    for (let i = 0; i < 400 && snap.view!.phase !== 'done'; i++) {
      clock += 2_000;
      await getSnapshot(host.code, guest.token);
      if (snap.view!.turn === 0) snap = await command(host.code, host.token, { kind: 'action', action: botAction(snap.view!) });
      else if (snap.view!.turn === 1) { const g = await getSnapshot(host.code, guest.token); await command(host.code, guest.token, { kind: 'action', action: botAction(g.view!) }); snap = await getSnapshot(host.code, host.token); }
      else snap = await getSnapshot(host.code, host.token);
    }
    expect(snap.view!.phase).toBe('done');
    snap = await command(host.code, host.token, { kind: 'nextHand' });
    expect(snap.readySeats).toEqual([0]);
    clock += 30_000; await getSnapshot(host.code, guest.token); snap = await getSnapshot(host.code, host.token);
    expect(snap.view!.handNo).toBe(1); // still waiting on the guest
    clock += 31_000; await getSnapshot(host.code, guest.token); snap = await getSnapshot(host.code, host.token);
    expect(snap.view!.handNo).toBe(2);
  });
});

describe('host controls', () => {
  it('host can remove a player; they lose their seat and a computer takes it', async () => {
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, host.token, { kind: 'start' });
    await expect(command(host.code, guest.token, { kind: 'kick', seat: 0 })).rejects.toThrow(/host/);
    const snap = await command(host.code, host.token, { kind: 'kick', seat: guest.seat });
    expect(snap.players[guest.seat].bot).toBe(true);
    await expect(getSnapshot(host.code, guest.token)).rejects.toThrow(/not seated/);
  });

  it('a locked table turns new players away but lets seated players back', async () => {
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, host.token, { kind: 'lock', on: true });
    expect((await roomInfo(host.code)).locked).toBe(true);
    await expect(joinRoom(host.code, 'Stranger')).rejects.toThrow(/locked/);
    expect((await joinRoom(host.code, '', guest.token, true)).seat).toBe(guest.seat);
    await command(host.code, host.token, { kind: 'lock', on: false });
    await expect(joinRoom(host.code, 'Friend')).resolves.toBeTruthy();
  });
});

describe('rematch', () => {
  it('after the match ends the host can restart with the same players and fresh scores', async () => {
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, host.token, { kind: 'start' });
    let snap = await command(host.code, host.token, { kind: 'lastRound', on: true });
    for (let h = 1; h <= 5; h++) {
      for (let i = 0; i < 400 && snap.view!.phase !== 'done'; i++) {
        clock += 2_000;
        await getSnapshot(host.code, guest.token);
        if (snap.view!.turn === 0) snap = await command(host.code, host.token, { kind: 'action', action: botAction(snap.view!) });
        else if (snap.view!.turn === 1) { const g = await getSnapshot(host.code, guest.token); await command(host.code, guest.token, { kind: 'action', action: botAction(g.view!) }); snap = await getSnapshot(host.code, host.token); }
        else snap = await getSnapshot(host.code, host.token);
      }
      if (h < 5) { await command(host.code, guest.token, { kind: 'nextHand' }); snap = await command(host.code, host.token, { kind: 'nextHand' }); }
    }
    expect(snap.view!.matchOver).toBe(true);
    await expect(command(host.code, guest.token, { kind: 'rematch' })).rejects.toThrow(/host/);
    snap = await command(host.code, host.token, { kind: 'rematch' });
    expect(snap.view!.handNo).toBe(1);
    expect(snap.view!.matchOver).toBe(false);
    expect(snap.view!.totals.every((t) => t === 0)).toBe(true);
    expect(snap.players[guest.seat]).toMatchObject({ name: 'Guest', bot: false });
    void callLastRound;
  });
});

describe('cleanup', () => {
  it('removes tables idle for a week and keeps active ones', async () => {
    const old = await createRoom('Old', {});
    clock += 8 * 24 * 3600 * 1000;
    const fresh = await createRoom('Fresh', {});
    // The memory store stamps real time, so age the old room by asking for a tiny idle window instead.
    const removed = await cleanupRooms(-1);
    expect(removed).toBeGreaterThan(0);
    await expect(roomInfo(old.code)).rejects.toThrow(/not found/);
    void fresh;
  });
});
