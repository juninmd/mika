/** The Live2D stage hands out its picture here: a second copy of the model cannot be posed offscreen like the VRM. */
type Snapshot = () => HTMLCanvasElement

let current: Snapshot | null = null

/** Returns what takes the offer back. */
export function offerAvatarSnapshot(snapshot: Snapshot): () => void {
  current = snapshot
  return () => {
    if (current === snapshot) current = null
  }
}

export const takeAvatarSnapshot = (): HTMLCanvasElement | null => current?.() ?? null
