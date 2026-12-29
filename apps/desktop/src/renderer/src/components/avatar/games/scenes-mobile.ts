/** Games that live in a phone, seen from inside. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, run, sway } from './game-film'
import { foe, game, held, pop, stream, thing, voxel, win, world } from './game-kit'
import { bob, drop, entering, felled, hopping, path, throb, together } from './game-motions'
import { armsUp, fistUp, jog, pointFar, release, swipe, windup } from './game-poses-play'
import { critter, figure } from './models-creatures'
import { block } from './models-gear'
import { coin } from './models-things'
import { phone } from './models-vehicles'

const sweet = (color: string) => () => {
  const root = block(color, 0.1, 0.1, 0.1, 0.045)()
  const shine = block(FX.white, 0.03, 0.02, 0.01, 0.004)()
  shine.position.set(-0.02, 0.065, 0.05)
  root.add(shine)
  return root
}

const candyCrush = () => {
  const move = film(
    [
      [swipe, 2.6],
      [pointFar, 0.6],
      [armsUp, 1.9],
    ],
    () => [bounce(1.3, 0.9), sway(0.6, 0.06)],
  )
  const burst = move.second(1)
  const sweets = [FX.tomato, FX.lemon, FX.mint, FX.violet, FX.orange]
  const cells = Array.from({ length: 12 }, (_, i) => [i % 3, Math.floor(i / 3)] as const)
  return game(
    move,
    world([FX.pink, FX.cream], FX.rose, FX.white, [
      ['clouds', FX.white, 0.5],
      ['sweets', FX.rose, 0.7],
    ]),
    (h) => {
      h.text(`${h.count(0, 86420, 0.15, 0.9)}`, 4, 10, 7)
      h.text(`${30 - h.count(0, 12, 0.1, 0.7)}`, 97, 10, 9, FX.lemon, 'right')
      if (h.t > 2.2 && h.t < burst) h.text('SWEET!', 15, 66, 7, FX.white, 'center')
      h.banner('DELICIOUS!', burst / move.seconds, 0.97, FX.lemon)
    },
    [
      held(phone(FX.pink, FX.white), 'right', undefined, { to: move.left(0) }),
      ...cells.map(([column, row], i) => {
        const matched = row === 1
        return thing(
          sweet(matched ? FX.tomato : sweets[(i * 2 + row) % 5]),
          [0.3 + column * 0.13, 0.5 + row * 0.13, -0.12],
          together(drop(0.7 + row * 0.25 + column * 0.08, 0.7, 0.5), throb(matched ? 0.08 : 0.02, 2)),
          matched ? { to: burst / move.seconds } : {},
        )
      }),
      thing(voxel(ART['game-candy-crush'], 0.34), [-0.42, 0.5, 0], bob(0.05)),
    ],
    {
      emitters: [
        pop('gleam', [FX.white, FX.pink, FX.lemon], [0.42, 0.68, 0], burst / move.seconds, 70, [0.05, 0.13]),
        pop('heart', [FX.pink, FX.rose], [0, 1.5, 0.1], move.at(2), 34, [0.04, 0.07], false),
      ],
    },
  )
}

const pig = critter(FX.leaf, { size: 0.09, ears: 'round', belly: FX.husk })

const slingshot = () => {
  const root = block(FX.wood, 0.055, 0.26, 0.055, 0.02)()
  for (const side of [-1, 1]) {
    const arm = block(FX.wood, 0.045, 0.2, 0.045, 0.018)()
    arm.position.set(side * 0.015, 0.22, 0)
    arm.rotation.z = -side * 0.45
    root.add(arm)
  }
  return root
}

const angryBirds = () => {
  const move = film(
    [
      [windup, 1.2],
      [release, 1.3],
      [fistUp, 1.8],
    ],
    () => [bounce(1.2, 0.8)],
  )
  const launch = move.second(1) - 0.12
  const crash = launch + 0.6
  const bird = voxel(ART['game-angry-birds'], 0.22, 5)
  const plank = (w: number, h: number) => block(FX.dough, w, h, 0.09, 0.01)
  return game(
    move,
    world([FX.sky, FX.waterLight], FX.leaf, FX.tomato, [
      ['clouds', FX.white, 0.5],
      ['hills', FX.leaf, 0.44],
      ['trees', FX.leafDeep, 0.28],
    ]),
    (h) => {
      h.text(`${h.count(0, 52300, crash / move.seconds, 0.9)}`, 97, 10, 8, FX.white, 'right')
      h.float('5000', crash, 82, 66, 9, FX.lemon)
      h.stars(5, 11, h.t > crash ? 3 : 0, 3)
      h.banner('LEVEL CLEARED!', move.at(2), 0.97, FX.lemon)
    },
    [
      held(bird, 'right', throb(0.04, 3), { hold: 'upright', offset: [0, 0.08, 0], to: launch / move.seconds }),
      thing(
        bird,
        [0, 0, 0],
        path([
          [launch, -0.1, 1.35, 0.4],
          [launch + 0.3, 0.2, 1.6, 0.25],
          [crash, 0.4, 0.35, 0.05],
          [crash + 0.5, 0.2, 0.12, 0.35],
        ]),
        { from: launch / move.seconds },
      ),
      thing(plank(0.07, 0.36), [0.3, 0, -0.05], felled(crash)),
      thing(plank(0.07, 0.36), [0.5, 0, -0.05], felled(crash + 0.08)),
      thing(
        plank(0.32, 0.06),
        [0.4, 0.36, -0.05],
        path([
          [crash, 0, 0, 0],
          [crash + 0.3, 0.03, -0.33, 0.15],
        ]),
      ),
      foe(pig, 0.4, -0.05, 0.6, crash),
      thing(
        pig,
        [0.4, 0.42, -0.05],
        path([
          [crash, 0, 0, 0],
          [crash + 0.3, 0, -0.42, 0.1],
        ]),
        { to: (crash + 0.35) / move.seconds },
      ),
      thing(slingshot, [-0.42, 0, 0.1]),
      thing(critter(FX.lemon, { size: 0.1, ears: 'pointy', angry: true }), [-0.3, 0, 0.32], hopping(0.1, 1.8)),
    ],
    {
      emitters: [
        pop('petal', [FX.dough, FX.wood], [0.4, 0.3, 0.1], crash / move.seconds, 34, [0.04, 0.08], false),
        pop('star', [FX.leaf, FX.white], [0.4, 0.4, 0.1], (crash + 0.1) / move.seconds, 26),
        win(move.at(2)),
      ],
    },
  )
}

const barrier = () => {
  const root = block(FX.white, 0.4, 0.09, 0.05, 0.01)()
  root.children[0].position.y = 0.2
  for (const x of [-0.12, 0, 0.12]) {
    const stripe = block(FX.tomato, 0.06, 0.092, 0.054, 0.008)()
    stripe.position.set(x, 0.154, 0)
    root.add(stripe)
  }
  for (const x of [-0.17, 0.17]) {
    const leg = block(FX.steel, 0.03, 0.17, 0.04, 0.008)()
    leg.position.x = x
    root.add(leg)
  }
  return root
}

const subwaySurfers = () => {
  const leaps: Leap[] = [
    [2.3, 0.22, 0.75],
    [3.9, 0.22, 0.75],
  ]
  const move = film(
    [
      [jog, 4.4],
      [armsUp, 1.6],
    ],
    () => [run(1, 5.2, 1.6, 0.48), leapLegs(leaps)],
    jumper(leaps),
  )
  const hurdle = (at: number) =>
    path([
      [at - 0.9, 0.85, 0, 0],
      [at + 1.65, -0.85, 0, 0],
    ])
  return game(
    move,
    world(
      [FX.sky, FX.orange],
      FX.steelDeep,
      FX.lemon,
      [
        ['clouds', FX.white, 0.4],
        ['city', FX.violet, 0.66],
        ['neon', FX.mint, 0.34],
        ['road', FX.steelDeep, 0.16],
      ],
      0.8,
      [0.08, move.at(1)],
    ),
    (h) => {
      h.text(`${String(h.count(0, 98214, 0.1, 0.85)).padStart(6, '0')}`, 97, 10, 7, FX.white, 'right')
      h.disc(82, 18, 3, FX.gold)
      h.text(`${h.count(0, 142, 0.1, 0.8)}`, 97, 19, 6.5, FX.lemon, 'right')
      h.pixels(ART['game-subway-surfers'], 13, 13, 18)
      h.banner('NEW HIGH SCORE', move.at(1), 0.97, FX.lemon)
    },
    [
      ...stream(coin(), 5, 0.9, 0.3, 2).map((prop) => ({ ...prop, to: move.at(1) })),
      ...leaps.map(([at]) =>
        thing(barrier, [0, 0, 0.2], hurdle(at), { from: (at - 0.9) / move.seconds, to: (at + 1.65) / move.seconds }),
      ),
      thing(
        voxel(ART['game-subway-surfers'], 0.5, 6),
        [-0.42, 0.27, -0.3],
        together(entering(1.4, -0.2), bob(0.01, 4)),
      ),
      thing(
        figure({ shirt: FX.waterDeep, pants: FX.waterDeep, top: FX.ink, brim: true, size: 0.6 }),
        [0.43, 0, -0.2],
        together(entering(1.2, 0.2), hopping(0.08, 2.6)),
        { to: move.at(1) },
      ),
    ],
    {
      emitters: [
        win(move.at(1)),
        pop('paper', [FX.mint, FX.pink, FX.lemon, FX.sky], [0, 1.6, 0.1], move.at(1), 70, [0.03, 0.06], false),
      ],
    },
  )
}

export const MOBILE_GAMES = {
  'game-candy-crush': candyCrush(),
  'game-angry-birds': angryBirds(),
  'game-subway-surfers': subwaySurfers(),
}
