/** One against one: two life bars and a K.O. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs } from './game-film'
import type { Hud } from './game-hud'
import { air, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { hopping, path, shot, struck, throb, together, twirl } from './game-motions'
import { blast, box, castUp, chargeHip, punchL, punchR, upper } from './game-poses-combat'
import { armsUp, fistUp, hips, release, windup } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { barrel, bomb } from './models-things'
import { hammer } from './models-weapons'

/** The two life bars with the clock between them; hers barely moves. */
const versus = (h: Hud, theirs: number, clock = 99) => {
  h.bar(4, 7, 38, 5, 0.86, FX.lemon)
  h.bar(58, 7, 38, 5, theirs, FX.tomato)
  h.text(`${Math.max(0, clock - Math.floor(h.t * 4))}`, 50, 10, 8, FX.white, 'center')
}

/** What is left after each blow lands. */
const left = (h: Hud, blows: readonly number[]) => 1 - blows.filter((at) => h.t > at).length / blows.length

const sparks = (at: number, seconds: number, y = 0.5, colors: readonly string[] = [FX.lemon, FX.white, FX.orange]) =>
  pop('star', colors, [0.38, y, 0.1], at / seconds, 30, [0.03, 0.07])

const streetFighter = () => {
  const move = film(
    [
      [box, 0.7],
      [chargeHip, 0.7],
      [blast, 0.8],
      [upper, 0.5],
      [fistUp, 1.4],
    ],
    () => [bounce(1.3, 0.8)],
  )
  const wave = move.second(2)
  const rising = move.second(3)
  return game(
    move,
    world([FX.orange, FX.seed], FX.crust, FX.water, [
      ['sun', FX.tomato, 0.6],
      ['houses', FX.waterDeep, 0.5],
      ['pines', FX.leafDeep, 0.3],
    ]),
    (h) => {
      versus(h, left(h, [wave + 0.4, rising]))
      if (h.t > wave - 0.7 && h.t < wave + 0.6) h.text('HA-DO...', 3, 62, 6, FX.sky)
      h.banner('K.O.', rising / move.seconds + 0.02, move.at(4) + 0.03, FX.tomato)
      h.banner('PERFECT', move.at(4) + 0.03, 0.97)
    },
    [
      held(orb(0.09, FX.sky), 'right', throb(0.2, 3), {
        hold: 'upright',
        offset: [0.06, 0, 0.05],
        from: move.at(1) - 0.03,
        to: wave / move.seconds,
      }),
      thing(orb(0.14, FX.sky), [0, 0, 0], shot([wave], [0, 1.15, 0.5], [0.4, 0.6, 0.05], 0.42)),
      foe(
        figure({ shirt: FX.tomato, pants: FX.tomato, top: FX.wood, size: 0.78, reach: true }),
        0.42,
        -0.08,
        0.8,
        rising,
        0.03,
      ),
    ],
    {
      emitters: [
        pop('glow', [FX.sky, FX.white], [0.4, 0.6, 0.1], (wave + 0.4) / move.seconds, 46, [0.05, 0.13]),
        sparks(rising, move.seconds, 0.7),
        win(move.at(4)),
      ],
    },
  )
}

const brazier = () => {
  const root = barrel(FX.steelDeep, FX.goldDeep, 0.22)()
  const fire = orb(0.09, FX.flame, FX.flameCore)()
  fire.position.y = 0.3
  root.add(fire)
  return root
}

const mortalKombat = () => {
  const move = film(
    [
      [box, 0.6],
      [release, 0.7],
      [upper, 0.6],
      [castUp, 0.9],
      [hips, 1.1],
    ],
    () => [bounce(1, 0.6)],
  )
  const [spear, uppercut, finish] = [move.second(1), move.second(2), move.second(3)]
  return game(
    move,
    world([FX.ink, FX.tomatoDeep], FX.soot, FX.flame, [
      ['castle', FX.soot, 0.8],
      ['graves', FX.ink, 0.24],
    ]),
    (h) => {
      versus(h, left(h, [spear, uppercut, finish]))
      h.banner('FINISH THEM!', uppercut / move.seconds + 0.03, finish / move.seconds + 0.03, FX.tomato)
      h.banner('FLAWLESS VICTORY', finish / move.seconds + 0.05, 0.97)
    },
    [
      foe(
        figure({ shirt: FX.lemon, pants: FX.ink, top: FX.ink, visor: FX.lemon, size: 0.8, reach: true }),
        0.42,
        -0.08,
        0.7,
        finish + 0.2,
      ),
      thing(orb(0.13, FX.flame), [0, 0, 0], shot([spear, finish - 0.15], [-0.1, 1.3, 0.45], [0.4, 0.6, 0.05], 0.35)),
      thing(voxel(ART['game-mortal-kombat'], 0.32), [-0.42, 0.75, -0.2], twirl(0.25)),
      ...[-0.44, 0.46].map((x) => thing(brazier, [x, 0, -0.3], throb(0.03, 3))),
    ],
    {
      emitters: [
        air('glow', [FX.flame, FX.orange], 0.4, 14, [0.012, 0.03], true),
        pop('glow', [FX.flameCore, FX.flame], [0.4, 0.6, 0.1], (spear + 0.33) / move.seconds, 40, [0.05, 0.13]),
        sparks(uppercut, move.seconds, 0.7),
        pop(
          'glow',
          [FX.flameCore, FX.flame, FX.tomato],
          [0.4, 0.4, 0.1],
          (finish + 0.2) / move.seconds,
          80,
          [0.07, 0.17],
        ),
      ],
    },
  )
}

