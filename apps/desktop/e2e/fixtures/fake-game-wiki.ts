// The wiki of a game that does not exist, the way MediaWiki answers: served by `fake-wiki-server` in place of
// `torredoeco.wiki.gg`, one of the addresses the app tries for "Torre do Eco".
import { drawPng } from './fake-picture'

const HOST = 'https://torredoeco.wiki.gg'
const MAP_SPACE = 2900

const PAGE = `
<aside class="infobox"><table>
<tr><td colspan="2"><img src="/images/Espada_do_Eco.png" width="200" height="200" alt="Espada do Eco"></td></tr>
<tr><th>Damage</th><td>76</td></tr><tr><th>Weight</th><td>6.5</td></tr><tr><th>Skill</th><td>Echo Slash</td></tr>
</table></aside>
<p>The Echo Sword is dropped by the Glass Knight, a boss weak to fire.</p>
<h2>Where to find</h2><p>The knight waits behind the Church of Bells, in the north of the island.</p>
<figure><img src="/images/Cavaleiro.png" width="320" height="200"><figcaption>The Glass Knight</figcaption></figure>`

const ANSWER = {
  answer: 'A Espada do Eco cai do Cavaleiro de Vidro, que fica atrás da Igreja dos Sinos.',
  steps: [],
  tips: ['Leve resina de fogo', 'Suba a vida antes de ir'],
  spoiler: 'O cavaleiro é o irmão da ferreira.',
  weakTo: ['Fogo'],
  resists: ['Gelo', 'Magia'],
  labels: { Damage: 'Dano', Weight: 'Peso', Skill: 'Habilidade' },
}

const island = (x: number, y: number) => Math.hypot(x - 0.5, (y - 0.5) * 1.2) + 0.05 * Math.sin(x * 22) * Math.cos(y * 17)

const PICTURES: Record<string, () => Buffer> = {
  '/images/Mapa_da_Ilha.png': () =>
    drawPng(900, 600, (x, y) => {
      const shore = island(x, y)
      if (shore > 0.42) return [58, 96, 130]
      if (shore > 0.39) return [214, 196, 150]
      return Math.sin(x * 60) * Math.sin(y * 48) > 0.6 ? [70, 104, 66] : [112, 146, 88]
    }),
  '/images/Espada_do_Eco.png': () =>
    drawPng(200, 200, (x, y) => (Math.abs(x + y - 1) < 0.05 && x > 0.2 ? [196, 226, 240] : Math.abs(x - y + 0.55) < 0.05 && x < 0.4 ? [190, 150, 70] : [34, 36, 52])),
  '/images/Cavaleiro.png': () =>
    drawPng(640, 400, (x, y) => (Math.hypot(x - 0.5, (y - 0.3) * 0.7) < 0.09 || (Math.abs(x - 0.5) < 0.14 && y > 0.45) ? [150, 190, 214] : [48 + y * 60, 40, 70 + x * 40])),
}

const MAP = {
  mapImage: 'File:Mapa da Ilha.png',
  origin: 'top-left',
  coordinateOrder: 'xy',
  mapBounds: [[0, 0], [900, 600]],
  categories: [{ id: 1, name: 'Igreja' }, { id: 2, name: 'Loja' }],
  markers: [
    { categoryId: 1, position: [540, 180], popup: { title: 'Church of Bells', description: 'The bells ring at midnight.' } },
    { categoryId: 1, position: [330, 400], popup: { title: 'Church of Salt', description: '' } },
    { categoryId: 2, position: [600, 420], popup: { title: 'Smith', description: 'Sells fire resin.' } },
  ],
}

const pageOf = (title: string, rest: object) => ({ pageid: 7, title, fullurl: `${HOST}/wiki/${title.replaceAll(' ', '_')}`, ...rest })

/** What `api.php` answers to the questions `gamer::guide` asks; an empty object to any other, as MediaWiki does. */
export function gameWikiAnswer(url: string): string {
  const query = new URL(url, HOST).searchParams
  const pages = (list: object[]) => JSON.stringify({ query: { pages: list } })
  if (query.get('meta') === 'siteinfo')
    return JSON.stringify({ query: { general: { sitename: 'Torre do Eco Wiki' }, namespaces: { [MAP_SPACE]: { id: MAP_SPACE, canonical: 'Map' } } } })
  if (query.get('generator') === 'search') return pages([pageOf('Echo Sword', { index: 1 })])
  if (query.get('action') === 'parse') return JSON.stringify({ parse: { text: PAGE } })
  if (query.get('generator') === 'allpages')
    return pages([pageOf('Map:Ilha do Eco', { revisions: [{ slots: { main: { content: JSON.stringify(MAP) } } }] })])
  if (query.get('prop') === 'imageinfo')
    return pages((query.get('titles') ?? '').split('|').map((title) => ({ title, imageinfo: [{ url: `/images/${title.split(':')[1]?.replaceAll(' ', '_')}` }] })))
  return '{}'
}

export const gameWikiPicture = (path: string): Buffer | null => PICTURES[path]?.() ?? null

/** Plays the LLM for `gamer-companion/game-guide.md`: a nudge says less, the solution has the steps. */
export function gameGuideReplyFor(all: string): string | null {
  if (!all.includes('what the wiki of the game says')) return null
  if (all.includes('Help hint:')) return JSON.stringify({ ...ANSWER, answer: 'Procure perto de onde os sinos tocam.', tips: [], weakTo: [], resists: [] })
  if (!all.includes('Help solution:')) return JSON.stringify(ANSWER)
  return JSON.stringify({ ...ANSWER, steps: ['Compre resina de fogo na ferreira', 'Vá até a Igreja dos Sinos', 'Vença o Cavaleiro de Vidro'] })
}
