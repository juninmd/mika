import { describe, expect, it } from 'vitest'
import { EMPTY_FORM, filterNotes, formFromNote, noteFromForm, splitKeys } from './topic-note-draft'
import type { TopicNote } from './topic-notes-api'

const note: TopicNote = {
  id: 'tn_1',
  title: 'Elden Ring',
  keys: ['Malenia', '/fase \\d{1,2}/i'],
  alsoKeys: [],
  content: 'Travou na Malênia.',
  always: false,
  enabled: false,
  character: 'Áurea',
  updatedAt: 1,
}

describe('topic note form', () => {
  it('splits keywords on commas and lines, but not inside a pattern', () => {
    expect(splitKeys('Malenia, /fase \\d{1,2}/i,, \n Elden Ring')).toEqual([
      'Malenia',
      '/fase \\d{1,2}/i',
      'Elden Ring',
    ])
    expect(splitKeys('C:/jogos, a/b')).toEqual(['C:/jogos', 'a/b'])
    expect(splitKeys(' ')).toEqual([])
  })

  it('an edit round trip keeps the id, the switch and the character', () => {
    const { updatedAt: _, ...rest } = note
    expect(noteFromForm(formFromNote(note), note)).toEqual(rest)
    expect(noteFromForm({ ...EMPTY_FORM, title: ' a ' }, null)).toMatchObject({ title: 'a', enabled: true })
  })

  it('searches the text and the keywords without minding accents', () => {
    expect(filterNotes([note], 'MALENIA')).toHaveLength(1)
    expect(filterNotes([note], 'aurea')).toHaveLength(1)
    expect(filterNotes([note], 'radahn')).toHaveLength(0)
  })
})
