import { describe, expect, it, vi } from 'vitest';
import { command, createRoom, declineInvite, getSnapshot, joinRoom, parseAvatar, roomInfo, seatPhoto } from './rooms';

let clock = 15_000_000;
vi.spyOn(Date, 'now').mockImplementation(() => clock);
const PHOTO = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');

describe('avatars', () => {
  it('accepts presets and small photos, ignores junk, rejects oversize photos', () => {
    expect(parseAvatar('sheep').avatar).toBe('sheep');
    expect(parseAvatar('not-a-preset')).toEqual({ avatar: null, photo: null, photoHash: null });
    expect(parseAvatar('javascript:alert(1)').photo).toBeNull();
    expect(parseAvatar(PHOTO).photoHash).toMatch(/^[0-9a-f]+$/);
    expect(() => parseAvatar('data:image/jpeg;base64,' + 'A'.repeat(50_000))).toThrow(/too large/);
  });

  it('shows avatars at the table and serves photos without putting them in table updates', async () => {
    const host = await createRoom('Sam', {}, 'beer');
    const pat = await joinRoom(host.code, 'Pat', undefined, false, PHOTO);
    const snap = await getSnapshot(host.code, host.token, true);
    expect(snap.players[0].avatar).toBe('p:beer');
    expect(snap.players[1].avatar).toMatch(/^photo:/);
    expect(JSON.stringify(snap)).not.toContain('base64');
    const img = await seatPhoto(host.code, 1);
    expect(img.type).toBe('image/jpeg');
    expect(img.bytes.toString()).toBe('fake-jpeg-bytes');
    await command(host.code, pat.token, { kind: 'avatar', avatar: 'owl' });
    expect((await getSnapshot(host.code, host.token, true)).players[1].avatar).toBe('p:owl');
    await expect(seatPhoto(host.code, 1)).rejects.toThrow(/No picture/);
    expect((await roomInfo(host.code)).people).toHaveLength(2);
  });
});

describe('declining an invite', () => {
  it('tells the table and takes no seat', async () => {
    const host = await createRoom('Sam', {});
    const r = await declineInvite(host.code, 'Jo');
    expect(r.host).toBe('Sam');
    const snap = await getSnapshot(host.code, host.token, true);
    expect(snap.declined).toEqual(['Jo']);
    expect(snap.chat.some((m) => m.text.includes('can’t make it'))).toBe(true);
    expect((await roomInfo(host.code)).openSeats).toBe(4);
  });
});
