// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { type Relationship, RelationshipSelector } from '../RelationshipSelector'

function Harness({ saved }: { saved: Relationship[] }) {
  const [value, setValue] = useState<Relationship>('friend')
  const onSave = async (_path: string, next: unknown) => {
    saved.push(next as Relationship)
    setValue(next as Relationship)
  }
  return <RelationshipSelector value={value} affinityScore={50} onSave={onSave} />
}

// Arrow keys stepped from the focused button, not from the saved value, so → twice saved the same option.
describe('relationship picker keyboard', () => {
  beforeAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  afterEach(cleanup)

  it('each arrow press moves one step further and keeps focus on the chosen option', async () => {
    const saved: Relationship[] = []
    render(<Harness saved={saved} />)
    const friend = screen.getByRole('button', { name: /^Amiga\b(?! Íntima)/ })
    friend.focus()
    await act(async () => fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' }))
    await act(async () => fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' }))
    expect(saved).toEqual(['close-friend', 'companion'])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Companheira/ }))
  })
})
