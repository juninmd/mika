/** Cards and bombs. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, film, sidestep, sway } from './game-film'
import { foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { between, bob, drop, flashing, path, throb, together } from './game-motions'
import { armsUp, chin, deal, cards as fan, fistUp, palmHigh, release, scared, windup } from './game-poses-play'
import { critter, orb } from './models-creatures'
import { block } from './models-gear'
import { bomb, crate } from './models-things'

/** Cards, bombs, blocks and a very long snake. */

/** Light gun, plastic guitar, cards, bombs and games of the bus ride. */

const playingCard =
  (suit: string, back = false) =>
  () => {
    const root = block(back ? FX.tomatoDeep : FX.white, 0.15, 0.21, 0.008, 0.004)()
    const mark = block(suit, 0.055, 0.055, 0.012, 0.005)()
    mark.position.set(0, 0.08, 0)
    mark.children[0].rotation.z = Math.PI / 4
    root.add(mark)
    return root
  }

const solitaire = () => {
  const move = film(
    [
      [chin, 1.1],
      [fan, 1.3],
      [deal, 0.8],
      [armsUp, 2.1],
    ],
    () => [sway(0.4, 0.05)],
  )
  const won = move.at(3)
  const hand = () => {
    const root = block(FX.white, 0.001, 0.001, 0.001, 0.0002)()
    for (let i = 0; i < 4; i++) {
      const one = playingCard(i % 2 ? FX.ink : FX.tomato)()
      one.rotation.z = (1.5 - i) * 0.28
      one.position.set((i - 1.5) * 0.03, 0.02, i * 0.006)
      one.scale.setScalar(0.62)
      root.add(one)
    }
    return root
  }
  return game(
    move,
    world([FX.leaf, FX.leafDeep], FX.leafDeep, FX.creamShade, [['board', FX.leaf, 0.95]]),
    (h) => {
      h.text(`${h.count(0, 730, 0.15, 0.6)}`, 4, 10, 7)
      h.text(`${h.count(0, 52, 0.15, 0.6)}/52`, 97, 10, 7, FX.lemon, 'right')
      h.banner('YOU WIN!', won, 0.97, FX.lemon)
    },
    [
      held(hand, 'left', undefined, {
        hold: 'upright',
        offset: [0, 0.02, 0.04],
        from: move.at(1) - 0.04,
        to: move.left(2),
      }),
      ...[0, 1, 2, 3].map((i) =>
        thing(
          playingCard([FX.tomato, FX.ink, FX.tomato, FX.ink][i]),
          [-0.44 + i * 0.29 + (i > 1 ? 0.01 : 0), 0.02, 0.1],
          drop(1.4 + i * 0.4, 0.8, 0.5),
        ),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        thing(
          playingCard(i % 2 ? FX.ink : FX.tomato),
          [0, 0.02, i % 2 ? -0.2 : 0.3],
          together((root, { time }) => {
            const age = Math.max(0, time - move.second(3) - i * 0.13)
            const side = i % 2 ? 1 : -1
            root.position.x += side * (0.1 + age * 0.24)
            root.position.y += Math.abs(Math.cos(age * 4.2)) * 1.3 * Math.exp(-age * 0.7)
            root.scale.multiplyScalar(age > 0 ? Math.max(0.001, 1 - Math.max(0, age - 1.4) * 4) : 0.001)
          }),
          { from: won },
        ),
      ),
    ],
    { emitters: [win(won)] },
  )
}

const bomberman = () => {
  const move = film(
    [
      [palmHigh, 0.9],
      [windup, 0.4],
      [release, 0.5],
      [scared, 0.9],
      [fistUp, 1.6],
    ],
    () => [bounce(1.3, 0.8)],
    (t, second) => ({ x: sidestep(t, [[second(3) - 0.3, second(4) - 0.2, -0.1]]) }),
  )
  const placed = move.second(2)
  const boom = move.second(3) + 0.5
  return game(
    move,
    world([FX.leaf, FX.husk], FX.leaf, FX.orange, [
      ['blocks', FX.steel, 0.44],
      ['bricks', FX.crust, 0.2],
    ]),
    (h) => {
      h.pixels(ART['game-bomberman'], 13, 12, 17)
      h.text(`x${h.p > move.at(4) ? 3 : 2}`, 24, 12, 8)
      h.text(`2:${String(59 - Math.floor(h.t * 3)).padStart(2, '0')}`, 97, 10, 8, FX.white, 'right')
      if (h.t > boom && h.t < boom + 0.9) h.text('KABOOM!', 82, 74, 9, FX.orange, 'center')
      h.banner('POWER UP!', move.at(4), 0.97, FX.orange)
    },
    [
      held(bomb, 'right', flashing([1.3, 1.6, 1.9], 'flash', 0.2), {
        hold: 'upright',
        offset: [0, 0.03, 0.03],
        to: (placed - 0.1) / move.seconds,
      }),
      thing(
        bomb,
        [0, 0, 0],
        together(
          path([
            [placed - 0.1, 0, 1.2, 0.45],
            [placed + 0.3, 0.36, 0, 0.25],
          ]),
          throb(0.1, 3),
        ),
        { from: (placed - 0.1) / move.seconds, to: boom / move.seconds },
      ),
      thing(crate(FX.crust, FX.wood, 0.28), [0.42, 0, -0.1], undefined, { to: boom / move.seconds + 0.01 }),
      foe(critter(FX.orange, { size: 0.13, eyes: FX.white, angry: true }), 0.42, 0.42, 0.9, boom, 0.04),
      ...[
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.5, 0],
        [-0.5, 0],
      ].map(([x, z]) =>
        thing(
          orb(0.09, FX.flame, FX.flameCore),
          [0.36 + x * 0.24, 0.12, 0.25 + z * 0.24],
          together(between(boom, boom + 0.75), throb(0.15, 5)),
        ),
      ),
      thing(voxel(ART['game-bomberman'], 0.24), [0.4, 0.14, -0.05], bob(0.03), { from: move.at(4) }),
    ],
    {
      emitters: [
        pop('glow', [FX.flameCore, FX.orange, FX.flame], [0.36, 0.2, 0.25], boom / move.seconds, 90, [0.08, 0.2]),
        win(move.at(4), [FX.orange, FX.lemon, FX.white]),
      ],
    },
  )
}

export const POCKET_GAMES = {
  'game-solitaire': solitaire(),
  'game-bomberman': bomberman(),
}
