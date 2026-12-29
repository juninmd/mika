/** Puppets, beans, portals and pocket monsters. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, run, sidestep, sway } from './game-film'
import { foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { between, bob, drop, hopping, path, roll, shot, throb, together } from './game-motions'
import { castUp } from './game-poses-combat'
import { armsUp, carry, fistUp, glide, hug, pointFar, push, release, windup } from './game-poses-play'
import { critter, orb, sphere } from './models-creatures'
import { block, slab } from './models-gear'
import { gateway } from './models-things'

const humanFallFlat = () => {
  const move = film(
    [
      [glide, 0.9],
      [push, 2],
      [glide, 0.7],
      [armsUp, 1.5],
    ],
    () => [sway(1.1, 0.17), bounce(0.9, 0.8)],
  )
  const pushing = move.second(1)
  return game(
    move,
    world([FX.waterLight, FX.white], FX.snowShade, FX.creamShade, [
      ['clouds', FX.white, 0.7],
      ['blocks', FX.steel, 0.36],
    ]),
    (h) => {
      h.text('GRAB  THE  BOX', 50, 10, 6, FX.white, 'center')
      h.pixels(ART['game-human-fall-flat'], 14, 60, 18)
      h.banner('...GOOD ENOUGH', move.at(3), 0.97, FX.white)
    },
    [
      thing(
        slab(FX.orange, FX.crust, 0.3, 0.5),
        [0.44, 0, -0.2],
        path([
          [pushing + 1.6, 0, 0, 0],
          [pushing + 2.2, 0, 0.62, 0],
        ]),
      ),
      thing(
        block(FX.tomato, 0.26, 0.26, 0.26, 0.02),
        [0.05, 0, 0.42],
        path([
          [pushing + 0.3, 0, 0, 0],
          [pushing + 1.8, 0.36, 0, -0.2],
        ]),
      ),
      thing(voxel(ART['game-human-fall-flat'], 0.5, 4), [-0.42, 0.26, 0], (root, { time }) => {
        root.rotation.z = Math.sin(time * 5) * 0.3
        root.position.x += Math.sin(time * 2.4) * 0.03
      }),
    ],
    { emitters: [pop('paper', [FX.orange, FX.sky, FX.white], [0.2, 1.5, 0.1], move.at(3), 60, [0.03, 0.06], false)] },
  )
}

/** Bugs, puppets, beans and pocket monsters. */

const roller = () => {
  const root = block(FX.lemon, 0.14, 0.14, 0.3, 0.06)()
  root.children[0].position.y = 0
  return root
}

const crown = () => {
  const root = block(FX.gold, 0.2, 0.07, 0.2, 0.02)()
  for (let i = 0; i < 4; i++) {
    const tip = orb(0.022, FX.tomato)()
    tip.position.set(i % 2 ? 0.08 : -0.08, 0.09, i < 2 ? 0.08 : -0.08)
    root.add(tip)
  }
  return root
}

