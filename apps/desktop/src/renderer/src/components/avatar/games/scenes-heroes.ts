/** Fighters with powers: flames, auras, shields and stars. */
import { FX } from '../../../lib/fx-palette'
import { GAME_PIXELS as ART } from '../../../lib/game-icons'
import { bounce, crouch, film, recoil, shiver } from './game-film'
import { air, around, every, foe, game, held, pop, thing, voxel, win, world } from './game-kit'
import { falling, flashing, hopping, type Motion, path, shot, throb, together, turned, twirl } from './game-motions'
import { blast, box, castFront, chargeHip, guard, hipRifle, swingThrough, upper } from './game-poses-combat'
import { armsUp, fistUp, hips, release, windup } from './game-poses-play'
import { critter, figure, orb } from './models-creatures'
import { block } from './models-gear'
import { gun } from './models-guns'
import { crate, gem } from './models-things'
import { shield } from './models-weapons'

const kingOfFighters = () => {
  const move = film(
    [
      [box, 0.6],
      [swingThrough, 0.6],
      [castFront, 0.6],
      [fistUp, 1.7],
    ],
    () => [bounce(1.4, 0.8)],
  )
  const [first, second] = [move.second(1), move.second(2)]
  return game(
    move,
    world([FX.ink, FX.violet], FX.storm, FX.violet, [
      ['neon', FX.pink, 0.66],
      ['stadium', FX.violetDeep, 0.34],
    ]),
    (h) => {
      h.bar(4, 7, 40, 5, 0.9, FX.lemon)
      h.bar(56, 7, 40, 5, h.t > second ? 0 : h.t > first ? 0.5 : 1, FX.tomato)
      for (let i = 0; i < 3; i++) h.box(4 + i * 9, 58, 7, 7, [FX.violet, FX.tomato, FX.sky][i])
      h.text('MAX', 86, 62, 9, h.t % 0.4 > 0.2 ? FX.orange : FX.lemon, 'center')
      h.banner('TEAM WINS', move.at(3), 0.97, FX.violet)
    },
    [
      held(orb(0.1, FX.violet, FX.pink), 'right', throb(0.2, 3), { hold: 'upright', offset: [0, 0.1, 0] }),
      thing(
        voxel(ART['game-the-king-of-fighters'], 0.36),
        [0, 0.18, 0],
        path([
          [first, 0, 0.05, 0.4],
          [first + 0.4, 0.38, 0, 0.1],
        ]),
        { from: first / move.seconds, to: (first + 0.45) / move.seconds },
      ),
      thing(voxel(ART['game-the-king-of-fighters'], 0.6), [0.38, 0.3, 0.05], together(throb(0.12, 3), falling(0, 1)), {
        from: second / move.seconds,
        to: second / move.seconds + 0.12,
      }),
      foe(
        figure({ shirt: FX.white, pants: FX.waterDeep, top: FX.lemon, size: 0.76, reach: true }),
        0.42,
        -0.08,
        0.7,
        second + 0.4,
        0.03,
      ),
      ...[-0.46, -0.32].map((x, i) =>
        thing(
          figure({ shirt: [FX.tomato, FX.sky][i], top: [FX.ink, FX.wood][i], size: 0.5 }),
          [x, 0, -0.2 + i * 0.1],
          hopping(0.05, 1.8, i / 2),
        ),
      ),
    ],
    {
      emitters: [
        ...[first + 0.38, second + 0.2].map((at) =>
          pop('glow', [FX.violet, FX.pink, FX.white], [0.38, 0.45, 0.1], at / move.seconds, 50, [0.05, 0.14]),
        ),
        win(move.at(3), [FX.violet, FX.pink, FX.white]),
      ],
    },
  )
}

const kiBeam = () => {
  const root = block(FX.sky, 0.13, 1.05, 0.13, 0.06)()
  const core = block(FX.white, 0.09, 1.07, 0.15, 0.045)()
  root.add(core)
  return root
}

