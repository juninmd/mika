/** Dragons, big swords and bigger monsters. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { crouch, film, pirouette, shiver, sway } from './game-film'
import { air, around, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, drop, flapping, hopping, shot, throb, together, twirl } from './game-motions'
import {
  bladeIn,
  bladeOut,
  bladeUp,
  blast,
  castUp,
  chargeHip,
  chop,
  guard,
  overhead,
  shieldUp,
} from './game-poses-combat'
import { palmHigh } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { shield, sword } from './models-weapons'

const dragon = (color: string, sail: string, size = 0.19) =>
  critter(color, { size, ears: 'horns', eyes: FX.lemon, angry: true, wings: sail, belly: FX.creamShade })

const skyrim = () => {
  const move = film(
    [
      [shieldUp, 1.1],
      [chargeHip, 0.7],
      [blast, 1],
      [bladeUp, 1.6],
    ],
    (second) => [shiver(second(1), second(2) + 0.7, 1.4)],
  )
  const shout = move.second(2)
  return game(
    move,
    world([FX.waterDeep, FX.snowShade], FX.snow, FX.steel, [
      ['stars', FX.white, 0.4],
      ['peaks', FX.steelDeep, 0.78],
      ['pines', FX.leafDeep, 0.32],
    ]),
    (h) => {
      h.bar(32, 8, 36, 3.6, 0.5 + 0.5 * h.ramp(move.at(1), move.at(2)), FX.mint)
      const words = ['FUS', 'RO', 'DAH!']
      const said = h.t < shout - 0.75 ? 0 : h.t < shout - 0.35 ? 1 : h.t < shout ? 2 : 3
      if (h.t < shout + 1) for (let i = 0; i < said; i++) h.text(words[i], 84, 46 + i * 14, 9 + i * 2, FX.sky, 'center')
      h.banner('DRAGONBORN', move.at(3), 0.97, FX.sky)
    },
    [
      held(sword({ blade: FX.steel, guard: FX.steelDeep }), 'right', undefined, { to: move.left(0) }),
      held(shield(FX.wood, FX.steel, 'cross', true), 'left', undefined, { to: move.left(0) }),
      thing(
        dragon(FX.storm, FX.tomatoDeep),
        [0.36, 0.9, -0.35],
        together(bob(0.08, 0.6), flapping(1.6), (root, { time }) => {
          const blown = Math.max(0, time - shout)
          root.position.y += blown * 0.5
          root.rotation.z += blown * 4
          root.scale.multiplyScalar(Math.max(0.001, 1 - blown * 0.8))
        }),
      ),
      ...[0, 0.12, 0.24].map((late) =>
        thing(orb(0.2, FX.sky), [0, 0, 0], shot([shout + late], [0, 1.15, 0.5], [0.3, 1.1, -0.2], 0.5)),
      ),
      held(sword({ blade: FX.waterLight, guard: FX.gold, aura: FX.sky }), 'right', undefined, {
        from: move.at(3) - 0.05,
      }),
      thing(voxel(ART['game-skyrim'], 0.26), [-0.44, 0.7, -0.2], twirl(0.25)),
    ],
    {
      emitters: [
        air('snow', [FX.white], -0.35, 20, [0.014, 0.03]),
        pop('gleam', [FX.sky, FX.white], [0.1, 1.15, 0.45], shout / move.seconds, 70, [0.05, 0.14]),
        win(move.at(3), [FX.sky, FX.white]),
      ],
    },
  )
}

const witcher = () => {
  const move = film(
    [
      [palmHigh, 0.7],
      [blast, 1],
      [bladeOut, 0.25],
      [bladeIn, 0.3],
      [bladeUp, 1.5],
    ],
    () => [sway(0.4, 0.05)],
    (t, second) => ({ spin: pirouette(t, second(3) - 0.5, 1.1) }),
  )
  const [igni, cut] = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.violetDeep, FX.orange], FX.leafDeep, FX.steel, [
      ['peaks', FX.violetDeep, 0.55],
      ['ruins', FX.soot, 0.4],
      ['trees', FX.leafDeep, 0.3],
    ]),
    (h) => {
      h.pixels(ART['game-the-witcher-3'], 13, 13, 18)
      h.bar(26, 7, 26, 3.6, 0.85, FX.tomato)
      h.bar(26, 13, 20, 2.6, 1 - h.ramp(move.at(1), move.at(1) + 0.05) + h.ramp(0.5, 0.9), FX.lemon)
      if (h.p < move.at(2)) h.menu(64, 52, ['AARD', 'IGNI', 'QUEN'], 1, FX.ink)
      h.banner('CONTRACT DONE', move.at(4), 0.97, FX.steel)
    },
    [
      held(orb(0.07, FX.flame, FX.seed), 'right', bob(0.01), {
        hold: 'upright',
        offset: [0, 0.1, 0.02],
        to: move.at(1),
      }),
      held(sword({ length: 0.78, blade: FX.steel, guard: FX.steelDeep, gem: FX.tomato }), 'right', undefined, {
        from: move.at(2) - 0.05,
      }),
      foe(
        critter(FX.wood, { size: 0.18, ears: 'pointy', eyes: FX.tomato, wings: FX.coffee, angry: true }),
        0.42,
        -0.05,
        1,
        cut,
        0.14,
      ),
      thing(figure({ skin: FX.husk, shirt: FX.leafDeep, size: 0.5, reach: true }), [-0.45, 0, -0.1], hopping(0.03)),
    ],
    {
      emitters: [
        {
          ...pop(
            'glow',
            [FX.flameCore, FX.flame, FX.orange],
            [0.05, 1.15, 0.5],
            igni / move.seconds,
            110,
            [0.06, 0.16],
          ),
          velocity: [1.1, -0.9, -0.5],
          jitter: [0.4, 0.4, 0.3],
        },
        pop('star', [FX.steel, FX.white], [0.4, 0.4, 0], cut / move.seconds, 30),
        win(move.at(4), [FX.steel, FX.white]),
      ],
    },
  )
}

const eldenRing = () => {
  const move = film(
    [
      [guard, 1.2],
      [overhead, 0.3],
      [chop, 0.5],
      [overhead, 0.25],
      [chop, 0.4],
      [castUp, 1.6],
    ],
    (second) => [crouch(second(4), second(4) + 1, 0.3)],
  )
  const hits = [move.second(2), move.second(4)]
  return game(
    move,
    world([FX.ink, FX.goldDeep], FX.storm, FX.gold, [
      ['trees', FX.gold, 0.8],
      ['castle', FX.soot, 0.45],
      ['graves', FX.ink, 0.2],
    ]),
    (h) => {
      h.bar(4, 7, 40, 3.6, 0.35, FX.tomato)
      h.bar(4, 12.5, 30, 3, 0.6 + 0.4 * Math.sin(h.t), FX.leaf)
      if (h.p < move.at(5)) {
        h.text('GOLDEN KNIGHT', 50, 112, 5, FX.creamShade, 'center')
        h.bar(
          10,
          118,
          80,
          3.4,
          1 -
            0.5 * h.ramp(hits[0] / move.seconds, hits[0] / move.seconds + 0.03) -
            0.5 * h.ramp(hits[1] / move.seconds, hits[1] / move.seconds + 0.03),
          FX.tomatoDeep,
        )
      }
      h.banner('GREAT ENEMY FELLED', move.at(5), 0.97)
    },
    [
      held(
        sword({ length: 0.95, width: 0.085, blade: FX.steelDeep, guard: FX.goldDeep, grip: FX.ink }),
        'right',
        undefined,
        { to: move.left(4) },
      ),
      foe(
        figure({ skin: FX.goldDeep, shirt: FX.gold, pants: FX.goldDeep, top: FX.gold, visor: FX.flame, size: 0.95 }),
        0.42,
        -0.25,
        0.8,
        hits[1],
      ),
      thing(
        voxel(ART['game-elden-ring'], 0.4),
        [0, 0.35, 0.5],
        together(drop(move.second(5), 0.2), throb(0.05, 0.7), twirl(0.2)),
        { from: move.at(5) - 0.05 },
      ),
      ...around(orb(0.03, FX.gold), 5, 0.45, 1, 0.25, { from: move.at(5) - 0.03 }),
    ],
    {
      emitters: [
        air('petal', [FX.gold, FX.seed], -0.2, 12, [0.02, 0.04]),
        ...hits.map((at) => pop('star', [FX.seed, FX.white], [0.36, 0.6, 0], at / move.seconds, 34)),
        { ...air('glow', [FX.gold, FX.seed], 0.5, 30, [0.02, 0.05], true), from: move.at(5) },
      ],
    },
  )
}

export const RPG_GAMES = {
  'game-skyrim': skyrim(),
  'game-the-witcher-3': witcher(),
  'game-elden-ring': eldenRing(),
}
