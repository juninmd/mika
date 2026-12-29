/** Tombs, mansions and a mountain of legends. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, lookAround, pirouette, recoil } from './game-film'
import { air, every, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { flashing, swungOpen, throb, twirl } from './game-motions'
import { aimPistol, dualUp, sideArm, staffUp, swingBack, swingThrough, staff as withStaff } from './game-poses-combat'
import { palmHigh, palmUp, pointFar, scared } from './game-poses-play'
import { critter, figure } from './models-creatures'
import { block, slab } from './models-gear'
import { pistol } from './models-guns'

const tombRaider = () => {
  const move = film(
    [
      [dualUp, 0.4],
      [aimPistol, 1.6],
      [pointFar, 0.7],
      [palmHigh, 2],
    ],
    () => [recoil(every(2.6, 3.7, 0.22)), bounce(0.8, 0.5)],
  )
  const shots = every(2.6, 3.7, 0.22)
  const found = move.at(3)
  return game(
    move,
    world([FX.leafDeep, FX.seed], FX.wood, FX.goldDeep, [
      ['ruins', FX.crust, 0.75],
      ['palms', FX.leafDeep, 0.6],
      ['bricks', FX.wood, 0.2],
    ]),
    (h) => {
      h.bar(4, 8, 34, 4, 0.8, FX.tomato)
      h.text(`${h.count(0, 3, 0.3, 0.8)}/3 RELICS`, 97, 10, 5.6, FX.lemon, 'right')
      h.banner('TREASURE FOUND', found, 0.97)
    },
    [
      held(pistol(FX.steelDeep, FX.wood), 'right', flashing(shots), { to: move.left(1) }),
      held(pistol(FX.steelDeep, FX.wood), 'left', undefined, { to: move.left(1) }),
      foe(
        critter(FX.soot, { size: 0.12, ears: 'pointy', eyes: FX.tomato, wings: FX.ink }),
        0.42,
        0.05,
        0.9,
        shots[2],
        0.14,
      ),
      foe(
        critter(FX.orange, { size: 0.17, ears: 'round', eyes: FX.ink, belly: FX.cream, angry: true }),
        0.42,
        0,
        2.7,
        shots.at(-1),
        0.08,
      ),
      held(voxel(ART['game-tomb-raider'], 0.26, 4), 'right', twirl(0.35), {
        hold: 'upright',
        offset: [0, 0.16, 0.02],
        from: found - 0.03,
      }),
      thing(block(FX.crust, 0.26, 0.42, 0.22, 0.02), [-0.42, 0, 0]),
      thing(voxel(ART['game-tomb-raider'], 0.24, 4), [-0.42, 0.55, 0], throb(0.03), { to: found - 0.03 }),
    ],
    {
      emitters: [
        air('glow', [FX.seed], 0.06, 10, [0.012, 0.025], true),
        pop('gleam', [FX.gold, FX.white], [-0.4, 1.4, 0.2], found, 40, [0.05, 0.12]),
        win(found),
      ],
    },
  )
}

const zombie = figure({ skin: FX.huskShade, shirt: FX.steelDeep, pants: FX.wood, reach: true, size: 0.66 })

const residentEvil = () => {
  const move = film(
    [
      [sideArm, 0.7],
      [scared, 0.7],
      [aimPistol, 1.5],
      [palmUp, 1.5],
    ],
    () => [lookAround(0.3, 0.5), recoil([4.3, 4.7, 5.1])],
  )
  const shots = [0.1, 0.5, 0.9].map((wait) => move.second(2) + wait)
  const heal = move.at(3)
  return game(
    move,
    world([FX.ink, FX.tomatoDeep], FX.soot, FX.tomato, [
      ['castle', FX.ink, 0.8],
      ['graves', FX.soot, 0.24],
    ]),
    (h) => {
      h.bar(4, 8, 36, 4, h.p > heal ? 1 : 0.3, h.p > heal ? FX.leaf : FX.tomato)
      h.text(h.p > heal ? 'FINE' : 'DANGER', 97, 10, 7, h.p > heal ? FX.mint : FX.tomato, 'right')
      h.text(`${15 - shots.filter((at) => h.t > at).length}/60`, 97, 62, 7, FX.white, 'right')
      h.banner('YOU SURVIVED', heal, 0.97, FX.tomato)
    },
    [
      held(pistol(FX.ink, FX.steel), 'right', flashing(shots), { to: move.left(2) }),
      thing(slab(FX.wood, FX.coffee, 0.34, 0.8), [0.42, 0, -0.32], swungOpen(1.4)),
      foe(zombie, 0.42, -0.05, 1.6, shots[2], 0.02),
      foe(zombie, -0.43, -0.1, 2.2, shots[1], 0.02),
      held(voxel(ART['game-resident-evil'], 0.24), 'right', twirl(0.3), {
        hold: 'upright',
        offset: [0, 0.15, 0.02],
        from: heal - 0.03,
      }),
    ],
    {
      emitters: [
        ...[shots[1], shots[2]].map((at, i) =>
          pop('drop', [FX.leafDeep, FX.leaf], [i ? 0.4 : -0.4, 0.55, 0], at / move.seconds, 24, [0.02, 0.05], false),
        ),
        { ...air('gleam', [FX.mint, FX.leaf], 0.6, 40, [0.03, 0.07], true), from: heal, to: heal + 0.15 },
      ],
    },
  )
}

/** Tombs, mansions, haunted houses and a mountain of legends. */

