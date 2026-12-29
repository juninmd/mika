/** Cities to cruise and frontiers to ride. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, lookAround, sway } from './game-film'
import { air, every, foe, game, held, pop, stream, thing, win, world } from './game-kit'
import { bob, entering, flapping, flashing, jolt, passing, rumble, steered, together } from './game-motions'
import { bladeIn, bladeOut, bladeUp, sideArm } from './game-poses-combat'
import { armsUp, drive, fanMoney, fistUp, hips, phone as selfie, steer, swipe } from './game-poses-play'
import { critter, figure } from './models-creatures'
import { block } from './models-gear'
import { pistol } from './models-guns'
import { cash } from './models-things'
import { cabrio, phone, rim } from './models-vehicles'
import { sword } from './models-weapons'

const sanAndreas = () => {
  const move = film(
    [
      [drive, 3.2],
      [fistUp, 0.5],
      [fanMoney, 1.9],
    ],
    () => [bounce(1.6, 0.7)],
  )
  const won = move.at(2)
  const hydraulics = jolt([1.6, 2.2, 2.8, 3.4, 4, 4.6, 5.2, 6.2, 6.8, 7.4], 0.05)
  return game(
    move,
    world(
      [FX.flame, FX.seed],
      FX.storm,
      FX.leaf,
      [
        ['sun', FX.lemon, 0.5],
        ['city', FX.roseDeep, 0.42],
        ['palms', FX.soot, 0.52],
      ],
      0.2,
    ),
    (h) => {
      h.text(
        `${12 + Math.floor(h.t / 3)}:${String(Math.floor(h.t * 20) % 60).padStart(2, '0')}`,
        97,
        8,
        7,
        FX.white,
        'right',
      )
      h.bar(70, 13.5, 27, 3, 1, FX.tomato)
      h.text(`$${String(h.count(350, 99999, won - 0.05, 0.9)).padStart(8, '0')}`, 97, 23, 6, FX.husk, 'right')
      const wanted = h.p < won ? Math.min(5, Math.floor(h.t * 1.1)) : 0
      h.stars(74, 31, h.t % 0.5 > 0.12 ? wanted : 0)
      h.radar(14, 62, 11, FX.huskShade, [FX.tomato, FX.lemon])
      h.banner('MISSION PASSED!', won, 0.97)
      if (h.p > won + 0.04) h.text('RESPECT+', 97, 62, 6, FX.white, 'right')
    },
    [
      thing(cabrio(FX.violetDeep, FX.gold), [0, 0, 0.36], together(rumble(0.003), hydraulics)),
      thing(rim, [0, 1.05, 0.36], steered, { to: move.left(1) }),
      held(cash, 'right', undefined, { from: won - 0.06 }),
    ],
    { emitters: [pop('paper', [FX.leaf, FX.huskShade], [0, 1.5, 0.2], won, 70, [0.04, 0.07], false)] },
  )
}

const officer = figure({ shirt: FX.waterDeep, pants: FX.ink, top: FX.waterDeep, brim: true, size: 0.62 })

const gtaV = () => {
  const move = film(
    [
      [selfie, 1.6],
      [steer, 2.2],
      [sideArm, 0.9],
      [fanMoney, 1.5],
    ],
    () => [sway(0.6, 0.05)],
  )
  const snap = move.second(0) + 1
  const chase = move.second(1)
  return game(
    move,
    world(
      [FX.water, FX.seed],
      FX.storm,
      FX.leaf,
      [
        ['clouds', FX.white, 0.5],
        ['hills', FX.huskShade, 0.5],
        ['city', FX.steelDeep, 0.46],
        ['palms', FX.leafDeep, 0.4],
      ],
      0.34,
      [move.at(1), move.at(3)],
    ),
    (h) => {
      const colors = [FX.sky, FX.mint, FX.orange]
      for (const [i, color] of colors.entries())
        h.disc(80 + i * 7, 62, i === Math.floor(h.t / 2.4) % 3 ? 4 : 2.6, color)
      const wanted = h.p > move.at(1) && h.p < move.at(3) ? Math.min(5, Math.floor((h.t - chase) * 2)) : 0
      h.stars(74, 10, wanted, 5, FX.white)
      h.radar(14, 14, 11, FX.leafDeep, wanted ? [FX.tomato, FX.water, FX.tomato] : [FX.lemon])
      if (h.p > move.at(3)) h.text(`+$${h.count(0, 2500, move.at(3), 0.92)}K`, 97, 74, 6, FX.mint, 'right')
      h.banner('HEIST PASSED', move.at(3), 0.97)
    },
    [
      held(phone(FX.ink, FX.sky), 'right', undefined, { to: move.left(0) }),
      thing(cabrio(FX.gold, FX.ink, true), [0, 0, 0.36], together(rumble(0.003), entering(chase - 0.9, -0.5))),
      thing(rim, [0, 1.05, 0.36], steered, { from: move.at(1) - 0.05, to: move.left(1) }),
      held(pistol(), 'right', flashing([move.second(2) + 0.2, move.second(2) + 0.6]), {
        from: move.at(2) - 0.04,
        to: move.left(2),
      }),
      held(cash, 'right', undefined, { from: move.at(3) - 0.04 }),
      foe(officer, -0.45, -0.25, chase + 0.4, move.second(2) + 0.6),
    ],
    {
      emitters: [
        pop('glow', [FX.white], [-0.05, 1.25, 0.45], snap / move.seconds, 8, [0.15, 0.4]),
        pop('paper', [FX.leaf, FX.huskShade], [0, 1.5, 0.2], move.at(3), 60, [0.04, 0.07], false),
      ],
    },
  )
}

const gator = critter(FX.leaf, { size: 0.15, belly: FX.husk })

const gtaVi = () => {
  const move = film(
    [
      [hips, 0.7],
      [armsUp, 0.5],
      [swipe, 1.4],
      [drive, 2.4],
    ],
    () => [bounce(1.2, 1), sway(0.6, 0.09)],
  )
  return game(
    move,
    world(
      [FX.violet, FX.orange],
      FX.creamShade,
      FX.pink,
      [
        ['sun', FX.lemon, 0.55],
        ['neon', FX.pink, 0.4],
        ['sea', FX.waterDeep, 0.3],
        ['palms', FX.violetDeep, 0.62],
      ],
      0.26,
      [move.at(3) - 0.05, 0.96],
    ),
    (h) => {
      h.pixels(ART['game-gta-vi'], 13, 13, 18)
      h.text(`${h.count(120, 984, 0.2, 0.7)}K`, 97, 9, 7, FX.white, 'right')
      h.hearts(76, 17, 3, 3, 6, FX.pink)
      if (h.p > move.at(2) && h.p < move.at(3))
        h.text('LIVE', 90, 62, 7, h.t % 0.8 > 0.4 ? FX.tomato : FX.white, 'center')
      h.banner('WELCOME TO VICE', move.at(3), 0.97, FX.pink)
    },
    [
      held(phone(FX.pink, FX.mint), 'right', undefined, { from: move.at(2) - 0.05, to: move.left(2) }),
      thing(cabrio(FX.pink, FX.white), [0, 0, 0.36], together(rumble(0.003), entering(move.second(3) - 1, 0.5))),
      thing(rim, [0, 1.05, 0.36], steered, { from: move.at(3) - 0.03 }),
      thing(gator, [-0.44, 0, 0], jolt(every(1.4, 5, 0.62), 0.07), { to: move.at(3) }),
      ...stream(critter(FX.pink, { size: 0.045, wings: FX.pink }), 3, 1.55, -0.4, 5, flapping()),
    ],
    { emitters: [air('star', [FX.pink, FX.lemon, FX.mint], 0.25, 8, [0.02, 0.04])] },
  )
}

const cyberpunk = () => {
  const move = film(
    [
      [swipe, 1.3],
      [bladeOut, 0.25],
      [bladeIn, 0.2],
      [bladeOut, 0.2],
      [bladeUp, 1.6],
    ],
    () => [sway(0.7, 0.06), lookAround(0.12)],
  )
  const cuts = [move.second(2), move.second(3)]
  return game(
    move,
    world(
      [FX.ink, FX.violetDeep],
      FX.storm,
      FX.lemon,
      [
        ['neon', FX.lemon, 0.75],
        ['panels', FX.ink, 0.2],
      ],
      0.05,
    ),
    (h) => {
      h.bar(4, 7, 34, 4, 1 - 0.3 * h.ramp(0.3, 0.6), FX.tomato)
      h.bar(4, 13.5, 26, 2.6, h.ramp(0.1, 0.4), FX.mint)
      if (h.p < move.at(1)) h.menu(60, 50, ['PING', 'SHORT', 'REBOOT'], Math.floor(h.t * 1.5) % 3, FX.tomatoDeep)
      for (let i = 0; i < 5; i++)
        if (Math.sin(h.t * 9 + i * 3) > 0.6)
          h.box((i * 23 + h.t * 40) % 92, 30 + i * 19, 14, 1.6, i % 2 ? FX.lemon : FX.mint, 0)
      h.banner('WAKE UP, SAMURAI', move.at(4), 0.97, FX.lemon)
    },
    [
      held(phone(FX.lemon, FX.mint), 'right', undefined, { to: move.left(0) }),
      held(
        sword({ length: 0.74, width: 0.032, blade: FX.ink, guard: FX.lemon, grip: FX.ink, aura: FX.pink, curve: 0.06 }),
        'right',
        undefined,
        { from: move.at(1) - 0.05 },
      ),
      foe(
        figure({ skin: FX.steel, shirt: FX.steelDeep, top: FX.ink, visor: FX.tomato, size: 0.64 }),
        0.45,
        -0.1,
        1.2,
        cuts[0],
      ),
      foe(
        figure({ skin: FX.steel, shirt: FX.storm, top: FX.pink, visor: FX.mint, size: 0.6 }),
        -0.45,
        -0.1,
        1.8,
        cuts[1],
      ),
      thing(block(FX.lemon, 0.24, 0.07, 0.12, 0.03), [0, 1.2, -0.4], together(passing(-0.6, 0.6, 3.2), bob(0.02))),
    ],
    {
      emitters: [
        air('pixel', [FX.lemon, FX.pink, FX.mint], 0.3, 18, [0.014, 0.035]),
        ...cuts.map((at, i) =>
          pop(
            'pixel',
            [FX.tomato, FX.mint, FX.lemon],
            [i ? -0.42 : 0.42, 0.4, 0],
            at / move.seconds,
            36,
            [0.02, 0.045],
          ),
        ),
        win(move.at(4), [FX.lemon, FX.pink]),
      ],
    },
  )
}

export const OPEN_WORLD_GAMES = {
  'game-gta-san-andreas': sanAndreas(),
  'game-gta-v': gtaV(),
  'game-gta-vi': gtaVi(),
  'game-cyberpunk-2077': cyberpunk(),
}
