/** At the wheel: karts, supercars and a car that plays football. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { film, sway } from './game-film'
import { air, game, held, pop, thing, voxel, win, world } from './game-kit'
import { bob, entering, jolt, type Motion, path, rumble, steered, together, twirl } from './game-motions'
import { drive, fistUp, lift, release, steer, steerLeft, steerRight, windup } from './game-poses-play'
import { block } from './models-gear'
import { trophy } from './models-things'
import { cabrio, kart, rim } from './models-vehicles'

const mystery = () => {
  const root = block(FX.gold, 0.18, 0.18, 0.18, 0.025)()
  for (const turn of [0, 1, 2, 3]) {
    const mark = block(FX.white, 0.06, 0.1, 0.012, 0.005)()
    mark.position.set(Math.sin((turn * Math.PI) / 2) * 0.09, 0.04, Math.cos((turn * Math.PI) / 2) * 0.09)
    mark.rotation.y = (turn * Math.PI) / 2
    root.add(mark)
  }
  return root
}

const marioKart = () => {
  const move = film(
    [
      [steer, 1.2],
      [steerLeft, 0.7],
      [windup, 0.5],
      [release, 0.5],
      [steerRight, 0.8],
      [fistUp, 1.2],
    ],
    () => [sway(0.7, 0.07)],
  )
  const thrown = move.second(3) - 0.1
  const shell = voxel(ART['game-mario-kart'], 0.2)
  return game(
    move,
    world(
      [FX.sky, FX.pink],
      FX.storm,
      FX.lemon,
      [
        ['clouds', FX.white, 0.5],
        ['sweets', FX.mint, 0.5],
        ['hills', FX.leaf, 0.3],
        ['road', FX.storm, 0.18],
      ],
      0.75,
    ),
    (h) => {
      const place = h.t > thrown + 0.5 ? 1 : h.t > 2.6 ? 3 : 8
      h.text(`${place}${place === 1 ? 'st' : place === 3 ? 'rd' : 'th'}`, 4, 13, 14, place === 1 ? FX.lemon : FX.white)
      h.box(79, 5, 17, 17, FX.ink)
      h.pixels(ART['game-mario-kart'], 87.5, 13.5, 13)
      h.text(`LAP ${1 + h.count(0, 2, 0.1, 0.7)}/3`, 97, 62, 6, FX.white, 'right')
      h.banner('FINISH!', move.at(5), 0.97)
    },
    [
      thing(kart(FX.tomato, FX.white), [0, 0, 0.34], together(rumble(0.004), jolt([2.6, 4.4], 0.08))),
      thing(rim, [0, 1.05, 0.34], steered, { to: move.at(2) - 0.02 }),
      thing(rim, [0, 1.05, 0.34], steered, { from: move.at(4) - 0.04, to: move.left(4) }),
      held(shell, 'right', undefined, {
        hold: 'upright',
        offset: [0, 0.08, 0],
        from: move.at(2) - 0.05,
        to: thrown / move.seconds,
      }),
      thing(
        shell,
        [0, 0, 0],
        together(
          twirl(2),
          path([
            [thrown, -0.05, 1.3, 0.45],
            [thrown + 0.5, 0.42, 0.35, -0.2],
          ]),
        ),
        { from: thrown / move.seconds, to: (thrown + 0.52) / move.seconds },
      ),
      thing(kart(FX.leaf, FX.white), [0.43, 0, -0.42], together(entering(1.4, 0.2), rumble(0.004)), {
        to: (thrown + 0.7) / move.seconds,
      }),
      ...[-0.4, 0.4].map((x, i) =>
        thing(mystery, [x, 1.05, -0.2], together(twirl(0.4, i / 2), bob(0.04)), { to: 2.5 / move.seconds }),
      ),
    ],
    {
      emitters: [
        pop('star', [FX.leaf, FX.white, FX.lemon], [0.42, 0.4, -0.1], (thrown + 0.5) / move.seconds, 40),
        {
          ...air('glow', [FX.water, FX.orange], 0.3, 40, [0.015, 0.04], true),
          at: [0, 0.1, 0.4],
          spread: [0.4, 0.04, 0.1],
          from: move.at(1),
          to: move.at(2),
        },
        win(move.at(5)),
      ],
    },
  )
}

/** Red, red, red, green. */
const lights =
  (at: number): Motion =>
  (root, { time }) => {
    root.children.forEach((lamp, i) => {
      if (i > 0) lamp.visible = time > at + i * 0.45 - 0.45
    })
  }

const startLights = () => {
  const root = block(FX.ink, 0.42, 0.14, 0.05, 0.02)()
  for (let i = 0; i < 3; i++) {
    const lamp = block(i === 2 ? FX.leaf : FX.tomato, 0.09, 0.09, 0.06, 0.03)()
    lamp.position.set((i - 1) * 0.13, 0.025, 0.01)
    root.add(lamp)
  }
  return root
}

