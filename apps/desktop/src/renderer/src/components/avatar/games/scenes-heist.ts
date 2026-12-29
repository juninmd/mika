/** Doors to breach and vaults to empty. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { crouch, film, recoil, run, sway } from './game-film'
import { every, foe, game, held, inBoth, pop, thing, voxel, world } from './game-kit'
import { between, drop, felled, flashing, struck, swungOpen, throb, together, twirl } from './game-motions'
import { aimPistol, aimRifle, hipRifle } from './game-poses-combat'
import { fistUp, lift, push, toolDown } from './game-poses-play'
import { figure } from './models-creatures'
import { sack, slab } from './models-gear'
import { gun, pistol } from './models-guns'
import { crate, ring } from './models-things'

const rainbowSix = () => {
  const breach = 5.4
  const move = film(
    [
      [toolDown, 1],
      [hipRifle, 0.2],
      [hipRifle, 1.6],
      [aimRifle, 1.6],
    ],
    () => [recoil([breach], 2.5), recoil(every(breach + 0.9, breach + 1.6, 0.15))],
  )
  const fire = every(breach + 0.9, breach + 1.6, 0.15)
  const wall = together(struck([breach - 1, breach - 0.6, breach - 0.3], 0.01), felled(breach))
  return game(
    move,
    world([FX.steelDeep, FX.waterLight], FX.storm, FX.waterDeep, [
      ['houses', FX.waterDeep, 0.6],
      ['bricks', FX.storm, 0.24],
    ]),
    (h) => {
      h.text('DEF', 22, 10, 6.5, FX.orange, 'center')
      h.text(`2:${String(59 - Math.floor(h.t)).padStart(2, '0')}`, 50, 10, 8, FX.white, 'center')
      h.text('ATK', 78, 10, 6.5, FX.sky, 'center')
      if (h.t < breach && h.t > 2.4) h.text(`${Math.ceil(breach - h.t)}`, 84, 45, 14, FX.tomato, 'center')
      h.banner('BREACH!', breach / move.seconds, 0.95, FX.orange)
    },
    [
      thing(crate(FX.dough, FX.wood, 0.42), [0.4, 0, -0.15], wall),
      thing(crate(FX.dough, FX.wood, 0.42), [0.4, 0.42, -0.15], wall),
      thing(ring(FX.tomato, 0.07, 0.012), [0.4, 0.5, 0.09], together(between(2.2, breach), throb(0.2, 2))),
      inBoth(gun({ body: FX.ink, trim: FX.waterDeep, scope: true, barrel: 0.56 }), flashing(fire), {
        from: move.at(1) - 0.05,
      }),
      thing(voxel(ART['game-rainbow-six'], 0.3), [-0.44, 0.7, -0.2], twirl(0.3)),
      foe(
        figure({ shirt: FX.orange, top: FX.ink, visor: FX.tomato, size: 0.62 }),
        0.42,
        -0.25,
        breach + 0.1,
        breach + 1.6,
      ),
    ],
    {
      emitters: [
        pop('glow', [FX.flameCore, FX.flame, FX.orange], [0.4, 0.45, 0], breach / move.seconds, 70, [0.06, 0.16]),
        pop('petal', [FX.wood, FX.dough], [0.4, 0.45, 0], breach / move.seconds, 40, [0.03, 0.08], false),
      ],
    },
  )
}

const payday = () => {
  const move = film(
    [
      [aimPistol, 1.4],
      [push, 0.9],
      [lift, 1.7],
      [fistUp, 1.2],
    ],
    () => [crouch(1.2, 4, 0.2), sway(0.5, 0.05), run(5, 6.8, 1.5, 0.6, 0)],
  )
  const open = move.second(1) + 0.4
  return game(
    move,
    world(
      [FX.ink, FX.waterDeep],
      FX.storm,
      FX.tomato,
      [
        ['city', FX.soot, 0.6],
        ['bricks', FX.storm, 0.24],
      ],
      0.16,
      [0.6, 0.86],
    ),
    (h) => {
      h.pixels(ART['game-payday-2'], 12, 12, 16)
      h.text(`$${h.count(0, 990, 0.45, 0.9)}K`, 96, 10, 8, FX.mint, 'right')
      const loud = h.t > open
      h.box(70, 54, 27, 8, loud && h.t % 0.5 > 0.25 ? FX.tomato : FX.ink)
      h.text(loud ? 'ASSAULT' : 'STEALTH', 83.5, 58.5, 5, loud ? FX.white : FX.sky, 'center')
      h.banner('HEIST COMPLETE', move.at(3), 0.96, FX.mint)
    },
    [
      held(pistol(FX.ink, FX.steel), 'right', undefined, { to: move.left(0) }),
      thing(slab(FX.steelDeep, FX.steel, 0.4, 0.62, 0.1), [0.4, 0, -0.2], swungOpen(open)),
      thing(sack(FX.steelDeep, FX.mint, 1.15), [0, 1.64, 0.14], undefined, {
        from: move.at(2) - 0.08,
        to: move.left(2),
      }),
      thing(sack(FX.dough, FX.leafDeep, 0.9), [-0.42, 0, 0.1], drop(open, 0.8)),
      thing(sack(FX.dough, FX.leafDeep, 0.8), [-0.36, 0, 0.32], drop(open + 0.4, 0.8)),
      foe(figure({ shirt: FX.waterDeep, top: FX.waterDeep, brim: true, size: 0.6 }), 0.45, 0.05, move.second(2) + 0.6),
    ],
    {
      emitters: [
        pop('paper', [FX.leaf, FX.huskShade], [0.4, 0.5, 0], open / move.seconds, 60, [0.04, 0.07], false),
        pop('paper', [FX.leaf, FX.huskShade], [0, 1.6, 0.1], move.at(3), 70, [0.04, 0.07], false),
      ],
    },
  )
}

export const HEIST_GAMES = {
  'game-rainbow-six': rainbowSix(),
  'game-payday-2': payday(),
}
