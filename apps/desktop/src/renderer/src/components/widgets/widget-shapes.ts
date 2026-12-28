import type { ChartPoint } from './widget-data'

const MAX_PARTS = 5

export type Part = ChartPoint & { start: number; percent: number }

/** Shares of a whole, biggest first. Past five, a slice is too thin to tell from the next: the rest is one. */
export function parts(points: ChartPoint[], others: string): Part[] {
  const sorted = points.filter(({ value }) => value > 0).sort((a, b) => b.value - a.value)
  const rest = sorted.length > MAX_PARTS ? sorted.splice(MAX_PARTS - 1) : []
  const sum = (list: ChartPoint[]) => list.reduce((total, { value }) => total + value, 0)
  if (rest.length > 0) sorted.push({ label: others, value: sum(rest) })
  const total = sum(sorted)
  let start = 0
  return sorted.map((point) => {
    const part = { ...point, start, percent: (point.value / total) * 100 }
    start += part.percent
    return part
  })
}

/** The weeks of a month, `null` outside it. `firstDay` is the weekday a week starts on, 0 for Sunday. */
export function monthGrid(year: number, month: number, firstDay: number): (number | null)[][] {
  const blanks = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - firstDay + 7) % 7
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Array.from({ length: Math.ceil((blanks + days) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - blanks + 1
      return day >= 1 && day <= days ? day : null
    }),
  )
}

export type TreeLine = { path: string; name: string; depth: number; folder: boolean }
type Folder = Map<string, Folder | null>

/** Paths as a tree, folders first. A path that ends in a separator is a folder with nothing in it. */
export function fileTree(paths: string[]): TreeLine[] {
  const root: Folder = new Map()
  for (const path of paths) {
    const names = path.split(/[\\/]/)
    const file = names.pop()
    let folder = root
    for (const name of names.filter(Boolean)) {
      const inside: Folder = folder.get(name) ?? new Map()
      folder.set(name, inside)
      folder = inside
    }
    if (file && !folder.has(file)) folder.set(file, null)
  }
  return lines(root, '', 0)
}

function lines(folder: Folder, parent: string, depth: number): TreeLine[] {
  const entries = [...folder].sort(([a, x], [b, y]) => Number(x === null) - Number(y === null) || a.localeCompare(b))
  return entries.flatMap(([name, inside]) => {
    const path = parent + name
    const line = { path, name, depth, folder: inside !== null }
    return inside ? [line, ...lines(inside, `${path}/`, depth + 1)] : [line]
  })
}
