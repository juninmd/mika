/** Better with friends: suspects and ghosts. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, lookAround, shiver } from './game-film'
import { air, game, held, pop, thing, voxel, world } from './game-kit'
import { bob, entering, felled, hopping, passing, throb, together } from './game-motions'
import { castUp, sideArm } from './game-poses-combat'
import { chin, pointFar, phone as reading, scared } from './game-poses-play'
import { orb } from './models-creatures'
import { block } from './models-gear'
import { sign } from './models-things'
import { phone } from './models-vehicles'

/** Better with friends: suspects, ghosts and a living room full of sport. */

const amongUs = () => {
  const move = film(
    [
      [reading, 1.2],
      [scared, 0.9],
      [chin, 1],
      [pointFar, 1.6],
    ],
    () => [lookAround(0.3, 0.45), bounce(0.8, 0.4)],
  )
  const [body, vote] = [move.second(1), move.second(3)]
  const crewmate = (tint: string) => () => {
    const root = block(tint, 0.22, 0.34, 0.18, 0.09)()
    const [visor, pack] = [block(FX.sky, 0.16, 0.09, 0.06, 0.028)(), block(tint, 0.08, 0.18, 0.13, 0.03)()]
    visor.position.set(0.02, 0.2, 0.08)
    pack.position.set(-0.13, 0.08, 0)
    root.add(visor, pack)
    for (const x of [-0.055, 0.055]) {
      const leg = block(tint, 0.08, 0.09, 0.11, 0.03)()
      leg.position.set(x, -0.05, 0)
      root.add(leg)
    }
    return root
  }
  return game(
    move,
    world([FX.ink, FX.storm], FX.steelDeep, FX.tomato, [
      ['stars', FX.white, 0.5],
      ['panels', FX.steelDeep, 0.5],
    ]),
    (h) => {
      h.bar(4, 7, 50, 5, 0.3 + 0.5 * h.ramp(0.1, 0.8), FX.leaf)
      h.text('TASKS', 4, 17, 4.6)
      h.banner('EMERGENCY MEETING', body / move.seconds, vote / move.seconds, FX.tomato)
      h.banner('RED WAS SUS', vote / move.seconds, 0.97, FX.white)
    },
    [
      held(phone(FX.steel, FX.mint), 'right', undefined, { to: move.left(0) }),
      thing(crewmate(FX.water), [-0.44, 0.05, 0.05], hopping(0.04, 1.5)),
      thing(crewmate(FX.leaf), [-0.27, 0.05, 0.36], hopping(0.04, 1.5, 0.4)),
      thing(crewmate(FX.lemon), [0.26, 0.05, 0.38], felled(body - 0.2), { to: vote / move.seconds }),
      thing(
        crewmate(FX.tomato),
        [0.42, 0.05, 0.02],
        together(hopping(0.04, 1.5, 0.7), (root, { time }) => {
          const away = Math.max(0, time - vote - 0.5)
          root.position.y += away * 0.95
          root.position.z -= away * 0.2
          root.rotation.z = away * 2.2
        }),
      ),
      thing(
        sign(
          FX.tomatoDeep,
          (g, s) => {
            g.fillStyle = FX.white
            g.font = `700 ${s * 0.62}px sans-serif`
            g.textAlign = 'center'
            g.textBaseline = 'middle'
            g.fillText('?', s / 2, s / 2)
          },
          0.26,
        ),
        [0.4, 1.15, -0.1],
        bob(0.015),
        { from: move.at(2) - 0.02, to: move.at(3) },
      ),
    ],
    { emitters: [pop('star', [FX.tomato, FX.white], [0.42, 0.4, 0.1], (vote + 0.5) / move.seconds, 30)] },
  )
}

const ghost = voxel(ART['game-phasmophobia'], 0.46, 3)

const torch = () => {
  const root = block(FX.ink, 0.05, 0.2, 0.05, 0.02)()
  const light = orb(0.06, FX.seed)()
  light.position.y = 0.23
  root.add(light)
  return root
}

const cross = () => {
  const root = block(FX.wood, 0.045, 0.34, 0.03, 0.01)()
  const arm = block(FX.wood, 0.2, 0.045, 0.03, 0.01)()
  arm.position.y = 0.2
  root.add(arm)
  return root
}

const candle = () => {
  const root = block(FX.cream, 0.06, 0.16, 0.06, 0.02)()
  const fire = orb(0.03, FX.flame, FX.seed)()
  fire.position.y = 0.2
  root.add(fire)
  return root
}

const phasmophobia = () => {
  const move = film(
    [
      [sideArm, 1.1],
      [reading, 1.2],
      [scared, 1.4],
      [castUp, 1.1],
    ],
    (second) => [lookAround(0.35, 0.45), shiver(second(2) - 0.2, second(3) - 0.3, 1.2)],
  )
  const scare = move.second(2) - 0.3
  return game(
    move,
    world([FX.ink, FX.storm], FX.soot, FX.sky, [
      ['houses', FX.storm, 0.7],
      ['trees', FX.ink, 0.4],
    ]),
    (h) => {
      const level = h.t < scare - 1 ? 1 + Math.floor((h.t * 2) % 2) : 5
      for (let i = 0; i < 5; i++)
        h.box(73 + i * 4.8, 58, 4, 5, i < level ? [FX.leaf, FX.lemon, FX.orange, FX.flame, FX.tomato][i] : FX.ink)
      h.text('EMF', 97, 53, 5, FX.white, 'right')
      h.text(`SANITY ${100 - h.count(0, 72, 0.15, 0.7)}%`, 4, 10, 6, FX.sky)
      if (h.t > scare && h.t < scare + 1.4) h.text('BOO!', 15, 66, 11, FX.white, 'center')
      h.banner('GHOST IDENTIFIED', move.at(3), 0.97, FX.sky)
    },
    [
      held(torch, 'right', undefined, { to: move.left(0) }),
      held(phone(FX.ink, FX.mint), 'right', undefined, { from: move.at(1) - 0.05, to: move.left(1) }),
      thing(ghost, [0.36, 0.45, 0.02], together(entering(scare, 0.2, 0.3), bob(0.07, 0.8), throb(0.05, 2)), {
        from: scare / move.seconds,
        to: move.at(3) + 0.03,
      }),
      thing(ghost, [-0.3, 1.1, -0.4], together(passing(-0.2, 0.8, 5), bob(0.05)), { to: scare / move.seconds }),
      held(cross, 'right', undefined, { tilt: [0, Math.PI / 2, 0], from: move.at(3) - 0.04 }),
      ...[-0.42, 0.44].map((x, i) => thing(candle, [x, 0, 0.2 + i * 0.05], throb(0.02, 3))),
    ],
    {
      emitters: [
        air('glow', [FX.sky], 0.1, 8, [0.012, 0.03], true),
        pop('gleam', [FX.white, FX.sky], [0.36, 0.6, 0.1], move.at(3) + 0.03, 60, [0.05, 0.13]),
      ],
    },
  )
}

export const PARTY_GAMES = {
  'game-among-us': amongUs(),
  'game-phasmophobia': phasmophobia(),
}
