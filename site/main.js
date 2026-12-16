// Troca os links genéricos de "releases/latest" pelos arquivos da última versão publicada.
// Sem rede ou com limite da API estourado, os links genéricos continuam funcionando.
const RELEASE_API = 'https://api.github.com/repos/juninmd/mika/releases/latest'
const DOWNLOAD_PREFIX = 'https://github.com/juninmd/mika/releases/download/'
const OS_LABEL = { windows: 'Windows', linux: 'Linux' }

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
  document.getElementById('release-version').textContent = `Versão ${version}, a mais recente publicada no GitHub.`
  document.getElementById('release-meta').textContent = `Versão ${version} · Windows x64 e Linux x86_64`
}

function highlightCurrentOs() {
  const os = detectOs()
  if (!os) return
  const card = document.querySelector(`.download[data-os="${os}"]`)
  card?.classList.add('is-current')
  const cta = document.getElementById('cta-primary')
  cta.textContent = `Baixar para ${OS_LABEL[os]}`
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

highlightCurrentOs()
loadRelease()
