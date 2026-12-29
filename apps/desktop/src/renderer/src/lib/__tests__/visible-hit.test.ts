// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { hasSolidPixel, probeRect } from '../avatar-solid'
import { colorAlpha, isSeen } from '../visible-hit'

const mount = (html: string) => {
  document.body.innerHTML = `<div class="stage">${html}</div>`
  return document.querySelector('.stage')
}
const seen = (html: string) => {
  const stage = mount(html)
  return isSeen(document.querySelector('#at') as Element, stage)
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('what of the interface takes the click on a free stage', () => {
  it('lets the padding around something visible through', () => {
    expect(seen('<section id="at"><div style="background-color: rgb(20, 20, 30)">dock</div></section>')).toBe(false)
  })

  it('keeps the gaps inside a painted panel', () => {
    expect(seen('<div style="background-color: rgba(20, 20, 30, 0.85)"><div id="at"></div></div>')).toBe(true)
  })

  it('lets a dock that faded out through, buttons included', () => {
    expect(seen('<div style="opacity: 0"><button id="at">chat</button></div>')).toBe(false)
  })

  it('reads the alpha of the colour formats Tailwind compiles to', () => {
    expect(colorAlpha('rgba(0, 0, 0, 0)')).toBe(0)
    expect(colorAlpha('oklab(0.2 0 0 / 0.85)')).toBe(0.85)
    expect(colorAlpha('color(srgb 0 0 0 / 0)')).toBe(0)
    expect(colorAlpha('rgb(20, 20, 30)')).toBe(1)
  })
})

describe('what of Mika takes the click', () => {
  const box = { left: -240, top: -160, width: 880, height: 960 }

  it('reads the pixels under the pointer, with rows counted from the bottom and the screen density applied', () => {
    const rect = probeRect({ x: 200, y: 640 }, box, { width: 1760, height: 1920 })
    // 440 px from the left and 800 from the top of the canvas, twice the density.
    expect(rect).toEqual({ x: 874, y: 314, width: 12, height: 12 })
  })

  it('has nothing to read outside the canvas', () => {
    expect(probeRect({ x: 900, y: 10 }, box, { width: 880, height: 960 })).toBeNull()
  })

  it('takes a hair strand in the sample for her, but not a glow', () => {
    expect(hasSolidPixel([0, 0, 0, 0, 90, 60, 40, 220])).toBe(true)
    expect(hasSolidPixel([40, 20, 40, 30, 0, 0, 0, 0])).toBe(false)
  })
})
