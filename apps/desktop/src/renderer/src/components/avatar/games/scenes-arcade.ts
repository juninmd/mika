/** Cabinets, a light gun and a plastic guitar. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, lookAround, recoil, run, sway } from './game-film'
import { game, held, pop, strapped, stream, thing, voxel, win, world } from './game-kit'
import { bob, drop, flashing, hopping, type Motion, path, rumble, throb, together } from './game-motions'
import { aimPistol } from './game-poses-combat'
import { armsUp, fistUp, jog, palmUp, pointFar, guitar as strum } from './game-poses-play'
import { critter, orb } from './models-creatures'
import { block } from './models-gear'
import { pistol } from './models-guns'
import { guitar } from './models-vehicles'

const pacMan = () => {
  const move = film(
    [
      [jog, 2.4],
      [palmUp, 0.6],
      [jog, 1.3],
      [armsUp, 1.3],
    ],
    () => [run(1.1, 5.6, 1.6, 0.6), bounce(1.2, 0.5)],
  )
  const power = move.second(1)
  const ghost = (color: string) => () => {
    const root = critter(color, { size: 0.13, eyes: FX.white })()
    const skirt = block(color, 0.24, 0.13, 0.2, 0.03)()
    root.add(skirt)
    return root
  }
  return game(
    move,
    world([FX.ink, FX.soot], FX.waterDeep, FX.water, [['maze', FX.water, 0.95]], 0.18, [0.08, move.at(3)]),
    (h) => {
      h.text('1UP', 4, 9, 5, FX.tomato)
      h.text(`${h.count(0, 3330, 0.1, 0.85)}`, 4, 17, 7)
      h.text('HIGH SCORE', 97, 9, 5, FX.white, 'right')
      if (h.t > power + 1.2 && h.t < power + 2) h.text('200', 15, 80, 9, FX.sky, 'center')
      h.banner('READY!', 0.08, 0.2, FX.lemon)
      h.banner('STAGE CLEAR', move.at(3), 0.97, FX.lemon)
    },
    [
      thing(voxel(ART['game-pac-man'], 0.34), [0.4, 0.22, 0.1], together(bob(0.03, 1.6), throb(0.05, 3))),
      ...stream(orb(0.022, FX.seed), 7, 0.2, 0.32, 3),
      held(orb(0.055, FX.seed), 'right', throb(0.2, 2), {
        hold: 'upright',
        offset: [0, 0.1, 0.02],
        from: move.at(1) - 0.02,
        to: move.left(1),
      }),
      ...[FX.tomato, FX.pink, FX.sky].map((color, i) =>
        thing(ghost(color), [-0.44 + i * 0.13, 0.02, -0.05 + i * 0.13], hopping(0.05, 1.8, i / 3), {
          to: power / move.seconds,
        }),
      ),
      ...[0, 1, 2].map((i) =>
        thing(
          ghost(FX.waterDeep),
          [-0.44 + i * 0.13, 0.02, -0.05 + i * 0.13],
          together(rumble(0.01), hopping(0.05, 2.6, i / 3)),
          { from: power / move.seconds, to: (power + 0.8 + i * 0.4) / move.seconds },
        ),
      ),
    ],
    {
      emitters: [
        ...[0, 1, 2].map((i) =>
          pop('gleam', [FX.sky, FX.white], [-0.44 + i * 0.13, 0.2, 0.1], (power + 0.8 + i * 0.4) / move.seconds, 18),
        ),
        win(move.at(3), [FX.lemon, FX.white]),
      ],
    },
  )
}

const bunker = () => {
  const root = block(FX.leaf, 0.26, 0.1, 0.12, 0.01)()
  for (const x of [-0.09, 0.09]) {
    const leg = block(FX.leaf, 0.08, 0.1, 0.12, 0.01)()
    leg.position.x = x
    root.add(leg)
  }
  root.children[0].position.y = 0.14
  return root
}

const spaceInvaders = () => {
  const move = film(
    [
      [aimPistol, 3.4],
      [fistUp, 1.6],
    ],
    () => [recoil([1.6, 2.2, 2.8, 3.4, 4]), bounce(1, 0.5)],
  )
  const shots = [1.6, 2.2, 2.8, 3.4, 4]
  const spots: [number, number][] = [
    [0.42, 1.0],
    [0.42, 1.35],
    [-0.42, 1.0],
    [-0.42, 1.35],
    [0.42, 0.62],
  ]
  const march: Motion = (root, { time }) => {
    root.position.x += (Math.floor(time * 1.6) % 2) * 0.05 - 0.025
  }
  return game(
    move,
    world([FX.ink, FX.ink], FX.leafDeep, FX.mint, [['stars', FX.white, 0.95]], 0.03),
    (h) => {
      h.text(`SCORE ${h.count(0, 1540, 0.2, 0.75)}`, 4, 10, 6, FX.mint)
      h.text('HI 9990', 97, 10, 6, FX.white, 'right')
      h.banner('EARTH SAVED', move.at(1), 0.97, FX.mint)
    },
    [
      held(pistol(FX.mint, FX.leaf), 'right', flashing(shots), { to: move.left(0) }),
      ...spots.map(([x, y], i) =>
        thing(voxel(ART['game-space-invaders'], 0.24), [x, y, -0.1], march, { to: (shots[i] + 0.2) / move.seconds }),
      ),
      ...shots.map((at, i) =>
        thing(
          block(FX.lemon, 0.02, 0.09, 0.02, 0.008),
          [0, 0, 0],
          path([
            [at, -0.05, 1.3, 0.5],
            [at + 0.2, spots[i][0], spots[i][1], 0],
          ]),
          { from: at / move.seconds, to: (at + 0.2) / move.seconds },
        ),
      ),
      ...[-0.4, 0.4].map((x) => thing(bunker, [x, 0, 0.15])),
    ],
    {
      emitters: [
        ...shots.map((at, i) =>
          pop('star', [FX.mint, FX.white], [spots[i][0], spots[i][1], 0], (at + 0.2) / move.seconds, 24),
        ),
        win(move.at(1), [FX.mint, FX.white]),
      ],
    },
  )
}

const duckHunt = () => {
  const move = film(
    [
      [aimPistol, 2.6],
      [pointFar, 0.7],
      [fistUp, 1.5],
    ],
    () => [recoil([2.4, 3.6]), lookAround(0.25, 0.4)],
  )
  const shots = [2.4, 3.6]
  const duck = voxel(ART['game-duck-hunt'], 0.26, 3)
  const flight = (at: number, side: number) =>
    together(
      path([
        [0.9, side * 0.5, 0.5, 0],
        [(at + 0.9) / 2, side * 0.42, 1.35, -0.1],
        [at, side * 0.38, 1.6, -0.1],
        [at + 0.3, side * 0.38, 1.6, -0.1],
        [at + 0.9, side * 0.4, 0.1, -0.1],
      ]),
      (root, { time }) => {
        root.scale.y *= time < at ? 1 + Math.sin(time * 20) * 0.12 : -1
      },
    )
  return game(
    move,
    world([FX.water, FX.sky], FX.leaf, FX.leafDeep, [
      ['clouds', FX.white, 0.4],
      ['trees', FX.leaf, 0.5],
      ['hills', FX.leafDeep, 0.2],
    ]),
    (h) => {
      h.box(4, 5, 24, 9, FX.ink)
      h.text(`SHOT ${3 - shots.filter((at) => h.t > at).length}`, 16, 9.7, 5, FX.white, 'center')
      h.text(`${String(shots.filter((at) => h.t > at).length * 1500).padStart(6, '0')}`, 97, 10, 6.5, FX.white, 'right')
      h.banner('GOOD!!', move.at(1), move.at(2), FX.white)
      h.banner('PERFECT ROUND', move.at(2), 0.97, FX.lemon)
    },
    [
      held(pistol(FX.orange, FX.steelDeep), 'right', flashing(shots), { to: move.left(0) }),
      ...shots.map((at, i) =>
        thing(duck, [0, 0, 0], flight(at, i ? -1 : 1), { from: 0.12, to: (at + 0.95) / move.seconds }),
      ),
      thing(
        critter(FX.wood, { size: 0.16, ears: 'long', belly: FX.dough }),
        [0.4, 0, 0.12],
        together(drop(move.second(1) - 0.3, -0.3, 0.4), hopping(0.07, 2)),
        { from: move.at(1) - 0.04 },
      ),
    ],
    {
      emitters: [
        ...shots.map((at, i) =>
          pop(
            'petal',
            [FX.leaf, FX.wood, FX.white],
            [i ? -0.38 : 0.38, 1.6, 0],
            at / move.seconds,
            18,
            [0.03, 0.06],
            false,
          ),
        ),
        win(move.at(2)),
      ],
    },
  )
}

const amp = () => {
  const root = block(FX.ink, 0.3, 0.42, 0.18, 0.02)()
  for (const y of [0.05, 0.22]) {
    const cone = block(FX.steelDeep, 0.17, 0.15, 0.02, 0.07)()
    cone.position.set(0, y, 0.085)
    root.add(cone)
  }
  return root
}

const guitarHero = () => {
  const move = film(
    [
      [strum, 5.2],
      [fistUp, 1],
    ],
    () => [bounce(2, 1), sway(1, 0.08)],
  )
  const keys = [FX.leaf, FX.tomato, FX.lemon, FX.water, FX.orange]
  return game(
    move,
    world([FX.ink, FX.violetDeep], FX.soot, FX.pink, [
      ['stadium', FX.ink, 0.7],
      ['neon', FX.pink, 0.4],
    ]),
    (h) => {
      for (const [lane, color] of keys.entries()) {
        const x = 70 + lane * 6
        h.box(x - 0.4, 26, 0.8, 66, FX.steelDeep, 0.2)
        for (let n = 0; n < 3; n++) {
          const y = ((h.t * 0.55 + n / 3 + ((lane * 2) % 5) / 7) % 1) * 66
          h.disc(x, 26 + y, 2.6, color)
        }
        h.disc(x, 92, 3.1, FX.ink)
        h.disc(x, 92, 2.2, color)
      }
      h.text(`${h.count(0, 98500, 0.12, 0.9)}`, 4, 10, 7)
      h.text(`${1 + h.count(0, 3, 0.15, 0.5)}x`, 14, 60, 13, FX.violet, 'center')
      h.banner('YOU ROCK!', move.at(1) - 0.12, 0.97, FX.pink)
    },
    [
      strapped(guitar(FX.tomato, FX.ink, true), undefined, { to: move.left(0) }),
      ...[-0.46, 0.46].map((x) => thing(amp, [x, 0, -0.25], throb(0.03, 2))),
    ],
    {
      emitters: [
        pop('note', [FX.pink, FX.sky, FX.lemon], [-0.2, 1.1, 0.4], 0.25, 20, [0.05, 0.09]),
        pop('note', [FX.pink, FX.sky, FX.lemon], [0.2, 1.1, 0.4], 0.5, 20, [0.05, 0.09]),
        ...[-0.44, 0.44].map((x) =>
          pop('glow', [FX.flame, FX.flameCore], [x, 0.7, -0.2], move.at(1) - 0.12, 40, [0.06, 0.14]),
        ),
      ],
    },
  )
}

export const ARCADE_GAMES = {
  'game-pac-man': pacMan(),
  'game-space-invaders': spaceInvaders(),
  'game-duck-hunt': duckHunt(),
  'game-guitar-hero': guitarHero(),
}