const dragonBall = () => {
  const move = film(
    [
      [guard, 1.7],
      [chargeHip, 1.1],
      [blast, 1.2],
      [armsUp, 0.9],
    ],
    (second) => [
      shiver(second(0) + 0.2, second(1) - 0.2, 1.5),
      crouch(1.2, second(1), 0.3),
      shiver(second(2), second(3) - 0.4, 1),
    ],
  )
  const wave = move.second(2)
  const beam: Motion = (root, { time }) => {
    const reach = Math.min(1, Math.max(0.001, (time - wave) / 0.3))
    root.scale.set(1 + Math.sin(time * 40) * 0.1, reach, 1 + Math.sin(time * 40) * 0.1)
  }
  return game(
    move,
    world([FX.water, FX.cream], FX.crust, FX.orange, [
      ['clouds', FX.white, 0.4],
      ['peaks', FX.crust, 0.6],
      ['dunes', FX.crust, 0.24],
    ]),
    (h) => {
      h.text('POWER', 97, 9, 5, FX.leaf, 'right')
      h.text(`${h.count(500, 9001, 0.12, 0.5)}`, 97, 18, 9, FX.lemon, 'right')
      if (h.t > move.second(1) && h.t < wave) h.text('KA... ME...', 3, 62, 5, FX.sky)
      if (h.t > wave && h.t < wave + 1.2) h.text('HAAA!', 3, 62, 9)
      h.banner("IT'S OVER 9000!", move.at(3), 0.97, FX.orange)
    },
    [
      held(orb(0.1, FX.sky), 'right', throb(0.25, 4), {
        hold: 'upright',
        offset: [0.06, 0, 0.05],
        from: move.at(1) - 0.03,
        to: move.left(2),
      }),
      thing(kiBeam, [0, 1.12, 0.45], together(turned(-2.66, 0, -0.451), beam), {
        from: wave / move.seconds,
        to: move.at(3) - 0.03,
      }),
      foe(
        critter(FX.violetDeep, { size: 0.2, ears: 'horns', eyes: FX.tomato, belly: FX.white, angry: true }),
        0.42,
        0,
        0.9,
        wave + 0.5,
        0.05,
      ),
      ...around(voxel(ART['game-dragon-ball'], 0.12), 7, 0.44, 0.35, 0.2),
    ],
    {
      emitters: [
        {
          ...air('glow', [FX.lemon, FX.gold, FX.white], 1.6, 90, [0.04, 0.11], true),
          spread: [0.3, 0.5, 0.2],
          from: 0.12,
          to: move.at(1),
        },
        pop('glow', [FX.sky, FX.white], [0.42, 0.35, 0.1], (wave + 0.45) / move.seconds, 90, [0.07, 0.18]),
        win(move.at(3), [FX.orange, FX.lemon, FX.white]),
      ],
    },
  )
}

const discus = () => {
  const root = shield(FX.tomato, FX.white, 'star', true)()
  root.scale.setScalar(0.8)
  root.rotation.y = Math.PI
  return block(FX.waterDeep, 0.001, 0.001, 0.001, 0.0002)().add(root)
}

