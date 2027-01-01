// Experimental text-only EPUB/TXT importer. Archive bytes and XML are untrusted.
// No unpacking to disk, HTML insertion, CSS, scripts, resource loading or links.
export const EPUB_LIMIT = 20 * 1024 * 1024
export const TXT_LIMIT = 5 * 1024 * 1024
const TOTAL_LIMIT = 80 * 1024 * 1024
const XML_LIMIT = 5 * 1024 * 1024
const CHAR_LIMIT = 8000000
const BLOCK_LIMIT = 100000
export const REFLOW_LAYOUT = 3
const SECTION_BLOCK_LIMIT = 200
const SECTION_CHAR_LIMIT = 80000
const utf8 = new TextDecoder('utf-8', { fatal: true })
const fail = message => { throw new Error(message) }
const badZip = () => fail('Invalid or unsupported EPUB archive.')
const label = value => String(value || '').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 512)
const filename = file => label(file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ')) || 'Untitled'
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function archiveName(name) {
  // Names remain archive keys, never filesystem paths or destination URLs.
  if (!name || name.length > 1024 || /[\\:\x00-\x1f\x7f]/.test(name) ||
      name.startsWith('/') || name.replace(/\/$/, '').split('/').some(p => !p || p === '.' || p === '..')) badZip()
  return name
}
function resolveArchive(base, href) {
  if (!href || href.length > 2048 || /[\\:\x00-\x1f\x7f?]/.test(href) || href.startsWith('/')) badZip()
  const path = base.split('/').slice(0, -1)
  for (const part of href.split('#')[0].split('/')) {
    let segment
    try { segment = decodeURIComponent(part) } catch { badZip() }
    if (/[\\/:\x00-\x1f\x7f]/.test(segment)) badZip()
    if (!segment || segment === '.') continue
    if (segment === '..') { if (!path.length) badZip(); path.pop() }
    else path.push(segment)
  }
  return archiveName(path.join('/'))
}

export async function openEpubArchive(file) {
  if (!file.size || file.size > EPUB_LIMIT) fail('EPUB files must be 20 MB or smaller.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length !== file.size) badZip()
  const view = new DataView(bytes.buffer)
  const u16 = n => { if (n < 0 || n + 2 > bytes.length) badZip(); return view.getUint16(n, true) }
  const u32 = n => { if (n < 0 || n + 4 > bytes.length) badZip(); return view.getUint32(n, true) }
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === bytes.length) { end = i; break }
  }
  if (end < 0 || u16(end + 4) || u16(end + 6)) badZip()
  const count = u16(end + 10), cdBytes = u32(end + 12), cd = u32(end + 16)
  if (!count || count > 4000 || count !== u16(end + 8) || cd + cdBytes !== end) badZip()
  const entries = new Map(), ranges = []
  let pos = cd, total = 0, readTotal = 0
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) badZip()
    const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16)
    const packed = u32(pos + 20), size = u32(pos + 24)
    const nameLen = u16(pos + 28), extraLen = u16(pos + 30), commentLen = u16(pos + 32)
    const local = u32(pos + 42), next = pos + 46 + nameLen + extraLen + commentLen
    // No encryption, multi-volume/ZIP64, exotic methods or patch data.
    if (!nameLen || next > end || u16(pos + 34) || flags & ~0x080e ||
        ![0, 8].includes(method) || (method === 0 && packed !== size) ||
        packed > EPUB_LIMIT || size > TOTAL_LIMIT || (total += size) > TOTAL_LIMIT) badZip()
    let name
    try { name = archiveName(utf8.decode(bytes.subarray(pos + 46, pos + 46 + nameLen))) } catch { badZip() }
    if (entries.has(name) || local + 30 > cd || u32(local) !== 0x04034b50 ||
        flags !== u16(local + 6) || method !== u16(local + 8)) badZip()
    const ln = u16(local + 26), data = local + 30 + ln + u16(local + 28)
    if (ln !== nameLen || data + packed > cd ||
        !bytes.subarray(local + 30, local + 30 + ln).every((b, j) => b === bytes[pos + 46 + j])) badZip()
    if (!(flags & 8) && (u32(local + 14) !== crc || u32(local + 18) !== packed || u32(local + 22) !== size)) badZip()
    let finish = data + packed
    if (flags & 8) {
      if (finish + 12 > cd) badZip()
      if (u32(finish) === 0x08074b50) finish += 4
      if (finish + 12 > cd || u32(finish) !== crc || u32(finish + 4) !== packed || u32(finish + 8) !== size) badZip()
      finish += 12
    }
    entries.set(name, { method, crc, size, packed, data, local })
    ranges.push([local, finish])
    pos = next
  }
  ranges.sort((a, b) => a[0] - b[0])
  if (pos !== end || ranges[0][0] !== 0 || ranges.some((r, i) => i && r[0] < ranges[i - 1][1])) badZip()
  const mime = entries.get('mimetype')
  if (!mime || mime.local !== 0 || mime.method !== 0 || mime.size !== 20) badZip()
  async function read(name, limit = XML_LIMIT) {
    const entry = entries.get(name)
    if (!entry || entry.size > limit || (readTotal += entry.size) > TOTAL_LIMIT) badZip()
    const compressed = bytes.subarray(entry.data, entry.data + entry.packed)
    let output
    if (!entry.method) output = compressed
    else {
      let stream
      try {
        stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      } catch { fail('This browser cannot decompress EPUB files. Try an updated browser.') }
      output = new Uint8Array(entry.size)
      let offset = 0
      const timer = setTimeout(() => stream.cancel().catch(() => {}), 10000)
      try {
        for (;;) {
          const { value, done } = await stream.read()
          if (done) break
          // Never collect more than the declared, capped expansion.
          if (offset + value.length > output.length) badZip()
          output.set(value, offset)
          offset += value.length
        }
        if (offset !== output.length) badZip()
      } catch { badZip() }
      finally { clearTimeout(timer); await stream.cancel().catch(() => {}) }
    }
    if (crc32(output) !== entry.crc) badZip()
    try { return utf8.decode(output) } catch { fail('Choose an EPUB with UTF-8 text.') }
  }
  if (await read('mimetype', 20) !== 'application/epub+zip') badZip()
  // DRM-encrypted EPUBs are not read (font encryption is deliberately unsupported too).
  if (entries.has('META-INF/encryption.xml')) fail('Encrypted EPUB files are not supported.')
  return { read }
}

