/** Rifles, scopes and grenades. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, crouch, film, lookAround, recoil, run, sway } from './game-film'
import { air, around, dust, every, foe, game, held, inBoth, pop, thing, voxel, win, world } from './game-kit'
import { between, bob, drop, entering, flashing, path, shot, together, turned, twirl } from './game-motions'
import { aimRifle, aimScope, castFront, castUp, dualUp, hipRifle, reload, sideArm } from './game-poses-combat'
import { fistUp, release, windup } from './game-poses-play'
import { figure, orb } from './models-creatures'
import { gun, pistol } from './models-guns'
import { bomb, crate, flag, reticle } from './models-things'

const terrorist = figure({ shirt: FX.husk, pants: FX.wood, top: FX.tomato, size: 0.62 })

const counterStrike = () => {
  const shots = [...every(1.7, 2.6, 0.17), ...every(5, 5.8, 0.17)]
  const move = film(
    [
      [aimRifle, 1.7],
      [reload, 0.5],
      [aimRifle, 1.3],
      [fistUp, 1.3],
    ],
    () => [bounce(0.7, 0.5), recoil(shots), crouch(1.4, 3, 0.3)],
  )
  return game(
    move,
    world([FX.sky, FX.cream], FX.dough, FX.orange, [
      ['town', FX.crust, 0.5],
      ['crates', FX.wood, 0.2],
    ]),
    (h) => {
      h.radar(13, 15, 10, FX.steelDeep)
      h.text(`0:${40 - Math.floor(h.t)}`, 50, 9, 8, h.t % 1 > 0.5 ? FX.tomato : FX.white, 'center')
      h.text(`$${h.count(800, 16000, 0.3, 0.85)}`, 97, 9, 6, FX.lemon, 'right')
      h.text(
        `${h.t < 3.4 ? 30 - h.count(0, 24, 0.2, 0.32) : 30 - h.count(0, 22, 0.58, 0.7)}/90`,
        97,
        60,
        7,
        FX.white,
        'right',
      )
      h.text('+100', 4, 60, 7, FX.mint)
      if (h.t > 2.7) h.text('HEADSHOT', 97, 19, 5, FX.tomato, 'right')
      h.banner('ROUND WIN', move.at(3), 0.96, FX.sky)
    },
    [
      inBoth(gun({ mag: 'curved', trim: FX.wood, barrel: 0.62 }), flashing(shots), { to: move.left(2) }),
      foe(terrorist, 0.46, -0.2, 0.9, 2.6),
      foe(figure({ shirt: FX.creamShade, pants: FX.wood, top: FX.ink, size: 0.62 }), 0.44, -0.2, 4, 5.8),
      thing(crate(FX.dough, FX.wood, 0.32), [-0.45, 0, -0.15]),
      thing(bomb, [-0.4, 0, 0.24], flashing(every(0.6, 9, 0.5), 'flash', 0.24)),
    ],
    { emitters: [win(move.at(3), [FX.sky, FX.white])] },
  )
}

const soldier = figure({ shirt: FX.storm, pants: FX.ink, top: FX.soot, visor: FX.tomato, size: 0.6 })

const valorant = () => {
  const move = film(
    [
      [castFront, 0.7],
      [castUp, 0.9],
      [aimRifle, 1.4],
      [dualUp, 1.2],
    ],
    (second) => [sway(0.5), recoil(every(second(2) + 0.2, second(2) + 1.2, 0.18))],
  )
  const shots = every(move.second(2) + 0.2, move.second(2) + 1.2, 0.18)
  return game(
    move,
    world([FX.roseDeep, FX.pink], FX.storm, FX.rose, [
      ['ruins', FX.violetDeep, 0.55],
      ['panels', FX.storm, 0.24],
    ]),
    (h) => {
      h.text('12', 30, 10, 9, FX.mint, 'center')
      h.text('A', 50, 10, 11, FX.white, 'center')
      h.text('12', 70, 10, 9, FX.rose, 'center')
      h.text('150', 5, 122, 8)
      h.text(`${25 - h.count(0, 20, move.at(2), move.left(2))}`, 95, 122, 8, FX.white, 'right')
      h.banner('ACE', move.at(3), 0.96, FX.lemon)
    },
    [
      held(orb(0.075, FX.mint), 'right', bob(0.01), { hold: 'upright', offset: [0, 0.1, 0.02], to: move.left(1) }),
      ...around(orb(0.055, FX.mint), 3, 0.42, 1.05, 0.7, { from: move.at(1), to: move.at(2) }),
      inBoth(gun({ body: FX.rose, trim: FX.ink, energy: FX.lemon, barrel: 0.6 }), flashing(shots), {
        from: move.at(2) - 0.04,
        to: move.left(2),
      }),
      foe(soldier, 0.45, -0.2, 2.6, move.second(2) + 1.2),
      thing(voxel(ART['game-valorant'], 0.34), [-0.45, 0.6, -0.2], together(twirl(0.25), bob(0.03))),
    ],
    { emitters: [air('gleam', [FX.mint, FX.pink], 0.25, 12, [0.02, 0.05], true), win(move.at(3))] },
  )
}

const callOfDuty = () => {
  const move = film(
    [
      [hipRifle, 1.7],
      [windup, 0.15],
      [release, 0.7],
      [aimRifle, 1.6],
    ],
    (second) => [run(1, 3, 1.4, 0.7, 0), recoil(every(second(3) + 0.1, second(3) + 1.3, 0.15)), lookAround(0.15)],
  )
  const [thrown, boom] = [move.second(2) - 0.1, move.second(2) + 0.45]
  const shots = every(move.second(3) + 0.1, move.second(3) + 1.3, 0.15)
  const rifle = gun({ body: FX.leafDeep, scope: true, barrel: 0.6 })
  return game(
    move,
    world(
      [FX.ink, FX.storm],
      FX.steelDeep,
      FX.leafDeep,
      [
        ['stars', FX.bolt],
        ['city', FX.soot, 0.45],
        ['ruins', FX.ink, 0.24],
      ],
      0.12,
      [0.12, 0.36],
    ),
    (h) => {
      h.radar(14, 15, 11, FX.leafDeep, [FX.tomato, FX.tomato, FX.mint])
      h.text(`${30 - h.count(0, 24, 0.74, 0.88)}|240`, 97, 10, 6, FX.white, 'right')
      const points = h.t > boom ? Math.min(6, 1 + Math.floor((h.t - boom) * 1.6)) : 0
      if (points) h.text(`+${points * 100}`, 84, 62, 8, FX.lemon, 'center')
      h.banner('KILLSTREAK', boom / move.seconds, 0.95, FX.orange)
    },
    [
      inBoth(rifle, undefined, { to: move.left(0) }),
      inBoth(rifle, flashing(shots), { from: move.at(3) - 0.05 }),
      held(bomb, 'right', undefined, {
        hold: 'upright',
        offset: [0, -0.06, 0],
        from: move.at(1) - 0.05,
        to: thrown / move.seconds,
      }),
      thing(bomb, [0, 0, 0], shot([thrown], [-0.05, 1.2, 0.4], [0.45, 0.1, -0.1], 0.5, 0.18)),
      thing(crate(FX.leafDeep, FX.leaf, 0.26), [-0.45, 0, 0.1], drop(4.4, 1.5, 0.9)),
      foe(soldier, 0.45, -0.2, 0.8, boom),
      foe(soldier, 0.44, -0.1, boom + 0.9, move.second(3) + 1.2),
    ],
    {
      emitters: [
        pop('glow', [FX.flameCore, FX.flame, FX.orange], [0.45, 0.2, 0], boom / move.seconds, 60, [0.06, 0.16]),
        dust(0.14, 0.36, FX.steel),
      ],
    },
  )
}

const crossfire = () => {
  const hits = [3.3, 6.6]
  const move = film(
    [
      [aimScope, 2.4],
      [reload, 0.4],
      [aimScope, 1.5],
      [sideArm, 1],
    ],
    () => [crouch(1.3, 4, 0.35), recoil(hits, 2.2)],
  )
  const scan = path([
    [1.4, -0.12, 0.3, 0],
    [2.6, 0, 0, 0],
    [4.4, 0, 0, 0],
    [5.4, -0.1, 0.1, 0],
    [6.4, 0, 0, 0],
  ])
  return game(
    move,
    world([FX.waterDeep, FX.waterLight], FX.steel, FX.gold, [
      ['town', FX.steel, 0.55],
      ['crates', FX.waterDeep, 0.22],
    ]),
    (h) => {
      const kills = hits.filter((at) => h.t > at).length
      h.text('BL 7', 4, 10, 7, FX.sky)
      h.text(`GR ${7 + kills}`, 96, 10, 7, FX.orange, 'right')
      h.bar(4, 122, 30, 4, 0.85, FX.mint)
      h.text(`${5 - kills}/20`, 97, 62, 7, FX.white, 'right')
      h.banner('HEADSHOT', hits[0] / move.seconds, (hits[0] + 1.6) / move.seconds, FX.tomato)
      h.banner('DOUBLE KILL', hits[1] / move.seconds, 0.96)
    },
    [
      inBoth(gun({ body: FX.leafDeep, scope: true, barrel: 0.72 }), flashing(hits, 'flash', 0.3), { to: move.left(2) }),
      held(pistol(FX.gold, FX.ink), 'right', undefined, { from: move.at(3) - 0.03 }),
      thing(reticle(FX.tomato, 0.12), [0.44, 0.56, 0], together(between(1.4, 7), scan)),
      foe(figure({ shirt: FX.orange, top: FX.ink, size: 0.6 }), 0.45, -0.25, 0.8, hits[0]),
      foe(figure({ shirt: FX.tomatoDeep, top: FX.tomato, size: 0.6 }), 0.45, -0.25, 4.6, hits[1]),
    ],
    { emitters: hits.map((at) => pop('star', [FX.gold, FX.white], [0.45, 0.55, 0], at / move.seconds, 18)) },
  )
}

const battlefield = () => {
  const move = film(
    [
      [hipRifle, 1.8],
      [windup, 0.2],
      [fistUp, 2],
    ],
    () => [run(1, 3.1, 1.5, 0.8, 0), bounce(0.8, 0.5)],
  )
  const flown = move.at(2)
  const rolls = entering(1, 0.12, 2.5)
  return game(
    move,
    world(
      [FX.steelDeep, FX.orange],
      FX.wood,
      FX.sky,
      [
        ['clouds', FX.creamShade, 0.45],
        ['ruins', FX.storm, 0.5],
        ['dunes', FX.wood, 0.2],
      ],
      0.14,
      [0.1, 0.36],
    ),
    (h) => {
      const mine = h.ramp(flown, 0.85)
      h.bar(4, 8, 36, 4, 0.5 + mine * 0.5, FX.sky)
      h.bar(60, 8, 36, 4, 0.5 - mine * 0.3, FX.orange)
      h.disc(50, 10, 7, mine > 0.95 ? FX.waterDeep : FX.steelDeep)
      h.text('B', 50, 10.5, 9, FX.white, 'center')
      h.radar(15, 112, 12, FX.leafDeep, [FX.orange, FX.sky, FX.sky])
      h.banner('OBJECTIVE TAKEN', 0.82, 0.96, FX.sky)
    },
    [
      inBoth(gun({ barrel: 0.62, body: FX.steelDeep, mag: 'drum' }), undefined, { to: move.left(0) }),
      held(flag(FX.waterDeep, FX.white, 0.9), 'right', undefined, {
        hold: 'upright',
        offset: [0, -0.45, 0],
        from: move.at(1) - 0.05,
      }),
      thing(crate(FX.leafDeep, FX.huskShade, 0.34), [0.44, 0, -0.25], rolls),
      thing(
        gun({ body: FX.leafDeep, trim: FX.leaf, bulk: 2.2, stock: false, mag: 'none', barrel: 0.5 }),
        [0.44, 0.4, -0.25],
        together(rolls, turned(1.3, -0.5), flashing([flown * move.seconds], 'flash', 0.4)),
      ),
      foe(soldier, -0.45, -0.2, 0.8, flown * move.seconds),
    ],
    { emitters: [dust(0.14, 0.36), pop('glow', [FX.flameCore, FX.flame], [-0.45, 0.3, 0], flown, 50, [0.05, 0.14])] },
  )
}

export const SHOOTERS_GAMES = {
  'game-counter-strike': counterStrike(),
  'game-valorant': valorant(),
  'game-call-of-duty': callOfDuty(),
  'game-crossfire': crossfire(),
  'game-battlefield': battlefield(),
}
