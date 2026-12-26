// Created 2026-12-26. Parse locally, without a DOM or an HTML renderer.
import { marked } from 'marked'

function plain(text) {
  const names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (match, code) => {
    if (code in names) return names[code]
    const n = code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return n <= 0x10ffff && n >= 32 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : match
  })
}

// Keep captions and link labels only. Discard raw HTML and all destinations.
function inline(tokens) {
  return tokens.map(t => {
    if (t.type === 'html') return ''
    if (t.type === 'br') return '\n'
    if (t.type === 'codespan') return t.text
    return t.tokens ? inline(t.tokens) : plain(t.text || '')
  }).join('')
}

function parseMarkdown(source, fallback) {
  const rows = source.replace(/\r\n?/g, '\n').split('\n')
  if (rows.length > 160000 || rows.some(row => row.length > 256000)) {
    return { error: 'This Markdown file has too many lines or one very long line. Split it and try again.' }
  }
  let title = '', author = ''
  // Read simple metadata without interpreting YAML, tags, or object keys.
  if (rows[0]?.trim() === '---') {
    const end = rows.indexOf('---', 1)
    if (end > 0 && end < 100) {
      const meta = rows.slice(1, end)
      const field = name => meta.find(line => line.startsWith(name + ':'))
        ?.slice(name.length + 1).trim().replace(/^(["'])(.*)\1$/, '$2') || ''
      title = field('title')
      author = field('author')
      if (title || author) rows.splice(0, end + 1)
    }
  }
  const tokens = marked.lexer(rows.join('\n'), { gfm: true })
  const first = tokens.find(t => t.type !== 'space')
  if (!title && first?.type === 'heading' && first.depth === 1) title = inline(first.tokens).trim()
  title ||= fallback
  const sections = []
  let section = { title, blocks: [] }
  let length = 0, count = 0
  function block(type, content) {
    const text = type === 'code' ? content.trimEnd() : content.trim()
    if (!text) return
    if (++count > 100000 || sections.length >= 5000) throw new RangeError()
    if (section.blocks.length && (length + text.length > 24000 || section.blocks.length >= 300)) {
      sections.push(section)
      section = { title: 'Part ' + (sections.length + 1), blocks: [] }
      length = 0
    }
    section.blocks.push({ type, text })
    length += text.length
  }
  function visit(items, style = 'p') {
    for (const t of items) {
      switch (t.type) {
        case 'heading': {
          const heading = inline(t.tokens).trim()
          if (!heading) break
          if (t.depth > 2 || style !== 'p') {
            block(t.depth > 2 ? 'h3' : 'h2', heading)
            break
          }
          if (section.blocks.length) sections.push(section)
          section = { title: heading, blocks: [] }
          length = 0
          break
        }
        case 'paragraph':
        case 'text':
          block(style, t.tokens ? inline(t.tokens) : plain(t.text))
          break
        case 'list':
          for (const item of t.items) visit(item.tokens, 'li')
          break
        case 'blockquote':
          visit(t.tokens, 'quote')
          break
        case 'table':
          for (const row of [t.header, ...t.rows]) block('p', row.map(c => inline(c.tokens)).join(' | '))
          break
        case 'code':
          block('code', t.text)
          break
      }
    }
  }
  visit(tokens)
  if (section.blocks.length) sections.push(section)
  if (!sections.length) return { error: 'No readable Markdown text was found. Check the file and try again.' }
  return { title, author, format: 'MD', sections }
}

self.onmessage = ({ data }) => {
  try {
    self.postMessage(parseMarkdown(data.source, data.fallback))
  } catch {
    self.postMessage({ error: 'This Markdown file is too complex to read. Try splitting it into shorter files.' })
  }
}
