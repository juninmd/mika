/** Demons, oversized blades, monsters and elements. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { group } from '../props/prop-kit'
import { bounce, film, pirouette, shiver, sway } from './game-film'
import { air, around, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, drop, flapping, hopping, shot, struck, throb, together, twirl } from './game-motions'
import { bladeOut, bladeUp, castFront, castUp, chop, dualCross, dualUp, guard, overhead } from './game-poses-combat'
import { fistUp, palmHigh } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { block, campfire } from './models-gear'
import { gem } from './models-things'
import { axe, sword } from './models-weapons'

const beam = (color: string) => () => {
  const root = orb(0.09, color)()
  root.scale.set(0.35, 9, 0.35)
  return group(root)
}

const diablo = () => {
  const move = film(
    [
      [dualUp, 0.8],
      [dualCross, 1.5],
      [dualUp, 0.3],
      [fistUp, 1.5],
    ],
    () => [sway(0.5, 0.05)],
    (t, second) => ({ spin: pirouette(t, second(1) - 0.2, 1) + pirouette(t, second(1) + 0.7, 1) }),
  )
  const whirl = move.second(1) + 0.4
  const loot = move.at(3)
  return game(
    move,
    world([FX.soot, FX.tomatoDeep], FX.ink, FX.tomato, [
      ['castle', FX.ink, 0.7],
      ['graves', FX.soot, 0.26],
    ]),
    (h) => {
      h.disc(13, 116, 11, FX.ink)
      h.disc(13, 116, 9.6, FX.tomatoDeep)
      h.disc(13, 118, 7, FX.tomato)
      h.disc(87, 116, 11, FX.ink)
      h.disc(87, 116, 9.6, FX.violetDeep)
      h.disc(87, 118, 7, FX.water)
      h.text(`${h.count(0, 3, 0.35, 0.6) * 7} HITS`, 97, 60, 7, FX.orange, 'right')
      h.banner('LEGENDARY!', loot, 0.97, FX.orange)
    },
    [
      held(axe(FX.steel, FX.wood, true, 0.4), 'right', undefined, { to: move.left(2) }),
      held(axe(FX.steel, FX.wood, true, 0.4), 'left', undefined, { to: move.left(2) }),
      foe(
        critter(FX.tomatoDeep, { size: 0.14, ears: 'horns', eyes: FX.lemon, angry: true }),
        0.42,
        0.05,
        0.9,
        whirl,
        0.08,
      ),
      foe(
        critter(FX.soot, { size: 0.12, ears: 'horns', eyes: FX.tomato, angry: true }),
        -0.42,
        0.05,
        1.2,
        whirl + 0.2,
        0.1,
      ),
      foe(
        figure({ skin: FX.cream, shirt: FX.cream, pants: FX.creamShade, size: 0.6, reach: true }),
        0.3,
        -0.3,
        1.4,
        whirl + 0.8,
      ),
      ...[FX.orange, FX.gold, FX.sky].map((color, i) =>
        thing(
          beam(color),
          [[-0.42, 0.42, 0.24][i], 0, [0.1, 0.05, 0.4][i]],
          drop(loot * move.seconds + i * 0.15, 0.6, 0.4),
        ),
      ),
      thing(sword({ length: 0.4, blade: FX.orange }), [-0.42, 0.18, 0.1], together(twirl(0.4), bob()), { from: loot }),
      thing(gem(FX.sky, 0.06), [0.42, 0.18, 0.05], together(twirl(0.6), bob()), { from: loot + 0.02 }),
    ],
    {
      emitters: [
        air('glow', [FX.flame, FX.orange], 0.4, 16, [0.012, 0.03], true),
        pop('kernel', [FX.gold, FX.seed], [0, 0.6, 0.2], loot, 40, [0.03, 0.05], false),
      ],
    },
  )
}

/** Oversized blades, monsters and elements. */

