/** Boxes, bosses and bugs. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, pirouette, run, shiver, sway } from './game-film'
import { air, dust, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, drop, hopping, orbit, path, struck, together, twirl } from './game-motions'
import { aimPistol, bladeIn, bladeOut, bladeUp, guard } from './game-poses-combat'
import { armsUp, fistUp, hips, jog } from './game-poses-play'
import { critter, orb } from './models-creatures'
import { block } from './models-gear'
import { barrel, crate, gem } from './models-things'
import { sword } from './models-weapons'

/** Run, jump, collect. */

const mask = () => {
  const root = block(FX.crust, 0.2, 0.28, 0.05, 0.04)()
  for (const [i, color] of [FX.tomato, FX.lemon, FX.leaf].entries()) {
    const feather = block(color, 0.05, 0.16, 0.02, 0.01)()
    feather.position.set((i - 1) * 0.07, 0.25, 0)
    feather.rotation.z = (1 - i) * 0.35
    root.add(feather)
  }
  for (const side of [-1, 1]) {
    const eye = orb(0.018, FX.lemon)()
    eye.position.set(side * 0.05, 0.17, 0.03)
    root.add(eye)
  }
  return root
}

const crash = () => {
  const leaps: Leap[] = [[4.2, 0.2, 0.75]]
  const move = film(
    [
      [jog, 1.1],
      [armsUp, 1.4],
      [hips, 0.6],
      [armsUp, 1.8],
    ],
    () => [run(1.1, 2.2, 1.6, 0.6), leapLegs(leaps), bounce(1.3, 0.9)],
    (t, second) => ({
      ...jumper(leaps)(t),
      spin: pirouette(t, second(1) - 0.1, 0.8) + pirouette(t, second(1) + 0.75, 0.8),
    }),
  )
  const smash = move.second(1) + 0.5
  return game(
    move,
    world(
      [FX.waterDeep, FX.mint],
      FX.leafDeep,
      FX.orange,
      [
        ['palms', FX.leaf, 0.7],
        ['ruins', FX.crust, 0.4],
        ['trees', FX.leafDeep, 0.28],
      ],
      0.14,
      [0.08, move.at(1)],
    ),
    (h) => {
      h.pixels(ART['game-crash-bandicoot'], 11, 12, 16)
      h.text(`${h.count(0, 99, 0.2, 0.85)}`, 22, 12, 9, FX.orange)
      h.text(`${h.t > smash ? 2 : 0}/2`, 97, 12, 8, FX.lemon, 'right')
      h.banner('BOX PERFECT', move.at(3), 0.97, FX.orange)
    },
    [
      thing(crate(FX.dough, FX.wood, 0.26), [0.42, 0, 0.05], struck([smash]), { to: smash / move.seconds }),
      thing(crate(FX.leaf, FX.wood, 0.26), [-0.42, 0, 0.05], struck([smash + 0.5]), {
        to: (smash + 0.5) / move.seconds,
      }),
      ...[-0.42, -0.3, 0.3, 0.42].map((x, i) =>
        thing(
          voxel(ART['game-crash-bandicoot'], 0.16),
          [x, 0.09, 0.1 + (i % 2) * 0.18],
          together(drop(smash + (i < 2 ? 0.5 : 0), 0.35, 0.4), hopping(0.05, 1.5, i / 4)),
        ),
      ),
      thing(mask, [0.4, 1.35, -0.05], together(drop(move.second(2), 0.4), twirl(0.12, -0.05), hopping(0.06, 1))),
      thing(gem(FX.violet, 0.085), [-0.4, 1.35, -0.05], twirl(0.4), { from: move.at(3) }),
    ],
    {
      emitters: [
        ...[0, 1].map((i) =>
          pop(
            'petal',
            [FX.wood, FX.dough],
            [i ? -0.42 : 0.42, 0.2, 0.1],
            (smash + i * 0.5) / move.seconds,
            30,
            [0.04, 0.08],
            false,
          ),
        ),
        dust(0.1, move.at(1)),
        win(move.at(3)),
      ],
    },
  )
}

const cannon = () => {
  const root = barrel(FX.water, FX.waterLight, 0.17)()
  root.position.y = -0.03
  return block(FX.waterDeep, 0.05, 0.05, 0.05, 0.02)().add(root)
}

const robot = () => {
  const root = critter(FX.tomato, { size: 0.2, eyes: FX.lemon, angry: true })()
  const visor = block(FX.steel, 0.34, 0.07, 0.16, 0.02)()
  visor.position.set(0, 0.34, 0.02)
  root.add(visor)
  return root
}

