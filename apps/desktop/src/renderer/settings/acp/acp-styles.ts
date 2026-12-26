const BASE =
  'inline-flex shrink-0 items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-40'

export const ICON_BUTTON = `${BASE} size-8 rounded-lg text-text-muted hover:bg-surface-raise hover:text-text-main`
export const ROUND_SEND = `${BASE} size-9 rounded-full bg-text-main text-bg-deep hover:opacity-85`
export const ROUND_STOP = `${BASE} size-9 rounded-full border border-danger-rim bg-danger-soft text-danger hover:brightness-110`
/** Reading column shared by the conversation and the message box; grows with a wide window. */
export const COLUMN = 'mx-auto w-full max-w-3xl px-6 2xl:max-w-5xl'
