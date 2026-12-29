/** The pitch, on foot and on wheels. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, run, sway } from './game-film'
import { air, foe, game, pop, thing, voxel, win, world } from './game-kit'
import {
  drop,
  entering,
  hopping,
  jolt,
  type Motion,
  path,
  roll,
  rumble,
  steered,
  together,
  twirl,
} from './game-motions'
import { armsUp, fistUp, hips, jog, lift, pointFar, steer, steerRight } from './game-poses-play'
import { figure, sphere } from './models-creatures'
import { block } from './models-gear'
import { trophy } from './models-things'
import { kart, rim } from './models-vehicles'

/** Pitch and court. */

/** Pitch, court and living room. */

const soccer = sphere(0.11, 'soccer')

/** Three bars of a goal, seen from the front. */
const goalPosts = () => {
  const root = block(FX.white, 0.04, 0.62, 0.04, 0.015)()
  const [other, top] = [block(FX.white, 0.04, 0.62, 0.04, 0.015)(), block(FX.white, 0.46, 0.04, 0.04, 0.015)()]
  root.children[0].position.x = -0.21
  other.position.x = 0.21
  top.position.y = 0.6
  root.add(other, top)
  for (let i = 1; i < 6; i++) {
    const [across, down] = [
      block(FX.creamShade, 0.42, 0.008, 0.008, 0.003)(),
      block(FX.creamShade, 0.008, 0.6, 0.008, 0.003)(),
    ]
    across.position.set(0, i * 0.1, -0.05)
    down.position.set(-0.21 + i * 0.07, 0, -0.05)
    root.add(across, down)
  }
  return root
}

const eaSports = () => {
  const kick = 3.3
  const move = film(
    [
      [jog, 2.5],
      [pointFar, 0.6],
      [armsUp, 1.9],
    ],
    () => [run(1.1, 3.6, 1.7, 0.7), bounce(1, 0.4)],
  )
  return game(
    move,
    world(
      [FX.waterDeep, FX.sky],
      FX.leaf,
      FX.mint,
      [
        ['stadium', FX.storm, 0.62],
        ['grid', FX.leafDeep, 0.16],
      ],
      0.3,
      [0.08, kick / move.seconds],
    ),
    (h) => {
      h.box(4, 5, 46, 9, FX.ink)
      h.text(`MIK ${h.t > kick + 0.6 ? 3 : 2}-2 CPU`, 27, 9.7, 5.6, FX.white, 'center')
      h.text(`${h.count(72, 90, 0.05, 0.5)}'`, 97, 10, 7, FX.lemon, 'right')
      h.banner('GOOOOL!', (kick + 0.6) / move.seconds, 0.97, FX.lemon)
    },
    [
      thing(
        soccer,
        [0.12, 0.11, 0.36],
        together(
          roll(1),
          path([
            [1, 0, 0, 0],
            [kick, 0, 0, 0],
            [kick + 0.55, 0.3, 0.3, -0.45],
          ]),
        ),
      ),
      thing(goalPosts, [0.42, 0, -0.2], drop(kick - 0.7, 0.2, 0.3)),
      foe(figure({ shirt: FX.tomato, pants: FX.white, top: FX.ink, size: 0.55 }), -0.43, -0.1, 1, 99, 0.05),
      thing(voxel(ART['game-ea-sports-fc'], 0.2), [-0.42, 0.95, -0.2], twirl(0.3)),
    ],
    {
      emitters: [
        pop('drop', [FX.leaf, FX.leafDeep], [0.12, 0.05, 0.4], kick / move.seconds, 16, [0.02, 0.04], false),
        pop(
          'paper',
          [FX.white, FX.mint, FX.lemon],
          [0, 1.7, 0.1],
          (kick + 0.7) / move.seconds,
          100,
          [0.03, 0.06],
          false,
        ),
      ],
    },
  )
}

