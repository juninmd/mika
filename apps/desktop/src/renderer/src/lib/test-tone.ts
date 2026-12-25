const TONE_SECONDS = 0.35
const STUCK_AFTER_MS = 3_000

type SinkContext = AudioContext & { setSinkId?: (id: string) => Promise<void> }

async function routeTo(ctx: SinkContext, sinkId: string): Promise<void> {
  if (!sinkId || sinkId === 'default') return
  // Playing on the default device instead would answer "it works" about a device nobody tested.
  if (!ctx.setSinkId) throw new Error('output device selection is not supported here')
  await ctx.setSinkId(sinkId)
}

function scheduleTone(ctx: AudioContext): Promise<void> {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const now = ctx.currentTime
  osc.type = 'sine'
  osc.frequency.setValueAtTime(520, now)
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.22)
  gain.gain.setValueAtTime(0.001, now)
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.04)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
  osc.connect(gain).connect(ctx.destination)
  return new Promise((resolve) => {
    osc.onended = () => resolve()
    osc.start(now)
    osc.stop(now + TONE_SECONDS)
  })
}

/** A device that is busy or unplugged leaves the context suspended, and its promises never settle. */
function orStuck(work: Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('output device did not start')), STUCK_AFTER_MS)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

async function runTone(ctx: AudioContext, sinkId: string): Promise<void> {
  await routeTo(ctx, sinkId)
  await ctx.resume()
  await scheduleTone(ctx)
}

/** Plays the test tone on `sinkId` and resolves when it ends; rejects when that device cannot play it. */
export async function playTestTone(sinkId: string): Promise<void> {
  const ctx = new AudioContext()
  try {
    await orStuck(runTone(ctx, sinkId))
  } finally {
    // Not awaited: closing a stuck context can hang too.
    ctx.close().catch(() => {})
  }
}
