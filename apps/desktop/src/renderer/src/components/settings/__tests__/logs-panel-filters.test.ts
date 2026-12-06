import type { LogItem } from '@mika/sdk/core/logger-format'
import { t } from '@mika/sdk/i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  appendLogs,
  buildSearchIndex,
  logExportHeader,
  MAX_LOGS,
  matchesFilters,
  mergeLiveLogs,
} from '../logs-panel-filters'

const entry = (level: LogItem['level']) => ({
  seq: 1,
  item: { level, scope: 's', msg: 'm', timestamp: '', at: 0, formatted: '', audience: 'human' } as LogItem,
})
const base = { audienceFilter: 'all' as const, traceFilter: null, query: '', searchIndex: new Map<number, string>() }

describe('logs level control', () => {
  // The capture level and the view filter used to be two controls that could contradict each other
  // (capture "warn" + view "debug" showed an empty list). Now the capture level is the view floor.
  it('shows the chosen level and everything more severe, nothing below', () => {
    const at = (minLevel: LogItem['level']) =>
      (['debug', 'info', 'warn', 'error'] as const).filter((l) => matchesFilters(entry(l), { ...base, minLevel }))
    expect(at('debug')).toEqual(['debug', 'info', 'warn', 'error'])
    expect(at('warn')).toEqual(['warn', 'error'])
    expect(at('error')).toEqual(['error'])
  })
})

describe('appendLogs', () => {
  const log = (seq: number, msg: string, repeatCount?: number) => ({
    seq,
    item: {
      level: 'warn',
      scope: 's',
      msg,
      timestamp: '',
      at: seq,
      formatted: msg,
      audience: 'human',
      repeatCount,
    } as LogItem,
  })

  // The backend collapses consecutive identical lines, but once the first one was already streamed
  // it sends the updated counter as a new record — appended as-is it showed the same line twice.
  it('folds an updated repeat counter into the line already on screen instead of duplicating it', () => {
    const merged = appendLogs([log(1, 'offline')], [log(2, 'offline', 2), log(3, 'offline', 3)], 500)
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({ seq: 1, item: { repeatCount: 3, at: 3 } })
  })

  it('keeps a first occurrence and a different line as new entries, and caps the length', () => {
    expect(appendLogs([log(1, 'a')], [log(2, 'a'), log(3, 'b', 2)], 500)).toHaveLength(3)
    expect(appendLogs([log(1, 'a'), log(2, 'b')], [log(3, 'c')], 2).map((e) => e.seq)).toEqual([2, 3])
  })
})

describe('logExportHeader', () => {
  // Regression: the truncation notice written into the exported file was hard-coded Portuguese.
  it('is empty while nothing was dropped and a localized notice with both numbers after', () => {
    const translate = (key: 'settings.logs.export.truncatedHeader', params: { max: number; total: number }) =>
      t(key, params, 'en-US')
    expect(logExportHeader(MAX_LOGS, translate)).toBe('')
    const header = logExportHeader(MAX_LOGS + 40, translate)
    expect(header).toContain(String(MAX_LOGS))
    expect(header).toContain(String(MAX_LOGS + 40))
    expect(header).not.toMatch(/Truncado|últimas/)
    expect(header.endsWith('\n')).toBe(true)
  })
})

describe('buildSearchIndex', () => {
  const hasQuery = (query: string) => query.trim().length > 0
  const searchable = (seq: number, msg: string, scope: string, meta?: Record<string, unknown>) => ({
    seq,
    item: { level: 'info' as const, scope, msg, meta, timestamp: '', at: seq, formatted: msg, audience: 'ai' as const },
  })

  // `logs` changes every FLUSH_INTERVAL_MS while the app logs; with no query nothing reads the index,
  // so rebuilding it (up to MAX_LOGS JSON.stringify per flush) was pure waste.
  it('returns the empty map and never serializes metadata when the query is blank', () => {
    const jsonSpy = vi.spyOn(JSON, 'stringify')
    for (const query of ['', '   ', '\t\n']) {
      const index = buildSearchIndex([searchable(1, 'Msg', 'SCOPE', { a: 1 })], hasQuery(query))
      expect(index.size).toBe(0)
    }
    expect(jsonSpy).not.toHaveBeenCalled()
    jsonSpy.mockRestore()
  })

  it('indexes message, scope and metadata, case-insensitively', () => {
    const index = buildSearchIndex(
      [searchable(7, 'Connection Lost', 'Gateway', { Reason: 'Timeout' })],
      hasQuery('lost'),
    )
    const haystack = index.get(7) ?? ''
    expect(haystack).toContain('connection lost')
    expect(haystack).toContain('gateway')
    expect(haystack).toContain('timeout')
  })
})

describe('matchesFilters query', () => {
  const line = (seq: number, msg: string) => ({
    seq,
    item: { level: 'info', scope: 's', msg, timestamp: '', at: seq, formatted: msg, audience: 'ai' } as LogItem,
  })
  const logs = [line(1, 'socket closed'), line(2, 'model ready')]
  const filtersFor = (query: string) => ({
    audienceFilter: 'all' as const,
    traceFilter: null,
    minLevel: 'debug' as const,
    query: query.trim().toLowerCase(),
    searchIndex: buildSearchIndex(logs, query.trim().length > 0),
  })

  it('filters by the index for a real query', () => {
    const filters = filtersFor('SOCKET')
    expect(logs.filter((entry) => matchesFilters(entry, filters)).map((e) => e.seq)).toEqual([1])
  })

  it('matches everything when the query is empty', () => {
    const filters = filtersFor('   ')
    expect(logs.every((entry) => matchesFilters(entry, filters))).toBe(true)
  })
})

describe('mergeLiveLogs', () => {
  const line = (seq: number, msg: string, repeatCount?: number) => ({
    seq,
    item: {
      level: 'info',
      scope: 's',
      msg,
      timestamp: '',
      at: seq,
      formatted: msg,
      audience: 'human',
      repeatCount,
    } as LogItem,
  })
  const msgs = (entries: { item: LogItem }[]) => entries.map((e) => e.item.msg)

  // The snapshot used to replace the list, so lines streamed while getRecentLogs was in flight vanished.
  it('keeps live lines that arrived while the snapshot was in flight', () => {
    const merged = mergeLiveLogs([line(1, 'a'), line(2, 'b')], [line(3, 'c')], MAX_LOGS)
    expect(msgs(merged)).toEqual(['a', 'b', 'c'])
  })

  // The ring may already hold lines that were also streamed live; they must not show twice.
  it('does not duplicate live lines that the snapshot already contains', () => {
    const merged = mergeLiveLogs(
      [line(1, 'a'), line(2, 'b'), line(3, 'c')],
      [line(2, 'b'), line(3, 'c'), line(4, 'd')],
      MAX_LOGS,
    )
    expect(msgs(merged)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('folds an updated repeat counter of the snapshot tail instead of appending it again', () => {
    const merged = mergeLiveLogs([line(1, 'a'), line(2, 'x', 2)], [line(3, 'x', 2), line(4, 'x', 3)], MAX_LOGS)
    expect(merged).toHaveLength(2)
    expect(merged[1].item.repeatCount).toBe(3)
  })

  it('returns the snapshot alone when nothing streamed, and the live lines alone when the snapshot is empty', () => {
    expect(msgs(mergeLiveLogs([line(1, 'a')], [], MAX_LOGS))).toEqual(['a'])
    expect(msgs(mergeLiveLogs([], [line(2, 'b')], MAX_LOGS))).toEqual(['b'])
  })
})
