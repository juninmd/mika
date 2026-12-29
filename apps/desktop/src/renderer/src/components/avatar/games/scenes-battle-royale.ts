/** Last one standing, plus the squads that work together. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, recoil, run, sway } from './game-film'
import { air, dust, every, foe, game, held, inBoth, pop, thing, voxel, win, world } from './game-kit'
import { between, bob, drop, flashing, jolt, path, shot, struck, together, twirl } from './game-motions'
import { aimPistol, aimRifle, bladeIn, bladeOut, hipRifle } from './game-poses-combat'
import { armsUp, binoculars, fistUp, glide, push, toolDown, toolUp } from './game-poses-play'
import { figure, orb } from './models-creatures'
import { campfire, fryingPan, parachute, slab } from './models-gear'
import { gun, pistol } from './models-guns'
import { crate } from './models-things'
import { blockPick } from './models-weapons'

const fortnite = () => {
  const move = film(
    [
      [glide, 1.3],
      [toolUp, 0.15],
      [toolDown, 0.12],
      [toolUp, 0.15],
      [toolDown, 0.2],
      [armsUp, 0.4],
      [glide, 0.2],
      [armsUp, 0.9],
    ],
    () => [bounce(1.4, 1), sway(0.7, 0.07)],
    // She comes down on her glider and only then touches the ground.
    (t) => ({ lift: 0.2 * Math.max(0, Math.min(1, (t - 0.5) / 0.7) - Math.min(1, Math.max(0, (t - 1.6) / 1))) ** 2 }),
  )
  const hits = [move.second(2), move.second(4)]
  return game(
    move,
    world([FX.violet, FX.sky], FX.leaf, FX.violet, [
      ['clouds', FX.white, 0.5],
      ['hills', FX.leaf, 0.42],
      ['trees', FX.leafDeep, 0.3],
    ]),
    (h) => {
      h.text(`${h.count(99, 1, 0.1, 0.72)}`, 96, 10, 8, FX.white, 'right')
      h.bar(4, 7, 26, 4, 1, FX.sky)
      h.bar(4, 14, 26, 4, 1, FX.mint)
      h.slots(72, 62, 7, [ART['game-counter-strike'], ART['game-fortnite'], null], 1)
      h.banner('VICTORY ROYALE', move.at(5), 0.97, FX.lemon)
    },
    [
      thing(parachute(FX.pink, FX.lemon, 0.36, 0.42), [0, 1.62, 0], bob(0.02), { anchor: 'stage', to: move.left(0) }),
      thing(
        voxel(ART['game-fortnite'], 0.34),
        [0.42, 1.2, -0.3],
        together(
          bob(0.05, 0.4),
          path([
            [1, 0.1, 0, 0],
            [9, -0.05, 0.1, 0],
          ]),
        ),
      ),
      held(blockPick(FX.steel, FX.violet), 'right', undefined, { from: move.at(1) - 0.05, to: move.left(4) }),
      thing(slab(FX.dough, FX.wood, 0.34, 0.42), [-0.42, 0, 0.12], together(drop(hits[0], 0.3, 0.25), struck(hits))),
      thing(slab(FX.dough, FX.wood, 0.34, 0.42), [0.42, 0, 0.12], drop(hits[1], 0.3, 0.25)),
      thing(slab(FX.dough, FX.wood, 0.34, 0.42), [-0.42, 0.42, 0.12], drop(hits[1] + 0.3, 0.3, 0.25)),
    ],
    {
      emitters: [
        pop('star', [FX.dough, FX.white], [-0.42, 0.3, 0.2], move.at(2), 20),
        pop('paper', [FX.pink, FX.lemon, FX.sky, FX.mint], [0, 1.6, 0.1], move.at(5), 90, [0.03, 0.06], false),
      ],
    },
  )
}

const freeFire = () => {
  const fire = every(4.6, 5.8, 0.3)
  const move = film(
    [
      [binoculars, 1],
      [push, 0.7],
      [aimPistol, 1.3],
      [fistUp, 1.3],
    ],
    () => [recoil(fire, 1.4), bounce(0.9, 0.5)],
  )
  return game(
    move,
    world([FX.flame, FX.lemon], FX.dough, FX.flame, [
      ['sun', FX.lemon, 0.6],
      ['palms', FX.leafDeep, 0.55],
      ['dunes', FX.dough, 0.22],
    ]),
    (h) => {
      h.text(`${h.count(50, 1, 0.1, 0.74)}`, 96, 10, 8, FX.white, 'right')
      h.bar(4, 8, 34, 4.5, 0.6 + 0.4 * h.ramp(0.5, 0.8), FX.lemon)
      h.pixels(ART['game-free-fire'], 88, 62, 17)
      h.banner('BOOYAH!', move.at(3), 0.96, FX.lemon)
    },
    [
      thing(slab(FX.sky, FX.white, 0.62, 0.46, 0.12), [0, 0, 0.5], drop(move.second(1), 0.2, 0.3), { to: 0.9 }),
      held(pistol(FX.gold, FX.tomato, 0.2), 'right', flashing(fire), { from: move.at(2) - 0.05 }),
      foe(figure({ shirt: FX.mint, top: FX.pink, size: 0.6 }), 0.45, -0.2, 1.2, 4.95),
      foe(figure({ shirt: FX.violet, top: FX.lemon, size: 0.6 }), -0.45, -0.2, 1.8, 5.75),
      thing(campfire, [-0.4, 0, 0.2], undefined, { from: 0.1 }),
    ],
    {
      emitters: [
        air('glow', [FX.flame, FX.seed], 0.4, 20, [0.014, 0.04], true),
        pop('snow', [FX.white, FX.sky], [0, 0.3, 0.5], move.at(1), 40, [0.03, 0.06]),
      ],
    },
  )
}

const pubg = () => {
  const move = film(
    [
      [hipRifle, 1.6],
      [bladeOut, 0.3],
      [bladeIn, 0.2],
      [bladeOut, 0.2],
      [armsUp, 1.6],
    ],
    () => [run(1, 2.9, 1.5, 0.8, 0), bounce(0.7, 0.4)],
  )
  const parry = move.second(2) - 0.12
  return game(
    move,
    world(
      [FX.water, FX.creamShade],
      FX.huskShade,
      FX.orange,
      [
        ['clouds', FX.white, 0.5],
        ['pines', FX.leafDeep, 0.45],
        ['houses', FX.steelDeep, 0.26],
      ],
      0.14,
      [0.1, 0.36],
    ),
    (h) => {
      h.text(`${h.count(100, 1, 0.1, 0.72)} ALIVE`, 96, 9, 6.5, FX.white, 'right')
      h.radar(14, 14, 10.5, FX.leafDeep, [FX.sky])
      h.banner('CHICKEN DINNER', move.at(4), 0.97, FX.gold)
    },
    [
      inBoth(gun({ mag: 'curved', scope: true, barrel: 0.6 }), undefined, { to: move.left(0) }),
      held(fryingPan, 'right', undefined, { from: move.at(1) - 0.05, to: move.left(3) }),
      thing(orb(0.035, FX.seed), [0, 0, 0], shot([parry - 0.4], [0.5, 0.7, 0], [0.04, 1.2, 0.5], 0.4)),
      thing(orb(0.035, FX.seed), [0, 0, 0], shot([parry], [0.04, 1.2, 0.5], [0.46, 0.5, -0.1], 0.3)),
      foe(figure({ shirt: FX.wood, top: FX.leafDeep, size: 0.62 }), 0.45, -0.2, 1, parry + 0.3),
      thing(
        crate(FX.tomato, FX.waterDeep, 0.26),
        [-0.42, 0, 0],
        path([
          [1, 0, 1.4, 0],
          [5.5, 0, 0, 0],
        ]),
      ),
      thing(
        parachute(FX.tomato),
        [-0.42, 0.26, 0],
        path([
          [1, 0, 1.4, 0],
          [5.5, 0, 0, 0],
        ]),
        { to: 0.8 },
      ),
      thing(voxel(ART['game-pubg'], 0.24), [-0.42, 0.42, 0], together(between(move.second(4)), twirl(0.3))),
    ],
    {
      emitters: [
        dust(0.1, 0.36),
        pop('star', [FX.seed, FX.white], [0.04, 1.2, 0.5], parry / move.seconds, 20),
        win(move.at(4)),
      ],
    },
  )
}

const teamFortress = () => {
  const leaps: Leap[] = [[4.05, 0.28, 0.95]]
  const move = film(
    [
      [hipRifle, 1],
      [aimRifle, 0.6],
      [hipRifle, 1.6],
      [fistUp, 1.3],
    ],
    () => [leapLegs(leaps), recoil([2.9, 4], 2.5)],
    jumper(leaps),
  )
  const launcher = gun({ body: FX.huskShade, trim: FX.wood, bulk: 2.1, mag: 'none', barrel: 0.56 })
  return game(
    move,
    world([FX.sky, FX.cream], FX.crust, FX.tomato, [
      ['dunes', FX.crust, 0.5],
      ['houses', FX.tomatoDeep, 0.4],
    ]),
    (h) => {
      h.text('RED 2', 6, 10, 7, FX.tomato)
      h.text('BLU 2', 94, 10, 7, FX.sky, 'right')
      h.text(`${h.count(200, 143, 0.4, 0.5)}`, 6, 62, 10, FX.white)
      h.text(`${h.t > 4 ? 2 : h.t > 2.9 ? 3 : 4}/20`, 96, 62, 8, FX.white, 'right')
      h.banner('RED WINS!', move.at(3), 0.96, FX.tomato)
    },
    [
      inBoth(launcher, flashing([2.9, 4], 'flash', 0.3), { to: move.left(2) }),
      thing(orb(0.06, FX.orange), [0, 0, 0], shot([2.9], [0.3, 1.2, 0.4], [0.45, 0.3, -0.1], 0.3)),
      foe(figure({ shirt: FX.waterDeep, top: FX.waterDeep, brim: true, size: 0.64 }), 0.45, -0.15, 1, 3.15),
      thing(
        figure({ shirt: FX.tomato, top: FX.tomatoDeep, brim: true, size: 0.64 }),
        [-0.45, 0, -0.15],
        jolt(every(1.4, 9, 0.7), 0.06),
      ),
      thing(voxel(ART['game-team-fortress-2'], 0.26), [-0.44, 0.9, -0.2], together(bob(), twirl(0.25))),
    ],
    {
      emitters: [
        pop('glow', [FX.flameCore, FX.flame], [0.45, 0.3, 0], 3.2 / move.seconds, 44, [0.05, 0.13]),
        pop('glow', [FX.flameCore, FX.flame, FX.orange], [0, 0.05, 0.1], 4.05 / move.seconds, 60, [0.05, 0.14]),
        win(move.at(3), [FX.tomato, FX.white]),
      ],
    },
  )
}

export const BATTLE_ROYALE_GAMES = {
  'game-fortnite': fortnite(),
  'game-free-fire': freeFire(),
  'game-pubg': pubg(),
  'game-team-fortress-2': teamFortress(),
}
