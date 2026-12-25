// Turns any synthesized voice into a shout while it plays. No React import.

/** Shared with `delivery.rs`: how a line is spoken. */
export type SpeechDelivery = 'normal' | 'shout'

/** A raised voice is higher and faster; resampling moves both together. */
export const SHOUT_RATE = 1.07

const LOW_CUT_HZ = 150
const PRESENCE = { frequency: 2_800, gain: 8, Q: 0.8 }
const SQUASH = { threshold: -34, knee: 12, ratio: 8, attack: 0.002, release: 0.09 }
const LIMIT = { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.05 }
const PUSH = 1.2

function compressor(ctx: BaseAudioContext, settings: typeof LIMIT): DynamicsCompressorNode {
  const node = ctx.createDynamicsCompressor()
  node.threshold.value = settings.threshold
  node.knee.value = settings.knee
  node.ratio.value = settings.ratio
  node.attack.value = settings.attack
  node.release.value = settings.release
  return node
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number): BiquadFilterNode {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  return node
}

/** Returns the end of the chain; the user's volume comes after it, so a muted Mika stays muted. */
export function connectShout(ctx: BaseAudioContext, source: AudioBufferSourceNode): AudioNode {
  source.playbackRate.value = SHOUT_RATE
  const presence = filter(ctx, 'peaking', PRESENCE.frequency)
  presence.gain.value = PRESENCE.gain
  presence.Q.value = PRESENCE.Q
  const push = ctx.createGain()
  push.gain.value = PUSH
  return source
    .connect(filter(ctx, 'highpass', LOW_CUT_HZ))
    .connect(presence)
    .connect(compressor(ctx, SQUASH))
    .connect(push)
    .connect(compressor(ctx, LIMIT))
}
