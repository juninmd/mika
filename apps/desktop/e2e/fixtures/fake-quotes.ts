// What the chart endpoint of Yahoo Finance answers, with made-up prices: served in its place by `fake-wiki-server`.
const DAY = 86_400

type Asset = { name: string; type: string; price: number; change: number; swing: number; decimals: number }

const ASSETS: Record<string, Asset> = {
  'USDBRL=X': { name: 'USD/BRL', type: 'CURRENCY', price: 5.4321, change: -0.42, swing: 0.08, decimals: 4 },
  'EURBRL=X': { name: 'EUR/BRL', type: 'CURRENCY', price: 6.1234, change: 0.15, swing: 0.05, decimals: 4 },
  '^BVSP': { name: 'IBOVESPA', type: 'INDEX', price: 123_456.78, change: 0.63, swing: 2100, decimals: 2 },
}

/** Body of `/v8/finance/chart/<symbol>`, or null for a symbol that does not exist. */
export function fakeQuote(path: string): string | null {
  const symbol = decodeURIComponent(path.split('/').at(-1) ?? '')
  const asset = ASSETS[symbol]
  if (!asset) return null
  const now = Math.floor(Date.now() / 1000)
  const days = Array.from({ length: 22 }, (_, index) => now - (21 - index) * DAY)
  // A holiday in the middle: the source sends `null` there.
  const close = days.map((_, index) =>
    index === 9 ? null : index === 21 ? asset.price : asset.price + asset.swing * Math.sin(index / 2.5),
  )
  const meta = {
    symbol,
    currency: 'BRL',
    instrumentType: asset.type,
    longName: asset.name,
    regularMarketPrice: asset.price,
    regularMarketTime: now,
    regularMarketChangePercent: asset.change,
    priceHint: asset.decimals,
    gmtoffset: 0,
  }
  return JSON.stringify({ chart: { result: [{ meta, timestamp: days, indicators: { quote: [{ close }] } }], error: null } })
}

/** Body of `/v1/finance/search?q=`. */
export function fakeQuoteSearch(words: string): string {
  const found = Object.entries(ASSETS).filter(([, { name }]) => name.toLowerCase().includes(words.toLowerCase()))
  return JSON.stringify({ quotes: found.map(([symbol, { name }]) => ({ symbol, shortname: name })) })
}
