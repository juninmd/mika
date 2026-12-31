export type EpisodicMemory = {
  id: string
  content: string
  type: string
  timestamp: number
  metadata?: string
}

export type LearnedFact = {
  id: string
  subject: string
  fact: string
  confidence: number
  active?: boolean
  supersededBy?: string
  sourceTurnId?: string
  createdAt?: number
  updatedAt: number
  /** The daily tidy took it off the list. */
  tidied?: { at: number; why: 'repeated' | 'outdated' }
}

export type PersonRecord = {
  id: string
  primaryName: string
  aliases: string[]
  type: string
  notes: string[]
}

export type GoalEntry = {
  id: string
  description: string
  priority: number
  created_at?: number
}

export type RelationshipEdge = {
  id: string
  personId: string
  label: string
  direction: 'user_to_person' | 'person_to_person'
  confidence: number
}
