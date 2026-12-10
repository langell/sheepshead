'use client';
// The player's chosen avatar on this phone: a preset id, a small JPEG data URL, or '' for their initial.
const KEY = 'ss:avatar';
export const getAvatar = () => (typeof window === 'undefined' ? '' : localStorage.getItem(KEY) ?? '');
export const saveAvatar = (a: string) => { try { localStorage.setItem(KEY, a); } catch { /* storage full: keep going */ } };

/** Center-crop a photo to a square and shrink it to 128px JPEG, so it stays a few KB. */
export async function shrinkPhoto(file: File, size = 128): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    for (const q of [0.82, 0.7, 0.55]) {
      const out = canvas.toDataURL('image/jpeg', q);
      if (out.length < 38_000) return out;
    }
    return canvas.toDataURL('image/jpeg', 0.4);
  } finally { URL.revokeObjectURL(url); }
}