const XHTML = 'http://www.w3.org/1999/xhtml'
const OPF = 'http://www.idpf.org/2007/opf'
const DC = 'http://purl.org/dc/elements/1.1/'
const CONTAINER = 'urn:oasis:names:tc:opendocument:xmlns:container'
function parseXml(source, ns, element) {
  // Only an ordinary XML declaration is accepted. Do not hand DTDs, entities,
  // stylesheets or other instructions to the XML parser.
  source = source.replace(/^\uFEFF?<\?xml\s+[^?]*\?>/i, '')
  // EPUB3 may contain a bare HTML5 doctype. Strip only that literal form.
  if (element === 'html') source = source.replace(/^\s*<!DOCTYPE html>\s*/i, '')
  if (/<!\s*(?:DOCTYPE|ENTITY)|<\?/i.test(source)) fail('Unsafe or unsupported XML inside EPUB.')
  const doc = new DOMParser().parseFromString(source, 'application/xml')
  if (doc.documentElement?.namespaceURI !== ns || doc.documentElement.localName !== element ||
      doc.getElementsByTagNameNS('*', 'parsererror').length) fail('Invalid EPUB document.')
  return doc
}
const first = (root, ns, name) => root.getElementsByTagNameNS(ns, name)[0]
const all = (root, ns, name) => Array.from(root.getElementsByTagNameNS(ns, name))
const skipped = new Set(['head', 'script', 'style', 'noscript', 'iframe', 'object', 'embed', 'svg',
  'canvas', 'audio', 'video', 'img', 'picture', 'source', 'input', 'button', 'form', 'template', 'link', 'meta'])
const boundaries = new Set(['p','div','section','article','header','footer','aside','main','nav',
  'li','dt','dd','blockquote','pre','table','tr','td','th','h1','h2','h3','h4','h5','h6','br','hr','figcaption'])