/** 0 to 1 and back over the span. */
const throbUp = (t: number) => (t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI) ** 2)

const goldStaff = () => {
  const root = block(FX.tomatoDeep, 0.035, 1.2, 0.035, 0.016)()
  root.children[0].position.y = 0.12
  for (const y of [-0.42, 0.66]) {
    const cap = block(FX.gold, 0.05, 0.14, 0.05, 0.02)()
    cap.position.y = y - 0.07
    root.add(cap)
  }
  return root
}

const cloudlet = () => {
  const root = block(FX.white, 0.5, 0.08, 0.3, 0.04)()
  for (const [x, size] of [
    [-0.24, 0.12],
    [0.24, 0.13],
    [0, 0.1],
  ] as const) {
    const puff = block(FX.white, size * 1.7, size * 1.3, size * 1.4, size * 0.6)()
    puff.position.set(x, 0, 0.08)
    root.add(puff)
  }
  return root
}

const wukong = () => {
  const move = film(
    [
      [withStaff, 0.7],
      [swingBack, 0.3],
      [swingThrough, 0.4],
      [staffUp, 0.8],
      [withStaff, 1.5],
    ],
    () => [bounce(0.9, 0.6)],
    (t, second) => ({
      spin: pirouette(t, second(3) - 0.2, 0.9) + pirouette(t, second(3) + 0.8, 0.9),
      lift: 0.16 * throbUp((t - second(3)) / 2),
    }),
  )
  const hit = move.second(2)
  const rage = move.second(3) + 0.7
  return game(
    move,
    world([FX.orange, FX.cream], FX.storm, FX.gold, [
      ['sun', FX.tomato, 0.7],
      ['peaks', FX.steelDeep, 0.6],
      ['clouds', FX.cream, 0.4],
      ['pines', FX.leafDeep, 0.26],
    ]),
    (h) => {
      h.pixels(ART['game-black-myth-wukong'], 13, 13, 18)
      h.bar(24, 8, 34, 3.4, 0.8, FX.white)
      h.bar(24, 13, 28, 3, 1 - h.ramp(0.2, 0.7) * 0.6, FX.water)
      h.bar(
        20,
        120,
        60,
        3.4,
        1 -
          0.35 * h.ramp(hit / move.seconds, hit / move.seconds + 0.03) -
          0.65 * h.ramp(rage / move.seconds, rage / move.seconds + 0.03),
        FX.tomato,
      )
      h.banner('YAOGUAI SLAIN', move.at(4), 0.97)
    },
    [
      held(goldStaff, 'right'),
      foe(
        critter(FX.steelDeep, { size: 0.24, ears: 'pointy', eyes: FX.lemon, belly: FX.steel, angry: true }),
        0.38,
        -0.1,
        0.8,
        rage,
        0.05,
      ),
      thing(cloudlet, [0, 0.02, 0.05], (root, { time }) => {
        const share = Math.max(0.001, throbUp((time - move.second(3)) / 2))
        root.scale.setScalar(share)
        root.position.y += 0.1 * share
      }),
    ],
    {
      emitters: [
        air('petal', [FX.cream, FX.gold], -0.2, 12, [0.02, 0.045]),
        pop('star', [FX.gold, FX.white], [0.38, 0.45, 0.1], hit / move.seconds, 34),
        pop('glow', [FX.gold, FX.flame], [0.38, 0.4, 0.1], rage / move.seconds, 60, [0.06, 0.15]),
        win(move.at(4)),
      ],
    },
  )
}

export const DARK_GAMES = {
  'game-tomb-raider': tombRaider(),
  'game-resident-evil': residentEvil(),
  'game-black-myth-wukong': wukong(),
}
