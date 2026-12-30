/** From above: bases, villages and empires that grow at her feet. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, sway } from './game-film'
import { air, foe, game, held, pop, raining, thing, voxel, win, world } from './game-kit'
import { bob, drop, entering, hopping, orbit, shot, throb, together, twirl } from './game-motions'
import { bladeUp, castFront } from './game-poses-combat'
import { armsUp, chin, deal, fistUp, keys, palmHigh, palmUp, pointFar } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { block, cone, house, tower, tree } from './models-gear'
import { coin, gem } from './models-things'
import { sword } from './models-weapons'

const starcraft = () => {
  const move = film(
    [
      [keys, 1.9],
      [pointFar, 1],
      [castFront, 0.8],
      [fistUp, 1.5],
    ],
    () => [bounce(1.2, 0.4)],
  )
  const nuke = move.second(2)
  const marine = figure({
    skin: FX.sky,
    shirt: FX.waterDeep,
    pants: FX.storm,
    top: FX.waterDeep,
    visor: FX.sky,
    size: 0.36,
  })
  return game(
    move,
    world([FX.ink, FX.violetDeep], FX.storm, FX.sky, [
      ['stars', FX.white, 0.6],
      ['peaks', FX.soot, 0.4],
      ['panels', FX.waterDeep, 0.22],
    ]),
    (h) => {
      h.text(`${h.count(50, 1450, 0.1, 0.6)}`, 40, 10, 7, FX.sky, 'right')
      h.disc(12, 10, 3.4, FX.water)
      h.text(`${h.count(12, 200, 0.1, 0.6)}/200`, 97, 10, 7, FX.white, 'right')
      h.pixels(ART['game-starcraft'], 86, 60, 18)
      if (h.t > nuke - 1 && h.t < nuke + 0.6)
        h.text('NUKE!', 14, 60, 8, h.t % 0.4 > 0.2 ? FX.tomato : FX.white, 'center')
      h.banner('GG WP', move.at(3), 0.97, FX.sky)
    },
    [
      ...[-0.46, -0.3].map((x, i) =>
        thing(marine, [x, 0, 0.05 + i * 0.2], together(entering(1.2 + i * 0.4, -0.2), hopping(0.02, 2, i))),
      ),
      ...[0.44, 0.28, 0.4].map((x, i) =>
        foe(
          critter(FX.violet, { size: 0.09 + i * 0.015, ears: 'horns', eyes: FX.lemon, angry: true }),
          x,
          [0.05, 0.3, -0.2][i],
          1.4 + i * 0.5,
          nuke + 0.45,
          0.06,
        ),
      ),
      thing(voxel(ART['game-starcraft'], 0.26), [0, 1.72, -0.2], together(orbit(0.42, 0.14), bob(0.03))),
      thing(orb(0.06, FX.flame), [0, 0, 0], shot([nuke], [0.1, 1.9, 0], [0.38, 0.1, 0.1], 0.45)),
      thing(gem(FX.sky, 0.07), [-0.42, 0.1, -0.2], throb(0.05)),
    ],
    {
      emitters: [
        pop(
          'glow',
          [FX.flameCore, FX.flame, FX.white],
          [0.38, 0.2, 0.1],
          (nuke + 0.44) / move.seconds,
          90,
          [0.08, 0.2],
        ),
        win(move.at(3), [FX.sky, FX.white]),
      ],
    },
  )
}

const ageOfEmpires = () => {
  const move = film(
    [
      [pointFar, 1],
      [palmHigh, 1.3],
      [bladeUp, 2],
    ],
    () => [sway(0.4, 0.05)],
  )
  const ages = ['DARK', 'FEUDAL', 'CASTLE', 'IMPERIAL']
  return game(
    move,
    world([FX.sky, FX.cream], FX.leaf, FX.goldDeep, [
      ['clouds', FX.white, 0.4],
      ['castle', FX.steel, 0.5],
      ['hills', FX.leaf, 0.36],
      ['trees', FX.leafDeep, 0.24],
    ]),
    (h) => {
      for (const [i, color] of [FX.wood, FX.tomato, FX.gold, FX.steelDeep].entries()) {
        h.box(4 + i * 24, 6, 6, 6, color, 1)
        h.text(`${h.count(20, 240 + i * 90, 0.1, 0.7)}`, 11 + i * 24, 9.4, 4.6, FX.white)
      }
      h.box(68, 54, 30, 10, FX.wood)
      h.text(ages[Math.min(3, Math.floor(h.p * 5))], 83, 59.3, 5.4, FX.lemon, 'center')
      h.banner('WOLOLO!', move.at(2), 0.97)
    },
    [
      thing(house(FX.creamShade, FX.crust, 0.2), [-0.42, 0, 0.12], drop(1.3, 0.4)),
      thing(house(FX.cream, FX.tomato, 0.22), [0.42, 0, 0.14], drop(2.2, 0.4)),
      thing(tower(FX.steel, FX.waterDeep, 0.6), [-0.44, 0, -0.22], drop(3.2, 0.5)),
      thing(tower(FX.steel, FX.waterDeep, 0.72), [0.44, 0, -0.25], drop(4, 0.5)),
      held(sword({ length: 0.6, blade: FX.steel }), 'right', undefined, { from: move.at(2) - 0.06 }),
      ...[0, 1, 2].map((i) =>
        thing(
          figure({ shirt: [FX.water, FX.tomato, FX.water][i], top: FX.wood, size: 0.27 }),
          [-0.24 + i * 0.24, 0, 0.42],
          together(entering(1.6 + i * 0.7, 0.2), hopping(0.03, 1.8, i / 3)),
        ),
      ),
    ],
    {
      emitters: [
        ...[1.7, 2.6, 3.6, 4.4].map((at, i) =>
          pop('puff', [FX.creamShade], [i % 2 ? 0.42 : -0.42, 0.05, 0.1], at / move.seconds, 14, [0.04, 0.09], false),
        ),
        win(move.at(2)),
      ],
    },
  )
}

const hexTile = (color: string) => () => {
  const root = cone(color, 0.125, 0.001, 6)()
  root.add(block(color, 0.19, 0.04, 0.19, 0.01)())
  return root
}

const rocket = () => {
  const root = block(FX.white, 0.09, 0.26, 0.09, 0.04)()
  const [nose, fins] = [cone(FX.tomato, 0.05, 0.1)(), cone(FX.tomato, 0.1, 0.1, 4)()]
  nose.position.y = 0.23
  root.add(nose, fins)
  return root
}

const civilization = () => {
  const move = film(
    [
      [chin, 1.3],
      [palmUp, 1.5],
      [deal, 0.6],
      [armsUp, 1.6],
    ],
    () => [sway(0.3, 0.04)],
  )
  return game(
    move,
    world([FX.ink, FX.water], FX.waterDeep, FX.sky, [
      ['stars', FX.white, 0.5],
      ['sea', FX.waterDeep, 0.3],
      ['castle', FX.cream, 0.4],
      ['palms', FX.leaf, 0.24],
    ]),
    (h) => {
      h.text(`TURN ${h.count(1, 500, 0.08, 0.75)}`, 4, 10, 7, FX.white)
      const year = h.count(-4000, 2050, 0.08, 0.75)
      h.text(`${Math.abs(year)} ${year < 0 ? 'BC' : 'AD'}`, 97, 10, 6.5, FX.creamShade, 'right')
      if (h.p < move.at(3)) h.text('one more turn', 97, 56, 3.4, FX.lemon, 'right')
      h.banner('SCIENCE VICTORY', move.at(3), 0.97, FX.sky)
    },
    [
      held(voxel(ART['game-civilization'], 0.24), 'right', twirl(0.35), {
        hold: 'upright',
        offset: [0, 0.16, 0.02],
        from: move.at(1) - 0.05,
        to: move.left(1),
      }),
      ...[FX.leaf, FX.seed, FX.leafDeep, FX.creamShade, FX.leaf].map((color, i) =>
        thing(hexTile(color), [-0.44 + i * 0.22, 0.01, [0.1, 0.36, 0.46, 0.36, 0.1][i]], drop(1.2 + i * 0.5, 0.3, 0.4)),
      ),
      thing(house(FX.cream, FX.tomato, 0.12), [-0.44, 0.05, 0.1], drop(2.4, 0.3)),
      thing(cone(FX.gold, 0.09, 0.14, 4), [-0.22, 0.05, 0.36], drop(3.1, 0.3)),
      thing(tree(FX.leafDeep, FX.wood, 0.2), [0.22, 0.05, 0.36], drop(3.8, 0.3)),
      thing(
        rocket,
        [0.44, 0.05, 0.1],
        together(drop(4.3, 0.3), (root, { time }) => {
          root.position.y += Math.max(0, time - move.second(3)) ** 2 * 0.5
        }),
      ),
    ],
    {
      emitters: [
        {
          ...air('glow', [FX.flameCore, FX.orange], -0.4, 40, [0.03, 0.08], true),
          at: [0.44, 0.15, 0.1],
          spread: [0.02, 0.05, 0.02],
          from: move.at(3),
          to: move.at(3) + 0.15,
        },
        win(move.at(3), [FX.sky, FX.white]),
      ],
    },
  )
}

const clashOfClans = () => {
  const move = film(
    [
      [deal, 0.7],
      [pointFar, 1.2],
      [armsUp, 0.4],
      [fistUp, 1.8],
    ],
    () => [bounce(1.3, 0.9)],
  )
  const raid = move.second(1)
  const barbarian = figure({ skin: FX.dough, shirt: FX.dough, pants: FX.wood, top: FX.gold, size: 0.34 })
  return game(
    move,
    world([FX.sky, FX.husk], FX.leaf, FX.orange, [
      ['trees', FX.leafDeep, 0.5],
      ['bricks', FX.steelDeep, 0.22],
    ]),
    (h) => {
      h.bar(60, 6, 36, 4.4, h.ramp(0.1, 0.8), FX.gold)
      h.bar(60, 13, 36, 4.4, h.ramp(0.15, 0.9), FX.violet)
      h.pixels(ART['game-clash-of-clans'], 13, 13, 18)
      h.stars(74, 60, Math.floor(h.ramp(raid / move.seconds, move.at(3)) * 3), 3)
      h.text(`${h.count(0, 100, raid / move.seconds, move.at(3))}%`, 83, 70, 7, FX.white, 'center')
      h.banner('3 STARS RAID', move.at(3), 0.97)
    },
    [
      ...[0, 1, 2, 3].map((i) =>
        thing(
          barbarian,
          [-0.46 + i * 0.12, 0, 0.44 - Math.abs(i - 1) * 0.12],
          together(drop(1.4 + i * 0.25, 0.8, 0.5), entering(raid, -0.12, 1.6), hopping(0.07, 2.4, i / 4)),
        ),
      ),
      foe(tower(FX.steel, FX.orange, 0.6), 0.44, -0.2, 0.6, raid + 1),
      foe(house(FX.cream, FX.orange, 0.24), 0.42, 0.14, 0.6, move.second(3) - 0.1),
      ...raining(
        [coin(FX.gold), coin(FX.pink)],
        [
          [0.4, 0.2],
          [-0.4, 0.1],
          [0.28, 0.35],
          [-0.3, 0.3],
        ],
        1.8,
      ).map((prop) => ({ ...prop, from: move.at(3) })),
    ],
    {
      emitters: [
        pop('puff', [FX.creamShade], [0.44, 0.1, 0], (raid + 1.3) / move.seconds, 24, [0.05, 0.12], false),
        pop('puff', [FX.creamShade], [0.42, 0.1, 0.2], move.at(3), 24, [0.05, 0.12], false),
        win(move.at(3)),
      ],
    },
  )
}

export const STRATEGY_GAMES = {
  'game-starcraft': starcraft(),
  'game-age-of-empires': ageOfEmpires(),
  'game-civilization': civilization(),
  'game-clash-of-clans': clashOfClans(),
}
