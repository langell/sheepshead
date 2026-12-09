// Table themes. Add an entry here and it appears in Settings; components only read CSS variables.
export interface Theme {
  id: string;
  name: string;
  vars: Record<string, string>;
}

export const THEMES: Theme[] = [
  {
    id: 'supper-club',
    name: 'Supper club',
    vars: {
      '--room': '#170f0a',
      '--room-glow': '#3b2414',
      '--felt': '#2b7350',
      '--felt-edge': '#123a27',
      '--rail': '#5a341b',
      '--rail-dark': '#2a160b',
      '--brass': '#c9a15a',
      '--card-face': '#fbf6ea',
      '--card-edge': '#d9cfb8',
      '--card-red': '#b3262e',
      '--card-black': '#1c1a17',
      '--card-back': '#6e1a22',
      '--card-back-2': '#8f2a31',
      '--trump-hint': '#d9a441',
      '--accent': '#e8a33c',
      '--accent-ink': '#2b1702',
      '--ink': '#f4ead8',
      '--ink-dim': 'rgba(244,234,216,0.66)',
      '--panel': 'rgba(28, 18, 11, 0.94)',
      '--glass': 'rgba(20, 12, 7, 0.62)',
      '--chip': 'rgba(0,0,0,0.32)',
      '--danger': '#d9573f',
      '--good': '#8fd19e',
      '--partner': '#86b9dc',
    },
  },
  {
    id: 'north-woods',
    name: 'North woods',
    vars: {
      '--room': '#0e1416',
      '--room-glow': '#1f2e2b',
      '--felt': '#2f5f73',
      '--felt-edge': '#13303c',
      '--rail': '#3d4a3a',
      '--rail-dark': '#1a2118',
      '--brass': '#b8c4a8',
      '--card-face': '#f7f7f2',
      '--card-edge': '#cfd3c8',
      '--card-red': '#b8323a',
      '--card-black': '#18201f',
      '--card-back': '#25493a',
      '--card-back-2': '#38654f',
      '--trump-hint': '#e0b54a',
      '--accent': '#e0b54a',
      '--accent-ink': '#1f1600',
      '--ink': '#eef1ea',
      '--ink-dim': 'rgba(238,241,234,0.66)',
      '--panel': 'rgba(14, 22, 22, 0.94)',
      '--glass': 'rgba(10, 16, 16, 0.6)',
      '--chip': 'rgba(0,0,0,0.32)',
      '--danger': '#e06a52',
      '--good': '#93d6a3',
      '--partner': '#9cc8e6',
    },
  },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];
