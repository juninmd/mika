const TITLES = ['facts', 'agreements', 'pending'] as const
export type SummaryTitle = (typeof TITLES)[number]
export type SummarySection = { title: SummaryTitle | null; lines: string[] }

const HEADING = /^#{1,6}\s*(.+?)\s*:?$/

/** `null` when the line is not one of the headings `rolling-summary.md` asks for. */
function titleOf(line: string): SummaryTitle | null {
  const name = HEADING.exec(line)?.[1]?.toLowerCase()
  return TITLES.find((title) => title === name) ?? null
}

/** The rolling summary as sections. One written before the headings existed is a single untitled section. */
export function summarySections(text: string): SummarySection[] {
  const sections: SummarySection[] = [{ title: null, lines: [] }]
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const title = titleOf(line)
    if (title) sections.push({ title, lines: [] })
    else if (line) sections.at(-1)?.lines.push(line.replace(/^[-*]\s+/, ''))
  }
  return sections.filter((section) => section.lines.length > 0)
}
