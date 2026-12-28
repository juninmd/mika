/** Paint of the emote props and screen bursts: the colour is the object itself, so it does not follow the theme. */
export const FX = {
  white: '#ffffff',
  ink: '#2b2438',
  tomato: '#e8322b',
  tomatoDeep: '#a8130c',
  tomatoPulp: '#ff5a3c',
  seed: '#ffd86b',
  leaf: '#3f9a3a',
  leafDeep: '#2f7a2c',
  cream: '#fff6e6',
  creamShade: '#ecd3ae',
  crust: '#d99a4e',
  cherry: '#d3173c',
  snow: '#f4fbff',
  snowShade: '#b9dcf2',
  water: '#4fb4f0',
  waterDeep: '#1f7fc4',
  waterLight: '#cfeaff',
  sky: '#8ed8ff',
  pink: '#ff7fb6',
  rose: '#e2275f',
  roseDeep: '#a3123f',
  label: '#f6a6c6',
  violet: '#a86bff',
  violetDeep: '#5b2fb8',
  mint: '#4fe0b0',
  lemon: '#ffe14d',
  gold: '#ffc83d',
  goldDeep: '#c98a12',
  orange: '#ff8a2a',
  flame: '#ff5a1f',
  flameCore: '#fff2b0',
  soot: '#2a1a16',
  steel: '#c3ccd8',
  steelDeep: '#6d7787',
  wood: '#8a5a34',
  storm: '#5d6480',
  bolt: '#dff4ff',
  lipstick: '#e01f54',
  husk: '#b9d27a',
  huskShade: '#93b355',
  cane: '#c9dc6a',
  mate: '#6f8f3a',
  dough: '#f0c274',
  coffee: '#5a2f1a',
} as const

/** `#rrggbb` plus an opacity, for canvas gradients. */
export function withAlpha(color: string, alpha: number): string {
  const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
  return `${color}${byte.toString(16).padStart(2, '0')}`
}

export const PARTY_COLORS = [FX.pink, FX.lemon, FX.mint, FX.sky, FX.violet, FX.orange] as const
