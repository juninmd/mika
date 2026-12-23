type CoreModel = {
  getParameterCount: () => number
  getParameterId: (index: number) => { getString: () => { s: string } }
  getParameterValueByIndex: (index: number) => number
  setParameterValueByIndex: (index: number, value: number, weight?: number) => void
  getParameterValueById: (id: unknown) => number | null
  setParameterValueById: (id: unknown, value: number, weight?: number) => void
}

/**
 * Cubism 5 finds a parameter by its id handle. A plain name matches none, and the write lands on a virtual
 * parameter that never reaches the mesh, with no error: the avatar just stops moving. The animator speaks
 * names, so the model learns both forms; the engine's own calls keep passing handles.
 */
export function acceptParameterNames(coreModel: CoreModel): void {
  const indexByName = new Map<string, number>()
  for (let index = 0; index < coreModel.getParameterCount(); index++) {
    indexByName.set(coreModel.getParameterId(index).getString().s, index)
  }
  const readByHandle = coreModel.getParameterValueById.bind(coreModel)
  const writeByHandle = coreModel.setParameterValueById.bind(coreModel)

  coreModel.getParameterValueById = (id) => {
    if (typeof id !== 'string') return readByHandle(id)
    const index = indexByName.get(id)
    return index === undefined ? null : coreModel.getParameterValueByIndex(index)
  }
  coreModel.setParameterValueById = (id, value, weight) => {
    if (typeof id !== 'string') return writeByHandle(id, value, weight)
    const index = indexByName.get(id)
    if (index !== undefined) coreModel.setParameterValueByIndex(index, value, weight)
  }
}
