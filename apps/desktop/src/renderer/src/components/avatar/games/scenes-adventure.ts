/** One hero, a long road and something ancient at the end of it. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, crouch, film, jumper, leapLegs, pirouette, shiver, sway } from './game-film'
import { air, around, foe, game, held, pop, stream, thing, win, world } from './game-kit'
import { bob, entering, flapping, type Motion, shot, throb, together, twirl } from './game-motions'
import { bladeIn, bladeOut, castFront, castUp, chop, overhead, shieldUp } from './game-poses-combat'
import { climbL, climbR, glide, palmHigh, release, windup } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { block } from './models-gear'
import { chest, gem, openLid } from './models-things'
import { axe, shield, sword, wand } from './models-weapons'

const assassinsCreed = () => {
  const move = film(
    [
      [climbR, 0.12],
      [climbL, 0.12],
      [climbR, 0.12],
      [glide, 1.2],
      [bladeOut, 0.3],
      [bladeIn, 1.5],
    ],
    (second) => [leapLegs([[second(3) + 0.1, 0.24, 1.1]]), crouch(1, 1.2, 0)],
    (t, second) => ({ lift: jumper([[second(3) + 0.1, 0.24, 1.1]])(t).lift }),
  )
  const strike = move.second(5)
  return game(
    move,
    world([FX.sky, FX.cream], FX.creamShade, FX.white, [
      ['clouds', FX.white, 0.4],
      ['castle', FX.creamShade, 0.7],
      ['town', FX.crust, 0.36],
    ]),
    (h) => {
      h.pixels(ART['game-assassins-creed'], 13, 13, 18)
      for (let i = 0; i < 8; i++)
        h.box(62 + i * 4.4, 8, 3.4, 5, i < 8 - h.count(0, 2, 0.6, 0.7) ? FX.white : FX.ink, 0.5)
      if (h.p < move.at(3)) h.text('SYNC', 97, 62, 6, FX.white, 'right')
      h.banner('SYNCHRONIZED', move.at(3), move.at(4), FX.white)
      h.banner('REQUIESCAT', strike / move.seconds, 0.97, FX.tomato)
    },
    [
      thing(block(FX.crust, 0.62, 1.72, 0.12), [0, 0, -0.34], undefined, { to: move.at(3) - 0.02 }),
      thing(block(FX.seed, 0.9, 0.26, 0.3, 0.1), [0, 0, 0.42], undefined, {
        from: move.at(3) - 0.04,
        to: move.at(4) + 0.08,
      }),
      held(sword({ length: 0.26, width: 0.03, guard: FX.tomatoDeep, grip: FX.ink }), 'right', undefined, {
        from: move.at(4) - 0.05,
      }),
      foe(figure({ shirt: FX.tomatoDeep, top: FX.steel, size: 0.66 }), 0.44, 0, move.second(4) - 0.9, strike),
      ...stream(critter(FX.white, { size: 0.04, wings: FX.creamShade }), 3, 1.5, -0.35, 4.5, flapping()),
    ],
    { emitters: [pop('petal', [FX.seed, FX.gold], [0, 0.2, 0.42], move.at(4) - 0.06, 60, [0.03, 0.07], false)] },
  )
}

const book = block(FX.tomatoDeep, 0.1, 0.13, 0.03, 0.008)

const candle = () => {
  const root = block(FX.cream, 0.025, 0.11, 0.025, 0.01)()
  const light = orb(0.03, FX.orange, FX.seed)()
  light.position.y = 0.14
  root.add(light)
  return root
}

const hogwarts = () => {
  const move = film(
    [
      [castUp, 1.2],
      [castFront, 0.5],
      [castUp, 0.3],
      [castFront, 0.5],
      [castUp, 1.5],
    ],
    () => [sway(0.4, 0.05)],
  )
  const bolts = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.ink, FX.violetDeep], FX.storm, FX.gold, [
      ['stars', FX.seed, 0.5],
      ['castle', FX.soot, 0.85],
      ['trees', FX.ink, 0.2],
    ]),
    (h) => {
      h.pixels(ART['game-hogwarts-legacy'], 13, 13, 18)
      const spells = [FX.tomato, FX.gold, FX.sky, FX.violet]
      spells.forEach((color, i) => {
        h.box(76 + (i % 2) * 11, 52 + Math.floor(i / 2) * 11, 10, 10, i === Math.floor(h.p * 6) % 4 ? FX.white : FX.ink)
        h.disc(81 + (i % 2) * 11, 57 + Math.floor(i / 2) * 11, 3.4, color)
      })
      h.banner('+100 POINTS', move.at(4), 0.97)
    },
    [
      held(wand(FX.seed), 'right', undefined, {}),
      ...around(book, 4, 0.5, 1.25, 0.16),
      thing(orb(0.06, FX.tomato), [0, 0, 0], shot(bolts, [-0.05, 1.35, 0.5], [0.44, 0.4, 0], 0.3)),
      foe(
        critter(FX.violet, { ears: 'pointy', eyes: FX.lemon, wings: FX.violetDeep, angry: true }),
        0.44,
        0,
        1.2,
        bolts[1] + 0.25,
        0.12,
      ),
      ...[-0.45, -0.3, 0.34].map((x, i) => thing(candle, [x, 1.35 + i * 0.12, -0.35], bob(0.03, 0.5, i / 3))),
    ],
    {
      emitters: [
        air('gleam', [FX.seed, FX.sky], 0.2, 16, [0.02, 0.05], true),
        ...bolts.map((at) => pop('star', [FX.tomato, FX.seed], [0.44, 0.4, 0.05], (at + 0.28) / move.seconds, 26)),
        win(move.at(4)),
      ],
    },
  )
}

const zelda = () => {
  const move = film(
    [
      [shieldUp, 0.7],
      [bladeOut, 0.5],
      [bladeIn, 0.3],
      [palmHigh, 2],
    ],
    () => [bounce(0.8, 0.5)],
    (t, second) => ({ spin: pirouette(t, second(2) - 0.35, 1.1) }),
  )
  const cut = move.second(2)
  return game(
    move,
    world([FX.water, FX.waterLight], FX.leaf, FX.gold, [
      ['clouds', FX.white, 0.5],
      ['castle', FX.steel, 0.52],
      ['hills', FX.leaf, 0.34],
      ['trees', FX.leafDeep, 0.22],
    ]),
    (h) => {
      h.hearts(4, 10, h.p > move.at(3) ? 6 : 4, 6, 6)
      h.pixels(ART['game-the-legend-of-zelda'], 84, 60, 17)
      h.text(`x${String(h.count(20, 120, 0.5, 0.8)).padStart(3, '0')}`, 97, 10, 7, FX.mint, 'right')
      h.banner('YOU GOT IT!', move.at(3) + 0.03, 0.97)
    },
    [
      held(
        sword({ blade: FX.waterLight, guard: FX.violetDeep, grip: FX.leafDeep, gem: FX.gold, aura: FX.sky }),
        'right',
        undefined,
        { to: move.left(2) },
      ),
      held(shield(FX.waterDeep, FX.steel, 'star'), 'left', undefined, { to: move.left(2) }),
      foe(critter(FX.leaf, { size: 0.14 }), 0.44, 0.05, 1, cut, 0.09),
      foe(critter(FX.tomato, { size: 0.12, angry: true }), -0.44, 0.05, 1.4, cut + 0.15, 0.11),
      thing(chest(), [-0.36, 0, 0.26], together(entering(cut + 0.5, -0.2), openLid(move.second(3) - 0.5))),
      held(gem(FX.mint, 0.07), 'right', together(twirl(0.4), throb(0.06)), {
        hold: 'upright',
        offset: [0, 0.13, 0.03],
        from: move.at(3) - 0.02,
      }),
    ],
    {
      emitters: [
        pop('gleam', [FX.sky, FX.white], [0, 0.8, 0.1], cut / move.seconds, 60, [0.05, 0.12]),
        win(move.at(3), [FX.gold, FX.mint, FX.white]),
      ],
    },
  )
}

const godOfWar = () => {
  const move = film(
    [
      [windup, 0.5],
      [release, 0.8],
      [windup, 0.2],
      [overhead, 0.3],
      [chop, 1.3],
    ],
    (second) => [shiver(second(3), second(3) + 0.6, 1.2)],
  )
  const [out, back] = [move.second(1) - 0.15, move.second(1) + 0.75]
  const slam = move.at(4)
  const flight: Motion = (root, { time }) => {
    const t = Math.min(1, Math.max(0, (time - out) / (back - out)))
    const far = Math.sin(t * Math.PI)
    root.position.x += -0.1 + far * 0.56
    root.position.y += 1.3 - far * 0.75
    root.position.z += 0.4 - far * 0.4
    root.rotation.z = -time * 22
  }
  return game(
    move,
    world([FX.steelDeep, FX.snowShade], FX.snow, FX.sky, [
      ['peaks', FX.steelDeep, 0.7],
      ['pines', FX.storm, 0.42],
    ]),
    (h) => {
      h.bar(4, 118, 34, 4, 0.8, FX.leaf)
      h.bar(4, 124.5, 26, 2.6, h.ramp(0.1, slam), FX.tomato)
      h.pixels(ART['game-god-of-war'], 86, 62, 16)
      h.bar(
        20,
        9,
        60,
        4,
        1 - 0.5 * h.ramp(out / move.seconds, back / move.seconds) - 0.5 * h.ramp(slam, slam + 0.04),
        FX.orange,
      )
      h.banner('BOY!', slam + 0.02, 0.97, FX.tomato)
    },
    [
      held(axe(FX.waterLight, FX.wood, false, 0.46), 'right', undefined, { to: out / move.seconds }),
      thing(axe(FX.waterLight, FX.wood, false, 0.46), [0, 0, 0], flight, {
        from: out / move.seconds - 0.05,
        to: back / move.seconds,
      }),
      held(axe(FX.waterLight, FX.wood, false, 0.46), 'right', undefined, { from: back / move.seconds - 0.05 }),
      foe(
        figure({ skin: FX.sky, shirt: FX.waterDeep, pants: FX.storm, top: FX.steel, size: 0.82, reach: true }),
        0.44,
        -0.1,
        0.9,
        slam * move.seconds,
        0.02,
      ),
      thing(figure({ shirt: FX.crust, top: FX.wood, size: 0.5 }), [-0.45, 0, 0], bob(0.006, 1)),
    ],
    {
      emitters: [
        air('snow', [FX.white, FX.snowShade], -0.3, 18, [0.015, 0.035]),
        pop('snow', [FX.sky, FX.white], [0.42, 0.5, 0], out / move.seconds + 0.06, 40, [0.03, 0.07]),
        pop('gleam', [FX.sky, FX.white], [0, 0.1, 0.35], slam, 60, [0.05, 0.13]),
      ],
    },
  )
}

export const ADVENTURE_GAMES = {
  'game-assassins-creed': assassinsCreed(),
  'game-hogwarts-legacy': hogwarts(),
  'game-the-legend-of-zelda': zelda(),
  'game-god-of-war': godOfWar(),
}
