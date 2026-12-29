/** Blocks, farms, islands and houses: worlds she makes herself. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, sway } from './game-film'
import { air, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, drop, entering, felled, hopping, struck, throb, together, twirl } from './game-motions'
import { chop, overhead, swingBack, swingThrough } from './game-poses-combat'
import { armsUp, fistUp, palmHigh, palmUp, release, toolDown, toolUp, windup } from './game-poses-play'
import { critter, figure } from './models-creatures'
import { block, campfire, slab, tree } from './models-gear'
import { gem } from './models-things'
import { axe, blockPick, hammer } from './models-weapons'

const pixelGrass = voxel(ART['game-minecraft'], 0.26, 9)

const minecraft = () => {
  const move = film(
    [
      [toolUp, 0.3],
      [toolDown, 0.12],
      [toolUp, 0.15],
      [toolDown, 0.2],
      [palmHigh, 1],
      [armsUp, 1.6],
    ],
    () => [bounce(1, 0.5)],
  )
  const hits = [move.second(1), move.second(3)]
  const hiss = move.second(5)
  return game(
    move,
    world([FX.sky, FX.waterLight], FX.leaf, FX.leaf, [
      ['clouds', FX.white, 0.4],
      ['blocks', FX.wood, 0.5],
    ]),
    (h) => {
      h.hearts(4, 9, 8, 10, 4.4)
      h.slots(66, 60, 9, [ART['game-minecraft'], ART['game-rust'], ART['game-terraria']], Math.floor(h.p * 3))
      h.bar(4, 15, 46, 2.4, h.ramp(0.1, 0.8), FX.mint)
      h.banner('DIAMONDS!', move.at(4), move.at(5) + 0.02, FX.sky)
      h.banner('ACHIEVEMENT GET', move.at(5) + 0.02, 0.97, FX.lemon)
    },
    [
      held(blockPick(FX.sky, FX.wood), 'right', undefined, { to: move.left(3) }),
      thing(pixelGrass, [-0.34, 0.13, 0.3], struck(hits), { to: move.at(3) + 0.02 }),
      thing(pixelGrass, [0.42, 0.13, -0.1]),
      thing(pixelGrass, [0.42, 0.39, -0.1], drop(1.6, 0.3, 0.3)),
      held(gem(FX.sky, 0.06), 'right', together(twirl(0.5), bob()), {
        hold: 'upright',
        offset: [0, 0.12, 0.03],
        from: move.at(4) - 0.04,
        to: move.left(4),
      }),
      thing(
        figure({ skin: FX.leaf, shirt: FX.leaf, pants: FX.leafDeep, size: 0.56 }),
        [-0.42, 0, 0],
        together(entering(hiss - 1.2, -0.2), throb(0.03, 2)),
        { to: move.at(5) + 0.08 },
      ),
      thing(critter(FX.pink, { size: 0.11 }), [0.38, 0, 0.22], hopping(0.05, 1.2)),
    ],
    {
      emitters: [
        ...hits.map((at) =>
          pop('petal', [FX.wood, FX.leaf], [-0.33, 0.25, 0.36], at / move.seconds, 26, [0.03, 0.06], false),
        ),
        pop('puff', [FX.white, FX.leaf], [-0.42, 0.3, 0], move.at(5) + 0.08, 40, [0.06, 0.14], false),
        pop('star', [FX.lemon, FX.mint], [0, 1.45, 0.1], move.at(5) + 0.03, 30),
      ],
    },
  )
}

const roblox = () => {
  const leaps: Leap[] = [
    [1.9, 0.18, 0.7],
    [3.1, 0.18, 0.7],
  ]
  const move = film(
    [
      [armsUp, 0.3],
      [fistUp, 0.7],
      [armsUp, 0.5],
      [fistUp, 1.9],
    ],
    () => [leapLegs(leaps), bounce(1.5, 0.9)],
    jumper(leaps),
  )
  const step = (color: string, x: number, y: number, at: number) =>
    thing(block(color, 0.24, 0.08, 0.2, 0.01), [x, y, -0.05], drop(at, 0.4, 0.3))
  return game(
    move,
    world([FX.water, FX.sky], FX.tomato, FX.tomato, [
      ['clouds', FX.white, 0.5],
      ['blocks', FX.steel, 0.36],
    ]),
    (h) => {
      h.pixels(ART['game-roblox'], 13, 13, 18)
      h.text(`STAGE ${1 + h.count(0, 99, 0.1, 0.75)}`, 97, 10, 7, FX.white, 'right')
      if (h.t > leaps[0][0] && h.t < 2.9) h.text('OOF', 84, 60, 9, FX.white, 'center')
      h.banner('OBBY CLEARED', move.at(3), 0.97, FX.mint)
    },
    [
      step(FX.tomato, -0.44, 0.1, 1),
      step(FX.lemon, -0.44, 0.4, 1.5),
      step(FX.mint, 0.44, 0.7, 2),
      step(FX.violet, 0.44, 0.35, 2.5),
      thing(
        figure({ skin: FX.lemon, shirt: FX.water, pants: FX.leaf, size: 0.4 }),
        [-0.44, 0.48, -0.05],
        together(drop(1.9, 0.5), hopping(0.1, 1.6)),
      ),
      thing(
        figure({ skin: FX.lemon, shirt: FX.pink, pants: FX.violet, top: FX.wood, size: 0.4 }),
        [0.44, 0.78, -0.05],
        together(drop(2.5, 0.5), hopping(0.1, 1.6, 0.5)),
      ),
    ],
    {
      emitters: [
        pop('paper', [FX.tomato, FX.lemon, FX.mint, FX.water], [0, 1.6, 0.1], move.at(3), 90, [0.03, 0.06], false),
      ],
    },
  )
}

const eyeball = () => {
  const root = critter(FX.white, { size: 0.15 })()
  const iris = critter(FX.tomato, { size: 0.09, eyes: FX.ink, angry: true })()
  iris.position.set(0, 0.05, 0.1)
  root.add(iris)
  return root
}

const terraria = () => {
  const move = film(
    [
      [swingBack, 0.4],
      [swingThrough, 0.2],
      [swingBack, 0.25],
      [swingThrough, 0.3],
      [palmUp, 1.9],
    ],
    () => [bounce(1, 0.6)],
  )
  const hits = [move.second(1), move.second(3)]
  const felling = move.second(3)
  return game(
    move,
    world([FX.violetDeep, FX.pink], FX.leaf, FX.mint, [
      ['stars', FX.white, 0.4],
      ['hills', FX.leafDeep, 0.5],
      ['blocks', FX.wood, 0.3],
    ]),
    (h) => {
      h.hearts(52, 9, 9, 10, 4)
      h.slots(4, 6, 8, [ART['game-terraria'], ART['game-rust'], ART['game-minecraft']], h.p > move.at(4) ? 1 : 0)
      h.float('12', hits[0], 84, 74, 8, FX.orange)
      h.float('24', hits[1], 84, 74, 10, FX.orange)
      h.banner('BOSS DEFEATED', move.at(4), 0.97, FX.violet)
    },
    [
      held(axe(FX.orange, FX.wood, false, 0.42), 'right', undefined, { to: move.left(3) }),
      thing(tree(FX.leaf, FX.wood, 0.8), [-0.44, 0, -0.1], together(struck(hits), felled(felling))),
      thing(eyeball, [0.42, 0.85, -0.1], together(bob(0.08, 0.7), struck(hits, 0.04)), { to: move.at(4) }),
      foe(critter(FX.sky, { size: 0.12 }), 0.4, 0.15, 0.8, felling, 0.13),
      held(voxel(ART['game-terraria'], 0.2), 'right', twirl(0.3), {
        hold: 'upright',
        offset: [0, 0.14, 0.02],
        from: move.at(4) - 0.03,
      }),
    ],
    {
      emitters: [
        air('glow', [FX.lemon, FX.mint], 0.1, 8, [0.012, 0.025], true),
        pop('drop', [FX.tomato, FX.tomatoDeep], [0.42, 0.85, 0], move.at(4) - 0.04, 40, [0.03, 0.06], false),
        win(move.at(4)),
      ],
    },
  )
}

const rust = () => {
  const move = film(
    [
      [windup, 0.4],
      [release, 0.2],
      [windup, 0.2],
      [release, 0.3],
      [overhead, 0.3],
      [chop, 0.5],
      [fistUp, 1.4],
    ],
    () => [sway(0.5, 0.05)],
  )
  const hits = [move.second(1), move.second(3)]
  const base = move.second(5)
  return game(
    move,
    world([FX.steel, FX.dough], FX.crust, FX.tomato, [
      ['peaks', FX.wood, 0.5],
      ['pines', FX.leafDeep, 0.36],
      ['dunes', FX.crust, 0.2],
    ]),
    (h) => {
      h.bar(70, 8, 26, 3.6, 0.8, FX.leaf)
      h.bar(70, 14, 26, 3.6, 0.5, FX.water)
      h.text(`WOOD ${h.count(0, 1000, 0.15, 0.6)}`, 4, 10, 6, FX.dough)
      h.pixels(ART['game-rust'], 14, 60, 17)
      h.banner('BASE BUILT', move.at(6), 0.97, FX.orange)
    },
    [
      held(axe(FX.steelDeep, FX.wood, false, 0.36), 'right', undefined, { to: move.left(3) }),
      thing(tree(FX.leafDeep, FX.wood, 0.75), [0.42, 0, 0.05], together(struck(hits), felled(hits[1])), {
        to: move.at(4) + 0.03,
      }),
      held(hammer(FX.wood, FX.steel, 0.7), 'right', undefined, { from: move.at(4) - 0.04, to: move.left(5) }),
      thing(slab(FX.dough, FX.wood, 0.36, 0.46), [0.42, 0, 0], drop(base, 0.4, 0.25)),
      thing(slab(FX.steelDeep, FX.wood, 0.36, 0.46), [-0.42, 0, 0], drop(base + 0.4, 0.4, 0.25)),
      thing(campfire, [-0.36, 0, 0.32], undefined, { from: 0.12 }),
    ],
    {
      emitters: [
        ...hits.map((at) =>
          pop('petal', [FX.dough, FX.wood], [0.36, 0.45, 0.1], at / move.seconds, 26, [0.03, 0.06], false),
        ),
        {
          ...air('glow', [FX.orange, FX.seed], 0.4, 10, [0.01, 0.025], true),
          at: [-0.36, 0.3, 0.32],
          spread: [0.05, 0.1, 0.05],
        },
      ],
    },
  )
}

export const BUILD_GAMES = {
  'game-minecraft': minecraft(),
  'game-roblox': roblox(),
  'game-terraria': terraria(),
  'game-rust': rust(),
}
