import { describe, expect, it } from 'vitest'
import { buildStaticItems, type StaticPaletteDeps } from '../command-palette-static-items'

const deps = (micEnabled: boolean) =>
  ({
    t: (key: string) => key,
    eAPI: undefined,
    close: () => {},
    addNotification: () => {},
    toggleOverlay: () => {},
    pinned: false,
    setPinned: () => {},
    micEnabled,
  }) as unknown as StaticPaletteDeps

// The mic item always said "Ligar microfone", so with the mic on, Enter turned it OFF.
describe('command palette mic item', () => {
  it.each([
    [false, 'shell.menu.micOn'],
    [true, 'shell.menu.micOff'],
  ])('mic on=%s reads %s', (micEnabled, label) => {
    expect(buildStaticItems(deps(micEnabled)).find((item) => item.id === 'toggle-mic')?.label).toBe(label)
  })
})