const pes = () => {
  const move = film(
    [
      [hips, 2.6],
      [lift, 2.6],
      [fistUp, 0.9],
    ],
    () => [bounce(1.7, 1)],
  )
  const taps = [1.3, 1.9, 2.5, 3.1]
  const juggle: Motion = (root, { time }) => {
    const beat = ((time - 0.7) / 0.6) % 1
    root.position.y += 4 * beat * (1 - beat) * 0.55
  }
  return game(
    move,
    world([FX.ink, FX.waterDeep], FX.leafDeep, FX.gold, [
      ['stars', FX.white, 0.3],
      ['stadium', FX.storm, 0.7],
      ['grid', FX.leaf, 0.14],
    ]),
    (h) => {
      h.text('FINAL', 4, 10, 7, FX.lemon)
      h.text(`${h.count(0, 21, 0.1, 0.45)} TOUCHES`, 97, 10, 5.4, FX.white, 'right')
      h.banner('CHAMPIONS!', move.at(1), 0.97)
    },
    [
      thing(soccer, [0.1, 0.5, 0.4], together(juggle, roll(0.8)), { to: move.at(1) - 0.05 }),
      thing(trophy, [0, 1.5, 0.12], undefined, { from: move.at(1) - 0.03, to: move.left(1) }),
      ...[-0.45, 0.45].map((x, i) =>
        thing(
          figure({ shirt: FX.water, pants: FX.white, top: [FX.ink, FX.orange][i], size: 0.55 }),
          [x, 0, -0.05],
          hopping(0.1, 1.9, i / 2),
        ),
      ),
    ],
    {
      emitters: [
        ...taps.map((at) => pop('drop', [FX.lemon], [0.1, 0.55, 0.45], at / move.seconds, 5, [0.015, 0.025])),
        pop('paper', [FX.gold, FX.white, FX.water], [0, 1.8, 0.1], move.at(1), 110, [0.03, 0.06], false),
        win(move.at(1)),
      ],
    },
  )
}

const rocketLeague = () => {
  const move = film(
    [
      [steer, 1.6],
      [steerRight, 0.7],
      [steer, 0.6],
      [armsUp, 1.7],
    ],
    () => [bounce(0.8, 0.4), sway(0.7, 0.06)],
  )
  const hit = move.second(1) + 0.3
  const goal = hit + 1
  return game(
    move,
    world(
      [FX.ink, FX.waterDeep],
      FX.leafDeep,
      FX.orange,
      [
        ['stars', FX.white, 0.3],
        ['stadium', FX.storm, 0.7],
        ['grid', FX.leaf, 0.2],
      ],
      0.5,
      [0.08, hit / move.seconds],
    ),
    (h) => {
      h.box(24, 5, 16, 9, FX.waterDeep)
      h.box(60, 5, 16, 9, FX.orange)
      h.text(h.t > goal ? '4' : '3', 32, 10, 8, FX.white, 'center')
      h.text('3', 68, 10, 8, FX.white, 'center')
      h.text(`0:0${Math.max(0, 4 - Math.floor(h.t))}`, 50, 10, 7, FX.white, 'center')
      h.text(`${h.count(0, 100, 0.1, 0.4)}`, 90, 60, 11, FX.orange, 'center')
      h.banner('WHAT A SAVE!', goal / move.seconds, 0.97, FX.orange)
    },
    [
      thing(kart(FX.waterDeep, FX.orange), [0, 0, 0.34], together(rumble(0.004), jolt([hit], 0.14))),
      thing(rim, [0, 1.05, 0.34], steered, { to: move.left(2) }),
      thing(
        sphere(0.2, 'soccer'),
        [0, 0, 0],
        together(
          roll(0.7),
          path([
            [1.2, 0.42, 1.6, -0.3],
            [hit, 0.3, 0.55, 0.15],
            [hit + 0.5, 0.15, 1.95, -0.2],
            [goal, 0.42, 0.9, -0.42],
          ]),
        ),
        { to: goal / move.seconds },
      ),
      thing(
        voxel(ART['game-rocket-league'], 0.32),
        [-0.42, 0.16, -0.1],
        together(entering(1.5, -0.2), jolt([2.4, 3.6, 4.8], 0.2)),
      ),
    ],
    {
      emitters: [
        {
          ...air('glow', [FX.orange, FX.flameCore], 0.15, 60, [0.03, 0.08], true),
          at: [0, 0.15, 0.15],
          spread: [0.35, 0.05, 0.05],
          from: 0.15,
          to: hit / move.seconds,
        },
        pop('glow', [FX.orange, FX.white, FX.water], [0.42, 0.9, -0.3], goal / move.seconds, 90, [0.08, 0.2]),
        win(goal / move.seconds + 0.02, [FX.orange, FX.sky, FX.white]),
      ],
    },
  )
}

export const SPORTS_GAMES = {
  'game-ea-sports-fc': eaSports(),
  'game-pes': pes(),
  'game-rocket-league': rocketLeague(),
}
