import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// A motion class without a rule, or a transition that does not list the property the class moves, fails
// silently: the element just jumps. `animate-in` shipped for months without the plugin that defines it, and
// `transition-[transform]` does not cover Tailwind 4's `scale-*`/`translate-*`, which are properties of their own.
const root = process.cwd()
const css = readFileSync(join(root, 'apps/desktop/src/renderer/src/micro-motion.css'), 'utf8')
const DIRS = ['apps/desktop/src/renderer', 'apps/desktop/src/features', 'packages/sdk-ui/src']

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name === 'node_modules' || name === '__tests__') continue
    if (statSync(path).isDirectory()) sources(path, out)
    else if (/\.tsx?$/.test(name) && !name.includes('.test.')) out.push(path)
  }
  return out
}

const files = DIRS.flatMap((dir) => sources(join(root, dir))).map((path) => ({
  name: relative(root, path),
  text: readFileSync(path, 'utf8'),
}))

const ruleFor = (cls: string): boolean => {
  if (cls.startsWith('mm-')) return css.includes(`.${cls} `)
  const utilities = [...css.matchAll(/@utility ([\w-]+?)(-\*)? \{/g)]
  return utilities.some(([, name, value]) => (value ? cls.startsWith(`${name}-`) : cls === name))
}

/** Properties the class string moves on hover, press or state, but its `transition-[…]` never lists. */
function unlistedMoves(classes: string): string[] {
  const listed = classes.match(/transition-\[([^\]]*)\]/)?.[1]?.split(',')
  if (!listed?.includes('transform')) return []
  return ['translate', 'scale'].filter((prop) => new RegExp(`\\b${prop}-`).test(classes) && !listed.includes(prop))
}

describe('micro-motion', () => {
  it('every entry animation class used in the UI has a rule', () => {
    const used = /(?<![\w-])(?:mm-[a-z][a-z-]*|animate-in|fade-in|(?:zoom|slide)-in-[\w.-]+)(?![\w-])/g
    const dead = files.flatMap(({ name, text }) =>
      [...text.matchAll(/className=(?:"[^"]*"|\{`[^`]*`\})/g)]
        .flatMap(([attribute]) => attribute.match(used) ?? [])
        .filter((cls) => !ruleFor(cls))
        .map((cls) => `${cls} (${name})`),
    )
    expect(dead).toEqual([])
  })

  it('a transition that lists transform also lists the Tailwind property that moves', () => {
    const jumps = files.flatMap(({ name, text }) =>
      [...text.matchAll(/(["'`])((?:(?!\1)[^\\])*?transition-\[(?:(?!\1)[^\\])*)\1/g)]
        .flatMap(([, , classes = '']) => unlistedMoves(classes))
        .map((prop) => `${prop} (${name})`),
    )
    expect(jumps).toEqual([])
  })
})