const megaMan = () => {
  const move = film(
    [
      [aimPistol, 2],
      [guard, 0.7],
      [aimPistol, 0.9],
      [fistUp, 1.4],
    ],
    (second) => [shiver(second(1), second(2), 1), bounce(1, 0.5)],
  )
  const pellets = [1.6, 2, 2.4]
  const charged = move.second(2) + 0.1
  return game(
    move,
    world([FX.ink, FX.waterDeep], FX.steelDeep, FX.sky, [
      ['stars', FX.white, 0.4],
      ['city', FX.storm, 0.6],
      ['panels', FX.waterDeep, 0.3],
    ]),
    (h) => {
      for (let i = 0; i < 9; i++) {
        h.box(4, 58 - i * 4.4, 7, 3.2, FX.lemon, 0.5)
        h.box(
          89,
          58 - i * 4.4,
          7,
          3.2,
          i < 9 - 9 * h.ramp(0.2, charged / move.seconds + 0.05) ? FX.tomato : FX.ink,
          0.5,
        )
      }
      h.text(`${h.count(0, 24800, 0.2, 0.9)}`.padStart(7, '0'), 50, 9, 7, FX.white, 'center')
      h.banner('WEAPON GET', move.at(3), 0.97, FX.sky)
    },
    [
      held(cannon, 'right', undefined, { to: move.left(2) }),
      ...pellets.map((at) =>
        thing(
          orb(0.04, FX.lemon),
          [0, 0, 0],
          path([
            [at, -0.05, 1.3, 0.5],
            [at + 0.35, 0.38, 0.55, 0.05],
          ]),
          { from: at / move.seconds, to: (at + 0.36) / move.seconds },
        ),
      ),
      held(
        orb(0.07, FX.sky),
        'right',
        together((root, { time }) => root.scale.multiplyScalar(0.6 + Math.sin(time * 26) * 0.25)),
        { offset: [0, 0.16, 0.04], from: move.at(1) - 0.03, to: move.at(2) },
      ),
      thing(
        orb(0.15, FX.sky),
        [0, 0, 0],
        path([
          [charged, -0.05, 1.3, 0.5],
          [charged + 0.4, 0.38, 0.4, 0.05],
        ]),
        { from: charged / move.seconds, to: (charged + 0.42) / move.seconds },
      ),
      foe(robot, 0.4, -0.05, 0.9, charged + 0.4, 0.03),
      thing(voxel(ART['game-mega-man'], 0.24), [-0.42, 0.13, 0.05], hopping(0.08, 1.5)),
    ],
    {
      emitters: [
        pop('glow', [FX.sky, FX.white], [0.38, 0.45, 0.1], (charged + 0.38) / move.seconds, 60, [0.06, 0.15]),
        win(move.at(3), [FX.sky, FX.white, FX.lemon]),
      ],
    },
  )
}

const hollowKnight = () => {
  const move = film(
    [
      [bladeOut, 0.7],
      [bladeIn, 0.25],
      [bladeOut, 0.25],
      [bladeIn, 0.4],
      [bladeUp, 1.8],
    ],
    () => [sway(0.5, 0.05)],
  )
  const cuts = [move.second(1), move.second(3)]
  return game(
    move,
    world([FX.ink, FX.storm], FX.soot, FX.waterLight, [
      ['stars', FX.waterLight, 0.6],
      ['ruins', FX.waterDeep, 0.6],
      ['trees', FX.ink, 0.34],
    ]),
    (h) => {
      h.disc(10, 12, 7, FX.white)
      for (let i = 0; i < 5; i++) h.disc(23 + i * 8, 10, 3, i < 4 ? FX.white : FX.steelDeep)
      h.text(`${h.count(0, 860, 0.25, 0.85)}`, 97, 10, 7, FX.waterLight, 'right')
      h.banner('SOUL MASTERED', move.at(4), 0.97, FX.waterLight)
    },
    [
      held(sword({ length: 0.56, width: 0.03, blade: FX.white, guard: FX.steel, grip: FX.ink }), 'right'),
      foe(critter(FX.soot, { size: 0.16, eyes: FX.orange, ears: 'horns' }), 0.42, 0.05, 0.8, cuts[1], 0.06),
      thing(critter(FX.orange, { size: 0.09, eyes: FX.white, wings: FX.creamShade }), [-0.4, 0.7, 0], bob(0.08, 0.8), {
        to: cuts[0] / move.seconds + 0.02,
      }),
      thing(voxel(ART['game-hollow-knight'], 0.34, 3), [-0.42, 0.2, 0.05], bob(0.015, 0.6)),
      ...[0, 1, 2].map((i) =>
        thing(orb(0.028, FX.waterLight), [0, 1.2, 0], together(orbit(0.42, 0.2, i / 3), bob(0.1, 0.4, i / 3))),
      ),
    ],
    {
      emitters: [
        air('glow', [FX.waterLight, FX.white], 0.12, 14, [0.012, 0.03], true),
        ...cuts.map((at, i) =>
          pop(
            'gleam',
            [FX.white, FX.waterLight],
            i ? [0.4, 0.3, 0.1] : [-0.4, 0.75, 0.1],
            at / move.seconds,
            34,
            [0.05, 0.11],
          ),
        ),
        win(move.at(4), [FX.white, FX.waterLight]),
      ],
    },
  )
}

export const SIDE_SCROLL_GAMES = {
  'game-crash-bandicoot': crash(),
  'game-mega-man': megaMan(),
  'game-hollow-knight': hollowKnight(),
}
