import type { FullPerson } from './person-detail-parts'

export interface PersonDetailRpc {
  call(method: string, args: { identifier: string }): Promise<unknown>
}

type DetailResponse = { success: boolean; data?: FullPerson }

export async function requestPersonDetail(
  rpc: PersonDetailRpc,
  identifier: string,
  isCurrent: () => boolean,
): Promise<FullPerson | null> {
  const response = (await rpc.call('person_catalog_get', { identifier })) as DetailResponse | undefined
  // Resposta de uma seleção anterior chega depois da atual e não pode sobrescrever a ficha.
  if (!isCurrent()) return null
  return response?.success && response.data ? response.data : null
}
