import { getLocale, t } from '@mika/sdk/i18n'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MikaNavRail } from '../MikaNavRail'

const renderRail = (status: string | null) =>
  renderToStaticMarkup(
    createElement(MikaNavRail, {
      activeTabId: null,
      declarations: [],
      onSelectTab: () => {},
      health: status === null ? null : { status },
    }),
  )

// The boot indicator is a role="status" live region; screen readers announce its text content, not aria-label.
function statusText(html: string): string {
  const match = html.match(/role="status"[^>]*>(.*?)<\/div>/)
  return match ? match[1].replace(/<[^>]*>/g, '') : ''
}

describe('MikaNavRail boot health indicator', () => {
  it('announces the healthy boot state as text inside the live region', () => {
    expect(statusText(renderRail('ok'))).toBe(t('shell.settingsNav.bootHealthy', getLocale()))
  })

  it('announces the degraded boot state as text inside the live region', () => {
    expect(statusText(renderRail('degraded'))).toBe(t('shell.settingsNav.bootDegraded', getLocale()))
  })

  it('announces boot in progress while health is unknown', () => {
    expect(statusText(renderRail(null))).toBe(t('shell.settingsNav.bootInProgress', getLocale()))
  })
})
