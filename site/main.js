// Troca os links genéricos de "releases/latest" pelos arquivos da última versão publicada.
// Sem rede ou com limite da API estourado, os links genéricos continuam funcionando.
const RELEASE_API = 'https://api.github.com/repos/juninmd/mika/releases/latest'
const DOWNLOAD_PREFIX = 'https://github.com/juninmd/mika/releases/download/'
const OS_LABEL = { windows: 'Windows', linux: 'Linux' }
const LANG_KEY = 'mika-site-lang'
// Frases que dependem da release vêm traduzidas no <body>, em data-*, com {os} e {version}.
const TEXT = document.body.dataset

function fillText(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '')
}

function detectOs() {
  const platform = (navigator.userAgentData?.platform || navigator.userAgent).toLowerCase()
  if (platform.includes('win')) return 'windows'
  if (platform.includes('linux') && !platform.includes('android')) return 'linux'
  return null
}

function findAsset(assets, suffix) {
  return assets.find((asset) => asset.name.endsWith(suffix) && asset.browser_download_url.startsWith(DOWNLOAD_PREFIX))
}

function applyRelease(release) {
  const assets = Array.isArray(release.assets) ? release.assets : []
  for (const link of document.querySelectorAll('.download[data-asset]')) {
    const asset = findAsset(assets, link.dataset.asset)
    if (asset) link.href = asset.browser_download_url
  }
  const current = document.querySelector('.download.is-current')
  if (current) document.getElementById('cta-primary').href = current.href
  const version = String(release.tag_name || '').replace(/[^\w.-]/g, '')
  if (!version) return
  document.getElementById('release-version').textContent = fillText(TEXT.versionLead, { version })
  document.getElementById('release-meta').textContent = fillText(TEXT.versionMeta, { version })
}

function highlightCurrentOs() {
  const os = detectOs()
  if (!os) return
  const card = document.querySelector(`.download[data-os="${os}"]`)
  card?.classList.add('is-current')
  const cta = document.getElementById('cta-primary')
  cta.textContent = fillText(TEXT.ctaOs, { os: OS_LABEL[os] })
  cta.href = '#baixar'
}

async function loadRelease() {
  try {
    const response = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
    if (response.ok) applyRelease(await response.json())
  } catch {
    // Sem rede: os links para a página de releases já estão no HTML.
  }
}

function readLangPreference() {
  try {
    return localStorage.getItem(LANG_KEY)
  } catch {
    return null
  }
}

function saveLangPreference(code) {
  try {
    localStorage.setItem(LANG_KEY, code)
  } catch {
    // Sem storage (modo privado restrito): a escolha vale só para esta navegação.
  }
}

function preferredLink(links) {
  const wanted = (navigator.languages || [navigator.language]).map((code) => code.toLowerCase())
  for (const code of wanted) {
    const match = links.find((link) => code.startsWith(link.dataset.langLink.toLowerCase().split('-')[0]))
    if (match) return match
  }
  // Idioma sem tradução: inglês atende mais gente que o português da raiz.
  return links.find((link) => link.dataset.langLink === 'en')
}

// Só a raiz sugere idioma, e só na primeira visita: depois de escolher no menu, a escolha manda.
function suggestLanguage(links) {
  if (document.body.dataset.lang !== links[0]?.dataset.langLink || readLangPreference()) return
  const match = preferredLink(links)
  if (match && match !== links[0]) location.replace(match.href + location.hash)
}

function setupLanguageMenu() {
  const links = [...document.querySelectorAll('[data-lang-link]')]
  for (const link of links) link.addEventListener('click', () => saveLangPreference(link.dataset.langLink))
  const menu = document.querySelector('.lang')
  document.addEventListener('click', (event) => {
    if (menu?.open && !menu.contains(event.target)) menu.open = false
  })
  suggestLanguage(links)
}

setupLanguageMenu()
highlightCurrentOs()
loadRelease()
