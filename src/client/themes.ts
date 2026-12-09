// Table themes. Add a new entry here and it appears in Settings; components only read CSS variables.
export interface Theme {
  id: string;
  name: string;
  vars: Record<string, string>;
}

export const THEMES: Theme[] = [
  {
    id: 'classic',
    name: 'Classic Table',
    vars: {
      '--felt': '#11683b',
      '--felt-dark': '#073d22',
      '--rail': '#5b3519',
      '--rail-light': '#8a5a2f',
      '--card-face': '#fffdf6',
      '--card-edge': '#d8d2c2',
      '--card-red': '#c0262d',
      '--card-black': '#1b1b1b',
      '--card-back': '#7d1524',
      '--card-back-2': '#a5243a',
      '--trump-hint': '#d4a537',
      '--accent': '#f3c34b',
      '--accent-ink': '#2a1a00',
      '--ink': '#f6f2e6',
      '--ink-dim': 'rgba(246,242,230,0.7)',
      '--panel': 'rgba(10, 28, 18, 0.88)',
      '--chip': 'rgba(0,0,0,0.35)',
      '--danger': '#e2574c',
      '--good': '#6fd08c',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    vars: {
      '--felt': '#1d2d50',
      '--felt-dark': '#0c1428',
      '--rail': '#222',
      '--rail-light': '#444',
      '--card-face': '#fbfbff',
      '--card-edge': '#ccd',
      '--card-red': '#d23a4a',
      '--card-black': '#14141c',
      '--card-back': '#2c3e7a',
      '--card-back-2': '#4a63b5',
      '--trump-hint': '#7fd3ff',
      '--accent': '#7fd3ff',
      '--accent-ink': '#04182a',
      '--ink': '#eef2ff',
      '--ink-dim': 'rgba(238,242,255,0.7)',
      '--panel': 'rgba(8, 12, 28, 0.9)',
      '--chip': 'rgba(0,0,0,0.4)',
      '--danger': '#ff6b6b',
      '--good': '#7be0a0',
    },
  },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];
