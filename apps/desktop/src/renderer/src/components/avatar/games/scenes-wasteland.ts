/** Frontiers and ruins, with a fire to sit by. */
import { FX, withAlpha } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, crouch, film, recoil, sway } from './game-film'
import { air, dust, foe, game, held, pop, raining, strapped, thing, voxel, world } from './game-kit'
import { drop, flashing, galloping, shot, throb, together, twirl } from './game-motions'
import { bowDraw, shieldUp, sideArm } from './game-poses-combat'
import { carry, fistUp, jog, guitar as strum, phone as wrist } from './game-poses-play'
import { critter, figure } from './models-creatures'
import { block, campfire } from './models-gear'
import { pistol } from './models-guns'
import { coin } from './models-things'
import { guitar, horse, phone } from './models-vehicles'
import { arrow, bow } from './models-weapons'

const redDead = () => {
  const move = film(
    [
      [jog, 2.4],
      [sideArm, 1.6],
      [fistUp, 1.4],
    ],
    (second) => [bounce(3.4, 1), recoil([second(1) + 0.4, second(1) + 0.9, second(1) + 1.4], 1.6)],
  )
  const draws = [move.second(1) + 0.4, move.second(1) + 0.9, move.second(1) + 1.4]
  const [from, to] = [move.at(1) - 0.02, move.left(1)]
  return game(
    move,
    world(
      [FX.tomatoDeep, FX.seed],
      FX.crust,
      FX.tomato,
      [
        ['sun', FX.flameCore, 0.42],
        ['peaks', FX.tomatoDeep, 0.5],
        ['dunes', FX.wood, 0.3],
      ],
      0.34,
    ),
    (h) => {
      if (h.p > from && h.p < to) {
        h.box(0, 0, 100, 130, withAlpha(FX.tomatoDeep, 0.4), 0)
        for (const [i, at] of draws.entries())
          if (h.t > at) h.text('x', [12, 86, 84][i], [72, 74, 96][i], 14, FX.tomato, 'center')
        h.text('DEAD EYE', 50, 10, 9, FX.white, 'center')
      }
      h.disc(12, 13, 7, FX.ink)
      h.hearts(8.6, 13, 1, 1, 7)
      h.text(`$${h.count(12, 512, 0.6, 0.9)}.00`, 97, 10, 7, FX.creamShade, 'right')
      h.banner('BOUNTY PAID', move.at(2), 0.97, FX.creamShade)
    },
    [
      thing(horse(FX.wood, FX.soot), [0, 0, 0.32], galloping(1.7)),
      held(pistol(FX.steel, FX.wood, 0.2), 'right', flashing(draws), { from: move.at(1) - 0.04, to: move.left(2) }),
      foe(figure({ shirt: FX.wood, top: FX.ink, brim: true, size: 0.56 }), -0.46, -0.2, 2.6, draws[0]),
      foe(figure({ shirt: FX.tomatoDeep, top: FX.wood, brim: true, size: 0.56 }), 0.46, -0.2, 3, draws[2]),
      thing(voxel(ART['game-red-dead-redemption-2'], 0.22), [0.46, 1.05, -0.3], twirl(0.3)),
    ],
    { emitters: [dust(0.1, 0.92, FX.crust)] },
  )
}

/** Side-scrolling MMOs, elements, giant monsters and the wasteland. */

const mushroomCloud = () => {
  const root = block(FX.orange, 0.1, 0.36, 0.1, 0.04)()
  const [top, skirt] = [block(FX.flame, 0.42, 0.2, 0.3, 0.1)(), block(FX.gold, 0.28, 0.1, 0.22, 0.05)()]
  top.position.y = 0.3
  skirt.position.y = 0.46
  root.add(top, skirt)
  return root
}

