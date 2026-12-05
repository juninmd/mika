import { EFFECT_QUALITY_MAX_FPS, type EffectQuality } from '../../lib/effect-quality'

export interface VrmFramePolicy {
  paused: boolean
  minFrameMs: number
  idle: boolean
}

// Quality only scales the frame rate; idle poses stay on whenever she is drawn at all.
export function vrmFramePolicy(quality: EffectQuality): VrmFramePolicy {
  if (quality === 'paused') return { paused: true, minFrameMs: Number.POSITIVE_INFINITY, idle: false }
  return { paused: false, minFrameMs: 1000 / EFFECT_QUALITY_MAX_FPS[quality], idle: true }
}

export type LoopStep = 'frame' | 'recheck' | 'none'

/**
 * Próximo agendamento do laço depois de reavaliar a qualidade. Pausado, agenda sempre outra
 * reavaliação: sem evento confiável (WebView2), só um recheck periódico religa o laço.
 */
export function nextLoopStep(paused: boolean, frameQueued: boolean): LoopStep {
  if (paused) return 'recheck'
  return frameQueued ? 'none' : 'frame'
}

/** Folga para o jitter do vsync: 16.66 ms não pode perder para um teto de 16.67 ms. */
const VSYNC_SLACK_MS = 2

/** Teto de quadros com cadência fixa: o resto do intervalo fica no relógio em vez de ser descartado. */
export function gateFrame(now: number, last: number, minFrameMs: number): { render: boolean; last: number } {
  const elapsed = now - last
  if (elapsed < minFrameMs - VSYNC_SLACK_MS) return { render: false, last }
  // Depois de uma pausa ou engasgo, ressincroniza em vez de disparar os quadros atrasados em rajada.
  return { render: true, last: elapsed > minFrameMs * 2 ? now : last + minFrameMs }
}

/** Maior passo de um quadro (s): absorve um engasgo sem cortar o teto eco (15 fps = 66 ms). */
export const MAX_FRAME_DT = 0.1

/** Passo sanitizado, o mesmo no loop e no avatar: um corte mais baixo deixava ela em câmera lenta sem foco. */
export function frameDelta(dt: number): number {
  return Number.isFinite(dt) ? Math.max(0, Math.min(dt, MAX_FRAME_DT)) : 0
}
