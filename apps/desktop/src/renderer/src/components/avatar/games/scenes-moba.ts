/** Three lanes, one crystal at the end of each. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, pirouette, sway } from './game-film'
import { air, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, felled, hopping, shot, struck, throb, together, twirl } from './game-motions'
import {
  bladeIn,
  bladeOut,
  bladeUp,
  bowDraw,
  castFront,
  castUp,
  dualCross,
  dualUp,
  staffUp,
  staff as withStaff,
} from './game-poses-combat'
import { armsUp, fistUp, pointFar } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { tower } from './models-gear'
import { gem } from './models-things'
import { arrow, bow, staff, sword } from './models-weapons'

const minion = (color: string) => figure({ skin: color, shirt: color, pants: FX.ink, size: 0.36 })

const nexus = (color: string) => gem(color, 0.15)

const leagueOfLegends = () => {
  const move = film(
    [
      [withStaff, 1],
      [castFront, 0.6],
      [staffUp, 0.7],
      [armsUp, 1.5],
    ],
    () => [sway(0.5, 0.06)],
  )
  const [skill, ult] = [move.second(1), move.second(2)]
  const end = move.second(3)
  return game(
    move,
    world([FX.waterDeep, FX.mint], FX.leafDeep, FX.gold, [
      ['ruins', FX.waterDeep, 0.55],
      ['trees', FX.leafDeep, 0.4],
    ]),
    (h) => {
      h.text('18', 40, 10, 8, FX.sky, 'center')
      h.text('vs', 50, 10, 5, FX.white, 'center')
      h.text('12', 60, 10, 8, FX.tomato, 'center')
      for (const [i, key] of ['Q', 'W', 'E', 'R'].entries()) {
        const lit = h.t > [skill, skill + 0.3, 0, ult][i] - 0.1 && h.t < [skill, skill + 0.3, 0, ult][i] + 0.6
        h.box(76 + (i % 2) * 11, 50 + Math.floor(i / 2) * 11, 10, 10, lit ? FX.gold : FX.waterDeep)
        h.text(key, 81 + (i % 2) * 11, 55.5 + Math.floor(i / 2) * 11, 7, FX.white, 'center')
      }
      h.banner('PENTAKILL', ult / move.seconds, end / move.seconds, FX.tomato)
      h.banner('VICTORY', end / move.seconds, 0.97)
    },
    [
      held(staff(FX.sky, FX.wood, 0.8), 'right', undefined, { to: move.left(2) }),
      thing(orb(0.09, FX.sky), [0, 0, 0], shot([skill], [-0.05, 1.25, 0.45], [0.4, 0.3, 0.05], 0.35)),
      thing(tower(FX.steel, FX.tomatoDeep, 0.62), [0.44, 0, -0.3], felled(ult + 0.4)),
      foe(minion(FX.tomato), 0.4, 0.1, 0.8, skill + 0.35, 0.03),
      foe(minion(FX.tomato), 0.22, 0.25, 1.2, ult + 0.2, 0.03),
      thing(minion(FX.water), [-0.42, 0, 0.05], hopping(0.04)),
      thing(nexus(FX.tomato), [0.44, 0.35, -0.25], together(twirl(0.3), struck([end], 0.05), felled(end)), {
        from: ult / move.seconds + 0.05,
      }),
    ],
    {
      emitters: [
        pop('gleam', [FX.sky, FX.white], [0.4, 0.3, 0.1], (skill + 0.33) / move.seconds, 34, [0.04, 0.1]),
        pop('glow', [FX.sky, FX.violet, FX.white], [0.35, 0.4, 0], (ult + 0.3) / move.seconds, 80, [0.06, 0.16]),
        win(end / move.seconds),
      ],
    },
  )
}

const dota = () => {
  const move = film(
    [
      [dualUp, 0.6],
      [dualCross, 0.4],
      [castUp, 0.9],
      [fistUp, 1.7],
    ],
    () => [bounce(0.9, 0.6)],
  )
  const [hook, finger] = [move.second(1), move.second(2)]
  return game(
    move,
    world([FX.ink, FX.tomatoDeep], FX.storm, FX.tomato, [
      ['peaks', FX.soot, 0.6],
      ['pines', FX.ink, 0.4],
    ]),
    (h) => {
      h.pixels(ART['game-dota-2'], 13, 12, 17)
      h.text('45:21', 50, 10, 7, FX.white, 'center')
      h.text(`${h.count(620, 6200, 0.3, 0.8)}`, 97, 10, 7, FX.gold, 'right')
      h.float('CRIT 1337', hook, 78, 74, 7, FX.tomato)
      h.banner('RAMPAGE!!!', move.at(3), 0.97, FX.tomato)
    },
    [
      held(sword({ length: 0.46, blade: FX.tomato, guard: FX.ink, aura: FX.flame }), 'right', undefined, {
        to: move.left(1),
      }),
      held(sword({ length: 0.46, blade: FX.sky, guard: FX.ink, aura: FX.sky }), 'left', undefined, {
        to: move.left(1),
      }),
      foe(
        critter(FX.leafDeep, { size: 0.18, ears: 'horns', eyes: FX.lemon, angry: true }),
        0.42,
        0,
        0.8,
        hook + 0.1,
        0.05,
      ),
      foe(
        critter(FX.wood, { size: 0.15, ears: 'round', eyes: FX.tomato, angry: true }),
        -0.42,
        0.05,
        1.2,
        finger + 0.4,
        0.07,
      ),
      held(orb(0.11, FX.tomato), 'right', throb(0.2, 3), {
        hold: 'upright',
        offset: [0, 0.14, 0],
        from: move.at(2) - 0.02,
        to: move.left(2),
      }),
      thing(voxel(ART['game-dota-2'], 0.26), [0.44, 0.9, -0.2], twirl(0.3)),
    ],
    {
      emitters: [
        pop('star', [FX.tomato, FX.white], [0.4, 0.3, 0.1], hook / move.seconds, 34),
        pop('glow', [FX.tomato, FX.flame], [-0.42, 0.25, 0.1], (finger + 0.35) / move.seconds, 60, [0.05, 0.14]),
        air('glow', [FX.flame], 0.4, 12, [0.012, 0.03], true),
      ],
    },
  )
}

const mobileLegends = () => {
  const move = film(
    [
      [bowDraw, 1.2],
      [pointFar, 0.6],
      [bowDraw, 0.8],
      [armsUp, 1.6],
    ],
    () => [bounce(0.9, 0.5)],
  )
  const shots = [move.second(0) + 0.9, move.second(2) + 0.5]
  return game(
    move,
    world([FX.violet, FX.sky], FX.leaf, FX.lemon, [
      ['clouds', FX.white, 0.5],
      ['castle', FX.violetDeep, 0.6],
      ['trees', FX.leaf, 0.32],
    ]),
    (h) => {
      h.pixels(ART['game-mobile-legends'], 12, 12, 16)
      h.text(`${h.count(8, 11, 0.2, 0.7)} - 9`, 50, 10, 8, FX.white, 'center')
      for (const [i, color] of [FX.gold, FX.water, FX.violet].entries())
        h.disc([90, 79, 90][i], [50, 60, 68][i], 5.5, color)
      h.banner('SAVAGE!', move.at(3), 0.97, FX.lemon)
    },
    [
      held(bow(FX.gold, FX.violet), 'left', undefined, { to: move.left(2) }),
      thing(
        arrow(FX.lemon),
        [0, 0, 0],
        together(shot(shots, [0.3, 1.3, 0.35], [0.43, 0.3, 0], 0.22), (root) => root.rotation.set(0, 0, -2.6)),
      ),
      foe(minion(FX.tomato), 0.42, 0.05, 0.8, shots[0] + 0.2, 0.03),
      foe(figure({ shirt: FX.tomatoDeep, top: FX.tomato, visor: FX.lemon, size: 0.66 }), 0.42, -0.1, 3, shots[1] + 0.2),
      thing(tower(FX.cream, FX.water, 0.62), [-0.44, 0, -0.25]),
    ],
    {
      emitters: [
        ...shots.map((at) => pop('star', [FX.lemon, FX.white], [0.42, 0.3, 0.05], (at + 0.2) / move.seconds, 28)),
        win(move.at(3)),
      ],
    },
  )
}

const lantern = () => {
  const root = orb(0.05, FX.orange, FX.seed)()
  root.scale.y = 1.4
  return root
}

const honorOfKings = () => {
  const move = film(
    [
      [bladeOut, 0.7],
      [bladeIn, 0.25],
      [bladeOut, 0.25],
      [bladeIn, 0.25],
      [bladeUp, 1.7],
    ],
    () => [sway(0.6, 0.05)],
    (t, second) => ({ spin: pirouette(t, second(4) - 0.5, 1.1) }),
  )
  const cuts = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.tomatoDeep, FX.gold], FX.tomatoDeep, FX.gold, [
      ['sun', FX.lemon, 0.6],
      ['peaks', FX.leafDeep, 0.55],
      ['houses', FX.tomato, 0.36],
    ]),
    (h) => {
      h.pixels(ART['game-honor-of-kings'], 13, 13, 18)
      h.bar(54, 8, 42, 4, 0.9, FX.leaf)
      h.text(`x${h.t > cuts[1] ? 3 : h.t > cuts[0] ? 2 : 1}`, 86, 62, 13, FX.gold, 'center')
      h.banner('GODLIKE', move.at(4), 0.97)
    },
    [
      held(
        sword({ length: 0.76, width: 0.034, blade: FX.white, guard: FX.gold, grip: FX.tomato, gem: FX.mint }),
        'right',
      ),
      foe(
        critter(FX.tomato, { size: 0.16, ears: 'horns', eyes: FX.gold, angry: true, wings: FX.orange }),
        0.42,
        0,
        0.8,
        cuts[1],
        0.1,
      ),
      foe(minion(FX.waterDeep), -0.4, 0.1, 1.2, cuts[0], 0.04),
      ...[-0.5, 0.5].map((x) => thing(lantern, [x * 0.9, 1.5, -0.4], bob(0.03, 0.4, x))),
    ],
    {
      emitters: [
        air('petal', [FX.pink, FX.rose, FX.label], -0.25, 16, [0.025, 0.05]),
        ...cuts.map((at, i) =>
          pop('gleam', [FX.gold, FX.white], [i ? 0.4 : -0.4, 0.3, 0.1], at / move.seconds, 40, [0.05, 0.11]),
        ),
        win(move.at(4)),
      ],
    },
  )
}

export const MOBA_GAMES = {
  'game-league-of-legends': leagueOfLegends(),
  'game-dota-2': dota(),
  'game-mobile-legends': mobileLegends(),
  'game-honor-of-kings': honorOfKings(),
}
