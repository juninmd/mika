// What Open-Meteo answers, with made-up weather: served in its place by `fake-wiki-server`.
const DAYS = 7
const HOURS = 24

const pad = (value: number) => String(value).padStart(2, '0')
const dayOf = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`

/** Body of `/v1/search?name=`: two places share the name, as real ones do. */
export function fakePlaces(name: string): string {
  if (name !== 'Cidade Teste') return JSON.stringify({ generationtime_ms: 1 })
  const place = { name, latitude: -10, longitude: -50, country: 'Brasil', country_code: 'BR' }
  return JSON.stringify({ results: [{ ...place, admin1: 'Estado Norte' }, { ...place, admin1: 'Estado Sul' }] })
}

/** Body of `/v1/forecast`: a clear day, rain tomorrow afternoon. */
export function fakeForecast(): string {
  const now = new Date()
  const days = Array.from({ length: DAYS }, (_, n) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n)))
  const hours = Array.from({ length: DAYS * HOURS }, (_, n) => ({ day: Math.floor(n / HOURS), hour: n % HOURS }))
  return JSON.stringify({
    timezone: 'America/Sao_Paulo',
    current: {
      time: `${days[0]}T${pad(now.getHours())}:${pad(now.getMinutes() - (now.getMinutes() % 15))}`,
      temperature_2m: 27.4,
      apparent_temperature: 29.1,
      weather_code: 0,
      is_day: 1,
    },
    hourly: {
      time: hours.map(({ day, hour }) => `${days[day]}T${pad(hour)}:00`),
      temperature_2m: hours.map(({ hour }) => 20 + 8 * Math.sin((Math.PI * hour) / HOURS)),
      precipitation_probability: hours.map(({ day, hour }) => (day === 1 ? Math.max(0, 80 - Math.abs(hour - 16) * 12) : 0)),
    },
    daily: {
      time: days,
      weather_code: [0, 63, 95, 3, 2, 1, 45],
      temperature_2m_max: [30.6, 24.2, 23.1, 26.8, 28, 29.4, 25],
      temperature_2m_min: [19.8, 18.4, 17.9, 18, 18.7, 19.2, 18.1],
      precipitation_probability_max: [5, 80, 90, 30, 10, 0, 20],
    },
  })
}
