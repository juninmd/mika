/** A page of results the way DuckDuckGo writes it: addresses behind its own redirect. */
const RESULTS = [
  ['https://www.example.com/ciencia/aurora-boreal?guia=1', 'Aurora boreal: o que é e como se forma'],
  ['https://example.org/viagem/onde-ver-auroras', 'Onde ver auroras boreais: melhores meses e lugares'],
  ['https://museu.example.net/ceu/luzes-do-norte', 'As luzes do norte, explicadas pelo museu'],
]

const result = ([url, title]: string[]) => `<div class="result web-result">
<a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(url ?? '')}">${title}</a>
<a class="result__snippet">Resumo de teste da página.</a></div>`

export const FAKE_SEARCH_PAGE = `<!doctype html><html><body>${RESULTS.map(result).join('')}</body></html>`
