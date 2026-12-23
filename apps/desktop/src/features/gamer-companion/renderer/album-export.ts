/** One card of `album:list` (`album.rs::AlbumMoment`). */
export type AlbumMoment = {
  id: string
  gameName: string
  kind: string
  description: string
  happenedAt: string
  caption: string
  createdAt: string
}

/** An event of a recent session (`session-list`) that can go to the album. */
export type PickableEvent = {
  sessionId: string
  index: number
  gameName: string
  kind: string
  description: string
  timestamp: string
}

type SessionWithEvents = {
  id: string
  gameName: string
  events?: { timestamp: string; type: string; description: string }[]
}

const momentKey = (game: string, at: string, description: string) => `${game}\u0000${at}\u0000${description}`

/** Events of the given sessions not yet in the album, newest first, at most `limit`. */
export function pickableEvents(sessions: SessionWithEvents[], album: AlbumMoment[], limit: number): PickableEvent[] {
  const saved = new Set(album.map((m) => momentKey(m.gameName, m.happenedAt, m.description)))
  return sessions
    .flatMap((s) =>
      (s.events ?? []).map((e, index) => ({
        sessionId: s.id,
        index,
        gameName: s.gameName,
        kind: e.type,
        description: e.description,
        timestamp: e.timestamp,
      })),
    )
    .filter((e) => e.description.trim() && !saved.has(momentKey(e.gameName, e.timestamp, e.description)))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, limit)
}

/** The album as Markdown, one section per card, in the order shown. Labels come translated. */
export function albumToMarkdown(
  moments: AlbumMoment[],
  labels: { title: string; kind: (kind: string) => string; date: (iso: string) => string },
): string {
  const cards = moments.map((m) => {
    const lines = [
      `## ${m.gameName} · ${labels.date(m.happenedAt)}`,
      '',
      `**${labels.kind(m.kind)}:** ${m.description}`,
    ]
    if (m.caption.trim()) lines.push('', `> ${m.caption.trim()}`)
    return lines.join('\n')
  })
  return [`# ${labels.title}`, ...cards].join('\n\n').concat('\n')
}