const glove = (color: string) => () => {
  const root = orb(0.001, color)()
  const fist = critter(color, { size: 0.085, eyes: color })()
  fist.position.y = -0.09
  root.add(fist)
  return root
}

const tekken = () => {
  const move = film(
    [
      [box, 0.5],
      [punchR, 0.25],
      [punchL, 0.25],
      [punchR, 0.25],
      [upper, 0.6],
      [armsUp, 1.3],
    ],
    () => [bounce(1.6, 0.7)],
  )
  const blows = [1, 2, 3, 4].map(move.second)
  return game(
    move,
    world([FX.violetDeep, FX.orange], FX.steelDeep, FX.tomato, [
      ['city', FX.ink, 0.7],
      ['grid', FX.tomatoDeep, 0.2],
    ]),
    (h) => {
      versus(h, left(h, blows), 60)
      const hits = blows.filter((at) => h.t > at).length
      if (hits) h.text(`${hits * 3} HITS`, 97, 60, 7, FX.lemon, 'right')
      h.banner('K.O.', blows[3] / move.seconds + 0.02, move.at(5), FX.tomato)
      h.banner('YOU WIN', move.at(5), 0.97)
    },
    [
      held(glove(FX.tomato), 'right'),
      held(glove(FX.tomato), 'left'),
      thing(
        figure({ skin: FX.dough, shirt: FX.violetDeep, pants: FX.ink, top: FX.ink, size: 0.8, reach: true }),
        [0.42, 0, -0.08],
        together(struck(blows, 0.05), (root, { time }) => {
          const up = Math.min(1, Math.max(0, (time - blows[3]) / 0.9))
          root.position.y += 4 * up * (1 - up) * 0.35
          root.rotation.z = -up * 1.5
          root.scale.multiplyScalar(time > blows[3] + 1.3 ? 0.001 : 1)
        }),
      ),
    ],
    { emitters: [...blows.map((at) => sparks(at, move.seconds, 0.75, [FX.sky, FX.white, FX.lemon])), win(move.at(5))] },
  )
}

const smash = () => {
  const leaps: Leap[] = [[2.2, 0.2, 0.75]]
  const move = film(
    [
      [armsUp, 0.9],
      [windup, 0.6],
      [release, 0.6],
      [fistUp, 1.7],
    ],
    () => [leapLegs(leaps), bounce(1.4, 0.9)],
    jumper(leaps),
  )
  const hit = move.second(2)
  return game(
    move,
    world([FX.waterDeep, FX.violet], FX.steel, FX.white, [
      ['stars', FX.white, 0.6],
      ['clouds', FX.pink, 0.4],
      ['castle', FX.violetDeep, 0.4],
    ]),
    (h) => {
      h.pixels(ART['game-super-smash-bros'], 13, 12, 17)
      h.text(
        `${h.t > hit ? 148 : h.count(62, 120, 0.1, 0.4)}%`,
        86,
        62,
        11,
        h.t > hit ? FX.tomato : FX.orange,
        'center',
      )
      h.text('12%', 14, 62, 11, FX.white, 'center')
      h.banner('GAME!', move.at(3), 0.97)
    },
    [
      held(hammer(FX.wood, FX.gold, 1.05), 'right', undefined, { from: move.at(0) + 0.14, to: move.left(2) }),
      thing(orb(0.09, FX.mint, FX.lemon), [0, 1.95, 0.1], together(throb(0.1, 2), hopping(0.06, 1)), {
        to: 2.5 / move.seconds,
      }),
      thing(
        critter(FX.leaf, { size: 0.17, ears: 'horns', eyes: FX.lemon, angry: true }),
        [0.42, 0, 0.02],
        together(
          hopping(0.06, 1.7),
          path([
            [hit, 0, 0, 0],
            [hit + 0.7, 0.15, 1.75, -0.4],
          ]),
          (root, { time }) => {
            root.rotation.z = -Math.max(0, time - hit) * 14
            root.scale.multiplyScalar(Math.max(0.001, 1 - Math.max(0, time - hit) * 1.3))
          },
        ),
      ),
      thing(bomb, [-0.42, 0, 0.1], hopping(0.08, 1.4)),
      thing(critter(FX.pink, { size: 0.13 }), [-0.3, 0, 0.3], hopping(0.1, 1.7)),
    ],
    {
      emitters: [
        pop('gleam', [FX.gold, FX.white, FX.sky], [0, 1.95, 0.1], 2.5 / move.seconds, 46, [0.05, 0.11]),
        sparks(hit, move.seconds, 0.4),
        pop('star', [FX.white, FX.tomato], [0.45, 1.75, -0.3], (hit + 0.7) / move.seconds, 34, [0.05, 0.1]),
        win(move.at(3)),
      ],
    },
  )
}

export const FIGHTS_GAMES = {
  'game-street-fighter': streetFighter(),
  'game-mortal-kombat': mortalKombat(),
  'game-tekken': tekken(),
  'game-super-smash-bros': smash(),
}
