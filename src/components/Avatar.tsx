'use client';
import { useRef, useState } from 'react';
import { AVATARS, avatarById } from '@/shared/protocol';
import { shrinkPhoto } from '@/client/avatar';
import { Sheet } from './Table';

/**
 * Renders a player's face: an uploaded photo, a preset picture, or their initial.
 * `value` is a table key ('p:<id>' / 'photo:<hash>'), a raw preset id, or a data URL.
 */
export function AvatarFace({ value, initial, hue, photoUrl, className }: { value?: string | null; initial: string; hue: number; photoUrl?: string; className?: string }) {
  const presetId = value?.startsWith('p:') ? value.slice(2) : value && !value.startsWith('photo:') && !value.startsWith('data:') ? value : null;
  const preset = avatarById(presetId);
  const src = value?.startsWith('data:') ? value : value?.startsWith('photo:') ? photoUrl : undefined;
  if (src) return <span className={`avatar has-photo ${className ?? ''}`}><img src={src} alt="" /></span>;
  if (preset) return <span className={`avatar has-emoji ${className ?? ''}`} style={{ ['--hue' as string]: preset.hue }}><span className="avatar-emoji">{preset.emoji}</span></span>;
  return <span className={`avatar ${className ?? ''}`} style={{ ['--hue' as string]: hue }}>{initial.slice(0, 1).toUpperCase()}</span>;
}

export function AvatarPicker({ value, name, onPick, onClose }: { value: string; name: string; onPick: (v: string) => void; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const upload = async (f?: File) => {
    if (!f) return;
    setBusy(true); setErr(null);
    try { onPick(await shrinkPhoto(f)); onClose(); }
    catch { setErr('That picture couldn’t be used. Try a different photo.'); }
    finally { setBusy(false); }
  };
  return (
    <Sheet title="Your picture" onClose={onClose}>
      <p className="dim">This is how the others see you at the table.</p>
      <div className="avatar-grid">
        {AVATARS.map((a) => (
          <button key={a.id} className={`avatar-choice ${value === a.id ? 'on' : ''}`} aria-label={a.label} aria-pressed={value === a.id}
            onClick={() => { onPick(a.id); onClose(); }}>
            <AvatarFace value={a.id} initial={name || '?'} hue={a.hue} />
          </button>
        ))}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      <button className="btn primary wide" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Preparing your photo…' : 'Upload a photo'}</button>
      <button className="btn wide" onClick={() => { onPick(''); onClose(); }}>Use my initial</button>
      {err && <p className="error-line">{err}</p>}
    </Sheet>
  );
}

/** Tappable avatar with a small "edit" mark, for the home and invite screens. */
export function AvatarButton({ value, name, onClick }: { value: string; name: string; onClick: () => void }) {
  return (
    <button type="button" className="avatar-button" onClick={onClick} aria-label="Choose your picture">
      <AvatarFace value={value} initial={name || '?'} hue={42} />
      <span className="avatar-edit">Change</span>
    </button>
  );
}
