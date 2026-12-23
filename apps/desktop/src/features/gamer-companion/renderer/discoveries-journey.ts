/** One row of `discoveries:list` (`game_locations.rs::GameLocation`). */
export type DiscoveredPlace = {
  id: string
  locationName: string
  description: string
  connections: string[]
  importantItems: string[]
  notes?: string
  createdAt: string
}

/** A path out of a place: to another registered place (`placeId`) or to one never registered (`null`). */
export type JourneyLink = { name: string; placeId: string | null }

export type JourneyStop = {
  id: string
  step: number
  name: string
  description: string
  items: string[]
  notes?: string
  links: JourneyLink[]
}

const key = (name: string) => name.trim().toLocaleLowerCase()

const union = (a: string[], b: string[]) => {
  const seen = new Set(a.map(key))
  return [...a, ...b.filter((item) => !seen.has(key(item)) && seen.add(key(item)))]
}

/**
 * Places in discovery order (oldest first, as the RPC sends them). The same place memorized twice
 * becomes one stop: first step kept, paths and items merged, newest description wins.
 */
export function buildJourney(places: DiscoveredPlace[]): JourneyStop[] {
  const stops = new Map<string, JourneyStop & { paths: string[] }>()
  for (const place of places) {
    const found = stops.get(key(place.locationName))
    if (!found) {
      stops.set(key(place.locationName), {
        id: place.id,
        step: stops.size + 1,
        name: place.locationName.trim(),
        description: place.description,
        items: union([], place.importantItems),
        notes: place.notes,
        links: [],
        paths: union([], place.connections),
      })
      continue
    }
    found.description = place.description || found.description
    found.notes = place.notes ?? found.notes
    found.items = union(found.items, place.importantItems)
    found.paths = union(found.paths, place.connections)
  }
  const idOf = (name: string) => stops.get(key(name))?.id ?? null
  return [...stops.values()].map(({ paths, ...stop }) => ({
    ...stop,
    links: paths.filter((path) => key(path) !== key(stop.name)).map((name) => ({ name, placeId: idOf(name) })),
  }))
}
