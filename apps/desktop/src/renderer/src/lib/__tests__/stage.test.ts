// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setStageMargin, stageSize, toStage, toStageFraction } from '../stage'

const resizeWindow = (width: number, height: number) =>
  Object.assign(window, { innerWidth: width, innerHeight: height })

afterEach(() => setStageMargin({ bleedX: 0, bleedY: 0 }))

describe('stage coordinates', () => {
  it('is the whole window without a margin', () => {
    resizeWindow(400, 640)
    expect(stageSize()).toEqual({ width: 400, height: 640 })
    expect(toStageFraction(0.5, 0.1)).toEqual({ xFrac: 0.5, yFrac: 0.1 })
  })

  it('keeps her area and her head where they were when the window grows around them', () => {
    resizeWindow(880, 960)
    setStageMargin({ bleedX: 240, bleedY: 160 })
    expect(stageSize()).toEqual({ width: 400, height: 640 })
    expect(toStage(240, 160)).toEqual({ x: 0, y: 0 })
    const head = toStageFraction(440 / 880, (160 + 64) / 960)
    expect(head.xFrac).toBeCloseTo(0.5)
    expect(head.yFrac).toBeCloseTo(0.1)
  })

  it('tells whoever measures the stage, once per change', () => {
    const measured = vi.fn()
    window.addEventListener('resize', measured)
    setStageMargin({ bleedX: 240, bleedY: 160 })
    setStageMargin({ bleedX: 240, bleedY: 160 })
    window.removeEventListener('resize', measured)
    expect(measured).toHaveBeenCalledTimes(1)
  })
})
