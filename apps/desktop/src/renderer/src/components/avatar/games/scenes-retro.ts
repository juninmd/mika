/** Falling blocks and a very long snake. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, sway, tapping } from './game-film'
import { game, pop, raining, strapped, thing, win, world } from './game-kit'
import { drop, type Motion, struck, throb, together } from './game-motions'
import { armsUp, fistUp, pad } from './game-poses-play'
import { critter, orb } from './models-creatures'
import { block } from './models-gear'
import { cubes } from './models-things'
import { gamepad } from './models-vehicles'

/** Cabinets, handhelds and the card table. */

const S = 0.1

const PIECES: [readonly (readonly [number, number])[], string][] = [
  [
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ],
    FX.sky,
  ],
  [
    [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    FX.lemon,
  ],
  [
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
    ],
    FX.violet,
  ],
  [
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
    ],
    FX.orange,
  ],
]

const tetris = () => {
  const move = film(
    [
      [pad, 3.7],
      [armsUp, 1.8],
    ],
    () => [tapping(3), bounce(1.2, 0.6)],
  )
  const clear = move.second(1)
  const at = [1.1, 1.7, 2.3, 2.9]
  const spots = [
    [-0.5, 0],
    [0.26, 0],
    [0.2, 0.1],
    [-0.5, 0.1],
  ] as const
  return game(
    move,
    world([FX.ink, FX.waterDeep], FX.storm, FX.sky, [['grid', FX.water, 0.95]]),
    (h) => {
      h.text('LINES', 4, 9, 5, FX.sky)
      h.text(`${h.t > clear ? 144 : 140}`, 4, 17, 8)
      h.text('NEXT', 97, 9, 5, FX.sky, 'right')
      h.box(82, 14, 6, 6, FX.sky, 0.6)
      h.box(88.5, 14, 6, 6, FX.sky, 0.6)
      h.banner('TETRIS!', clear / move.seconds, 0.97, FX.sky)
    },
    [
      strapped(gamepad(FX.violetDeep), undefined, { to: move.left(0) }),
      ...PIECES.map(([cells, color], i) =>
        thing(
          cubes(cells, color, S),
          [spots[i][0], spots[i][1] + 0.05, 0.12],
          together(drop(at[i], 1.7, 0.9), struck([clear - 0.1], 0.02)),
          { to: clear / move.seconds + 0.02 },
        ),
      ),
      ...raining(
        [cubes(PIECES[0][0], FX.sky, 0.05), cubes(PIECES[2][0], FX.violet, 0.05), cubes(PIECES[3][0], FX.orange, 0.05)],
        [
          [-0.4, -0.25],
          [0.36, -0.25],
          [-0.2, -0.35],
          [0.2, -0.4],
        ],
        3,
      ),
    ],
    {
      emitters: [
        ...[-0.35, 0.35].map((x) =>
          pop('gleam', [FX.white, FX.sky, FX.lemon], [x, 0.15, 0.2], clear / move.seconds, 40, [0.05, 0.12]),
        ),
        win(clear / move.seconds),
      ],
    },
  )
}

const snake = () => {
  const move = film(
    [
      [pad, 3.6],
      [fistUp, 1.7],
    ],
    () => [tapping(2.4), sway(0.8, 0.09)],
  )
  const eaten = [2, 3, 4]
  const lap = 4
  const crawl =
    (i: number): Motion =>
    (root, { time }) => {
      const turn = ((time - i * 0.13) / lap) * Math.PI * 2
      root.position.x += Math.cos(turn) * 0.42
      root.position.z += Math.sin(turn) * 0.3
      const born = i < 6 ? 0 : eaten[Math.min(2, Math.floor((i - 6) / 2))]
      root.scale.multiplyScalar(time >= born ? 1 : 0.001)
    }
  return game(
    move,
    world([FX.husk, FX.huskShade], FX.huskShade, FX.leafDeep, [['grid', FX.leaf, 0.95]]),
    (h) => {
      h.text(`${String(h.count(0, 48, 0.2, 0.75)).padStart(4, '0')}`, 4, 11, 9)
      h.pixels(ART['game-snake'], 87, 13, 17)
      h.banner('NEW RECORD', move.at(1), 0.97, FX.husk)
    },
    [
      strapped(gamepad(FX.storm, [FX.husk, FX.husk, FX.leaf, FX.leaf]), undefined, { to: move.left(0) }),
      thing(critter(FX.leafDeep, { size: 0.07, eyes: FX.white }), [0, 0.02, 0.05], crawl(0)),
      ...Array.from({ length: 11 }, (_, i) =>
        thing(block(i % 2 ? FX.leaf : FX.leafDeep, 0.1, 0.1, 0.1, 0.03), [0, 0.02, 0.05], crawl(i + 1)),
      ),
      ...eaten.map((at, i) => {
        const turn = (at / lap) * Math.PI * 2
        return thing(
          orb(0.05, FX.tomato, FX.tomato),
          [Math.cos(turn) * 0.42, 0.07, 0.05 + Math.sin(turn) * 0.3],
          throb(0.12, 2),
          {
            from: Math.max(0.05, (at - 1.1) / move.seconds),
            to: at / move.seconds + 0.005 * (i + 1),
          },
        )
      }),
    ],
    {
      emitters: [
        ...eaten.map((at) =>
          pop(
            'star',
            [FX.tomato, FX.lemon],
            [Math.cos((at / lap) * Math.PI * 2) * 0.42, 0.12, 0.05 + Math.sin((at / lap) * Math.PI * 2) * 0.3],
            at / move.seconds,
            12,
          ),
        ),
        win(move.at(1)),
      ],
    },
  )
}

export const RETRO_GAMES = {
  'game-tetris': tetris(),
  'game-snake': snake(),
}
