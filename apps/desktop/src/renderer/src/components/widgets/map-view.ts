export type Point = { x: number; y: number }

/** A map in its frame: `zoom` 1 shows all of it, `center` is the spot in the middle, in percent of the map. */
export type MapView = { zoom: number; center: Point }

export const MAX_ZOOM = 8
const WIDEST = 2
const TALLEST = 0.8
/** Around places to look at, so they do not touch the edge. */
const MARGIN = 1.6
/** One place alone, with enough around it to know where it is. */
const CLOSE = 3

/** Shape of the frame, width over height: the one of the map, unless it would take the whole card. */
export const frameShape = (map: number) => Math.min(WIDEST, Math.max(TALLEST, map))

export type Layer = { left: number; top: number; width: number; height: number }

/** Where the whole map lies, in percent of the frame. It never shows outside its edges what could be map. */
export function layerOf(map: number, { zoom, center }: MapView): Layer {
  const frame = frameShape(map)
  const width = Math.min(1, map / frame) * zoom
  const height = Math.min(1, frame / map) * zoom
  const start = (size: number, middle: number) =>
    size <= 1 ? (1 - size) / 2 : Math.min(0, Math.max(1 - size, 0.5 - (middle / 100) * size))
  return {
    left: start(width, center.x) * 100,
    top: start(height, center.y) * 100,
    width: width * 100,
    height: height * 100,
  }
}

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(1, zoom))

export const zoomed = (view: MapView, by: number): MapView => ({ ...view, zoom: clampZoom(view.zoom * by) })

/** The view after moving it by a part of the frame, which stops where the map ends. */
export function moved(map: number, view: MapView, right: number, down: number): MapView {
  const { width, height, left, top } = layerOf(map, view)
  // From where it is drawn, not from where it was asked for: past the edge the two differ.
  const at = (size: number, start: number, by: number) => Math.min(100, Math.max(0, ((50 - start + by) / size) * 100))
  return { ...view, center: { x: at(width, left, right), y: at(height, top, down) } }
}

/** A view with all the places in it. */
export function viewOf(places: Point[]): MapView {
  if (places.length === 0) return { zoom: 1, center: { x: 50, y: 50 } }
  const range = (values: number[]) => [Math.min(...values), Math.max(...values)]
  const [left, right] = range(places.map(({ x }) => x))
  const [top, bottom] = range(places.map(({ y }) => y))
  const spread = Math.max(right - left, bottom - top) * MARGIN
  return {
    zoom: Math.min(CLOSE, clampZoom(100 / Math.max(spread, 1))),
    center: { x: (left + right) / 2, y: (top + bottom) / 2 },
  }
}
