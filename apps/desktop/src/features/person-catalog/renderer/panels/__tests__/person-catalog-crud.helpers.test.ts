import { describe, expect, it } from 'vitest'
import type { CardPerson } from '../../components/person-card'
import { signatureOf } from '../person-catalog-crud.helpers'

const person = (over: Partial<CardPerson> = {}): CardPerson =>
  ({ id: 'p1', primaryName: 'Ada', type: 'real_person', lastSeenAt: 10, origin: 'user', ...over }) as CardPerson

describe('signatureOf', () => {
  it('changes when only the name, type or origin is edited', () => {
    const base = signatureOf([person()])
    expect(signatureOf([person({ primaryName: 'Ada L.' })])).not.toBe(base)
    expect(signatureOf([person({ type: 'vtuber' })])).not.toBe(base)
    expect(signatureOf([person({ origin: 'auto' })])).not.toBe(base)
  })

  it('stays equal for an identical list so the poll does not re-render', () => {
    expect(signatureOf([person()])).toBe(signatureOf([person()]))
  })
})
