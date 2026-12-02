/** Приводит ввод пользователя к безопасному http(s) URL или возвращает null. */
export function normalizeUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null
    return u.toString()
  } catch {
    return null
  }
}

export function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function getFaviconUrl(url: string, size = 64): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(getHostname(url))}&sz=${size}`
}

/** Разбирает текст с несколькими ссылками (по одной в строке, или через пробел/запятую). */
export function parseUrlList(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of text.split(/[\s,;]+/)) {
    const url = normalizeUrl(part)
    if (url && !seen.has(url)) {
      seen.add(url)
      out.push(url)
    }
  }
  return out
}

/**
 * Открывает ссылки в новых вкладках. Возвращает ссылки, которые заблокировал браузер.
 * Все вызовы идут синхронно из обработчика клика, иначе popup-blocker сработает сильнее.
 */
export function openUrls(urls: string[]): string[] {
  const blocked: string[] = []
  for (const url of urls) {
    // 'noopener' в features заставляет window.open всегда возвращать null — блокировку не отличить
    const w = window.open(url, '_blank')
    if (w) {
      try { w.opener = null } catch { /* cross-origin */ }
    } else {
      blocked.push(url)
    }
  }
  return blocked
}
