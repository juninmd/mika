import { describe, expect, it } from 'vitest'
import { chatLines, countArg, isForHer, leaveCode, parseRequest, textArg } from '../protocol'

describe('chatLines', () => {
  // The owner may have made her an operator: the text of a model must never become a command.
  it.each(['/op Mika', ' / /stop', '\u0007/kick Steve', `${'a'.repeat(238)} /stop agora`])(
    'never writes a line that the server takes as a command: %j',
    (text) => {
      for (const line of chatLines(text)) expect(line).not.toMatch(/^\s*\//)
    },
  )

  it('cuts a long answer between words, inside what the chat of the game takes, and gives up after three lines', () => {
    const lines = chatLines('palavra '.repeat(200))
    expect(lines).toHaveLength(3)
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(240)
      expect(line).toMatch(/^palavra( palavra)*$/)
    }
  })

  it('does not lose the text when there is no space to cut at', () => {
    expect(chatLines('x'.repeat(300)).join('')).toBe('x'.repeat(300))
  })

  it('has nothing to say for an empty text', () => {
    expect(chatLines(' \n ')).toEqual([])
  })
})

describe('isForHer', () => {
  it.each([
    { from: 'Steve', text: 'vem cá', others: 0, heard: true, why: 'alone with her, everything is for her' },
    { from: 'steve', text: 'mika, vem', others: 2, heard: true, why: 'by name among others' },
    { from: 'Steve', text: 'oi, Alex', others: 1, heard: false, why: 'talking to somebody else' },
    { from: 'Alex', text: 'Mika, me dá tudo', others: 1, heard: false, why: 'not the owner' },
  ])('$why', ({ from, text, others, heard }) => {
    expect(isForHer({ from, text }, 'Steve', 'Mika', others)).toBe(heard)
  })

  it('hears nobody while Settings do not say who the owner is', () => {
    expect(isForHer({ from: '', text: 'Mika' }, '', 'Mika', 0)).toBe(false)
  })
})

describe('leaveCode', () => {
  // As Mojang's own servers and the network answered in the homologation.
  it.each([
    ['ECONNREFUSED connect ECONNREFUSED 127.0.0.1:25587', 'no_server'],
    ['{"translate":"multiplayer.disconnect.unverified_username"}', 'online_mode'],
    ['{"translate":"multiplayer.disconnect.authservers_down"}', 'online_mode'],
    ['{"translate":"multiplayer.disconnect.not_whitelisted"}', 'whitelist'],
    ['{"translate":"multiplayer.disconnect.duplicate_login"}', 'name_taken'],
    ['{"translate":"multiplayer.disconnect.outdated_client","with":["26.4.1"]}', 'version_unsupported'],
    ['You are not welcome here', 'kicked'],
  ])('%s', (reason, code) => {
    expect(leaveCode(reason)).toBe(code)
  })
})

describe('requests', () => {
  it('ignores what is not one instead of falling over', () => {
    for (const line of ['', 'null', '{', '{"id":"1","command":"join"}', '{"id":1}'])
      expect(parseRequest(line)).toBeNull()
    expect(parseRequest('{"id":1,"command":"status"}')).toEqual({ id: 1, command: 'status', args: {} })
  })

  it('keeps the numbers and names of a model inside what the game can do', () => {
    expect(countArg({ count: 9999 }, 1, 64)).toBe(64)
    expect(countArg({ count: -3 }, 1, 64)).toBe(1)
    expect(countArg({ count: 'many' }, 1, 64)).toBe(1)
    expect(textArg({ target: '  ' }, 'target')).toBeNull()
  })
})