const finalFantasy = () => {
  const move = film(
    [
      [guard, 1.4],
      [overhead, 0.35],
      [chop, 0.5],
      [bladeOut, 0.2],
      [bladeUp, 1.5],
    ],
    (second) => [bounce(0.9, 0.5), shiver(second(1) - 0.4, second(1) + 0.4, 1.2)],
    (t, second) => ({ spin: pirouette(t, second(4) - 0.35, 1.1) }),
  )
  const hit = move.second(2)
  return game(
    move,
    world([FX.ink, FX.leafDeep], FX.steelDeep, FX.mint, [
      ['stars', FX.mint, 0.4],
      ['city', FX.soot, 0.6],
      ['panels', FX.storm, 0.24],
    ]),
    (h) => {
      if (h.p < move.at(3)) {
        h.menu(4, 46, ['ATTACK', 'MAGIC', 'ITEM', 'LIMIT'], h.t > 2 ? 3 : 0)
        h.text(`${h.count(3180, 1420, 0.1, 0.25)}`, 97, 50, 6.5, FX.white, 'right')
        h.bar(72, 56, 25, 3, h.ramp(0.08, 0.28), h.p > 0.28 ? FX.pink : FX.lemon)
      }
      h.float('9999', hit, 84, 78, 11, FX.white)
      h.banner('VICTORY FANFARE', move.at(4), 0.97, FX.sky)
    },
    [
      held(
        sword({ length: 0.92, width: 0.17, blade: FX.steel, guard: FX.goldDeep, grip: FX.tomatoDeep, gem: FX.mint }),
        'right',
      ),
      foe(critter(FX.tomatoDeep, { size: 0.2, ears: 'horns', eyes: FX.mint, angry: true }), 0.4, -0.05, 0.9, hit, 0.05),
      thing(
        critter(FX.lemon, { size: 0.12, wings: FX.gold }),
        [-0.44, 0, 0.05],
        together(hopping(0.08, 1.4), flapping(2.6)),
      ),
      ...around(orb(0.035, FX.mint), 3, 0.45, 1.1, 0.35),
    ],
    {
      emitters: [
        air('glow', [FX.mint, FX.sky], 0.35, 16, [0.012, 0.03], true),
        pop('gleam', [FX.sky, FX.white, FX.pink], [0.38, 0.4, 0.1], hit / move.seconds, 70, [0.05, 0.14]),
        win(move.at(4), [FX.sky, FX.white]),
      ],
    },
  )
}

const monsterHunter = () => {
  const move = film(
    [
      [overhead, 0.9],
      [chop, 0.6],
      [overhead, 0.4],
      [chop, 0.4],
      [bladeUp, 1.7],
    ],
    (second) => [shiver(second(0), second(1) - 0.3, 1.1), shiver(second(2) - 0.2, second(3), 1.1)],
  )
  const hits = [move.second(1), move.second(3)]
  const roast = move.at(4)
  return game(
    move,
    world([FX.water, FX.seed], FX.leafDeep, FX.leaf, [
      ['peaks', FX.leafDeep, 0.6],
      ['palms', FX.leafDeep, 0.5],
      ['trees', FX.leaf, 0.24],
    ]),
    (h) => {
      h.bar(4, 7, 44, 4, 0.8, FX.leaf)
      h.bar(4, 13, 36, 3, 1 - 0.5 * h.ramp(0.1, 0.5), FX.lemon)
      h.pixels(ART['game-monster-hunter'], 87, 13, 18)
      for (const [i, at] of hits.entries()) h.float(`${[214, 388][i]}`, at, 84, 66, 10, FX.orange)
      h.banner('QUEST COMPLETE', roast, 0.97)
    },
    [
      held(
        sword({ length: 0.98, width: 0.15, blade: FX.creamShade, guard: FX.wood, grip: FX.tomatoDeep }),
        'right',
        undefined,
        { tilt: [0, 0.9, 0] },
      ),
      thing(
        critter(FX.leafDeep, {
          size: 0.25,
          ears: 'horns',
          eyes: FX.lemon,
          wings: FX.leaf,
          angry: true,
          belly: FX.husk,
        }),
        [0.36, 0, -0.18],
        together(struck(hits, 0.05), flapping(1.2)),
        { to: roast },
      ),
      thing(campfire, [0.4, 0, 0.12], undefined, { from: roast - 0.02 }),
      thing(block(FX.wood, 0.2, 0.13, 0.13, 0.06), [0.4, 0.34, 0.12], twirl(0.5), { from: roast }),
      thing(critter(FX.cream, { size: 0.12, ears: 'pointy' }), [-0.43, 0, 0.08], hopping(0.08, 1.5)),
    ],
    {
      emitters: [
        ...hits.map((at) => pop('star', [FX.orange, FX.white], [0.34, 0.4, 0.1], at / move.seconds, 34)),
        win(roast),
      ],
    },
  )
}