const fallGuys = () => {
  const leaps: Leap[] = [
    [2.7, 0.18, 0.7],
    [4.1, 0.18, 0.7],
  ]
  const move = film(
    [
      [armsUp, 0.4],
      [glide, 1.4],
      [armsUp, 0.4],
      [glide, 0.8],
      [fistUp, 1.8],
    ],
    () => [run(1.2, 2.5, 1.6, 0.7, 0.4), leapLegs(leaps), sway(1, 0.1)],
    jumper(leaps),
  )
  const bean = (color: string) => critter(color, { size: 0.15, belly: FX.white })
  return game(
    move,
    world(
      [FX.pink, FX.sky],
      FX.violet,
      FX.lemon,
      [
        ['clouds', FX.white, 0.6],
        ['sweets', FX.mint, 0.4],
        ['grid', FX.rose, 0.16],
      ],
      0.2,
      [0.08, move.at(4)],
    ),
    (h) => {
      h.text(`${h.count(3, 30, 0.1, 0.6)}/30`, 97, 10, 8, FX.white, 'right')
      h.pixels(ART['game-fall-guys'], 12, 12, 17)
      h.banner('QUALIFIED!', move.at(4), 0.97, FX.lemon)
    },
    [
      ...[
        [-0.44, FX.sky],
        [0.44, FX.lemon],
        [0.3, FX.mint],
      ].map(([x, color], i) =>
        thing(bean(color as string), [x as number, 0, [0, 0.05, 0.36][i]], hopping(0.16, 1.9, i / 3)),
      ),
      ...leaps.map(([at]) =>
        thing(
          roller,
          [0, 0.07, 0.3],
          together(
            roll(0.6),
            path([
              [at - 0.8, 0.7, 0, 0],
              [at + 1.4, -0.7, 0, 0],
            ]),
          ),
          { from: (at - 0.8) / move.seconds, to: (at + 1.4) / move.seconds },
        ),
      ),
      thing(crown, [0, 1.62, 0.02], bob(0.006), { anchor: 'stage', from: move.at(4) - 0.02 }),
    ],
    {
      emitters: [
        pop('paper', [FX.pink, FX.lemon, FX.sky, FX.mint], [0, 1.6, 0.1], move.at(4), 100, [0.03, 0.06], false),
      ],
    },
  )
}

const portalGun = () => {
  const root = block(FX.white, 0.075, 0.15, 0.075, 0.034)()
  const [core, tip] = [block(FX.ink, 0.055, 0.05, 0.055, 0.015)(), orb(0.026, FX.sky)()]
  core.position.y = 0.145
  tip.position.y = 0.215
  root.add(core, tip)
  return root
}

const cube = () => {
  const root = block(FX.steel, 0.24, 0.24, 0.24, 0.03)()
  for (const [x, z, turn] of [
    [0, 0.115, 0],
    [0.115, 0, Math.PI / 2],
    [-0.115, 0, Math.PI / 2],
  ] as const) {
    const heart = block(FX.pink, 0.1, 0.1, 0.02, 0.01)()
    heart.position.set(x, 0.07, z)
    heart.rotation.y = turn
    root.add(heart)
  }
  return root
}

const cakeSlice = () => {
  const root = block(FX.coffee, 0.2, 0.12, 0.16, 0.02)()
  const [cream, cherry] = [block(FX.cream, 0.21, 0.03, 0.17, 0.012)(), orb(0.028, FX.cherry, FX.tomato)()]
  cream.position.y = 0.11
  cherry.position.y = 0.165
  root.add(cream, cherry)
  return root
}

const portal = () => {
  const move = film(
    [
      [push, 1],
      [pointFar, 0.8],
      [carry, 1.6],
      [armsUp, 1.4],
    ],
    () => [bounce(0.8, 0.5)],
  )
  const fires = [move.second(0), move.second(1) + 0.2]
  const [left, right] = [-0.42, 0.42]
  const fall = move.second(2) + 0.2
  return game(
    move,
    world([FX.snowShade, FX.white], FX.steel, FX.sky, [['panels', FX.snowShade, 0.95]]),
    (h) => {
      h.text('19', 16, 58, 18, FX.white, 'center')
      if (h.t > fall + 0.6) h.pixels(ART['game-fall-guys'], -50, -50, 1)
      h.banner('THE CAKE IS REAL', move.at(3), 0.97, FX.orange)
    },
    [
      held(portalGun, 'right', undefined, { to: move.left(1) }),
      thing(gateway(FX.sky, FX.waterDeep, 0.7), [left, 0.42, -0.16], between(fires[0] + 0.3, 99)),
      thing(gateway(FX.orange, FX.flame, 0.7), [right, 0.42, -0.16], between(fires[1] + 0.3, 99)),
      ...fires.map((at, i) =>
        thing(
          orb(0.06, i ? FX.orange : FX.sky),
          [0, 0, 0],
          shot([at], [-0.05, 1.25, 0.45], [i ? right : left, 0.45, -0.1], 0.3),
        ),
      ),
      thing(cube, [0, 1.02, 0.36], undefined, { from: move.at(2) - 0.05, to: move.left(2) }),
      thing(cakeSlice, [0.36, 0, 0.3], drop(move.second(3), 0.4)),
    ],
    {
      emitters: [
        ...fires.map((at, i) =>
          pop(
            'glow',
            i ? [FX.orange, FX.seed] : [FX.sky, FX.white],
            [i ? right : left, 0.45, -0.05],
            (at + 0.3) / move.seconds,
            34,
            [0.04, 0.1],
          ),
        ),
        pop('heart', [FX.pink, FX.rose], [0, 1.15, 0.4], move.at(2) + 0.03, 14, [0.04, 0.07], false),
        win(move.at(3), [FX.sky, FX.orange, FX.white]),
      ],
    },
  )
}

