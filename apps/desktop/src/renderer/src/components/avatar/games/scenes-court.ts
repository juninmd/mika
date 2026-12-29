/** The last shot, a serve and a strike. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, jumper, type Leap, leapLegs, sway } from './game-film'
import { foe, game, held, pop, thing, win, world } from './game-kit'
import { hopping, type Motion, path, roll, struck, together } from './game-motions'
import { swingBack, swingThrough } from './game-poses-combat'
import { armsUp, dribble, fistUp, hoop, release, windup } from './game-poses-play'
import { critter, sphere } from './models-creatures'
import { block } from './models-gear'
import { coin } from './models-things'

const hoopBoard = () => {
  const root = block(FX.steelDeep, 0.04, 1.35, 0.04, 0.01)()
  const [board, mark, hoopRim] = [
    block(FX.white, 0.36, 0.26, 0.03, 0.01)(),
    block(FX.tomato, 0.13, 0.1, 0.035, 0.008)(),
    block(FX.orange, 0.2, 0.025, 0.16, 0.012)(),
  ]
  board.position.y = 1.32
  mark.position.y = 1.36
  hoopRim.position.set(0, 1.33, 0.1)
  root.add(board, mark, hoopRim)
  for (let i = -2; i <= 2; i++) {
    const net = block(FX.creamShade, 0.01, 0.14, 0.01, 0.003)()
    net.position.set(i * 0.035, 1.19, 0.16)
    root.add(net)
  }
  return root
}

const nba = () => {
  const leaps: Leap[] = [[4.05, 0.22, 0.8]]
  const move = film(
    [
      [dribble, 2.4],
      [hoop, 0.8],
      [fistUp, 1.9],
    ],
    () => [leapLegs(leaps), bounce(1.8, 0.7)],
    jumper(leaps),
  )
  const shoot = 4.25
  const pounding: Motion = (root, { time }) => {
    root.position.y += Math.abs(Math.cos(time * Math.PI * 1.8)) * 0.62
  }
  const basket = sphere(0.12, 'basket')
  return game(
    move,
    world([FX.violetDeep, FX.orange], FX.crust, FX.orange, [
      ['stadium', FX.ink, 0.72],
      ['panels', FX.crust, 0.12],
    ]),
    (h) => {
      h.box(4, 5, 56, 9, FX.ink)
      h.text(`MIKA ${h.t > shoot + 0.8 ? 101 : 98} - 99`, 32, 9.7, 5.8, FX.white, 'center')
      h.text(`0:0${Math.max(0, 5 - Math.floor(h.t))}`, 97, 10, 7, FX.tomato, 'right')
      h.banner('BUZZER BEATER', (shoot + 0.8) / move.seconds, 0.97, FX.orange)
    },
    [
      thing(basket, [-0.36, 0.12, 0.2], pounding, { to: move.at(1) - 0.05 }),
      thing(
        basket,
        [0, 0, 0],
        together(
          roll(-1.2),
          path([
            [shoot, -0.05, 1.85, 0.2],
            [shoot + 0.4, 0.22, 2.1, 0],
            [shoot + 0.8, 0.42, 1.45, -0.12],
            [shoot + 1.2, 0.42, 0.12, 0],
          ]),
        ),
        { from: move.at(1) - 0.04 },
      ),
      thing(hoopBoard, [0.43, 0, -0.2], struck([shoot + 0.8])),
    ],
    {
      emitters: [
        pop('star', [FX.orange, FX.lemon], [0.42, 1.4, 0], (shoot + 0.8) / move.seconds, 40),
        pop(
          'paper',
          [FX.orange, FX.violet, FX.white],
          [0, 1.7, 0.1],
          (shoot + 0.9) / move.seconds,
          80,
          [0.03, 0.06],
          false,
        ),
      ],
    },
  )
}

const racket = () => {
  const root = block(FX.tomato, 0.035, 0.2, 0.035, 0.014)()
  const face = coin(FX.white, 0.105)()
  const edge = coin(FX.tomatoDeep, 0.125)()
  face.position.set(0, 0.29, 0.012)
  edge.position.y = 0.29
  for (const disc of [face, edge]) disc.scale.y = 1.25
  root.add(edge, face)
  return root
}

const bowlingBall = () => {
  const root = critter(FX.violet, { size: 0.001 })()
  root.add(block(FX.violet, 0.2, 0.2, 0.2, 0.1)())
  return root
}

const pin = () => {
  const root = block(FX.white, 0.09, 0.18, 0.09, 0.04)()
  const [neck, band] = [block(FX.white, 0.055, 0.14, 0.055, 0.027)(), block(FX.tomato, 0.062, 0.025, 0.062, 0.012)()]
  neck.position.y = 0.15
  band.position.y = 0.185
  root.add(neck, band)
  return root
}

const wiiSports = () => {
  const move = film(
    [
      [swingBack, 0.7],
      [swingThrough, 1],
      [windup, 0.5],
      [release, 1],
      [armsUp, 1.5],
    ],
    () => [bounce(1.1, 0.7), sway(0.5, 0.05)],
  )
  const serve = move.second(1) - 0.08
  const bowl = move.second(3) - 0.1
  const pinsFall = bowl + 0.75
  return game(
    move,
    world([FX.sky, FX.white], FX.dough, FX.water, [
      ['clouds', FX.white, 0.4],
      ['stadium', FX.waterLight, 0.4],
      ['panels', FX.dough, 0.14],
    ]),
    (h) => {
      h.text(h.p < move.at(2) ? 'TENNIS 40-0' : 'BOWLING', 4, 10, 6.5)
      h.pixels(ART['game-wii-sports'], 87, 12, 16)
      if (h.t > serve + 0.3 && h.t < serve + 1.1) h.text('NICE!', 84, 66, 11, FX.lemon, 'center')
      h.banner('STRIKE!', pinsFall / move.seconds, 0.97, FX.sky)
    },
    [
      held(racket, 'right', undefined, { to: move.left(1) }),
      thing(
        sphere(0.045, 'tennis'),
        [0, 0, 0],
        path([
          [serve - 0.7, 0.42, 1.7, -0.3],
          [serve, -0.1, 1.35, 0.45],
          [serve + 0.5, 0.42, 1.8, -0.4],
        ]),
        { to: (serve + 0.5) / move.seconds },
      ),
      held(bowlingBall, 'right', undefined, {
        hold: 'upright',
        offset: [0, -0.02, 0],
        from: move.at(2) - 0.05,
        to: bowl / move.seconds,
      }),
      thing(
        bowlingBall,
        [0, 0, 0],
        together(
          path([
            [bowl, -0.1, 1.1, 0.45],
            [bowl + 0.25, 0, 0.12, 0.45],
            [pinsFall, 0.36, 0.12, 0],
          ]),
          roll(1.4),
        ),
        { from: bowl / move.seconds, to: (pinsFall + 0.1) / move.seconds },
      ),
      ...[
        [0.32, 0.1],
        [0.44, 0.1],
        [0.38, -0.05],
      ].map(([x, z], i) => foe(pin, x, z, move.second(2) - 0.4, pinsFall + i * 0.06)),
      thing(critter(FX.cream, { size: 0.15, belly: FX.sky }), [-0.42, 0, 0], hopping(0.08, 1.6)),
    ],
    {
      emitters: [
        pop('star', [FX.lemon, FX.white], [0.38, 0.2, 0.05], pinsFall / move.seconds, 34),
        win(pinsFall / move.seconds + 0.02, [FX.sky, FX.white, FX.lemon]),
      ],
    },
  )
}

export const COURT_GAMES = {
  'game-nba-2k': nba(),
  'game-wii-sports': wiiSports(),
}