const granTurismo = () => {
  const move = film(
    [
      [steer, 1.8],
      [steerLeft, 0.8],
      [steerRight, 0.8],
      [steer, 0.5],
      [lift, 1.7],
    ],
    () => [sway(0.45, 0.05)],
  )
  return game(
    move,
    world(
      [FX.sky, FX.cream],
      FX.steelDeep,
      FX.tomato,
      [
        ['clouds', FX.white, 0.4],
        ['stadium', FX.steel, 0.44],
        ['trees', FX.leafDeep, 0.3],
        ['road', FX.storm, 0.18],
      ],
      1,
      [2.1 / move.seconds, move.at(4) - 0.03],
    ),
    (h) => {
      h.text(`1:${20 + Math.floor(h.t * 4)}.${Math.floor(h.t * 100) % 100}`, 4, 10, 7)
      h.text(`${h.t < 2.1 ? 0 : h.count(0, 312, 0.24, 0.6)}`, 97, 60, 12, FX.white, 'right')
      h.text('km/h', 97, 69, 4.6, FX.creamShade, 'right')
      h.text('P1', 97, 10, 8, FX.lemon, 'right')
      h.banner('GOLD LICENSE', move.at(4), 0.97)
    },
    [
      thing(cabrio(FX.tomato, FX.white, true), [0, 0, 0.36], together(rumble(0.003), jolt([2.1], 0.04))),
      thing(rim, [0, 1.05, 0.36], steered, { to: move.left(3) }),
      thing(startLights, [0, 1.95, 0], lights(0.7), { anchor: 'stage', to: 2.7 / move.seconds }),
      thing(trophy, [0, 1.5, 0.12], undefined, { from: move.at(4) - 0.03, to: move.left(4) }),
      thing(
        voxel(ART['game-gran-turismo'], 0.3),
        [0.44, 0.1, -0.4],
        path([
          [2.4, 0, 0, 0],
          [3.8, -0.88, 0, 0],
        ]),
        { to: 3.9 / move.seconds },
      ),
    ],
    {
      emitters: [
        {
          ...air('puff', [FX.creamShade], 0.2, 30, [0.05, 0.1]),
          at: [0, 0.08, 0.2],
          spread: [0.45, 0.04, 0.1],
          from: 2 / move.seconds,
          to: 2.8 / move.seconds,
        },
        pop('paper', [FX.white, FX.ink, FX.gold], [0, 1.7, 0.1], move.at(4), 90, [0.03, 0.06], false),
      ],
    },
  )
}

const police = () => {
  const root = kart(FX.ink, FX.white)()
  for (const [i, color] of [FX.tomato, FX.water].entries()) {
    const lamp = block(color, 0.09, 0.06, 0.06, 0.02)()
    lamp.position.set(i ? 0.06 : -0.06, 0.42, 0)
    root.add(lamp)
  }
  return root
}

const needForSpeed = () => {
  const move = film(
    [
      [drive, 1.8],
      [steerLeft, 0.7],
      [steerRight, 0.8],
      [drive, 1.8],
    ],
    () => [sway(0.6, 0.07)],
  )
  const nitro = move.second(2)
  return game(
    move,
    world(
      [FX.ink, FX.violetDeep],
      FX.storm,
      FX.sky,
      [
        ['stars', FX.white, 0.3],
        ['neon', FX.pink, 0.62],
        ['city', FX.ink, 0.4],
        ['road', FX.soot, 0.18],
      ],
      1.2,
    ),
    (h) => {
      h.pixels(ART['game-need-for-speed'], 13, 13, 18)
      h.text(`${h.count(80, 387, 0.1, 0.75) + (Math.floor(h.t * 12) % 3)}`, 97, 60, 13, FX.sky, 'right')
      h.text('KM/H', 97, 69, 4.6, FX.white, 'right')
      h.bar(56, 7, 40, 4, h.t > nitro ? Math.max(0, 1 - (h.t - nitro) / 2) : h.ramp(0.1, 0.4), FX.water)
      h.text('HEAT', 56, 16, 4.6)
      h.stars(72, 16, 4, 5, FX.tomato)
      if (h.t > nitro && h.t < nitro + 1.2) h.text('NITRO', 16, 62, 8, FX.sky, 'center')
      h.banner('ESCAPED!', move.at(3), 0.97, FX.sky)
    },
    [
      thing(cabrio(FX.sky, FX.ink, true), [0, 0, 0.36], together(rumble(0.004), jolt([nitro], 0.05))),
      thing(rim, [0, 1.05, 0.36], steered),
      thing(
        police,
        [0.24, 0, -0.5],
        together(
          rumble(0.005),
          path([
            [1.2, 0, 0, -0.3],
            [2, 0, 0, 0],
            [nitro, 0, 0, 0],
            [nitro + 0.8, 0.5, 0, -0.2],
          ]),
        ),
        { to: (nitro + 0.8) / move.seconds },
      ),
      thing(
        police,
        [-0.24, 0, -0.55],
        together(
          rumble(0.005),
          path([
            [1.6, 0, 0, -0.3],
            [2.4, 0, 0, 0],
            [nitro, 0, 0, 0],
            [nitro + 0.9, -0.5, 0, -0.2],
          ]),
        ),
        { to: (nitro + 0.9) / move.seconds },
      ),
    ],
    {
      emitters: [
        {
          ...air('glow', [FX.sky, FX.water, FX.white], 0.1, 90, [0.04, 0.1], true),
          at: [0, 0.25, 0.1],
          spread: [0.45, 0.08, 0.06],
          from: move.at(2),
          to: move.at(3) + 0.05,
        },
        win(move.at(3), [FX.sky, FX.white]),
      ],
    },
  )
}

export const RACING_GAMES = {
  'game-mario-kart': marioKart(),
  'game-gran-turismo': granTurismo(),
  'game-need-for-speed': needForSpeed(),
}
