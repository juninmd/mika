/** Run, jump, collect. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, pirouette, run, shiver } from './game-film'
import { dust, foe, game, pop, raining, stream, thing, voxel, win, world } from './game-kit'
import { between, drop, hopping, jolt, path, roll, together, twirl } from './game-motions'
import { guard } from './game-poses-combat'
import { armsUp, fistUp, hips, jog, lift, pointFar, release } from './game-poses-play'
import { critter } from './models-creatures'
import { block } from './models-gear'
import { banana, barrel, coin, flag, gem, pipe, ring } from './models-things'

const superMario = () => {
  const leaps: Leap[] = [
    [2.4, 0.2, 0.75],
    [4, 0.2, 0.75],
  ]
  const move = film(
    [
      [jog, 1.1],
      [fistUp, 0.9],
      [jog, 0.6],
      [fistUp, 0.7],
      [armsUp, 1.5],
    ],
    () => [run(1.1, 2.3, 1.5, 0.6), leapLegs(leaps), bounce(1.2, 0.6)],
    jumper(leaps),
  )
  const hits = leaps.map(([at, , seconds]) => at + seconds / 2)
  return game(
    move,
    world(
      [FX.water, FX.sky],
      FX.leaf,
      FX.tomato,
      [
        ['clouds', FX.white, 0.5],
        ['hills', FX.leaf, 0.36],
        ['bricks', FX.crust, 0.14],
      ],
      0.12,
    ),
    (h) => {
      h.text(`${h.count(0, 6400, 0.2, 0.9)}`.padStart(6, '0'), 4, 10, 6.5)
      h.text(`x${h.count(0, 24, 0.2, 0.8)}`, 50, 10, 6.5, FX.lemon, 'center')
      h.text(`${400 - Math.floor(h.t * 9)}`, 97, 10, 6.5, FX.white, 'right')
      h.banner('COURSE CLEAR!', move.at(4), 0.97)
    },
    [
      thing(block(FX.gold, 0.2, 0.2, 0.2, 0.02), [0, 1.8, 0], jolt(hits, 0.09), {
        anchor: 'stage',
        to: move.at(4) - 0.04,
      }),
      thing(coin(FX.gold, 0.07), [0, 2.08, 0], together(twirl(1.4), between(hits[0], hits[0] + 0.7)), {
        anchor: 'stage',
      }),
      thing(
        voxel(ART['game-super-mario'], 0.26),
        [0, 0.13, 0],
        path([
          [hits[1], 0.05, 1.95, 0],
          [hits[1] + 0.5, 0.28, 1.3, 0.1],
          [hits[1] + 1.1, 0.4, 0, 0.2],
        ]),
        { from: hits[1] / move.seconds },
      ),
      thing(pipe(FX.leaf, 0.4), [-0.42, 0, 0]),
      foe(critter(FX.wood, { size: 0.13, belly: FX.cream, angry: true }), 0.42, 0.05, 0.9, leaps[1][0] + 0.75, 0.04),
      thing(flag(FX.leaf, FX.white, 1), [0.42, 0, -0.2], drop(move.second(4) - 0.3, 0.5)),
      ...stream(coin(), 3, 0.75, -0.25, 4),
    ],
    {
      emitters: [
        ...hits.map((at) => pop('star', [FX.lemon, FX.white], [0, 1.85, 0.1], at / move.seconds, 16)),
        win(move.at(4)),
      ],
    },
  )
}

const sonic = () => {
  const move = film(
    [
      [jog, 3.1],
      [hips, 0.5],
      [pointFar, 1.5],
    ],
    () => [run(1.2, 4, 2, 0.7)],
    (t, second) => ({ spin: pirouette(t, second(1) - 0.3, 0.9) }),
  )
  const rings = [1.8, 2.4, 3, 3.6]
  return game(
    move,
    world(
      [FX.water, FX.waterLight],
      FX.leaf,
      FX.water,
      [
        ['clouds', FX.white, 0.5],
        ['palms', FX.leaf, 0.6],
        ['hills', FX.leaf, 0.32],
        ['grid', FX.crust, 0.2],
      ],
      0.55,
      [0.08, move.at(1)],
    ),
    (h) => {
      h.text('RINGS', 4, 9, 5.5, FX.lemon)
      h.text(`${h.count(0, 100, 0.15, move.at(1))}`, 4, 17, 7)
      h.text(`0:${String(Math.floor(h.t * 4)).padStart(2, '0')}`, 97, 10, 7, FX.white, 'right')
      h.banner('ACT 1 CLEAR', move.at(1), 0.97, FX.lemon)
    },
    [
      ...stream(ring(FX.gold, 0.1, 0.022), 5, 0.95, 0.32, 1.6).map((prop) => ({ ...prop, from: 0.08, to: move.at(1) })),
      thing(ring(FX.gold, 0.2, 0.035), [0.4, 1.2, -0.1], twirl(0.6), { from: move.at(1) }),
      thing(critter(FX.orange, { size: 0.13, ears: 'pointy', belly: FX.cream }), [-0.42, 0, 0.05], hopping(0.1, 2.6)),
      ...[0, 1, 2].map((i) =>
        thing(gem([FX.mint, FX.tomato, FX.violet][i], 0.06), [0.3 + i * 0.1, 0.1, 0.25], twirl(0.4, i / 3), {
          from: move.at(1),
        }),
      ),
    ],
    {
      emitters: [
        dust(0.1, move.at(1), FX.creamShade),
        ...rings.map((at) => pop('gleam', [FX.lemon, FX.white], [-0.1, 0.95, 0.35], at / move.seconds, 10)),
        win(move.at(1)),
      ],
    },
  )
}

const donkeyKong = () => {
  const move = film(
    [
      [guard, 0.8],
      [lift, 1.4],
      [release, 0.6],
      [guard, 0.7],
      [fistUp, 1.3],
    ],
    (second) => [shiver(second(3) - 0.1, second(4), 1.4), bounce(1.4, 1)],
  )
  const throwing = move.second(2) - 0.15
  return game(
    move,
    world([FX.orange, FX.seed], FX.leafDeep, FX.wood, [
      ['palms', FX.leafDeep, 0.72],
      ['trees', FX.leaf, 0.46],
      ['crates', FX.wood, 0.2],
    ]),
    (h) => {
      for (const [i, letter] of ['K', 'O', 'N', 'G'].entries())
        h.text(letter, 8 + i * 9, 11, 9, h.p > 0.2 + i * 0.13 ? FX.lemon : FX.soot, 'center')
      h.text(`x${h.count(0, 100, 0.15, 0.85)}`, 97, 11, 8, FX.lemon, 'right')
      h.banner('BONUS STAGE', move.at(4), 0.97)
    },
    [
      thing(barrel(FX.wood, FX.steelDeep, 0.34), [0, 1.62, 0.12], undefined, {
        from: move.at(1) - 0.04,
        to: throwing / move.seconds,
      }),
      thing(
        barrel(FX.wood, FX.steelDeep, 0.3),
        [0.1, 0.12, 0.2],
        together(
          roll(0.9),
          path([
            [throwing, -0.1, 1.5, 0.1],
            [throwing + 0.55, 0.32, 0, 0],
          ]),
        ),
        { from: throwing / move.seconds, to: (throwing + 0.6) / move.seconds },
      ),
      foe(
        critter(FX.leaf, { size: 0.16, ears: 'horns', eyes: FX.lemon, angry: true }),
        0.42,
        0.05,
        0.9,
        throwing + 0.55,
        0.05,
      ),
      thing(barrel(FX.wood, FX.steelDeep, 0.36), [-0.42, 0, 0]),
      thing(critter(FX.crust, { size: 0.12, ears: 'round', belly: FX.dough }), [-0.42, 0.36, 0], hopping(0.08, 1.8)),
      ...raining(
        [banana, coin()],
        [
          [0.38, 0.15],
          [-0.25, 0.35],
          [0.25, 0.35],
          [-0.42, 0.15],
        ],
        1.8,
      ).map((prop) => ({ ...prop, from: move.at(3) })),
    ],
    {
      emitters: [
        pop('star', [FX.orange, FX.white], [0.4, 0.3, 0.1], (throwing + 0.52) / move.seconds, 30),
        pop('petal', [FX.wood, FX.crust], [0.4, 0.2, 0.1], (throwing + 0.55) / move.seconds, 20, [0.04, 0.08], false),
        win(move.at(4)),
      ],
    },
  )
}

export const PLATFORM_GAMES = {
  'game-super-mario': superMario(),
  'game-sonic': sonic(),
  'game-donkey-kong': donkeyKong(),
}
