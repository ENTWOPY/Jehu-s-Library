// Created 2026-12-26. Updated 2026-12-28. All book data, including metadata, is untrusted plain text.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

const MiB = 1024 * 1024
const pdfLimit = 50 * MiB
const mdLimit = 5 * MiB
const epubLimit = 20 * MiB
const label = value => typeof value === 'string'
  ? value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 512)
  : ''

export function validateFile(file) {
  const ext = file.name.match(/\.(pdf|md|markdown|epub|txt)$/i)?.[1].toLowerCase()
  if (!ext) throw new Error('Choose a PDF, EPUB, TXT or Markdown (.md or .markdown) file.')
  if (!file.size) throw new Error('This file is empty.')
  const format = ['pdf','epub','txt'].includes(ext) ? ext.toUpperCase() : 'MD'
  const limit = format === 'PDF' ? pdfLimit : format === 'EPUB' ? epubLimit : mdLimit
  if (file.size > limit) throw new Error(format + ' files must be ' + limit / MiB + ' MB or smaller.')
  return format
}

function timed(promise, message) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), 30000)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function markdown(file, fallback, layout) {
  let source
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    // Some text exports contain sparse control bytes from old page layouts.
    // Only clean the reading copy. Keep strict UTF-8, NUL and binary checks.
    let artifacts = 0
    const limit = Math.min(64, Math.floor(source.length / 1000))
    source = source.replace(/[\x00-\x08\x0b\x0e-\x1f]/g, byte => {
      if (!/[\x01\x03\x1a]/.test(byte) || ++artifacts > limit) throw new Error()
      return ' '
    })
    if (/^\s*%PDF-/.test(source)) throw new Error()
  } catch {
    throw new Error('Choose a Markdown file saved as UTF-8 text.')
  }
  const worker = new Worker(new URL('./markdown.worker.js', import.meta.url), { type: 'module' })
  try {
    const result = await timed(new Promise((resolve, reject) => {
      worker.onmessage = event => resolve(event.data)
      worker.onerror = () => reject(new Error('Markdown could not load. Reload this page and try again.'))
      worker.postMessage({ source, fallback, layout })
    }), 'Markdown took too long to process. Try a shorter file.')
    if (result.error) throw new Error(result.error)
    result.layout = layout
    result.title = label(result.title) || fallback
    result.author = label(result.author)
    for (const section of result.sections) section.title = label(section.title) || result.title
    return result
  } finally {
    worker.terminate()
  }
}

async function loadPdf(blob) {
  if (blob.size > pdfLimit || !(await blob.slice(0, 1024).text()).includes('%PDF-')) {
    throw new Error('Choose a valid PDF file up to 50 MB.')
  }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  // No PDF viewer, scripts, forms, actions, URLs or attachment handlers.
  const task = pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    enableXfa: false,
    useWorkerFetch: false,
    useWasm: false,
    maxImageSize: 16000000,
    canvasMaxAreaInBytes: 32000000,
    verbosity: pdfjs.VerbosityLevel.ERRORS
  })
  let doc
  try {
    doc = await timed(task.promise, 'Timeout')
  } catch (error) {
    await task.destroy().catch(() => {})
    if (error.name === 'PasswordException') throw new Error('Password-protected PDFs need an unlocked copy.')
    throw new Error('Could not open this PDF. Check that it is complete and readable.')
  }
  if (!doc.numPages || doc.numPages > 1500) {
    await task.destroy()
    throw new Error('Choose a PDF with 1 to 1,500 pages.')
  }
  return { doc, destroy: () => task.destroy() }
}

// Preserve the PDF's own reading order. A column jump, paragraph gap or
// indent starts a new passage. The original page remains the reference.
function passages(items) {
  const blocks = []
  let last, startX, text = ''
  function flush() {
    if (text.trim()) blocks.push({ type: 'p', text: text.trim() })
    text = ''
  }
  for (const item of items) {
    if (!item.str) continue
    const [, , , , x, y] = item.transform
    const height = Math.max(1, item.height)
    if (last) {
      const gap = x - last.endX
      const dy = last.y - y
      const wrap = Math.abs(dy) > height * 0.6 || last.eol
      if (text.length > 1000 || dy > height * 1.6 || dy < -height || gap > height * 4 ||
          (wrap && x - startX > height)) {
        flush()
      } else if ((wrap || gap > height * 0.2) && !/\s$/.test(text) && !/^\s/.test(item.str)) {
        text += ' '
      }
    }
    if (!text) startX = x
    text += item.str
    last = { endX: x + item.width, y, eol: item.hasEOL }
  }
  flush()
  return blocks
}

