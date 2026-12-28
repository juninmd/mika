import { FX } from '../../../lib/fx-palette'
import * as drink from './models-brazil-drinks'
import * as food from './models-brazil-food'
import type { ActionFx, EmitterSpec } from './prop-types'

const steam = (origin: number, at: readonly [number, number, number], from: number, to: number): EmitterSpec => ({
  sprite: 'glow',
  // Light added to what is behind it: a pale colour would be a white bead on her face, not steam.
  colors: [FX.storm, FX.steelDeep],
  origin,
  at,
  from,
  to,
  rate: 4,
  spread: [0.02, 0.004, 0.014],
  velocity: [0, 0.13, 0],
  jitter: [0.025, 0.04, 0.02],
  sway: 0.05,
  life: [0.6, 1.1],
  size: [0.03, 0.056],
  aspect: 0.7,
  glow: true,
})

/** What falls when she bites into something crisp. */
const crumbs = (at: number, color: string): EmitterSpec => ({
  sprite: 'paper',
  colors: [color, FX.seed],
  origin: 'mouth',
  at: [0, -0.01, 0.03],
  from: at,
  to: at + 0.01,
  burst: 14,
  spread: [0.015, 0.006, 0.01],
  velocity: [0, 0.12, 0.12],
  jitter: [0.16, 0.12, 0.1],
  gravity: 2.2,
  life: [0.35, 0.65],
  size: [0.004, 0.009],
  spin: 8,
})

/** She likes it: little hearts beside her head. */
const yum = (from: number, to: number): EmitterSpec => ({
  sprite: 'heart',
  colors: [FX.pink, FX.rose],
  origin: 'mouth',
  at: [0.12, 0.1, 0],
  from,
  to,
  rate: 5,
  spread: [0.05, 0.02, 0.02],
  velocity: [0.06, 0.2, 0.02],
  jitter: [0.1, 0.05, 0.03],
  sway: 0.12,
  life: [0.9, 1.5],
  size: [0.028, 0.05],
})

export const BRAZIL_FOOD_FX = {
  coxinha: {
    props: [
      {
        build: food.buildCoxinha,
        anchor: 'right',
        hold: 'stick',
        offset: [0, 0.042, 0],
        straw: 0.1,
        from: 0.05,
        to: 0.93,
        animate: food.biteCoxinha,
      },
    ],
    emitters: [
      crumbs(food.COXINHA_BITES[0], FX.crust),
      crumbs(food.COXINHA_BITES[1], FX.crust),
      steam(0, [0, 0.05, 0], 0.36, 0.62),
      yum(0.78, 0.92),
    ],
  },
  pastel: {
    props: [
      {
        build: food.buildPastel,
        anchor: 'right',
        hold: 'upright',
        offset: [0.02, 0.02, 0.01],
        from: 0.05,
        to: 0.93,
        animate: food.bitePastel,
      },
    ],
    emitters: [
      crumbs(food.PASTEL_BITES[0], FX.crust),
      crumbs(food.PASTEL_BITES[1], FX.crust),
      steam(0, [0.05, 0.05, 0], 0.31, 0.72),
      {
        ...steam(0, [0, 0, 0.03], 0.33, 0.6),
        origin: 'mouth',
        rate: 7,
        velocity: [0.04, 0.05, 0.2],
        life: [0.3, 0.55],
        size: [0.024, 0.045],
      },
    ],
  },
  'sugarcane-juice': {
    props: [
      {
        build: drink.buildCaneJuice,
        anchor: 'right',
        hold: 'upright',
        offset: [0, 0, 0],
        straw: drink.CANE_STRAW,
        from: 0.05,
        to: 0.93,
        animate: drink.sipCaneJuice,
      },
    ],
    emitters: [
      {
        sprite: 'gleam',
        colors: [FX.white, FX.lemon],
        origin: 0,
        at: [0, 0.07, 0.03],
        from: 0.5,
        to: 0.9,
        rate: 5,
        spread: [0.05, 0.04, 0.02],
        velocity: [0, 0.03, 0],
        jitter: [0.02, 0.02, 0.01],
        life: [0.4, 0.7],
        size: [0.02, 0.04],
        glow: true,
      },
    ],
  },
  pamonha: {
    props: [
      {
        build: food.buildPamonha,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.02, 0.01],
        from: 0.2,
        to: 0.86,
        animate: food.peelPamonha,
      },
    ],
    emitters: [steam(0, [0, 0.07, 0], 0.32, 0.7), yum(0.78, 0.9)],
  },
  brigadeiro: {
    props: [
      { build: drink.buildBrigadeiroPan, anchor: 'left', hold: 'upright', from: 0.05, to: 0.93 },
      {
        build: drink.buildWoodenSpoon,
        anchor: 'right',
        hold: 'upright',
        from: 0.07,
        to: 0.93,
        animate: drink.liftSpoon,
      },
    ],
    emitters: [steam(0, [-0.135, 0.02, 0], 0.12, 0.5), yum(0.46, 0.6), yum(0.78, 0.92)],
  },
  'cheese-bread': {
    props: [
      { build: food.buildBreadRight, anchor: 'right', hold: 'upright', from: 0.1, to: 0.92 },
      { build: food.buildBreadLeft, anchor: 'left', hold: 'upright', from: 0.1, to: 0.92 },
      {
        build: food.buildCheeseStrands,
        anchor: 'right',
        hold: 'across',
        from: 0.2,
        to: 0.62,
        animate: food.pullStrands,
      },
    ],
    emitters: [steam(0, [0.03, 0.03, 0], 0.26, 0.6), crumbs(0.7, FX.seed), yum(0.76, 0.92)],
  },
  chimarrao: {
    props: [
      {
        build: drink.buildChimarrao,
        anchor: 'right',
        hold: 'upright',
        straw: drink.BOMBA_TIP,
        from: 0.05,
        to: 0.93,
      },
    ],
    emitters: [steam(0, [0, 0.055, 0], 0.12, 0.88)],
  },
  cafezinho: {
    props: [
      {
        build: drink.buildCoffeePot,
        anchor: 'right',
        hold: 'upright',
        from: 0.05,
        to: 0.93,
        animate: drink.tipPot,
      },
      {
        build: drink.buildCoffeeGlass,
        anchor: 'left',
        hold: 'upright',
        offset: [0, 0.022, 0.008],
        from: 0.05,
        to: 0.93,
        animate: drink.fillCoffee,
      },
      {
        build: drink.buildCoffeeStream,
        anchor: 'left',
        hold: 'upright',
        from: 0.26,
        to: 0.54,
        animate: drink.runStream,
      },
    ],
    emitters: [steam(1, [0, 0.04, 0], 0.4, 0.86)],
  },
} satisfies Record<string, ActionFx>
