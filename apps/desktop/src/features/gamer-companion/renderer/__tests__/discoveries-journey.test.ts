import { describe, expect, it } from 'vitest'
import { buildJourney, type DiscoveredPlace } from '../discoveries-journey'

const place = (name: string, connections: string[] = [], items: string[] = [], description = ''): DiscoveredPlace => ({
  id: `id-${name}-${description}`,
  locationName: name,
  description,
  connections,
  importantItems: items,
  createdAt: '2026-12-23T10:00:00.000Z',
})

describe('buildJourney', () => {
  it('numbers places in the order they were discovered', () => {
    const stops = buildJourney([place('Forgotten Crossroads'), place('Greenpath')])
    expect(stops.map((s) => [s.step, s.name])).toEqual([
      [1, 'Forgotten Crossroads'],
      [2, 'Greenpath'],
    ])
  })

  it('links a path to the registered place and leaves an unvisited one without a target', () => {
    const [, greenpath] = buildJourney([
      place('Forgotten Crossroads'),
      place('Greenpath', ['forgotten crossroads', 'Fog Canyon']),
    ])
    expect(greenpath?.links).toEqual([
      { name: 'forgotten crossroads', placeId: 'id-Forgotten Crossroads-' },
      { name: 'Fog Canyon', placeId: null },
    ])
  })

  it('merges a place memorized twice into its first stop, keeping every path and item once', () => {
    const stops = buildJourney([
      place('Greenpath', ['Crossroads'], ['Mothwing Cloak'], 'Mata.'),
      place('Crossroads'),
      place('greenpath ', ['Crossroads', 'Fog Canyon'], ['Mothwing Cloak', 'Charm'], 'Mata com musgo.'),
    ])
    expect(stops).toHaveLength(2)
    expect(stops[0]).toMatchObject({ step: 1, description: 'Mata com musgo.', items: ['Mothwing Cloak', 'Charm'] })
    expect(stops[0]?.links.map((l) => l.name)).toEqual(['Crossroads', 'Fog Canyon'])
  })

  it('drops a path back to the same place', () => {
    expect(buildJourney([place('Tartarus', ['Tartarus'])])[0]?.links).toEqual([])
  })
})
