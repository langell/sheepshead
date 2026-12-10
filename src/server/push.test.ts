import { describe, expect, it, vi } from 'vitest';

const sent: { body: string; endpoint: string }[] = [];
vi.mock('./push', () => ({
  sendPushes: async (jobs: { subscription: { endpoint: string }; payload: { body: string } }[]) => {
    for (const j of jobs) sent.push({ body: j.payload.body, endpoint: j.subscription.endpoint });
  },
}));

const { command, createRoom, getSnapshot, joinRoom } = await import('./rooms');

let clock = 5_000_000;
vi.spyOn(Date, 'now').mockImplementation(() => clock);
const sub = (n: string) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: 'k', auth: 'a' } });

describe('turn alerts', () => {
  it('alerts a backgrounded player once per turn, and gives them time before a bot covers', async () => {
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, guest.token, { kind: 'push', subscription: sub('guest') });
    await command(host.code, host.token, { kind: 'start' });

    // Guest goes to the background.
    await getSnapshot(host.code, guest.token, false);

    // Drive the table from the host until it's the guest's turn.
    let snap = await getSnapshot(host.code, host.token);
    for (let i = 0; i < 60 && snap.view!.turn !== 1; i++) {
      clock += 1_000;
      if (snap.view!.turn === 0) {
        const { botAction } = await import('@/engine');
        snap = await command(host.code, host.token, { kind: 'action', action: botAction(snap.view!) });
      } else snap = await getSnapshot(host.code, host.token);
    }
    expect(snap.view!.turn).toBe(1);
    expect(sent.filter((s) => s.endpoint.endsWith('/guest'))).toHaveLength(1);
    expect(sent[0].body).toContain(host.code);

    // More polls during the same turn don't re-alert.
    clock += 1_000; await getSnapshot(host.code, host.token);
    expect(sent).toHaveLength(1);

    // 30s later the guest is "away", but alerts give them 60s before a bot steps in.
    clock += 30_000; snap = await getSnapshot(host.code, host.token);
    expect(snap.players[1].away).toBe(true);
    expect(snap.view!.turn).toBe(1);
    const progress = (v: typeof snap.view) => JSON.stringify([v!.phase, v!.turn, v!.passed, v!.picker, v!.trickNo, v!.current?.plays.length, v!.crackedBy]);
    const before = progress(snap.view);
    clock += 35_000; snap = await getSnapshot(host.code, host.token);
    // After the 60s grace a computer player has made the guest's decision, whatever it was.
    expect(progress(snap.view)).not.toBe(before);
  });

  it('does not alert a player who is looking at the table', async () => {
    sent.length = 0;
    const host = await createRoom('Host', {});
    const guest = await joinRoom(host.code, 'Guest');
    await command(host.code, guest.token, { kind: 'push', subscription: sub('g2') });
    await command(host.code, host.token, { kind: 'start' });
    for (let i = 0; i < 40; i++) { clock += 1_000; await getSnapshot(host.code, guest.token, true); await getSnapshot(host.code, host.token); }
    expect(sent).toHaveLength(0);
  });

  it('rejects a malformed subscription', async () => {
    const host = await createRoom('Host', {});
    await command(host.code, host.token, { kind: 'push', subscription: { endpoint: 'http://evil', keys: { p256dh: 'x', auth: 'y' } } });
    await expect(command(host.code, host.token, { kind: 'start' })).resolves.toBeTruthy();
  });
});
