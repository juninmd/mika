// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MIKA_NAV_SECTIONS } from '../MikaNavRail'
import { SubTabBar } from '../SubTabBar'

// A tab added to a section without a glyph rendered as bare text next to its iconed siblings.
describe('settings sub-tab bar', () => {
  beforeAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  afterEach(cleanup)

  it.each(MIKA_NAV_SECTIONS.map((section) => [section.id, section] as const))(
    'every %s tab has an icon',
    (_id, section) => {
      const declarations = section.tabIds.map((tabId) => ({ tabId, tabLabel: `tab ${tabId}` }))
      render(<SubTabBar activeTabId={null} declarations={declarations} section={section} onSelectTab={() => {}} />)
      const withoutIcon = screen
        .getAllByRole('tab')
        .filter((tab) => !tab.querySelector('svg'))
        .map((tab) => tab.textContent)
      expect(withoutIcon).toEqual([])
    },
  )
})
