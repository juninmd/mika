/** Side-scrolling MMOs, sieges and wings of light. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, shiver, sway } from './game-film'
import { air, foe, game, held, pop, stream, thing, win, world } from './game-kit'
import { entering, flapping, hopping, shot, throb, together } from './game-motions'
import { bladeIn, bladeOut, bladeUp, blast, castFront, castUp, chargeHip, upper } from './game-poses-combat'
import { armsUp, fistUp, glide } from './game-poses-play'
import { angelWings, critter, figure, orb } from './models-creatures'
import { tower } from './models-gear'
import { coin } from './models-things'
import { sword } from './models-weapons'

const maplestory = () => {
  const leaps: Leap[] = [
    [2.2, 0.17, 0.7],
    [4.1, 0.2, 0.75],
  ]
  const move = film(
    [
      [bladeOut, 1.4],
      [bladeIn, 0.5],
      [bladeOut, 0.6],
      [armsUp, 1.6],
    ],
    () => [leapLegs(leaps), bounce(1.3, 0.8)],
    jumper(leaps),
  )
  const cut = move.second(1)
  return game(
    move,
    world(
      [FX.sky, FX.cream],
      FX.leaf,
      FX.orange,
      [
        ['clouds', FX.white, 0.5],
        ['trees', FX.orange, 0.5],
        ['blocks', FX.crust, 0.2],
      ],
      0.06,
    ),
    (h) => {
      h.bar(4, 122, 44, 4, 0.9, FX.tomato)
      h.bar(52, 122, 44, 4, h.ramp(0.2, 0.7), FX.lemon)
      h.pixels(ART['game-maplestory'], 13, 12, 17)
      h.text(`x${h.count(0, 48, 0.3, 0.7)}`, 97, 10, 8, FX.orange, 'right')
      h.banner('LEVEL UP!', move.at(3), 0.97, FX.lemon)
    },
    [
      held(sword({ length: 0.5, width: 0.07, blade: FX.lemon, guard: FX.tomato, grip: FX.wood }), 'right', undefined, {
        to: move.left(2),
      }),
      foe(critter(FX.orange, { size: 0.14, belly: FX.cream }), 0.43, 0.05, 0.8, cut, 0.12),
      foe(critter(FX.leaf, { size: 0.12, belly: FX.cream }), -0.43, 0.05, 1.2, move.second(2), 0.12),
      ...stream(coin(), 4, 0.95, -0.3, 4),
    ],
    {
      emitters: [
        air('petal', [FX.orange, FX.tomato, FX.gold], -0.25, 12, [0.025, 0.05]),
        pop('star', [FX.lemon, FX.white], [0.4, 0.2, 0.1], cut / move.seconds, 26),
        { ...air('gleam', [FX.lemon, FX.white], 1, 50, [0.04, 0.09], true), from: move.at(3), to: move.at(3) + 0.1 },
      ],
    },
  )
}

const dungeonFighter = () => {
  const move = film(
    [
      [chargeHip, 0.7],
      [upper, 0.5],
      [chargeHip, 0.4],
      [blast, 0.8],
      [fistUp, 1.4],
    ],
    (second) => [shiver(second(2), second(3) + 0.4, 1)],
  )
  const [rise, wave] = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.soot, FX.roseDeep], FX.storm, FX.gold, [
      ['stars', FX.pink, 0.4],
      ['ruins', FX.violetDeep, 0.6],
      ['bricks', FX.soot, 0.2],
    ]),
    (h) => {
      h.bar(
        4,
        7,
        60,
        4,
        1 -
          0.4 * h.ramp(rise / move.seconds, rise / move.seconds + 0.04) -
          0.6 * h.ramp(wave / move.seconds, wave / move.seconds + 0.06),
        FX.tomato,
      )
      h.text(`${h.count(0, 87, 0.3, 0.75)}`, 86, 58, 13, FX.orange, 'center')
      h.text('COMBO', 86, 68, 5, FX.lemon, 'center')
      h.pixels(ART['game-dungeon-fighter'], 14, 60, 18)
      h.banner('SSS RANK', move.at(4), 0.97)
    },
    [
      thing(
        critter(FX.violetDeep, { size: 0.21, ears: 'horns', eyes: FX.tomato, angry: true }),
        [0.4, 0, 0],
        (root, { time }) => {
          const air = Math.min(1, Math.max(0, (time - rise) / 1.2))
          root.position.y += 4 * air * (1 - air) * 0.55
          root.scale.multiplyScalar(Math.max(0.001, 1 - Math.max(0, time - wave - 0.2) * 3))
        },
      ),
      held(orb(0.1, FX.gold, FX.white), 'right', throb(0.15, 3), {
        hold: 'upright',
        offset: [0.06, 0, 0.05],
        from: move.at(2) - 0.03,
        to: move.at(3),
      }),
      thing(orb(0.24, FX.gold), [0, 0, 0], shot([wave], [0, 1.12, 0.5], [0.42, 0.35, 0.05], 0.4)),
    ],
    {
      emitters: [
        pop('star', [FX.orange, FX.white], [0.35, 0.45, 0.1], rise / move.seconds, 34),
        pop('glow', [FX.gold, FX.flameCore], [0.4, 0.35, 0.1], (wave + 0.38) / move.seconds, 70, [0.06, 0.16]),
        win(move.at(4)),
      ],
    },
  )
}

const muOnline = () => {
  const move = film(
    [
      [castUp, 1.1],
      [castFront, 0.8],
      [glide, 2.4],
    ],
    () => [sway(0.35, 0.05)],
    (t, second) => ({
      lift:
        0.2 * Math.max(0, Math.min(1, (t - second(2)) / 0.8)) * Math.max(0, Math.min(1, (second(2) + 2.9 - t) / 0.8)),
    }),
  )
  const cast = move.second(1)
  return game(
    move,
    world([FX.ink, FX.waterDeep], FX.storm, FX.sky, [
      ['stars', FX.white, 0.5],
      ['castle', FX.ink, 0.7],
      ['peaks', FX.storm, 0.3],
    ]),
    (h) => {
      h.disc(12, 117, 10, FX.tomatoDeep)
      h.disc(12, 119, 7, FX.tomato)
      h.disc(88, 117, 10, FX.waterDeep)
      h.disc(88, 119, 7, FX.water)
      h.text(`RESET ${h.count(9, 10, 0.6, 0.65)}`, 97, 10, 7, FX.lemon, 'right')
      h.pixels(ART['game-mu-online'], 13, 12, 17)
      h.banner('+15 EXCELLENT', move.at(2), 0.97, FX.sky)
    },
    [
      held(
        sword({ length: 0.66, blade: FX.waterLight, guard: FX.gold, gem: FX.tomato, aura: FX.sky }),
        'right',
        undefined,
        { to: move.left(1) },
      ),
      thing(
        angelWings(FX.white, 0.3),
        [0, 0.95, -0.12],
        together(flapping(0.8), (root, { time }) => {
          root.position.y += 0.2 * Math.max(0, Math.min(1, (time - move.second(2)) / 0.8))
        }),
        { from: move.at(2) - 0.05 },
      ),
      foe(
        critter(FX.soot, { size: 0.17, ears: 'horns', eyes: FX.tomato, wings: FX.tomatoDeep, angry: true }),
        0.42,
        0,
        0.9,
        cast + 0.3,
        0.07,
      ),
    ],
    {
      emitters: [
        pop('gleam', [FX.sky, FX.white], [0.42, 0.35, 0.05], (cast + 0.25) / move.seconds, 50, [0.05, 0.12]),
        { ...air('gleam', [FX.sky, FX.white, FX.gold], 0.4, 40, [0.03, 0.07], true), from: move.at(2) },
      ],
    },
  )
}

const lineage = () => {
  const move = film(
    [
      [bladeOut, 0.9],
      [bladeIn, 0.3],
      [bladeOut, 0.3],
      [bladeUp, 2],
    ],
    () => [sway(0.4, 0.04)],
  )
  const cut = move.second(1)
  return game(
    move,
    world([FX.violetDeep, FX.orange], FX.steelDeep, FX.gold, [
      ['clouds', FX.orange, 0.4],
      ['castle', FX.soot, 0.78],
      ['bricks', FX.storm, 0.18],
    ]),
    (h) => {
      h.pixels(ART['game-lineage'], 13, 12, 16)
      h.bar(56, 7, 40, 4, 1 - h.ramp(0.2, move.at(3)), FX.tomato)
      h.text('CASTLE', 96, 16, 5, FX.creamShade, 'right')
      h.banner('SIEGE VICTORY', move.at(3), 0.97)
    },
    [
      held(
        sword({ length: 0.8, width: 0.055, blade: FX.white, guard: FX.gold, gem: FX.violet, aura: FX.violet }),
        'right',
      ),
      foe(
        figure({ skin: FX.steelDeep, shirt: FX.steelDeep, top: FX.tomato, visor: FX.tomato, size: 0.72 }),
        0.43,
        -0.1,
        0.9,
        cut,
      ),
      thing(tower(FX.steel, FX.tomatoDeep, 0.72), [-0.44, 0, -0.25]),
      ...[-0.16, 0.44].map((x, i) =>
        thing(
          figure({ shirt: FX.violet, top: FX.steel, size: 0.5 }),
          [x - 0.2 + i * 0.2, 0, -0.35],
          together(entering(move.second(3), 0.3), hopping(0.08, 1.8, i / 2)),
        ),
      ),
    ],
    {
      emitters: [
        air('glow', [FX.violet, FX.gold], 0.3, 14, [0.015, 0.035], true),
        pop('gleam', [FX.violet, FX.white], [0.4, 0.5, 0], cut / move.seconds, 46, [0.05, 0.11]),
        win(move.at(3)),
      ],
    },
  )
}

export const ANIME_GAMES = {
  'game-maplestory': maplestory(),
  'game-dungeon-fighter': dungeonFighter(),
  'game-mu-online': muOnline(),
  'game-lineage': lineage(),
}
