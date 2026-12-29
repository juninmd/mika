/** Quiet places: a farm, an island, a doll's house, a valley of pets. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, sway } from './game-film'
import { air, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { between, bob, flapping, hopping, shot, throb, together, twirl } from './game-motions'
import { armsUp, carry, hug, lift, palmHigh, palmUp, release, scared, toolDown, windup } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { block, campfire, crop, tree } from './models-gear'
import { gem } from './models-things'
import { wand } from './models-weapons'

const cake = () => {
  const root = block(FX.cream, 0.22, 0.1, 0.18, 0.03)()
  const [top, light] = [block(FX.pink, 0.23, 0.035, 0.19, 0.015)(), orb(0.025, FX.orange, FX.seed)()]
  top.position.y = 0.09
  light.position.y = 0.17
  root.add(top, light)
  return root
}

const theSims = () => {
  const move = film(
    [
      [palmHigh, 1.2],
      [scared, 1],
      [carry, 0.9],
      [armsUp, 1.6],
    ],
    () => [sway(0.6, 0.07)],
  )
  const fire = move.second(1)
  return game(
    move,
    world([FX.sky, FX.waterLight], FX.leaf, FX.mint, [
      ['clouds', FX.white, 0.4],
      ['houses', FX.waterDeep, 0.6],
      ['trees', FX.leaf, 0.24],
    ]),
    (h) => {
      for (const [i, name] of ['HUNGER', 'FUN', 'SOCIAL'].entries()) {
        h.text(name, 97, 46 + i * 12, 4.4, FX.white, 'right')
        const full = Math.min(1, [0.3, 0.6, 0.45][i] + h.ramp(0.5, 0.85) * 0.7)
        h.bar(74, 49 + i * 12, 23, 3, full, full > 0.6 ? FX.mint : FX.orange)
      }
      h.text(`§${h.count(20000, 50000, 0.6, 0.9)}`, 4, 10, 7, FX.mint)
      if (h.t > fire && h.t < fire + 1.6) h.text('SUL SUL!', 17, 60, 6.5, FX.white, 'center')
      h.banner('ROSEBUD!', move.at(3), 0.97, FX.mint)
    },
    [
      thing(gem(FX.leaf, 0.075), [0, 1.8, 0], together(twirl(0.45), bob(0.015)), { anchor: 'stage' }),
      thing(block(FX.white, 0.28, 0.36, 0.22, 0.02), [0.42, 0, 0]),
      thing(campfire, [0.42, 0.34, 0], together(between(fire - 0.3, move.second(2) + 0.6), throb(0.1, 3))),
      thing(cake, [0, 1.06, 0.36], undefined, { from: move.at(2) - 0.05, to: move.left(2) }),
      thing(
        figure({ shirt: FX.orange, pants: FX.waterDeep, top: FX.wood, size: 0.6 }),
        [-0.43, 0, -0.05],
        hopping(0.04, 1.4),
      ),
    ],
    {
      emitters: [
        pop('heart', [FX.pink, FX.rose], [-0.3, 0.8, 0.1], move.at(2), 14, [0.04, 0.07], false),
        pop('paper', [FX.mint, FX.lemon, FX.leaf], [0, 1.6, 0.1], move.at(3), 70, [0.03, 0.06], false),
      ],
    },
  )
}

const stardew = () => {
  const move = film(
    [
      [toolDown, 0.8],
      [palmUp, 0.8],
      [lift, 1],
      [hug, 1.7],
    ],
    () => [sway(0.5, 0.06), bounce(0.8, 0.4)],
  )
  const grow = move.second(1)
  const row = [-0.44, -0.27, 0.27, 0.44]
  return game(
    move,
    world([FX.sky, FX.cream], FX.wood, FX.husk, [
      ['clouds', FX.white, 0.4],
      ['hills', FX.leaf, 0.46],
      ['houses', FX.tomato, 0.34],
    ]),
    (h) => {
      h.box(66, 5, 31, 17, FX.wood)
      h.text('SPRING 5', 81.5, 9.5, 4.8, FX.cream, 'center')
      h.text(`${h.count(500, 9500, 0.5, 0.9)}g`, 81.5, 17, 5.6, FX.gold, 'center')
      h.bar(93, 60, 3, 40, 1 - 0.6 * h.ramp(0.1, 0.8), FX.lemon)
      h.banner('PERFECT HARVEST', move.at(2), 0.97, FX.husk)
    },
    [
      ...row.map((x, i) =>
        thing(
          crop([FX.tomato, FX.white, FX.violet, FX.orange][i]),
          [x, 0, 0.2 + (i % 2) * 0.15],
          (root, { time }) => {
            root.scale.multiplyScalar(0.35 + 0.95 * Math.min(1, Math.max(0, (time - grow - i * 0.15) / 0.7)))
          },
          { to: move.at(2) + 0.02 },
        ),
      ),
      thing(voxel(ART['game-stardew-valley'], 0.3), [0, 1.68, 0.14], bob(0.01), {
        from: move.at(2) - 0.03,
        to: move.left(2),
      }),
      thing(
        critter(FX.white, { size: 0.11, belly: FX.cream, wings: FX.creamShade }),
        [-0.42, 0, -0.1],
        together(hopping(0.05, 1.8), flapping(3)),
      ),
      thing(critter(FX.wood, { size: 0.13, ears: 'long' }), [0.42, 0, -0.1], hopping(0.05, 1.3)),
      thing(critter(FX.white, { size: 0.1, wings: FX.creamShade }), [0, 1.02, 0.28], undefined, {
        from: move.at(3) - 0.03,
      }),
    ],
    {
      emitters: [
        {
          ...air('drop', [FX.water, FX.sky], -0.7, 40, [0.015, 0.03]),
          at: [0, 0.8, 0.35],
          spread: [0.45, 0.05, 0.05],
          from: 0.12,
          to: move.at(1),
        },
        pop('heart', [FX.pink, FX.rose], [0, 1.4, 0.15], move.at(3), 24, [0.04, 0.07], false),
      ],
    },
  )
}

const rod = () => {
  const root = wand(FX.steel)()
  root.scale.set(1.2, 1.9, 1.2)
  return block(FX.wood, 0.02, 0.001, 0.02, 0.0005)().add(root)
}

const fish = () => {
  const root = critter(FX.water, { size: 0.11, belly: FX.white })()
  const tail = block(FX.waterDeep, 0.03, 0.17, 0.09, 0.01)()
  tail.position.set(-0.15, 0.02, 0)
  root.scale.set(1.3, 0.9, 0.7)
  root.add(tail)
  return block(FX.water, 0.01, 0.01, 0.01, 0.003)().add(root)
}

const animalCrossing = () => {
  const move = film(
    [
      [windup, 0.4],
      [release, 1.6],
      [lift, 2.1],
      [palmHigh, 1],
    ],
    () => [bounce(1, 0.7)],
  )
  const bite = move.second(1) + 1.1
  const catching = move.at(2)
  return game(
    move,
    world([FX.water, FX.waterLight], FX.dough, FX.mint, [
      ['clouds', FX.white, 0.5],
      ['sea', FX.water, 0.4],
      ['palms', FX.leaf, 0.5],
    ]),
    (h) => {
      h.pixels(ART['game-animal-crossing'], 13, 13, 18)
      h.text(`${h.count(1200, 14200, 0.55, 0.9)}`, 97, 10, 7, FX.lemon, 'right')
      if (h.t > bite && h.t < bite + 0.8) h.text('!', 84, 74, 18, FX.tomato, 'center')
      h.banner('I CAUGHT A FISH!', catching, 0.97, FX.mint)
    },
    [
      held(rod, 'right', undefined, { to: move.left(1) }),
      thing(
        orb(0.035, FX.tomato),
        [0.42, 0.12, 0.2],
        together(between(move.second(1) + 0.2, bite + 0.6), bob(0.02, 1.4), (root, { time }) => {
          if (time > bite) root.position.y -= 0.05
        }),
      ),
      thing(fish, [0, 1.68, 0.14], together(twirl(0.25), throb(0.03, 2)), { from: catching - 0.03, to: move.left(2) }),
      thing(critter(FX.wood, { size: 0.15, ears: 'round', belly: FX.cream }), [-0.42, 0, 0], hopping(0.05, 1.3)),
      thing(tree(FX.leaf, FX.wood, 0.6), [0.44, 0, -0.3]),
    ],
    {
      emitters: [
        pop('drop', [FX.water, FX.white], [0.42, 0.12, 0.2], bite / move.seconds, 26, [0.02, 0.05], false),
        win(catching, [FX.mint, FX.white, FX.lemon]),
      ],
    },
  )
}

const palworld = () => {
  const move = film(
    [
      [windup, 0.6],
      [release, 1.7],
      [hug, 1.9],
    ],
    () => [bounce(1, 0.7)],
  )
  const thrown = move.second(1) - 0.12
  const caught = thrown + 0.5
  const ball = voxel(ART['game-palworld'], 0.15, 5)
  return game(
    move,
    world([FX.water, FX.mint], FX.leaf, FX.sky, [
      ['clouds', FX.white, 0.5],
      ['trees', FX.pink, 0.5],
      ['hills', FX.leaf, 0.28],
    ]),
    (h) => {
      h.bar(4, 8, 34, 4, 0.9, FX.mint)
      h.text('PALS', 97, 9, 5, FX.white, 'right')
      h.text(`${h.t > caught + 1 ? 112 : 111}`, 97, 18, 8, FX.sky, 'right')
      if (h.t > caught && h.t < caught + 1.4)
        h.text(`${Math.min(100, Math.round((h.t - caught) * 90))}%`, 84, 74, 9, FX.lemon, 'center')
      h.banner('CAUGHT!', move.at(2), 0.97, FX.sky)
    },
    [
      held(ball, 'right', undefined, { hold: 'upright', to: thrown / move.seconds }),
      thing(ball, [0, 0, 0], shot([thrown], [-0.05, 1.28, 0.45], [0.4, 0.16, 0.12], 0.5, 0.2)),
      thing(ball, [0.4, 0.09, 0.12], together(between(caught, move.second(2)), throb(0.12, 2.4))),
      foe(critter(FX.waterLight, { size: 0.16, ears: 'pointy', belly: FX.white }), 0.4, 0.05, 0.8, caught, 0.1),
      thing(critter(FX.waterLight, { size: 0.13, ears: 'pointy', belly: FX.white }), [0, 0.98, 0.27], undefined, {
        from: move.at(2) - 0.03,
      }),
      thing(critter(FX.cream, { size: 0.15, ears: 'round' }), [-0.42, 0, 0.05], hopping(0.06, 1.3)),
    ],
    {
      emitters: [
        pop('gleam', [FX.sky, FX.white], [0.4, 0.25, 0.15], caught / move.seconds, 40, [0.05, 0.11]),
        pop('heart', [FX.pink, FX.rose], [0, 1.4, 0.15], move.at(2), 24, [0.04, 0.07], false),
      ],
    },
  )
}

export const COZY_GAMES = {
  'game-the-sims': theSims(),
  'game-stardew-valley': stardew(),
  'game-animal-crossing': animalCrossing(),
  'game-palworld': palworld(),
}
