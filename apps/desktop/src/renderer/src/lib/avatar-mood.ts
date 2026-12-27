/** Her mood as her body knows it: the labels of the Rust mood engine (`math.rs::label_for`). */
export const AVATAR_MOODS = ['neutral', 'excited', 'happy', 'content', 'tense', 'bored', 'sad'] as const
export type AvatarMood = (typeof AVATAR_MOODS)[number]

export function avatarMood(label: string | undefined): AvatarMood {
  return AVATAR_MOODS.find((mood) => mood === label) ?? 'neutral'
}

/** Quiet seconds before she shows the change: her face has just let go of the last sentence. */
export const MOOD_SHIFT_AFTER_SEC = 2.2
/** A change nobody saw in this long is old news: she just stays in the new mood. */
export const MOOD_SHIFT_EXPIRES_SEC = 45

/**
 * The moment her mood turns, shown once. It usually turns in the middle of a reply, so it waits until
 * she is quiet. Pure; one per avatar engine.
 */
export class MoodShift {
  private mood: AvatarMood = 'neutral'
  private pending = false
  private age = 0
  private quiet = 0

  /** Returns whether the mood changed. */
  set(mood: AvatarMood): boolean {
    if (mood === this.mood) return false
    this.mood = mood
    this.pending = mood !== 'neutral'
    this.age = 0
    this.quiet = 0
    return true
  }

  /** A turn she has not shown yet: no other idea of hers goes in front of it. */
  get waiting(): boolean {
    return this.pending
  }

  /** The new mood, once, when there is room to show it. */
  tick(dt: number, free: boolean): AvatarMood | null {
    if (!this.pending) return null
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0
    this.age += step
    this.quiet = free ? this.quiet + step : 0
    if (this.age > MOOD_SHIFT_EXPIRES_SEC) this.pending = false
    if (!this.pending || this.quiet < MOOD_SHIFT_AFTER_SEC) return null
    this.pending = false
    return this.mood
  }
}
