/** Worlds full of other people: guilds, raids, rare drops. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film } from './game-film'
import { air, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, drop, flapping, hopping, struck, together, twirl } from './game-motions'
import {
  bladeOut,
  bladeUp,
  chop,
  overhead,
  shieldStab,
  shieldUp,
  staffUp,
  staff as withStaff,
} from './game-poses-combat'
import { armsUp, fistUp, palmUp, toolDown, toolUp } from './game-poses-play'
import { critter, figure } from './models-creatures'
import { block } from './models-gear'
import { chest, coin, gem, openLid } from './models-things'
import { axe, blockPick, shield, staff, sword } from './models-weapons'

const warcraft = () => {
  const move = film(
    [
      [bladeOut, 0.7],
      [overhead, 0.3],
      [chop, 0.4],
      [fistUp, 0.4],
      [bladeUp, 1.6],
    ],
    () => [bounce(1, 0.6)],
  )
  const hit = move.second(2)
  return game(
    move,
    world([FX.waterDeep, FX.seed], FX.leafDeep, FX.goldDeep, [
      ['clouds', FX.cream, 0.4],
      ['castle', FX.tomatoDeep, 0.66],
      ['pines', FX.leafDeep, 0.36],
    ]),
    (h) => {
      h.disc(10, 12, 7, FX.goldDeep)
      h.pixels(ART['game-world-of-warcraft'], 10, 12, 9)
      h.bar(19, 7, 24, 4, 0.9, FX.leaf)
      h.bar(19, 13, 24, 3, 0.5 + 0.5 * h.ramp(0.1, 0.4), FX.tomato)
      h.bar(58, 7, 38, 4, 1 - h.ramp(hit / move.seconds, hit / move.seconds + 0.04), FX.tomato)
      h.disc(86, 58, 6, FX.ink)
      h.text('!', 86, 58.5, 11 + Math.sin(h.t * 5), FX.gold, 'center')
      h.banner('LEVEL 80', move.at(3), 0.97)
    },
    [
      held(axe(FX.steel, FX.coffee, true, 0.52), 'right'),
      foe(figure({ skin: FX.leaf, shirt: FX.coffee, pants: FX.soot, size: 0.8, reach: true }), 0.42, -0.1, 0.9, hit),
      thing(
        critter(FX.violet, { size: 0.09, ears: 'pointy', wings: FX.violetDeep, eyes: FX.mint }),
        [-0.42, 0.7, 0],
        together(bob(0.05), flapping()),
      ),
    ],
    {
      emitters: [
        pop('star', [FX.seed, FX.flame], [0.4, 0.5, 0.05], hit / move.seconds, 34),
        { ...air('glow', [FX.gold, FX.seed], 1, 60, [0.03, 0.08], true), from: move.at(3), to: move.at(3) + 0.12 },
        win(move.at(4)),
      ],
    },
  )
}

const ragnarok = () => {
  const move = film(
    [
      [withStaff, 1.1],
      [staffUp, 0.5],
      [withStaff, 0.4],
      [staffUp, 0.4],
      [armsUp, 1.4],
    ],
    () => [bounce(1.5, 1)],
  )
  const casts = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.sky, FX.cream], FX.husk, FX.pink, [
      ['clouds', FX.white, 0.5],
      ['houses', FX.tomato, 0.5],
      ['trees', FX.leaf, 0.3],
    ]),
    (h) => {
      h.bar(4, 7, 28, 3.4, 0.9, FX.mint)
      h.bar(4, 12, 28, 3.4, 1 - 0.5 * h.ramp(0.3, 0.7), FX.water)
      h.text('Lv 99', 97, 9, 6.5, FX.white, 'right')
      for (const [i, at] of casts.entries()) h.float(`${1284 * (i + 1)}`, at + 0.3, i ? 14 : 86, 84)
      h.banner('CARD DROP!', move.at(4), 0.97, FX.pink)
    },
    [
      held(staff(FX.tomato, FX.wood, 0.8), 'right', undefined, { to: move.left(3) }),
      foe(critter(FX.pink, { size: 0.15 }), 0.42, 0.05, 0.8, casts[0] + 0.3, 0.12),
      foe(critter(FX.label, { size: 0.13, ears: 'long' }), -0.42, 0.05, 1.1, casts[1] + 0.3, 0.15),
      thing(voxel(ART['game-ragnarok-online'], 0.24), [0.42, 0.55, 0], together(twirl(0.5), bob()), {
        from: move.at(4),
      }),
    ],
    {
      emitters: [
        ...casts.map((at, i) =>
          pop(
            'glow',
            [FX.flameCore, FX.flame, FX.orange],
            [i ? -0.42 : 0.42, 0.2, 0.1],
            (at + 0.28) / move.seconds,
            50,
            [0.05, 0.13],
          ),
        ),
        pop('heart', [FX.pink, FX.rose], [0, 1.4, 0.1], move.at(4), 30, [0.03, 0.06], false),
      ],
    },
  )
}

const tibia = () => {
  const move = film(
    [
      [shieldUp, 0.8],
      [shieldStab, 0.35],
      [shieldUp, 0.3],
      [shieldStab, 0.35],
      [palmUp, 1.7],
    ],
    () => [bounce(1, 0.6)],
  )
  const stabs = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.soot, FX.storm], FX.leafDeep, FX.goldDeep, [
      ['bricks', FX.steelDeep, 0.95],
      ['graves', FX.ink, 0.22],
    ]),
    (h) => {
      h.bar(4, 7, 40, 3.4, 0.8, FX.tomato)
      h.bar(4, 12, 40, 3.4, 0.6, FX.waterDeep)
      h.box(68, 50, 29, 29, FX.wood)
      for (let i = 0; i < 9; i++)
        h.box(
          70 + (i % 3) * 9,
          52 + Math.floor(i / 3) * 9,
          7.6,
          7.6,
          i < h.count(0, 5, 0.6, 0.85) ? FX.gold : FX.coffee,
          0.6,
        )
      if (h.t > stabs[1] && h.p < move.at(4)) h.text('exori!', 16, 62, 6.5, FX.orange, 'center')
      h.banner('YOU ADVANCED', move.at(4), 0.97, FX.white)
    },
    [
      held(sword({ length: 0.5, blade: FX.steel, guard: FX.goldDeep }), 'right', undefined, { to: move.left(3) }),
      held(shield(FX.orange, FX.goldDeep, 'cross', true), 'left', undefined, { to: move.left(3) }),
      foe(critter(FX.wood, { size: 0.11, ears: 'round', eyes: FX.tomato }), 0.4, 0.15, 0.8, stabs[0], 0.05),
      foe(
        critter(FX.leaf, { size: 0.17, ears: 'horns', eyes: FX.lemon, wings: FX.leafDeep, angry: true }),
        0.42,
        -0.1,
        1.6,
        stabs[1],
        0.05,
      ),
      held(coin(FX.gold, 0.05), 'right', together(twirl(0.7), bob()), {
        hold: 'upright',
        offset: [0, 0.13, 0.02],
        from: move.at(4) - 0.03,
      }),
      thing(
        chest(FX.wood, FX.steel),
        [-0.38, 0, 0.15],
        together(drop(move.second(4) - 0.3, 0.5), openLid(move.second(4) + 0.3)),
      ),
    ],
    {
      emitters: [
        ...stabs.map((at) =>
          pop('drop', [FX.tomato, FX.tomatoDeep], [0.4, 0.2, 0.15], at / move.seconds, 18, [0.02, 0.04], false),
        ),
        win(move.at(4)),
      ],
    },
  )
}

const runescape = () => {
  const move = film(
    [
      [toolUp, 0.4],
      [toolDown, 0.12],
      [toolUp, 0.2],
      [toolDown, 0.12],
      [toolUp, 0.2],
      [toolDown, 0.12],
      [armsUp, 1.6],
    ],
    () => [bounce(0.8, 0.4)],
  )
  const hits = [move.second(1), move.second(3), move.second(5)]
  const rock = block(FX.steelDeep, 0.32, 0.28, 0.26, 0.08)
  return game(
    move,
    world([FX.sky, FX.cream], FX.leaf, FX.lemon, [
      ['clouds', FX.white, 0.4],
      ['castle', FX.steel, 0.5],
      ['hills', FX.wood, 0.3],
    ]),
    (h) => {
      h.box(4, 6, 40, 9, FX.wood)
      h.text(`MINING ${h.t > hits[2] ? 99 : 98}`, 24, 10.5, 6, FX.lemon, 'center')
      for (const at of hits) h.float('+240xp', at, 84, 74, 6)
      h.banner('LEVEL 99!', move.at(6), 0.97, FX.lemon)
    },
    [
      held(blockPick(FX.steel, FX.wood), 'right', undefined, { to: move.left(5) }),
      thing(rock, [-0.32, 0, 0.3], struck(hits), { to: move.at(6) }),
      ...[0, 1, 2].map((i) =>
        thing(
          gem([FX.mint, FX.sky, FX.violet][i], 0.05),
          [-0.42 + i * 0.13, 0.08, 0.32],
          together(drop(hits[i], 0.25, 0.4), twirl(0.3)),
        ),
      ),
      thing(voxel(ART['game-lineage'], 0.2), [0, 1.65, 0.02], bob(0.005), { anchor: 'stage', from: move.at(6) - 0.02 }),
      thing(figure({ shirt: FX.waterDeep, top: FX.gold, size: 0.62 }), [0.44, 0, -0.1], hopping(0.03, 1)),
    ],
    {
      emitters: [
        ...hits.map((at) => pop('star', [FX.steel, FX.lemon], [-0.3, 0.28, 0.35], at / move.seconds, 20)),
        pop('paper', [FX.lemon, FX.tomato, FX.sky, FX.mint], [0, 1.6, 0], move.at(6), 80, [0.03, 0.06], false),
      ],
    },
  )
}

export const MMO_GAMES = {
  'game-world-of-warcraft': warcraft(),
  'game-ragnarok-online': ragnarok(),
  'game-tibia': tibia(),
  'game-runescape': runescape(),
}
