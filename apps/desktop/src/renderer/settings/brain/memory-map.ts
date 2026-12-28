import type { EpisodicMemory, LearnedFact, PersonRecord, RelationshipEdge } from './memory-types'

export type MapBranch = 'you' | 'people' | 'moments'
export type MapNodeData =
  | { kind: 'root' }
  | { kind: 'branch'; branch: MapBranch; shown: number; total: number }
  | { kind: 'fact'; fact: LearnedFact }
  | { kind: 'person'; name: string; aliases: string[]; notes: string[]; facts: number; personRecordId?: string }
  | { kind: 'episode'; memory: EpisodicMemory }

export type MapNode = {
  id: string
  label: string
  x: number
  y: number
  parentId?: string
  expandable: boolean
  open: boolean
  data: MapNodeData
}
export type MapEdge = { id: string; from: string; to: string; label?: string; kind?: 'tree' | 'replacement' }
export type MemoryMap = { nodes: MapNode[]; edges: MapEdge[] }
export type MapLabels = Record<MapBranch, string> & { root: string; replacedBy?: string }

export type MapSource = {
  facts: LearnedFact[]
  people: PersonRecord[]
  relationships: RelationshipEdge[]
  episodic: EpisodicMemory[]
}

export const ROOT_ID = 'root'
export const BRANCHES: MapBranch[] = ['you', 'people', 'moments']
export const branchId = (b: MapBranch) => `branch:${b}`
export const DEFAULT_OPEN: ReadonlySet<string> = new Set([ROOT_ID, ...BRANCHES.map(branchId)])

const BRANCH_ANGLE: Record<MapBranch, number> = { you: 180, people: 0, moments: 90 }
const R_BRANCH = 170
const R_CHILD = 300
const R_GRAND = 520
const MAX_PER_BRANCH = 24
const MAX_PER_PERSON = 8
const LABEL_MAX = 30

const USER_SUBJECTS = new Set(['usuario', 'user', 'eu', 'o usuario', 'mim'])

export const normalizeName = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()

export const isUserSubject = (subject?: string) => USER_SUBJECTS.has(normalizeName(subject ?? 'usuario'))

export const clip = (text: string, max = LABEL_MAX) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** Pill width for a label; shared with the canvas so layout and drawing agree. */
export const widthOf = (label: string) => Math.max(52, label.length * 6.6 + 28)

/** A leaf pill grows away from its parent instead of covering it, so wide labels never sit on the branch. */
const leafPos = (angleDeg: number, r: number, label: string) => {
  const p = polar(angleDeg, r)
  const side = Math.abs(p.x) < r * 0.2 ? 0 : Math.sign(p.x)
  return { x: Math.round(p.x + (side * widthOf(label)) / 2), y: p.y }
}

const polar = (angleDeg: number, r: number) => {
  const a = (angleDeg * Math.PI) / 180
  return { x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r) }
}

/** Angles for `count` siblings spread evenly in an arc centered on `center`. */
function fan(center: number, count: number, perItem: number, maxSpan: number): number[] {
  const span = Math.min(maxSpan, perItem * Math.max(count - 1, 0))
  return Array.from({ length: count }, (_, i) => (count === 1 ? center : center - span / 2 + (span * i) / (count - 1)))
}

type PersonGroup = {
  key: string
  personRecordId?: string
  name: string
  aliases: string[]
  notes: string[]
  facts: LearnedFact[]
  edges: string[]
}

/** Files each non-user fact under the person whose name or alias is its subject; unknown subjects become their own node. */
function groupPeople(src: MapSource): PersonGroup[] {
  const groups = new Map<string, PersonGroup>()
  const byName = new Map<string, PersonGroup>()
  const byId = new Map<string, PersonGroup>()
  for (const p of src.people) {
    const g: PersonGroup = {
      key: `person:${p.id}`,
      personRecordId: p.id,
      name: p.primaryName,
      aliases: p.aliases,
      notes: p.notes,
      facts: [],
      edges: [],
    }
    groups.set(g.key, g)
    byId.set(p.id, g)
    for (const n of [p.primaryName, ...p.aliases]) byName.set(normalizeName(n), g)
  }
  for (const fact of src.facts) {
    if (isUserSubject(fact.subject)) continue
    const norm = normalizeName(fact.subject)
    let g = byName.get(norm)
    if (!g) {
      g = { key: `subject:${norm}`, name: fact.subject, aliases: [], notes: [], facts: [], edges: [] }
      groups.set(g.key, g)
      byName.set(norm, g)
    }
    g.facts.push(fact)
  }
  for (const r of src.relationships) byId.get(r.personId)?.edges.push(r.label)
  return [...groups.values()]
}

const byRecency = (a: LearnedFact, b: LearnedFact) => b.updatedAt - a.updatedAt

type Ctx = { nodes: MapNode[]; edges: MapEdge[]; open: ReadonlySet<string> }

function addNode(ctx: Ctx, node: Omit<MapNode, 'open'>, edgeLabel?: string) {
  ctx.nodes.push({ ...node, open: ctx.open.has(node.id) })
  if (node.parentId)
    ctx.edges.push({ id: `${node.parentId}>${node.id}`, from: node.parentId, to: node.id, label: edgeLabel })
}