const electric = critter(FX.lemon, { size: 0.13, ears: 'long', belly: FX.seed })

const pokemon = () => {
  const move = film(
    [
      [windup, 0.6],
      [release, 0.9],
      [pointFar, 0.8],
      [castUp, 0.7],
      [hug, 1.7],
    ],
    () => [bounce(1, 0.7)],
    (t) => ({ x: sidestep(t, []) }),
  )
  const thrown = move.second(1) - 0.12
  const bolt = move.second(3)
  const ball = sphere(0.075, 'capture')
  return game(
    move,
    world([FX.sky, FX.husk], FX.leaf, FX.tomato, [
      ['clouds', FX.white, 0.5],
      ['hills', FX.leaf, 0.4],
      ['trees', FX.leafDeep, 0.26],
    ]),
    (h) => {
      h.box(58, 5, 39, 13, FX.tomatoDeep)
      h.text('LV 25', 61, 9, 4.6)
      h.bar(61, 12.5, 33, 3, 1 - h.ramp(bolt / move.seconds, bolt / move.seconds + 0.06), FX.leaf)
      if (h.p > move.at(2) && h.p < move.at(4)) h.menu(4, 46, ['THUNDER', 'SURF', 'FLY'], 0, FX.tomatoDeep)
      h.banner('GOTCHA!', move.at(4), 0.97, FX.lemon)
    },
    [
      held(ball, 'right', undefined, { hold: 'upright', offset: [0, 0.05, 0], to: thrown / move.seconds }),
      thing(ball, [0, 0, 0], shot([thrown], [-0.05, 1.28, 0.45], [-0.36, 0.1, 0.25], 0.5, 0.25)),
      thing(electric, [-0.4, 0, 0.2], together(between(thrown + 0.5, move.second(4) - 0.2), hopping(0.08, 1.8))),
      foe(
        critter(FX.wood, { size: 0.16, ears: 'pointy', belly: FX.cream, wings: FX.crust, angry: true }),
        0.42,
        0,
        0.9,
        bolt + 0.35,
        0.06,
      ),
      thing(electric, [0, 0.98, 0.27], undefined, { from: move.at(4) - 0.03 }),
      thing(voxel(ART['game-pokemon'], 0.2), [0.42, 0.12, 0.15], together(between(bolt + 1, 99), throb(0.05))),
    ],
    {
      emitters: [
        pop('glow', [FX.white, FX.tomato], [-0.4, 0.2, 0.2], (thrown + 0.5) / move.seconds, 30, [0.05, 0.12]),
        pop('gleam', [FX.lemon, FX.white, FX.bolt], [0.42, 0.4, 0.05], (bolt + 0.3) / move.seconds, 80, [0.06, 0.16]),
        pop('heart', [FX.pink, FX.rose], [0, 1.4, 0.15], move.at(4), 26, [0.04, 0.07], false),
      ],
    },
  )
}

export const WOBBLY_GAMES = {
  'game-human-fall-flat': humanFallFlat(),
  'game-fall-guys': fallGuys(),
  'game-portal': portal(),
  'game-pokemon': pokemon(),
}