const genshin = () => {
  const move = film(
    [
      [palmHigh, 1],
      [castFront, 0.7],
      [castUp, 0.5],
      [palmHigh, 1.7],
    ],
    () => [sway(0.6, 0.06)],
    (t, second) => ({ spin: pirouette(t, second(2) - 0.4, 1.1) }),
  )
  const burst = move.second(1)
  const wish = move.second(3)
  return game(
    move,
    world([FX.water, FX.waterLight], FX.leaf, FX.sky, [
      ['clouds', FX.white, 0.6],
      ['peaks', FX.waterDeep, 0.5],
      ['castle', FX.cream, 0.4],
      ['hills', FX.leaf, 0.26],
    ]),
    (h) => {
      for (const [i, color] of [FX.mint, FX.tomato, FX.sky, FX.violet].entries())
        h.disc(90, 48 + i * 11, i === Math.floor(h.t * 0.7) % 4 ? 5 : 3.6, color)
      h.bar(30, 120, 40, 3, 0.9, FX.huskShade)
      h.pixels(ART['game-genshin-impact'], 13, 12, 17)
      if (h.t > wish)
        for (let i = 0; i < Math.min(5, Math.floor((h.t - wish) * 5)); i++) h.star(6 + i * 7, 60, 3.2, FX.gold)
      h.banner('5 STARS!', move.at(3), 0.97)
    },
    [
      ...around(orb(0.05, FX.sky), 1, 0.42, 1.1, 0.35),
      ...around(orb(0.05, FX.flame), 1, 0.42, 1.25, 0.5),
      ...around(orb(0.05, FX.mint), 1, 0.42, 0.95, 0.42),
      foe(critter(FX.sky, { size: 0.14 }), 0.42, 0.05, 0.8, burst + 0.35, 0.1),
      foe(critter(FX.tomato, { size: 0.12 }), -0.42, 0.05, 1.1, burst + 0.5, 0.12),
      thing(
        voxel(ART['game-genshin-impact'], 0.16),
        [0, 0, 0],
        shot([wish - 0.6], [0.5, 1.9, -0.2], [-0.24, 1.6, 0.3], 0.7),
      ),
      held(gem(FX.sky, 0.06), 'right', together(twirl(0.4), throb(0.05)), {
        hold: 'upright',
        offset: [0, 0.12, 0.03],
        from: move.at(3) + 0.01,
      }),
    ],
    {
      emitters: [
        air('petal', [FX.white, FX.sky], -0.15, 8, [0.02, 0.04]),
        pop('gleam', [FX.sky, FX.white, FX.mint], [0, 0.6, 0.3], burst / move.seconds, 70, [0.05, 0.13]),
        win(move.at(3)),
      ],
    },
  )
}

export const FANTASY_GAMES = {
  'game-diablo': diablo(),
  'game-final-fantasy-vii': finalFantasy(),
  'game-monster-hunter': monsterHunter(),
  'game-genshin-impact': genshin(),
}