function addBranch(ctx: Ctx, branch: MapBranch, total: number, shown: number, labels: Record<MapBranch, string>) {
  const id = branchId(branch)
  addNode(ctx, {
    id,
    label: labels[branch],
    ...polar(BRANCH_ANGLE[branch], R_BRANCH),
    parentId: ROOT_ID,
    expandable: total > 0,
    data: { kind: 'branch', branch, shown, total },
  })
  return ctx.open.has(id) && total > 0
}

function addFacts(ctx: Ctx, facts: LearnedFact[], parentId: string, angles: number[], radius: number) {
  facts.forEach((fact, i) => {
    addNode(ctx, {
      id: `fact:${fact.id}`,
      label: clip(fact.fact),
      ...leafPos(angles[i], radius, clip(fact.fact)),
      parentId,
      expandable: false,
      data: { kind: 'fact', fact },
    })
  })
}

function addPeople(ctx: Ctx, groups: PersonGroup[], center: number) {
  const angles = fan(center, groups.length, 15, 160)
  groups.forEach((g, i) => {
    const pos = leafPos(angles[i], R_CHILD + (i % 3) * 60, clip(g.name, 22))
    const facts = [...g.facts].sort(byRecency)
    addNode(
      ctx,
      {
        id: g.key,
        label: clip(g.name, 22),
        ...pos,
        parentId: branchId('people'),
        expandable: facts.length > 0,
        data: {
          kind: 'person',
          name: g.name,
          aliases: g.aliases,
          notes: g.notes,
          facts: facts.length,
          personRecordId: g.personRecordId,
        },
      },
      g.edges.join(' · ') || undefined,
    )
    if (ctx.open.has(g.key))
      addFacts(
        ctx,
        facts.slice(0, MAX_PER_PERSON),
        g.key,
        fan(angles[i], Math.min(facts.length, MAX_PER_PERSON), 11, 70),
        R_GRAND,
      )
  })
}

function addEpisodes(ctx: Ctx, episodes: EpisodicMemory[], center: number) {
  const angles = fan(center, episodes.length, 15, 160)
  episodes.forEach((memory, i) => {
    addNode(ctx, {
      id: `episode:${memory.id}`,
      label: clip(memory.content),
      ...leafPos(angles[i], R_CHILD + (i % 3) * 60, clip(memory.content)),
      parentId: branchId('moments'),
      expandable: false,
      data: { kind: 'episode', memory },
    })
  })
}

/** Replacement links join a retired fact to the newer one that superseded it, when both are shown. */
function addReplacementEdges(ctx: Ctx, facts: LearnedFact[], label?: string) {
  const visible = new Set(ctx.nodes.map((n) => n.id))
  for (const fact of facts) {
    if (!fact.supersededBy) continue
    const from = `fact:${fact.id}`
    const to = `fact:${fact.supersededBy}`
    if (from === to || !visible.has(from) || !visible.has(to)) continue
    ctx.edges.push({ id: `replaces:${from}>${to}`, from, to, label, kind: 'replacement' })
  }
}

/** Deterministic radial mind map: root → three branches → leaves; a person's own facts open one ring further out. */
export function buildMemoryMap(src: MapSource, open: ReadonlySet<string>, labels: MapLabels): MemoryMap {
  const ctx: Ctx = { nodes: [], edges: [], open }
  addNode(ctx, {
    id: ROOT_ID,
    label: labels.root,
    x: 0,
    y: 0,
    expandable: true,
    data: { kind: 'root' },
  })
  if (!open.has(ROOT_ID)) return { nodes: ctx.nodes, edges: ctx.edges }
  const mine = src.facts.filter((f) => isUserSubject(f.subject)).sort(byRecency)
  const groups = groupPeople(src)
  const episodes = [...src.episodic].sort((a, b) => b.timestamp - a.timestamp)
  const shown = {
    you: Math.min(mine.length, MAX_PER_BRANCH),
    people: Math.min(groups.length, MAX_PER_BRANCH),
    moments: Math.min(episodes.length, MAX_PER_BRANCH),
  }
  const total = { you: mine.length, people: groups.length, moments: episodes.length }
  for (const b of BRANCHES) {
    if (!addBranch(ctx, b, total[b], shown[b], labels)) continue
    if (b === 'you')
      addFacts(ctx, mine.slice(0, shown.you), branchId(b), fan(BRANCH_ANGLE.you, shown.you, 15, 160), R_CHILD)
    if (b === 'people') addPeople(ctx, groups.slice(0, shown.people), BRANCH_ANGLE.people)
    if (b === 'moments') addEpisodes(ctx, episodes.slice(0, shown.moments), BRANCH_ANGLE.moments)
  }
  addReplacementEdges(ctx, src.facts, labels.replacedBy)
  return { nodes: ctx.nodes, edges: ctx.edges }
}

/** Open/close a node; closing the root hides the whole map but its trunk. */
export function toggleOpen(open: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(open)
  if (!next.delete(id)) next.add(id)
  return next
}
