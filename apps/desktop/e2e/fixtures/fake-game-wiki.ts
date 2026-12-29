// The wiki of a game that does not exist, the way MediaWiki answers: served by `fake-wiki-server` in place of
// `torredoeco.wiki.gg`, one of the addresses the app tries for "Torre do Eco" and, as the wiki of the series, for
// "Torre do Eco 2". The walkthroughs by chapter answer in place of `strategywiki.org`.
import { drawPng } from './fake-picture'

const HOST = 'https://torredoeco.wiki.gg'
const MAP_SPACE = 2900

const PAGE = `
<aside class="infobox"><table>
<tr><td colspan="2"><img src="/images/Espada_do_Eco.png" width="200" height="200" alt="Espada do Eco"></td></tr>
<tr><th>Damage</th><td>76</td></tr><tr><th>Price</th><td>$2700 <a title="Torre do Eco 2"><img src="/images/2.png"></a> $2500 <a title="Torre do Eco"><img src="/images/1.png"></a></td></tr>
<tr><th>Weight</th><td>6.5</td></tr><tr><th>Skill</th><td>Echo Slash</td></tr>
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
  labels: { Damage: 'Dano', Price: 'Preço', Weight: 'Peso', Skill: 'Habilidade' },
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

/** A map as the ones of a shooter: every corner has a name. */
const ARENA = {
  ...MAP,
  categories: [{ id: 1, name: 'Bombsite' }, { id: 2, name: 'Callout' }],
  markers: [
    { categoryId: 1, position: [300, 200], popup: { title: 'Bombsite A' } },
    { categoryId: 1, position: [620, 380], popup: { title: 'Bombsite B' } },
    ...['Palace', 'Arch', 'Long', 'Short', 'Window', 'Market', 'Stairs', 'Tunnel', 'Garage', 'Pit', 'Bench', 'Heaven', 'Ramp', 'Vent'].map((title, index) => ({
      categoryId: 2,
      position: [250 + (index % 5) * 95, 170 + Math.floor(index / 5) * 110],
      popup: { title },
    })),
  ],
}

const CHAPTER = `<p>Pull the lever beside the broken bell and ride the lift.</p><h2>The Stairs</h2><p>Do not step on the third stair: it rings.</p>
<figure><img src="/images/Cavaleiro.png" width="320" height="200"><figcaption>He sleeps at the top.</figcaption></figure>`

/** The site with the walkthrough of each chapter, of many games. */
export function walkthroughAnswer(url: string): string {
  const query = new URL(url, HOST).searchParams
  if (query.get('action') === 'parse') return JSON.stringify({ parse: { text: CHAPTER } })
  if (query.get('generator') !== 'search' || !query.get('gsrsearch')?.includes('Bell Stairs')) return '{}'
  const page = (pageid: number, title: string) => ({ pageid, index: pageid, title, fullurl: `https://strategywiki.org/wiki/${pageid}` })
  return JSON.stringify({ query: { pages: [page(1, 'Outro Jogo/The Bell Stairs'), page(2, 'Torre do Eco 2/The Bell Stairs')] } })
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
    return pages(
      Object.entries({ 'Map:Ilha do Eco': MAP, 'Map:Glass Arena': ARENA }).map(([title, map]) =>
        pageOf(title, { revisions: [{ slots: { main: { content: JSON.stringify(map) } } }] }),
      ),
    )
  if (query.get('prop') === 'imageinfo')
    return pages((query.get('titles') ?? '').split('|').map((title) => ({ title, imageinfo: [{ url: `/images/${title.split(':')[1]?.replaceAll(' ', '_')}` }] })))
  return '{}'
}

export const gameWikiPicture = (path: string): Buffer | null => PICTURES[path]?.() ?? null

/** Plays the LLM for `gamer-companion/game-guide.md`: a nudge says less, the solution has the steps. */
export function gameGuideReplyFor(all: string): string | null {
  if (!all.includes('what the wiki of the game, or other sites about it, say')) return null
  if (all.includes('third stair'))
    return JSON.stringify({ ...ANSWER, answer: 'O elevador fica ao lado do sino quebrado.', steps: ['Puxe a alavanca ao lado do sino quebrado', 'Suba no elevador', 'Pule o terceiro degrau, que toca o sino'], tips: [], spoiler: '', weakTo: [], resists: [] })
  if (all.includes('Help hint:')) return JSON.stringify({ ...ANSWER, answer: 'Procure perto de onde os sinos tocam.', tips: [], weakTo: [], resists: [] })
  if (!all.includes('Help solution:')) return JSON.stringify(ANSWER)
  return JSON.stringify({ ...ANSWER, steps: ['Compre resina de fogo na ferreira', 'Vá até a Igreja dos Sinos', 'Vença o Cavaleiro de Vidro'] })
}
