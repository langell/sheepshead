import { describe, expect, it, vi } from 'vitest';
import { command, createRoom, joinRoom, roomInfo } from './rooms';

let clock = 12_000_000;
vi.spyOn(Date, 'now').mockImplementation(() => clock);

describe('invites', () => {
  it('shows who is hosting and how many seats are open, without needing a seat', async () => {
    const host = await createRoom('Lonny', { variant: 'ace', centsPerPoint: 25 });
    await joinRoom(host.code, 'Pat');
    const info = await roomInfo(host.code.toLowerCase());
    expect(info).toMatchObject({ host: 'Lonny', players: ['Lonny', 'Pat'], openSeats: 3, status: 'lobby' });
    expect(info.rules.variant).toBe('ace');
    expect(JSON.stringify(info)).not.toContain(host.token);
  });

  it('never seats someone without a name', async () => {
    const host = await createRoom('Lonny', {});
    await expect(joinRoom(host.code, '   ')).rejects.toThrow(/name/);
    await expect(joinRoom(host.code, '')).rejects.toThrow(/name/);
  });

  it('a stale saved seat does not quietly create a new one', async () => {
    const host = await createRoom('Lonny', {});
    await expect(joinRoom(host.code, '', 'not-a-real-token', true)).rejects.toThrow(/gone/);
    expect((await roomInfo(host.code)).players).toEqual(['Lonny']);
    // A valid saved seat still rejoins without asking again.
    const pat = await joinRoom(host.code, 'Pat');
    expect((await joinRoom(host.code, '', pat.token, true)).seat).toBe(pat.seat);
  });

  it('reports a full table up front', async () => {
    const host = await createRoom('Lonny', {});
    for (const n of ['A', 'B', 'C', 'D']) await joinRoom(host.code, n);
    expect((await roomInfo(host.code)).openSeats).toBe(0);
    await command(host.code, host.token, { kind: 'start' });
    expect((await roomInfo(host.code)).handInProgress).toBe(true);
  });
});