// Bound decoded text as chunks arrive, before a small compressed PDF can
// allocate a whole oversized page in the main thread.
async function pageText(page, remaining) {
  const reader = page.streamTextContent().getReader()
  const items = []
  let chars = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return { chars, blocks: passages(items) }
      for (const item of value.items) {
        chars += item.str?.length || 0
        if (chars > remaining || items.length >= 60000) {
          reader.cancel(new Error('Text limit')).catch(() => {})
          throw new Error('This PDF is too large to read. Try splitting it.')
        }
        items.push(item)
      }
    }
  } finally {
    reader.releaseLock()
    page.cleanup()
  }
}

async function extractPdf(file, fallback, onProgress) {
  const { doc, destroy } = await loadPdf(file)
  try {
    const { info } = await timed(doc.getMetadata(), 'Could not read PDF metadata.').catch(() => ({}))
    const title = label(info?.Title)
    const sections = []
    let empty = 0, chars = 0, count = 0
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await timed(doc.getPage(n), 'Could not open page ' + n + '.')
      const result = await timed(pageText(page, 8000000 - chars), 'Could not read page ' + n + '.')
      const { blocks } = result
      chars += result.chars
      count += blocks.length
      if (count > 100000) throw new Error('This PDF has too many passages. Try splitting it.')
      if (!blocks.length) empty++
      sections.push({ title: 'Page ' + n, blocks })
      onProgress(n / doc.numPages)
    }
    const book = {
      title: title && !/^untitled$/i.test(title) ? title : fallback,
      author: label(info?.Author), format: 'PDF', sections
    }
    if (empty) book.warning = empty === sections.length
      ? 'No selectable text found. Read the original PDF. Read aloud is unavailable for this file.'
      : 'Some pages have no selectable text. View the original PDF to see those pages.'
    return book
  } finally {
    await destroy()
  }
}

export async function parseBook(file, onProgress = () => {}, layout) {
  const format = validateFile(file)
  const fallback = label(file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ')) || 'Untitled'
  onProgress(0)
  if (format === 'PDF') return extractPdf(file, fallback, onProgress)
  if (format === 'EPUB' || format === 'TXT') {
    const {parseEpub,parseText} = await import('./epub.js')
    const result = await (format === 'EPUB' ? parseEpub : parseText)(file,onProgress,layout??3)
    result.title = label(result.title) || fallback
    result.author = label(result.author)
    for (const section of result.sections) section.title = label(section.title) || result.title
    onProgress(1)
    return result
  }
  const book = await markdown(file, fallback, layout??2)
  onProgress(1)
  return book
}

export async function openPdf(blob) {
  const { doc, destroy } = await loadPdf(blob)
  let sequence = 0, active, closed = false
  return {
    async render(number, canvas, cssWidth) {
      if (closed) return
      const id = ++sequence
      active?.cancel()
      let page
      try {
        page = await timed(doc.getPage(number), 'Could not open page ' + number + '.')
      } catch (error) {
        if (sequence !== id) return
        throw error
      }
      if (sequence !== id) return
      const base = page.getViewport({ scale: 1 })
      const width = Math.max(1, cssWidth || canvas.clientWidth || 640)
      const scale = Math.min(width * Math.min(window.devicePixelRatio || 1, 2) / base.width,
        4096 / Math.max(base.width, base.height), Math.sqrt(4000000 / (base.width * base.height)))
      if (!Number.isFinite(scale) || !(scale > 0)) throw new Error('Invalid PDF page size.')
      const viewport = page.getViewport({ scale })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      canvas.style.width = width + 'px'
      canvas.style.height = 'auto'
      const render = page.render({ canvas, viewport, annotationMode: 0 })
      active = render
      try {
        await timed(render.promise, 'Rendering this page took too long.')
      } catch (error) {
        render.cancel()
        if (sequence === id) throw error
      } finally {
        if (active === render) active = null
        page.cleanup()
      }
    },
    async destroy() {
      if (closed) return
      closed = true
      sequence++
      active?.cancel()
      await destroy()
    }
  }
}
