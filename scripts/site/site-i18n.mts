/**
 * Renderização multi-idioma do site: um template (`site/index.template.html`) + um dicionário JSON por
 * idioma em `site/i18n/`. Chave faltando, sobrando ou divergente entre idiomas derruba o build, para
 * que nenhum idioma publique um `{{placeholder}}` cru ou um texto esquecido em português.
 */
import { readFileSync } from 'node:fs'

export const SITE_URL = 'https://juninmd.github.io/mika/'

export type Locale = { code: string; dir: string; label: string; og: string; shots: 'pt-BR' | 'en' }

// O primeiro é a raiz do site. Prints do app: pt-BR tem os seus; os outros usam os do README em inglês.
export const LOCALES: Locale[] = [
  { code: 'pt-BR', dir: '', label: 'Português', og: 'pt_BR', shots: 'pt-BR' },
  { code: 'en', dir: 'en/', label: 'English', og: 'en_US', shots: 'en' },
  { code: 'es', dir: 'es/', label: 'Español', og: 'es_ES', shots: 'en' },
  { code: 'ja', dir: 'ja/', label: '日本語', og: 'ja_JP', shots: 'en' },
  { code: 'zh-CN', dir: 'zh-CN/', label: '简体中文', og: 'zh_CN', shots: 'en' },
]

type Dict = Record<string, string>

const PLACEHOLDER = /\{\{([\w.]+)\}\}/g
const ATTRIBUTE = /="([^"]*\{\{[\w.]+\}\}[^"]*)"/g
export const TEMPLATE_LANG = '<html lang="pt-BR">'

export function loadDict(code: string): Dict {
  return JSON.parse(readFileSync(`site/i18n/${code}.json`, 'utf8')) as Dict
}

function escapeAttribute(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function dictErrors(code: string, dict: Dict, used: Set<string>): string[] {
  const keys = Object.keys(dict)
  return [
    ...[...used].filter((key) => !(key in dict)).map((key) => `${code}: falta "${key}"`),
    ...keys.filter((key) => !used.has(key)).map((key) => `${code}: "${key}" não é usada no template`),
    ...keys.filter((key) => !dict[key].trim()).map((key) => `${code}: "${key}" vazia`),
  ]
}

/** Erros de chave: usadas no template sem tradução, traduzidas sem uso, ou vazias. */
export function keyErrors(template: string, dicts: Map<string, Dict>, generated: string[]): string[] {
  const used = new Set([...template.matchAll(PLACEHOLDER)].map((match) => match[1]))
  for (const key of generated) used.delete(key)
  return [...dicts].flatMap(([code, dict]) => dictErrors(code, dict, used))
}

function relative(from: Locale, to: Locale): string {
  const base = from.dir ? '../' : ''
  return `${base}${to.dir}` || './'
}

function languageMenu(current: Locale): string {
  const items = LOCALES.map((locale) => {
    const currentAttr = locale === current ? ' aria-current="page"' : ''
    const href = relative(current, locale)
    return `<li><a href="${href}" hreflang="${locale.code}" lang="${locale.code}" data-lang-link="${locale.code}"${currentAttr}>${locale.label}</a></li>`
  }).join('')
  return `<details class="lang"><summary><span aria-hidden="true">🌐</span> ${current.label}</summary><ul>${items}</ul></details>`
}

function alternates(current: Locale): string {
  const links = LOCALES.map(
    (locale) => `<link rel="alternate" hreflang="${locale.code}" href="${SITE_URL}${locale.dir}" />`,
  )
  links.push(`<link rel="alternate" hreflang="x-default" href="${SITE_URL}" />`)
  links.push(`<link rel="canonical" href="${SITE_URL}${current.dir}" />`)
  return links.join('\n    ')
}

/** Variáveis que o build gera para cada idioma, fora dos dicionários. */
export function generatedValues(locale: Locale): Dict {
  const base = locale.dir ? '../' : ''
  return {
    lang: locale.code,
    ogLocale: locale.og,
    base,
    shots: `${base}img/shots/${locale.shots}/`,
    alternates: alternates(locale),
    languages: languageMenu(locale),
  }
}

export function render(template: string, values: Dict): string {
  const fill = (text: string, inAttribute: boolean) =>
    text.replace(PLACEHOLDER, (_, key: string) => (inAttribute ? escapeAttribute(values[key]) : values[key]))
  const attributesDone = template.replace(ATTRIBUTE, (_, inner: string) => `="${fill(inner, true)}"`)
  // O template fica com `lang="pt-BR"` (válido para o lint de HTML); cada idioma troca pelo seu.
  return fill(attributesDone, false).replace(TEMPLATE_LANG, `<html lang="${values.lang}">`)
}
