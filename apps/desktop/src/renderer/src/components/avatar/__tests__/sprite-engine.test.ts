import { VTUBER_EXPRESSIONS } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { AVATAR_MODELS, SPRITE_MODELS } from '../../live2d/model-path'
import { isSpriteModelPath, SPRITE_ACTIONS, SpriteEngine } from '../sprite-engine'

describe('backend sprite (pixel/anime)', () => {
  it('reconhece skin sprite pelo caminho público', () => {
    expect(isSpriteModelPath('sprite/mika-pixel.webp')).toBe(true)
    expect(isSpriteModelPath('sprite/mika-anime.webp')).toBe(true)
    expect(isSpriteModelPath('vrm/mika/mika.vrm')).toBe(false)
    expect(isSpriteModelPath('live2d/haru/haru.model3.json')).toBe(false)
    expect(isSpriteModelPath(null)).toBe(false)
  })

  it('o catálogo oferece as duas sprites embutidas ao lado dos VRM, sem id repetido', () => {
    expect(SPRITE_MODELS.map((m) => m.id)).toEqual(['sprite-pixel', 'sprite-anime'])
    for (const model of SPRITE_MODELS) {
      expect(isSpriteModelPath(model.path), model.id).toBe(true)
      expect(model.preview, model.id).toBe(model.path)
      expect(model.bundled, model.id).toBe(true)
      expect(AVATAR_MODELS).toContain(model)
    }
    const ids = AVATAR_MODELS.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('declara a capacidade que não tem: sem rig de corpo, com ações nomeadas', () => {
    const engine = new SpriteEngine()
    expect(engine.capabilities).toEqual({ bodyRig: false, namedActions: true })
    expect(SPRITE_ACTIONS).toContain('wave')
  })

  it('toda expressão do vocabulário move o sprite (nada cai em silêncio)', () => {
    for (const expression of VTUBER_EXPRESSIONS) {
      const engine = new SpriteEngine()
      engine.setExpression(expression, 1)
      const frames = [0, 400, 900, 1600].map((t) => engine.frame(t))
      const moved = frames.some((f) => Math.abs(f.y) > 0.5 || Math.abs(f.rotate) > 0.2 || f.scaleY !== 1)
      expect(moved, expression).toBe(true)
    }
  })

  it('ocioso respira e balança; falando, o volume do TTS vira bounce', () => {
    const engine = new SpriteEngine()
    const idle = [0, 1000, 2000, 3000].map((t) => engine.frame(t).y)
    expect(Math.max(...idle) - Math.min(...idle)).toBeGreaterThan(2)

    const volume = { current: 0 }
    engine.setLipSyncSources(volume)
    engine.setSpeaking(true)
    const quiet = engine.frame(500).y
    volume.current = 0.9
    const loud = engine.frame(500).y
    expect(loud).toBeLessThan(quiet - 2)
  })

  it('pisca de tempos em tempos sem fechar o corpo inteiro', () => {
    const engine = new SpriteEngine()
    const scales = Array.from({ length: 80 }, (_, i) => engine.frame(i * 100).scaleY)
    expect(Math.min(...scales)).toBeLessThan(0.995)
    expect(Math.min(...scales)).toBeGreaterThan(0.9)
  })

  it('poke, head-pat e ação nomeada reagem e decaem', () => {
    const engine = new SpriteEngine()
    engine.reactToPoke(1000)
    expect(Math.abs(engine.frame(1150).rotate)).toBeGreaterThan(1)
    expect(Math.abs(engine.frame(4000).rotate)).toBeLessThan(1.5)

    engine.reactToHeadPat(5000)
    expect(engine.frame(5200).y).toBeGreaterThan(1)

    engine.playAction('wave', 8000)
    const wave = [8100, 8300, 8500].map((t) => engine.frame(t).rotate)
    expect(Math.max(...wave) - Math.min(...wave)).toBeGreaterThan(2)
  })

  it('cursor inclina e vento aumenta o balanço; dispose congela no repouso', () => {
    const engine = new SpriteEngine()
    engine.setCursorTarget(1, 0)
    expect(engine.frame(0).x).toBeGreaterThan(2)
    engine.setCursorTarget(-1, 0)
    expect(engine.frame(0).x).toBeLessThan(-2)

    const calm = new SpriteEngine()
    const windy = new SpriteEngine()
    windy.setWind(1)
    const sway = (e: SpriteEngine) => {
      const xs = Array.from({ length: 40 }, (_, i) => e.frame(i * 200).x)
      return Math.max(...xs) - Math.min(...xs)
    }
    expect(sway(windy)).toBeGreaterThan(sway(calm))

    engine.dispose()
    expect(engine.frame(1234)).toEqual({ x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 })
  })

  it('inclina-se para ouvir e para o outro lado ao pensar, e volta ao fim da conversa', () => {
    const lean = (phase: 'listening' | 'thinking' | 'idle') => {
      const [talking, quiet] = [new SpriteEngine(), new SpriteEngine()]
      talking.setConversation(phase, 'statement')
      let tilt = 0
      for (let now = 0; now < 3000; now += 16) tilt = talking.frame(now).rotate - quiet.frame(now).rotate
      return tilt
    }
    expect(lean('listening')).toBeGreaterThan(2)
    expect(lean('thinking')).toBeLessThan(-1.5)
    expect(lean('idle')).toBeCloseTo(0)
  })

  it('a pose que abre a frase dela vira gesto, não só humor', () => {
    const [cued, plain] = [new SpriteEngine(), new SpriteEngine()]
    cued.setExpression('wave', 1, true)
    plain.setExpression('wave', 1)
    const now = performance.now() + 500
    expect(cued.frame(now).rotate).not.toBeCloseTo(plain.frame(now).rotate, 2)
  })
})

describe('mood at rest', () => {
  const meanY = (mood: 'sad' | 'excited' | 'neutral', expression: 'neutral' | 'happy') => {
    const engine = new SpriteEngine()
    engine.setExpression(expression)
    engine.setMood(mood)
    let sum = 0
    // Past the gesture that marks the turn.
    for (let ms = 0; ms < 40_000; ms += 50) {
      const { y } = engine.frame(ms)
      if (ms >= 10_000) sum += y
    }
    return sum / 600
  }

  it('sad she sinks, excited she lifts, and the face of a sentence wins over both', () => {
    expect(meanY('sad', 'neutral')).toBeGreaterThan(meanY('neutral', 'neutral') + 2)
    expect(meanY('excited', 'neutral')).toBeLessThan(meanY('neutral', 'neutral') - 1)
    expect(meanY('sad', 'happy')).toBeCloseTo(meanY('excited', 'happy'), 5)
  })
})
