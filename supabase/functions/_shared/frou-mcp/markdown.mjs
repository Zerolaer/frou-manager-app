// Notes are stored as the rich-text HTML of the app's editor (contenteditable, white-space: pre-wrap).
// Tools accept and return a small Markdown subset; all input text is escaped, so only the tags below are produced.

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
}

export function markdownToHtml(markdown) {
  const out = []
  let list = null
  const closeList = () => {
    if (list) out.push(`</${list}>`)
    list = null
  }
  for (const line of String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol'
      if (list !== tag) {
        closeList()
        out.push(`<${tag}>`)
        list = tag
      }
      out.push(`<li>${inline((bullet || numbered)[1])}</li>`)
      continue
    }
    closeList()
    if (heading) out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`)
    else out.push(line.trim() ? `<div>${inline(line)}</div>` : '<div><br></div>')
  }
  closeList()
  return out.join('')
}

export function htmlToMarkdown(html) {
  let s = String(html ?? '')
  if (!/<[a-z][^>]*>/i.test(s)) return decode(s) // older notes are plain text
  // \u0001 marks a block boundary; neighbouring boundaries collapse into a single line break.
  s = s.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_m, body) => {
    let n = 0
    return body.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_l, item) => `\u0001${++n}. ${item}\u0001`)
  })
  s = s
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\u0001- $1\u0001')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level, body) => `\u0001${'#'.repeat(Number(level))} ${body}\u0001`)
    .replace(/<(b|strong)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, '**$3**')
    .replace(/<(i|em)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, '*$3*')
    .replace(/<u(\s[^>]*)?>([\s\S]*?)<\/u>/gi, '__$2__')
    .replace(/<(s|strike)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, '~~$3~~')
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<\/?(div|p|ul|ol|blockquote|pre)(\s[^>]*)?>/gi, '\u0001')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\u0001+/g, '\u0001')
    .replace(/\n\u0001/g, '\n')
    .replace(/\u0001/g, '\n')
  return decode(s).replace(/^\n+|\n+$/g, '')
}

function decode(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}
