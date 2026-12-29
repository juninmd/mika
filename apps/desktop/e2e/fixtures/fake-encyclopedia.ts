// Wikipedia answering a search, in place of the real one: every picture is drawn here.
import { drawPng } from './fake-picture'

const PICTURE_HOST = 'https://upload.wikimedia.org'

const ARTICLES = [
  { title: 'Cavaleiro de Vidro (Torre do Eco)', about: 'cavaleiro', picture: '/images/Cavaleiro.png' },
  { title: 'Aurora boreal', about: 'aurora', picture: '/images/Aurora.png' },
  { title: 'Aurora boreal na Noruega', about: 'aurora', picture: '/images/Aurora_verde.png' },
]

const night = (red: number) => () =>
  drawPng(640, 400, (x, y) => {
    const curtain = Math.max(0, 1 - Math.abs(y - 0.35 - 0.12 * Math.sin(x * 9)) * 4)
    return [18 + curtain * red, 24 + curtain * 190, 56 + curtain * 90]
  })

const PICTURES: Record<string, () => Buffer> = { '/images/Aurora.png': night(110), '/images/Aurora_verde.png': night(20) }

export const encyclopediaPicture = (path: string): Buffer | null => PICTURES[path]?.() ?? null

/** Null for a question that is not one the app asks the encyclopedia. */
export function encyclopediaAnswer(url: string): string | null {
  const query = new URL(url, PICTURE_HOST).searchParams
  if (!query.has('exsentences')) return null
  const asked = (query.get('gsrsearch') ?? '').toLowerCase()
  const pages = ARTICLES.filter((article) => asked.includes(article.about)).map(({ title, picture }, index) => ({
    pageid: index,
    index,
    title,
    fullurl: `https://pt.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    extract: 'Resumo de teste.',
    thumbnail: { source: `${PICTURE_HOST}${picture}`, width: 640, height: 400 },
  }))
  return JSON.stringify({ query: { pages } })
}