const marvelRivals = () => {
  const move = film(
    [
      [windup, 0.5],
      [release, 1.1],
      [castFront, 1],
      [hips, 1.4],
    ],
    () => [bounce(1, 0.6)],
  )
  const thrown = move.second(1) - 0.1
  const beams = [move.second(2), move.second(2) + 0.4]
  const back = move.second(2) - 0.35
  return game(
    move,
    world([FX.violetDeep, FX.tomato], FX.storm, FX.lemon, [
      ['stars', FX.white, 0.4],
      ['city', FX.ink, 0.72],
      ['blocks', FX.storm, 0.18],
    ]),
    (h) => {
      h.pixels(ART['game-marvel-rivals'], 13, 13, 18)
      h.bar(32, 120, 36, 4, 0.9, FX.white)
      h.text(`${h.count(0, 100, 0.1, 0.7)}%`, 86, 62, 10, FX.lemon, 'center')
      if (h.t > thrown + 0.4 && h.t < thrown + 1.4) h.text('POW!', 84, 74, 12, FX.tomato, 'center')
      h.banner('ASSEMBLED!', move.at(3), 0.97, FX.lemon)
    },
    [
      held(discus, 'right', undefined, { offset: [0, 0.1, 0], to: thrown / move.seconds }),
      thing(
        discus,
        [0, 0, 0],
        together(
          twirl(3),
          path([
            [thrown, 0, 1.3, 0.4],
            [thrown + 0.4, 0.42, 0.5, 0],
            [thrown + 0.75, -0.42, 0.6, 0],
            [back, -0.2, 1.2, 0.3],
          ]),
        ),
        { from: thrown / move.seconds, to: back / move.seconds },
      ),
      thing(orb(0.08, FX.sky), [0, 0, 0], shot(beams, [-0.05, 1.3, 0.45], [0.42, 0.9, -0.05], 0.22)),
      foe(
        figure({ skin: FX.leaf, shirt: FX.violet, pants: FX.violetDeep, size: 0.64 }),
        0.42,
        -0.05,
        0.7,
        thrown + 0.4,
      ),
      foe(
        figure({ skin: FX.steel, shirt: FX.steelDeep, pants: FX.ink, visor: FX.tomato, size: 0.6 }),
        -0.42,
        -0.05,
        0.9,
        thrown + 0.75,
      ),
      foe(
        critter(FX.steelDeep, { size: 0.12, eyes: FX.tomato, wings: FX.steel, angry: true }),
        0.44,
        0,
        move.second(2) - 0.5,
        beams[1] + 0.2,
        0.5,
      ),
    ],
    {
      emitters: [
        pop('star', [FX.lemon, FX.white], [0.42, 0.5, 0.1], (thrown + 0.4) / move.seconds, 28),
        pop('star', [FX.lemon, FX.white], [-0.42, 0.6, 0.1], (thrown + 0.75) / move.seconds, 28),
        win(move.at(3), [FX.tomato, FX.white, FX.sky]),
      ],
    },
  )
}

const brawlStars = () => {
  const move = film(
    [
      [hipRifle, 1.6],
      [guard, 0.5],
      [upper, 0.7],
      [armsUp, 1.5],
    ],
    () => [recoil([1.6, 2.1, 2.6]), bounce(1.3, 0.8)],
  )
  const shots = [1.6, 2.1, 2.6]
  const ultra = move.second(2)
  return game(
    move,
    world([FX.waterDeep, FX.violet], FX.dough, FX.lemon, [
      ['stars', FX.lemon, 0.3],
      ['town', FX.crust, 0.5],
      ['crates', FX.wood, 0.22],
    ]),
    (h) => {
      h.pixels(ART['game-brawl-stars'], 13, 13, 18)
      for (let i = 0; i < 3; i++)
        h.box(68 + i * 10, 7, 8.6, 4, shots.filter((at) => h.t > at).length > i ? FX.ink : FX.orange)
      h.text(`${h.count(0, 10, 0.2, 0.75)}/10`, 86, 62, 9, FX.violet, 'center')
      h.banner('VICTORY!', move.at(3), 0.97, FX.lemon)
    },
    [
      held(gun({ body: FX.wood, trim: FX.lemon, barrel: 0.34 }), 'right', flashing(shots), { to: move.left(0) }),
      foe(figure({ shirt: FX.leaf, top: FX.lemon, size: 0.5 }), 0.42, 0, 0.7, shots[2], 0.05),
      foe(critter(FX.steel, { size: 0.18, eyes: FX.tomato, angry: true }), 0.42, 0, 2.9, ultra + 0.2, 0.05),
      thing(crate(FX.violet, FX.gold, 0.26), [-0.42, 0, 0], undefined, { to: ultra / move.seconds }),
      ...around(gem(FX.violet, 0.055), 5, 0.4, 1.05, 0.3).map((prop) => ({ ...prop, from: ultra / move.seconds })),
    ],
    {
      emitters: [
        ...every(1.6, 2.6, 0.5).map((at) => pop('star', [FX.orange, FX.lemon], [0.4, 0.3, 0.1], at / move.seconds, 14)),
        pop('gleam', [FX.violet, FX.white], [-0.42, 0.2, 0.1], ultra / move.seconds, 50, [0.05, 0.12]),
        win(move.at(3), [FX.lemon, FX.violet, FX.white]),
      ],
    },
  )
}

export const HEROES_GAMES = {
  'game-the-king-of-fighters': kingOfFighters(),
  'game-dragon-ball': dragonBall(),
  'game-marvel-rivals': marvelRivals(),
  'game-brawl-stars': brawlStars(),
}
