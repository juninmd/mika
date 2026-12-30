import { describe, expect, it, vi } from 'vitest'
import { buildStaticItems, type StaticPaletteDeps } from '../command-palette-static-items'

const deps = (micEnabled: boolean, overrides: Partial<StaticPaletteDeps> = {}) =>
  ({
    t: (key: string) => key,
    eAPI: undefined,
    close: () => {},
    addNotification: () => {},
    toggleOverlay: () => {},
    pinned: false,
    setPinned: () => {},
    micEnabled,
    bubblesOn: micEnabled,
    onScreenAsk: () => {},
    keyOf: () => undefined,
    ...overrides,
  }) as unknown as StaticPaletteDeps

// The mic item always said "Ligar microfone", so with the mic on, Enter turned it OFF.
describe('command palette on/off items', () => {
  it.each([
    [false, 'shell.menu.micOn'],
    [true, 'shell.menu.micOff'],
  ])('mic on=%s reads %s', (micEnabled, label) => {
    expect(buildStaticItems(deps(micEnabled)).find((item) => item.id === 'toggle-mic')?.label).toBe(label)
  })

  it.each([
    [false, 'shell.dock.showBubbles'],
    [true, 'shell.dock.hideBubbles'],
  ])('bubbles on=%s reads %s', (bubblesOn, label) => {
    expect(buildStaticItems(deps(bubblesOn)).find((item) => item.id === 'toggle-bubbles')?.label).toBe(label)
  })

  it('screen ask item calls onScreenAsk and shows the shortcut hint', () => {
    const onScreenAsk = vi.fn()
    const items = buildStaticItems(
      deps(true, {
        onScreenAsk,
        keyOf: (id) => (id === 'screenAsk' ? 'Ctrl+Shift+A' : undefined),
      }),
    )
    const item = items.find((entry) => entry.id === 'screen-ask')
    expect(item?.label).toBe('shell.palette.screenAsk')
    expect(item?.description).toBe('Ctrl+Shift+A')
    expect(item?.group).toBe('shell.palette.group.navigation')
    item?.onSelect()
    expect(onScreenAsk).toHaveBeenCalledOnce()
  })
})