const fallout = () => {
  const move = film(
    [
      [wrist, 1.6],
      [carry, 1.1],
      [fistUp, 1.8],
    ],
    () => [bounce(0.8, 0.5)],
  )
  const boom = move.second(2)
  return game(
    move,
    world([FX.husk, FX.seed], FX.wood, FX.leaf, [
      ['clouds', FX.creamShade, 0.5],
      ['city', FX.wood, 0.46],
      ['dunes', FX.crust, 0.26],
    ]),
    (h) => {
      if (h.p < move.at(1)) h.menu(62, 46, ['STAT', 'INV', 'DATA', 'MAP'], Math.floor(h.t * 1.6) % 4, FX.leafDeep)
      h.bar(4, 8, 32, 4, 0.75 + 0.25 * h.ramp(0.45, 0.6), FX.mint)
      h.text(`RAD ${h.count(0, 48, 0.1, 0.9)}`, 97, 10, 6.5, FX.lemon, 'right')
      h.banner('WAR NEVER CHANGES', move.at(2), 0.97, FX.lemon)
    },
    [
      held(phone(FX.leafDeep, FX.mint), 'right', undefined, { to: move.left(0) }),
      thing(voxel(ART['game-fallout-4'], 0.26), [0, 1.1, 0.34], twirl(0.3), {
        from: move.at(1) - 0.06,
        to: move.left(1),
      }),
      ...raining(
        [coin(FX.tomato, 0.04), coin(FX.steel, 0.04)],
        [
          [-0.4, 0.1],
          [0.4, 0],
          [-0.25, 0.35],
          [0.28, 0.3],
        ],
      ),
      thing(mushroomCloud, [0.42, 0.22, -0.4], together(drop(boom, 0, 0.1), throb(0.04, 0.6))),
      foe(critter(FX.dough, { size: 0.13, ears: 'round', eyes: FX.leafDeep }), -0.42, 0.05, 1, 99, 0.08),
    ],
    {
      emitters: [
        air('puff', [FX.husk, FX.dough], 0.1, 6, [0.03, 0.07]),
        pop('glow', [FX.flameCore, FX.orange], [0.42, 0.5, -0.35], boom / move.seconds, 40, [0.08, 0.2]),
      ],
    },
  )
}

const lastOfUs = () => {
  const move = film(
    [
      [bowDraw, 1.5],
      [shieldUp, 0.3],
      [strum, 3],
    ],
    (second) => [crouch(1.1, second(1), 0.35), sway(0.35, 0.05)],
  )
  const loosed = move.second(0) + 1.4
  return game(
    move,
    world([FX.storm, FX.creamShade], FX.leafDeep, FX.husk, [
      ['city', FX.steelDeep, 0.62],
      ['ruins', FX.leafDeep, 0.4],
      ['trees', FX.leaf, 0.3],
    ]),
    (h) => {
      h.bar(4, 8, 30, 4, 0.7 + 0.3 * h.ramp(0.5, 0.8), FX.tomato)
      if (h.p < move.at(1)) h.menu(62, 50, ['BOW', 'BRICK', 'MEDKIT'], 0, FX.storm)
      h.banner('ENDURE AND SURVIVE', move.at(2), 0.97, FX.husk)
    },
    [
      held(bow(FX.wood, FX.steelDeep), 'left', undefined, { to: move.left(0) }),
      thing(
        arrow(),
        [0, 0, 0],
        together(shot([loosed], [0.3, 1.3, 0.35], [0.45, 0.45, -0.1], 0.22), (root) => root.rotation.set(0, 0, -2.4)),
      ),
      foe(
        figure({ skin: FX.orange, shirt: FX.wood, top: FX.crust, pants: FX.storm, size: 0.68, reach: true }),
        0.45,
        -0.1,
        1,
        loosed + 0.2,
        0.02,
      ),
      strapped(guitar(FX.crust, FX.coffee), undefined, { from: move.at(2) - 0.05 }),
      thing(campfire, [-0.4, 0, 0.2], undefined, { from: move.at(2) - 0.08 }),
    ],
    {
      emitters: [
        { ...air('note', [FX.seed, FX.cream], 0.3, 5, [0.05, 0.08]), from: move.at(2) },
        { ...air('glow', [FX.orange, FX.seed], 0.35, 10, [0.01, 0.025], true), from: move.at(2) },
      ],
    },
  )
}

export const WASTELAND_GAMES = {
  'game-red-dead-redemption-2': redDead(),
  'game-fallout-4': fallout(),
  'game-the-last-of-us': lastOfUs(),
}
