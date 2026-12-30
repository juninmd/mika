/** Energy weapons, aliens and demons. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, recoil, run, sidestep, sway } from './game-film'
import { air, dust, every, foe, game, held, inBoth, pop, thing, voxel, win, world } from './game-kit'
import { between, bob, drop, entering, flashing, shot, struck, throb, together, twirl } from './game-motions'
import { aimRifle, dualCross, dualDown, dualUp, hipRifle, overhead } from './game-poses-combat'
import { armsUp, fistUp, palmHigh, pointFar, toolDown, toolUp } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { gun, pistol } from './models-guns'
import { crate, gateway, ring } from './models-things'
import { crowbar } from './models-weapons'

const overwatch = () => {
  const move = film(
    [
      [dualUp, 0.5],
      [dualDown, 0.5],
      [dualUp, 0.4],
      [dualCross, 0.7],
      [armsUp, 1.2],
    ],
    () => [bounce(1.1, 0.7), sway(0.9, 0.05)],
    (t) => ({
      x: sidestep(t, [
        [2.2, 3.1, 0.24],
        [3.7, 4.6, -0.24],
      ]),
    }),
  )
  const fire = every(move.second(3) - 0.2, move.second(3) + 0.8, 0.12)
  return game(
    move,
    world([FX.water, FX.waterLight], FX.steel, FX.orange, [
      ['clouds', FX.white, 0.5],
      ['city', FX.steel, 0.55],
      ['houses', FX.orange, 0.25],
    ]),
    (h) => {
      const ready = h.p > 0.6
      h.disc(83, 60, 10, FX.ink)
      h.disc(83, 60, 8.6, ready ? FX.water : FX.steelDeep)
      h.text(ready ? 'Q' : `${h.count(40, 100, 0.1, 0.6)}`, 83, 60.5, ready ? 11 : 6.5, FX.white, 'center')
      h.bar(4, 8, 30, 5, 0.75 + 0.25 * h.ramp(0.3, 0.6), FX.white)
      h.bar(40, 8, 56, 4, h.ramp(0.05, 0.85), FX.sky)
      h.banner('PLAY OF THE GAME', move.at(4), 0.96, FX.orange)
    },
    [
      held(pistol(FX.white, FX.orange, 0.2), 'right', flashing(fire)),
      held(pistol(FX.white, FX.orange, 0.2), 'left', flashing(fire), { tilt: [0, Math.PI, 0] }),
      thing(voxel(ART['game-overwatch'], 0.24), [-0.45, 0.62, -0.2], twirl(0.3)),
      thing(crate(FX.steel, FX.waterDeep, 0.32), [-0.44, 0, -0.2], together(entering(1, -0.15, 5), bob(0.01, 1.2))),
      foe(
        figure({ shirt: FX.violet, pants: FX.ink, top: FX.violetDeep, visor: FX.lemon, size: 0.62 }),
        0.45,
        -0.1,
        1,
        move.second(3) + 0.6,
      ),
    ],
    {
      emitters: [
        air('gleam', [FX.sky, FX.bolt], 0.2, 18, [0.02, 0.05], true),
        win(move.at(4), [FX.orange, FX.white, FX.sky]),
      ],
    },
  )
}

const halo = () => {
  const leaps: Leap[] = [[3.3, 0.16, 0.75]]
  const fire = every(4.4, 5.6, 0.2)
  const move = film(
    [
      [hipRifle, 1.3],
      [aimRifle, 2.2],
      [fistUp, 1.3],
    ],
    () => [leapLegs(leaps), recoil(fire)],
    jumper(leaps),
  )
  return game(
    move,
    world([FX.waterDeep, FX.mint], FX.leaf, FX.mint, [
      ['stars', FX.white, 0.4],
      ['peaks', FX.leafDeep, 0.5],
      ['pines', FX.leaf, 0.26],
    ]),
    (h) => {
      h.bar(26, 8, 48, 4.5, h.t < 4.6 ? 1 - 0.7 * h.ramp(0.3, 0.45) : 0.3 + 0.7 * h.ramp(0.62, 0.8), FX.sky)
      h.radar(15, 62, 11, FX.leafDeep, [FX.tomato, FX.tomato])
      h.text(`${36 - h.count(0, 18, 0.5, 0.7)}`, 95, 10, 8, FX.sky, 'right')
      h.banner('KILLTACULAR', move.at(2), 0.96, FX.mint)
    },
    [
      inBoth(gun({ body: FX.steelDeep, trim: FX.leafDeep, energy: FX.sky, bulk: 1.3 }), flashing(fire), {
        to: move.left(1),
      }),
      // The world she stands on is a ring: it rises behind her into its own sky.
      thing(ring(FX.waterLight, 0.62, 0.02), [0.3, 1.2, -0.56], (root) => root.scale.set(0.34, 1, 0.1)),
      foe(critter(FX.violet, { ears: 'pointy', eyes: FX.mint, angry: true }), 0.45, 0.05, 1, 5.2, 0.09),
      foe(critter(FX.orange, { size: 0.1, ears: 'pointy', angry: true }), -0.45, 0.05, 1.3, 99, 0.1),
      thing(orb(0.05, FX.mint), [0, 0, 0], shot(fire, [0.25, 1.24, 0.42], [0.45, 0.2, 0.05], 0.16)),
    ],
    { emitters: [pop('glow', [FX.sky, FX.violet], [0.45, 0.2, 0.1], 5.3 / move.seconds, 30, [0.04, 0.1])] },
  )
}

const doom = () => {
  const move = film(
    [
      [hipRifle, 1.6],
      [aimRifle, 1],
      [overhead, 0.2],
      [hipRifle, 1.5],
    ],
    () => [run(1, 3, 1.5, 0.75, 0), recoil([4, 4.8], 2.4)],
  )
  const blasts = [move.second(1) + 0.15, move.second(1) + 0.9]
  const rip = move.second(3)
  const demon = (color: string, size: number) => critter(color, { size, ears: 'horns', eyes: FX.lemon, angry: true })
  return game(
    move,
    world(
      [FX.soot, FX.flame],
      FX.tomatoDeep,
      FX.flame,
      [
        ['peaks', FX.tomatoDeep, 0.6],
        ['graves', FX.soot, 0.24],
      ],
      0.14,
      [0.1, 0.36],
    ),
    (h) => {
      h.pixels(ART['game-doom'], 12, 12, 16)
      h.text(`${h.count(100, 66, 0.3, 0.6)}%`, 97, 10, 9, FX.tomato, 'right')
      h.text(`${h.count(50, 44, 0.3, 0.7)}`, 97, 21, 8, FX.lemon, 'right')
      h.banner('RIP AND TEAR', rip / move.seconds, 0.95, FX.flame)
    },
    [
      inBoth(
        gun({ body: FX.steelDeep, trim: FX.wood, bulk: 1.5, mag: 'none', barrel: 0.56 }),
        flashing(blasts, 'flash', 0.34),
      ),
      foe(demon(FX.tomato, 0.16), 0.44, 0, 1.2, blasts[1], 0.08),
      foe(demon(FX.wood, 0.13), -0.44, 0.05, 1.5, rip, 0.1),
      foe(demon(FX.orange, 0.11), 0.3, 0.4, 4.6, rip, 0.1),
    ],
    {
      emitters: [
        air('glow', [FX.flame, FX.orange, FX.seed], 0.45, 26, [0.015, 0.045], true),
        pop('glow', [FX.tomato, FX.flame], [0.44, 0.25, 0.1], blasts[1] / move.seconds, 34, [0.04, 0.09]),
        pop('glow', [FX.tomato, FX.flame], [0.3, 0.2, 0.4], rip / move.seconds, 34, [0.04, 0.09]),
      ],
    },
  )
}

const halfLife = () => {
  const move = film(
    [
      [toolUp, 0.35],
      [toolDown, 0.12],
      [toolUp, 0.2],
      [toolDown, 0.12],
      [toolUp, 0.2],
      [toolDown, 0.3],
      [palmHigh, 1.5],
    ],
    () => [bounce(0.6, 0.4)],
  )
  const hits = [move.second(1), move.second(3), move.second(5)]
  const broken = move.at(5)
  return game(
    move,
    world([FX.storm, FX.steel], FX.steelDeep, FX.orange, [
      ['panels', FX.steelDeep, 0.95],
      ['crates', FX.wood, 0.2],
    ]),
    (h) => {
      h.pixels(ART['game-half-life'], 12, 12, 15)
      h.text('+100', 97, 9, 7, FX.orange, 'right')
      h.text(`|${h.count(0, 45, 0.5, 0.8)}`, 97, 19, 7, FX.orange, 'right')
      h.banner('RISE AND SHINE', move.at(6), 0.96, FX.orange)
    },
    [
      held(crowbar, 'right', undefined, { to: move.left(5) }),
      thing(crate(FX.dough, FX.wood, 0.34), [-0.32, 0, 0.3], struck(hits), { to: broken + 0.02 }),
      held(voxel(ART['game-half-life'], 0.15), 'right', together(bob(0.02), twirl(0.4)), {
        hold: 'upright',
        offset: [0, 0.12, 0.05],
        from: move.at(6) - 0.04,
      }),
      foe(critter(FX.dough, { size: 0.12, eyes: FX.tomato, angry: true }), 0.44, 0.05, 1.4, 99, 0.14),
    ],
    {
      emitters: [
        ...hits.map((at) =>
          pop('petal', [FX.dough, FX.wood], [-0.3, 0.35, 0.35], at / move.seconds, 22, [0.03, 0.07], false),
        ),
        pop('glow', [FX.orange, FX.seed], [-0.3, 0.3, 0.3], broken, 30, [0.03, 0.08]),
      ],
    },
  )
}

const apexLegends = () => {
  const jump: Leap[] = [[4.4, 0.2, 0.85]]
  const fire = every(5.9, 6.8, 0.14)
  const move = film(
    [
      [pointFar, 1.2],
      [hipRifle, 1.2],
      [aimRifle, 1.6],
      [armsUp, 1.2],
    ],
    () => [run(2.6, 4.3, 1.6, 0.8, 0), leapLegs(jump), recoil(fire)],
    jumper(jump),
  )
  return game(
    move,
    world(
      [FX.orange, FX.seed],
      FX.crust,
      FX.tomato,
      [
        ['peaks', FX.tomatoDeep, 0.6],
        ['city', FX.storm, 0.34],
        ['dunes', FX.crust, 0.18],
      ],
      0.16,
      [0.26, 0.52],
    ),
    (h) => {
      h.text(`SQUADS ${h.count(20, 1, 0.1, 0.78)}`, 50, 9, 6.5, FX.white, 'center')
      h.bar(4, 58, 22, 4, 0.9, FX.violet)
      h.bar(4, 65, 22, 4, 0.8, FX.white)
      h.text(`${h.count(28, 4, 0.66, 0.78)}`, 96, 62, 9, FX.orange, 'right')
      h.banner('CHAMPION', move.at(3), 0.96, FX.tomato)
    },
    [
      thing(ring(FX.lemon, 0.09, 0.008), [-0.42, 1.2, 0.05], together(throb(0.25, 1.4), between(1.2, 3)), {
        to: move.at(1),
      }),
      inBoth(gun({ body: FX.tomato, trim: FX.steel, energy: FX.orange, scope: true, barrel: 0.6 }), flashing(fire), {
        from: move.at(1) - 0.05,
        to: move.left(2),
      }),
      thing(gateway(FX.water, FX.waterDeep, 0.8), [-0.42, 0.45, -0.25], together(between(2.6), throb(0.03, 1.2))),
      thing(voxel(ART['game-apex-legends'], 0.28), [0.44, 0.75, -0.2], together(twirl(0.3), drop(1.2, 0.8))),
      foe(figure({ shirt: FX.leafDeep, top: FX.leaf, visor: FX.mint, size: 0.6 }), 0.44, -0.1, 4.8, 6.8),
    ],
    { emitters: [dust(0.26, 0.52, FX.dough), win(move.at(3), [FX.tomato, FX.white])] },
  )
}

export const SCI_FI_GAMES = {
  'game-overwatch': overwatch(),
  'game-halo': halo(),
  'game-doom': doom(),
  'game-half-life': halfLife(),
  'game-apex-legends': apexLegends(),
}
