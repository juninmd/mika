import type { SoundLayer } from './sound-recipes'

const SILENCE = 0.0001
/** A filter throws away most of the noise's energy; waves pass whole. */
const NOISE_MAKEUP = 2.2
const noiseByContext = new WeakMap<BaseAudioContext, AudioBuffer>()

function whiteNoise(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseByContext.get(ctx)
  if (cached) return cached
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  noiseByContext.set(ctx, buffer)
  return buffer
}

/** Up to `gain`, then a natural decay to nothing. */
function envelope(
  ctx: BaseAudioContext,
  { source, gain, seconds, attack = 0.004 }: SoundLayer,
  start: number,
): GainNode {
  const node = ctx.createGain()
  node.gain.setValueAtTime(SILENCE, start)
  node.gain.linearRampToValueAtTime(
    gain * (source === 'noise' ? NOISE_MAKEUP : 1),
    start + Math.min(attack, seconds * 0.8),
  )
  node.gain.exponentialRampToValueAtTime(SILENCE, start + seconds)
  return node
}

function glide(param: AudioParam, layer: SoundLayer, note: number, start: number): void {
  param.setValueAtTime(layer.from * note, start)
  param.exponentialRampToValueAtTime(layer.to * note, start + layer.seconds)
}

function strike(ctx: BaseAudioContext, out: AudioNode, layer: SoundLayer, start: number, note: number): void {
  const volume = envelope(ctx, layer, start)
  volume.connect(out)
  let source: AudioScheduledSourceNode
  if (layer.source === 'noise') {
    const noise = ctx.createBufferSource()
    noise.buffer = whiteNoise(ctx)
    noise.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = layer.filter ?? 'bandpass'
    filter.Q.value = layer.q ?? 0.7
    glide(filter.frequency, layer, note, start)
    noise.connect(filter).connect(volume)
    source = noise
  } else {
    const wave = ctx.createOscillator()
    wave.type = layer.source
    glide(wave.frequency, layer, note, start)
    wave.connect(volume)
    source = wave
  }
  source.start(start)
  source.stop(start + layer.seconds + 0.02)
}

/** Schedules every layer and returns when (context time) the last one ends. */
export function playRecipe(
  ctx: BaseAudioContext,
  out: AudioNode,
  layers: readonly SoundLayer[],
  start = ctx.currentTime,
): number {
  let end = start
  for (const layer of layers) {
    const { count = 1, every = 0, jitter = 0, notes = [1] } = layer.repeat ?? {}
    for (let i = 0; i < count; i++) {
      const at = start + (layer.at ?? 0) + i * every + Math.random() * jitter
      strike(ctx, out, layer, at, notes[i % notes.length])
      end = Math.max(end, at + layer.seconds)
    }
  }
  return end
}
