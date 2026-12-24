import { describe, expect, it } from 'vitest'
import { aimedSlice, sliceCenter, WHEEL_CENTER } from '../radial-wheel'

const SIZE = 400

describe('mira da roda radial', () => {
  it('apontar para o centro de cada fatia escolhe aquela fatia', () => {
    for (const count of [8, 6]) {
      for (let i = 0; i < count; i++) {
        const { x, y } = sliceCenter(i, count)
        const px = SIZE / 100
        expect(aimedSlice((x - WHEEL_CENTER) * px, (y - WHEEL_CENTER) * px, SIZE, count), `${i}/${count}`).toBe(i)
      }
    }
  })

  it('a fatia do topo cobre os dois lados do zero grau', () => {
    expect(aimedSlice(-20, -150, SIZE, 8)).toBe(0)
    expect(aimedSlice(20, -150, SIZE, 8)).toBe(0)
  })

  it('no miolo não mira nada; além da borda ainda vale a direção', () => {
    expect(aimedSlice(0, 0, SIZE, 8)).toBeNull()
    expect(aimedSlice(30, 10, SIZE, 8)).toBeNull()
    expect(aimedSlice(900, 0, SIZE, 8)).toBe(2)
  })
})
