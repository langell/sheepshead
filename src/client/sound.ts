'use client';
// Tiny synthesized sound kit (no audio files). Unlocked on the first tap, as mobile browsers require.

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) { enabled = on; }

export function unlockAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.12) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

function slap(gain = 0.35) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * 0.07);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  f.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
}

export const sfx = {
  card: () => { if (enabled) slap(); },
  trick: () => { if (enabled) { slap(0.2); tone(523, 0.05, 0.18, 'triangle', 0.06); } },
  turn: () => { if (enabled) { tone(880, 0, 0.25, 'sine', 0.08); tone(1320, 0.08, 0.3, 'sine', 0.05); } },
  crack: () => { if (enabled) { tone(110, 0, 0.3, 'square', 0.08); slap(0.5); } },
  reveal: () => { if (enabled) { tone(659, 0, 0.15, 'triangle', 0.07); tone(988, 0.1, 0.3, 'triangle', 0.07); } },
  win: () => { if (enabled) [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.3, 'triangle', 0.07)); },
  lose: () => { if (enabled) [392, 330, 262].forEach((f, i) => tone(f, i * 0.12, 0.35, 'sine', 0.07)); },
};
