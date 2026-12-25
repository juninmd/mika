import { FX, PARTY_COLORS } from '../../../lib/fx-palette'

export interface SplatterLook {
  colors: readonly string[]
  dark: string
  light: string
  /** Radius of the main splash, as a share of the window's shorter side. */
  radius: number
  rough: number
  streaks: number
  drops: number
  drips: number
  /** Extra splashes around the main one. */
  satellites: number
  /** Pieces that hit, stick for a moment and slide down. */
  chunks: readonly string[]
  seeds?: boolean
  /** 0..1: how solid it is (water lets the picture through). */
  body: number
  seconds: number
}

export const SPLATTER_LOOKS = {
  tomato: {
    colors: [FX.tomato],
    dark: FX.tomatoDeep,
    light: FX.tomatoPulp,
    radius: 0.25,
    rough: 0.55,
    streaks: 13,
    drops: 90,
    drips: 9,
    satellites: 5,
    chunks: [FX.tomatoDeep, FX.tomatoPulp, FX.tomato, FX.leaf],
    seeds: true,
    body: 0.97,
    seconds: 4.2,
  },
  cream: {
    colors: [FX.cream],
    dark: FX.creamShade,
    light: FX.white,
    radius: 0.3,
    rough: 0.32,
    streaks: 7,
    drops: 46,
    drips: 7,
    satellites: 4,
    chunks: [FX.crust, FX.crust, FX.cream, FX.cherry],
    body: 1,
    seconds: 4.6,
  },
  snow: {
    colors: [FX.snow],
    dark: FX.snowShade,
    light: FX.white,
    radius: 0.25,
    rough: 0.4,
    streaks: 8,
    drops: 110,
    drips: 3,
    satellites: 7,
    chunks: [FX.snow, FX.white, FX.snowShade],
    body: 0.96,
    seconds: 3.6,
  },
  water: {
    colors: [FX.sky],
    dark: FX.waterDeep,
    light: FX.white,
    radius: 0.3,
    rough: 0.6,
    streaks: 13,
    drops: 120,
    drips: 12,
    satellites: 6,
    chunks: [],
    body: 0.5,
    seconds: 3.6,
  },
  paint: {
    colors: PARTY_COLORS,
    dark: FX.ink,
    light: FX.white,
    radius: 0.22,
    rough: 0.5,
    streaks: 10,
    drops: 110,
    drips: 12,
    satellites: 9,
    chunks: [],
    body: 1,
    seconds: 5,
  },
} satisfies Record<string, SplatterLook>

export type SplatterId = keyof typeof SPLATTER_LOOKS
