import { describe, expect, it } from 'vitest'
import { acceptParameterNames } from '../live2d-parameter-ids'

/** Looks parameters up by handle identity, as CubismModel does in Cubism 5: unknown ids go to a virtual slot. */
function cubism5Model(names: string[]) {
  const handles = names.map((s) => ({ getString: () => ({ s }) }))
  const values = names.map(() => 0)
  const model = {
    getParameterCount: () => names.length,
    getParameterId: (index: number) => handles[index],
    getParameterValueByIndex: (index: number) => values[index] ?? 0,
    setParameterValueByIndex: (index: number, value: number, weight = 1) => {
      if (index >= 0) values[index] = values[index] * (1 - weight) + value * weight
    },
    getParameterValueById(id: unknown): number | null {
      return this.getParameterValueByIndex(handles.indexOf(id as (typeof handles)[number]))
    },
    setParameterValueById(id: unknown, value: number, weight?: number) {
      this.setParameterValueByIndex(handles.indexOf(id as (typeof handles)[number]), value, weight)
    },
  }
  return { model, handles, values }
}

describe('acceptParameterNames', () => {
  it('a parameter written by name reaches the model, which looks it up by handle', () => {
    const { model, values } = cubism5Model(['ParamAngleX', 'ParamMouthOpenY'])
    model.setParameterValueById('ParamMouthOpenY', 0.8)
    expect(values, 'the raw model ignores names: this is what the shim exists for').toEqual([0, 0])

    acceptParameterNames(model)
    model.setParameterValueById('ParamMouthOpenY', 0.8)

    expect(values).toEqual([0, 0.8])
    expect(model.getParameterValueById('ParamMouthOpenY')).toBe(0.8)
  })

  it("keeps the engine's own handle calls and their weight working", () => {
    const { model, handles, values } = cubism5Model(['ParamAngleX'])
    acceptParameterNames(model)
    model.setParameterValueById(handles[0], 10, 0.5)
    expect(values).toEqual([5])
    expect(model.getParameterValueById(handles[0])).toBe(5)
  })

  it('a name the model lacks is no write and reads as absent', () => {
    const { model, values } = cubism5Model(['ParamAngleX'])
    acceptParameterNames(model)
    model.setParameterValueById('ParamTear', 1)
    expect(values).toEqual([0])
    expect(model.getParameterValueById('ParamTear')).toBeNull()
  })
})
