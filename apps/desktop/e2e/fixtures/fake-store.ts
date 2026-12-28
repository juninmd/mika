// What the store of Steam and AniList answer, about a game and animes that do not exist: served in their place by
// `fake-wiki-server`. The pictures are the ones of `fake-game-wiki`.
const APP_ID = 990001
const PICTURE = (name: string) => `https://store.steampowered.com/images/${name}.png`
const HOUR = 3600

const GAME = {
  name: 'Torre do Eco',
  is_free: false,
  short_description: 'Suba a torre, ouça os sinos e descubra quem calou a ilha. Um jogo do Est&uacute;dio Teste.',
  price_overview: { final_formatted: 'R$ 53,39', initial_formatted: 'R$ 88,99', discount_percent: 40 },
  release_date: { coming_soon: false, date: '25 set. 2026' },
  metacritic: { score: 94 },
  genres: [{ description: 'Ação' }, { description: 'Indie' }],
  platforms: { windows: true, mac: true, linux: true },
  header_image: PICTURE('Cavaleiro'),
  screenshots: [{ path_thumbnail: PICTURE('Mapa_da_Ilha') }],
}

const news = (title: string, date: string) => ({ title, date: Date.parse(date) / 1000, url: 'https://exemplo.com/novidade', feedlabel: 'Anúncios da comunidade' })

/** Null for a path that is not of the store. */
export function fakeStore(path: string): string | null {
  if (path === '/api/storesearch/') return JSON.stringify({ items: [{ type: 'app', id: APP_ID, name: GAME.name }] })
  if (path === '/api/appdetails') return JSON.stringify({ [APP_ID]: { success: true, data: GAME } })
  if (path === '/ISteamUserStats/GetNumberOfCurrentPlayers/v1/') return JSON.stringify({ response: { player_count: 48213, result: 1 } })
  if (path === '/ISteamNews/GetNewsForApp/v2/')
    return JSON.stringify({
      appnews: { newsitems: [news('Atualização 1.4: a torre ganhou um andar', '2026-12-20T15:00:00Z'), news('Festa de inverno na ilha', '2026-12-12T15:00:00Z')] },
    })
  return null
}

const soon = (hours: number) => Math.floor(Date.now() / 1000) + hours * HOUR
const page = (id: number) => `https://anilist.co/anime/${id}`

const FIRST_SEASON = {
  id: 1,
  title: { romaji: 'Sinos da Ilha', english: null },
  status: 'FINISHED',
  relations: { edges: [{ relationType: 'SEQUEL', node: { id: 2 } }] },
}

const THIS_SEASON = () => ({
  id: 2,
  title: { romaji: 'Sinos da Ilha 2', english: null },
  status: 'RELEASING',
  episodes: 12,
  averageScore: 87,
  seasonYear: 2026,
  siteUrl: page(2),
  nextAiringEpisode: { airingAt: soon(51), episode: 5 },
  coverImage: { large: PICTURE('Cavaleiro') },
  externalLinks: [
    { site: 'Canal Teste', url: 'https://exemplo.com/assistir', type: 'STREAMING' },
    { site: 'Twitter', url: 'https://exemplo.com/perfil', type: 'SOCIAL' },
  ],
})

const airing = (title: string, episode: number, popularity: number, isAdult = false) => ({
  episode,
  airingAt: soon(1),
  media: { title: { romaji: title }, popularity, isAdult, siteUrl: page(3) },
})

export function fakeAnime(question: string): string {
  const answer = question.includes('airingSchedules')
    ? { airingSchedules: [airing('Sinos da Ilha 2', 5, 900), airing('Oficina de Vidro', 11, 400), airing('Só para adultos', 1, 999, true)] }
    : { media: [FIRST_SEASON, THIS_SEASON()] }
  return JSON.stringify({ data: { Page: answer } })
}
