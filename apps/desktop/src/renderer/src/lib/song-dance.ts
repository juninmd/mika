import { EMOTE_PAGES, type EmoteId } from './emote-catalog'

/** How long a dance has the stage: the longest of the wheel's dances takes 5.2 s. */
const DANCE_MS = 5_400
/** Between two dances she sways to the beat. */
const REST_MS = { least: 2_500, most: 6_000 }
/** Someone talks, an emote was picked: she looks for room again after this. */
const RETRY_MS = 1_500

export const DANCES: readonly EmoteId[] = EMOTE_PAGES[0].emotes.map(({ id }) => id)

type Stage = {
  /** Nobody needs her attention now. */
  isFree: () => boolean
  perform: (dance: EmoteId) => void
  random?: () => number
}

/** Dances while a song plays, never the same one twice in a row. Returns the way to stop. */
export function danceToSong({ isFree, perform, random = Math.random }: Stage): () => void {
  let last: EmoteId | undefined
  let timer: ReturnType<typeof setTimeout>
  const next = () => {
    if (!isFree()) {
      timer = setTimeout(next, RETRY_MS)
      return
    }
    const others = DANCES.filter((dance) => dance !== last)
    last = others[Math.floor(random() * others.length)]
    perform(last)
    timer = setTimeout(next, DANCE_MS + REST_MS.least + random() * (REST_MS.most - REST_MS.least))
  }
  next()
  return () => clearTimeout(timer)
}
