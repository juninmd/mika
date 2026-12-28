import { describe, expect, it } from 'vitest'
import { summarySections } from '../summary-sections'

describe('summarySections', () => {
  it('splits the notes by heading and drops the list marks', () => {
    expect(summarySections('## Facts\n- Joga no Linux\n\n## Pending:\n- Mandar o link')).toEqual([
      { title: 'facts', lines: ['Joga no Linux'] },
      { title: 'pending', lines: ['Mandar o link'] },
    ])
  })

  it('shows a summary from before the headings, and an unknown heading, as plain text', () => {
    expect(summarySections('Falamos de Valorant.')).toEqual([{ title: null, lines: ['Falamos de Valorant.'] }])
    expect(summarySections('## Outros\n- algo')).toEqual([{ title: null, lines: ['## Outros', 'algo'] }])
  })

  it('has nothing to show for an empty summary', () => {
    expect(summarySections('  \n## Facts\n')).toEqual([])
  })
})