function checkedLayout(layout) {
  if (![1, 2, REFLOW_LAYOUT].includes(layout)) fail('Unsupported EPUB/TXT reading layout.')
  return layout
}
function safeCut(text, n) {
  const left = text.charCodeAt(n - 1), right = text.charCodeAt(n)
  return left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff ? n - 1 : n
}
// Layout 1 and its alias 2 retain the historical section/block coordinates.
// Never change their output: existing shelves/backups depend on those numbers.
function budget(layout) {
  let chars = 0, blocks = 0
  return (text, dest) => {
    let remaining = text.trim()
    while (remaining) {
      let n = Math.min(remaining.length, 4000)
      if (n < remaining.length) {
        const space = remaining.lastIndexOf(' ', n)
        if (space > n / 2) n = space
      }
      if (layout === REFLOW_LAYOUT) n = safeCut(remaining, n)
      const part = remaining.slice(0, n)
      chars += part.length
      if (chars > CHAR_LIMIT || ++blocks > BLOCK_LIMIT) fail('Book contains too much text. Try splitting it.')
      dest.push({ type: 'p', text: part })
      remaining = remaining.slice(n).trimStart()
    }
  }
}
function boundedSections(sections, layout) {
  if (layout !== REFLOW_LAYOUT) return sections
  const result = []
  for (const section of sections) {
    let blocks = [], chars = 0, part = 1
    const flush = () => {
      if (!blocks.length) return
      const suffix = part === 1 ? '' : ' (continued ' + part + ')'
      const cut = safeCut(section.title, Math.min(section.title.length, 512 - suffix.length))
      result.push({ title: section.title.slice(0, cut) + suffix, blocks })
      blocks = []
      chars = 0
      part++
    }
    for (const block of section.blocks) {
      if (blocks.length && (blocks.length >= SECTION_BLOCK_LIMIT || chars + block.text.length > SECTION_CHAR_LIMIT)) flush()
      blocks.push(block)
      chars += block.text.length
    }
    flush()
  }
  return result
}
function chapter(doc, fallback, push) {
  const body = first(doc, XHTML, 'body')
  const blocks = []
  let text = '', heading = '', nodes = 0
  function flush() { push(text.replace(/\s+/g, ' '), blocks); text = '' }
  function walk(node, depth) {
    if (depth > 100 || ++nodes > 250000) fail('EPUB chapter is too complex.')
    if (node.nodeType === 3 || node.nodeType === 4) { text += node.nodeValue; return }
    if (node.nodeType !== 1 || node.namespaceURI !== XHTML || skipped.has(node.localName) ||
        node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return
    const boundary = boundaries.has(node.localName)
    if (boundary) flush()
    const start = blocks.length
    for (const child of node.childNodes) walk(child, depth + 1)
    if (boundary) {
      flush()
      if (!heading && /^h[1-6]$/.test(node.localName) && blocks.length > start) heading = blocks[start].text
    }
  }
  if (body) walk(body, 0)
  flush()
  return { title: label(heading || first(doc, XHTML, 'title')?.textContent) || fallback, blocks }
}

export async function parseEpub(file, onProgress = () => {}, layout = REFLOW_LAYOUT) {
  checkedLayout(layout)
  onProgress(0)
  const archive = await openEpubArchive(file)
  const container = parseXml(await archive.read('META-INF/container.xml'), CONTAINER, 'container')
  const rootfile = first(container, CONTAINER, 'rootfile')
  if (rootfile?.getAttribute('media-type') !== 'application/oebps-package+xml') badZip()
  const opfPath = archiveName(rootfile.getAttribute('full-path'))
  const opf = parseXml(await archive.read(opfPath), OPF, 'package')
  const metadata = first(opf, OPF, 'metadata')
  const title = label(metadata && first(metadata, DC, 'title')?.textContent) || filename(file)
  const author = label(metadata && first(metadata, DC, 'creator')?.textContent)
  const manifest = first(opf, OPF, 'manifest'), spine = first(opf, OPF, 'spine')
  if (!manifest || !spine) badZip()
  const items = new Map()
  for (const item of all(manifest, OPF, 'item')) {
    const id = item.getAttribute('id')
    if (!id || items.has(id)) badZip()
    items.set(id, item)
  }
  const order = all(spine, OPF, 'itemref')
  if (!order.length || order.length > 1500) badZip()
  const sections = [], seen = new Set(), push = budget(layout)
  for (const ref of order) {
    const item = items.get(ref.getAttribute('idref'))
    if (!item) badZip()
    if (item.getAttribute('media-type') === 'application/xhtml+xml') {
      const path = resolveArchive(opfPath, item.getAttribute('href'))
      if (seen.has(path)) badZip()
      seen.add(path)
      const content = parseXml(await archive.read(path), XHTML, 'html')
      const section = chapter(content, 'Section ' + (sections.length + 1), push)
      if (section.blocks.length) sections.push(section)
    }
    onProgress((order.indexOf(ref) + 1) / order.length)
  }
  if (!sections.length) fail('No readable text found in this EPUB.')
  return { format: 'EPUB', title, author, layout, sections: boundedSections(sections, layout),
    warning: 'Text-only EPUB reading. Images, original page layout, styles and interactive content are not displayed.' }
}

export async function parseText(file, onProgress = () => {}, layout = REFLOW_LAYOUT) {
  checkedLayout(layout)
  onProgress(0)
  if (!file.size || file.size > TXT_LIMIT) fail('TXT files must be 5 MB or smaller.')
  let text
  try {
    text = utf8.decode(await file.arrayBuffer()).replace(/\r\n?/g, '\n')
    if (/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(text) || /^\s*%PDF-/.test(text)) throw Error()
  } catch { fail('Choose a TXT file saved as UTF-8 plain text.') }
  const title = filename(file), sections = [], push = budget(layout)
  let section = { title, blocks: [] }, count = 0
  for (const paragraph of text.split(/\n\s*\n+/)) {
    const value = paragraph.replace(/\s+/g, ' ').trim()
    if (!value) continue
    if ((count >= 40000 || /^chapter\s+[\divxlcdm]+[.\s]*$/i.test(value)) && section.blocks.length) {
      sections.push(section)
      section = { title: /^chapter\b/i.test(value) ? label(value) : 'Section ' + (sections.length + 1), blocks: [] }
      count = 0
    }
    push(value, section.blocks)
    count += value.length
  }
  if (section.blocks.length) sections.push(section)
  if (!sections.length) fail('No readable text found in this TXT file.')
  onProgress(1)
  return { format: 'TXT', title, author: '', layout, sections: boundedSections(sections, layout) }
}
