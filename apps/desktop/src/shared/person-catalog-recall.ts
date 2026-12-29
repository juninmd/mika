export const PERSON_CATALOG_RECALL_KEY = 'mika:person-catalog:recall'

export type PersonCatalogRecallTarget = {
  personId?: string
  query?: string
  nonce?: number
}

type StorageLike = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>

function storageOrNull(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function writePersonCatalogRecallTarget(
  target: PersonCatalogRecallTarget,
  storage: StorageLike | null = storageOrNull(),
): void {
  if (!storage) return
  try {
    storage.setItem(PERSON_CATALOG_RECALL_KEY, JSON.stringify({ ...target, nonce: target.nonce ?? Date.now() }))
  } catch {
    // Storage full or unavailable: the catalog still opens on the listing.
  }
}

export function readPersonCatalogRecallTarget(
  storage: StorageLike | null = storageOrNull(),
): PersonCatalogRecallTarget | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(PERSON_CATALOG_RECALL_KEY)
    if (!raw) return null
    storage.removeItem(PERSON_CATALOG_RECALL_KEY)
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const value = parsed as Record<string, unknown>
    const personId = typeof value.personId === 'string' && value.personId.trim() ? value.personId : undefined
    const query = typeof value.query === 'string' && value.query.trim() ? value.query : undefined
    return personId || query ? { personId, query } : null
  } catch {
    return null
  }
}

export function clearPersonCatalogRecallTarget(storage: StorageLike | null = storageOrNull()): void {
  if (!storage) return
  try {
    storage.removeItem(PERSON_CATALOG_RECALL_KEY)
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
