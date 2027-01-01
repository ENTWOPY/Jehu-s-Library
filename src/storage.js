// Created 2026-12-26 UTC. Updated 2026-12-28. Private to this browser profile and site origin.
const DB = 'jehu-library'
const META = 'books'
const DATA = 'contents'
let connection

function storageError(cause) {
  if (cause?.name === 'QuotaExceededError') {
    return new Error('Browser storage is full. Free some space and try again.', { cause })
  }
  if (['SecurityError', 'InvalidStateError', 'UnknownError', 'NotAllowedError'].includes(cause?.name)) {
    return new Error('This browser cannot access library storage. Allow site data and reopen the library.', { cause })
  }
  return cause
}

function openDatabase() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(META, { keyPath: 'id' })
        request.result.createObjectStore(DATA, { keyPath: 'id' })
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = db.onclose = () => {
          db.close()
          connection = undefined
        }
        resolve(db)
      }
    }).catch(error => {
      connection = undefined
      throw error
    })
  }
  return connection
}

// All writes for a book commit together. A quota failure cannot leave a shelf
// record without its bytes or a payload without a shelf entry.
async function transact(stores, mode, start) {
  try {
    const db = await openDatabase()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode)
      let result, failure
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure || tx.error || new Error('Storage operation interrupted. Retry.'))
      tx.onerror = e => { failure ??= e.target.error }
      function guard(fn) {
        try { fn() } catch (err) {
          failure = err
          tx.abort()
        }
      }
      // Schedule dependent requests inside the active transaction callback,
      // including on browsers which auto-commit across async boundaries.
      const read = (request, handler) => {
        request.onsuccess = () => guard(() => handler(request.result))
      }
      const finish = value => { result = value }
      guard(() => start(tx.objectStore(META), stores.includes(DATA) ? tx.objectStore(DATA) : null, read, finish))
    })
  } catch (error) {
    throw storageError(error)
  }
}

const clamp = (value, max) => Math.max(0, Math.min(max, value))
const clean = (s, max) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : ''
const timestamp = (x, fallback) => Number.isSafeInteger(x) && x >= 0 && x <= 8640000000000000 ? x : fallback

function safeFileName(name, format) {
  const raw = clean(name, 512).replace(/[\\/]/g, '_')
  const expected = ({PDF:/\.pdf$/i, EPUB:/\.epub$/i, TXT:/\.txt$/i, MD:/\.(md|markdown)$/i})[format]
  if (expected.test(raw)) return raw
  return (raw.slice(0, 507) || 'book') + '.' + format.toLowerCase()
}

function visible({ blockCounts, ...meta }) {
  return meta
}

function position(pos, counts) {
  if (!Number.isInteger(pos?.section) || !Number.isInteger(pos?.block)) return null
  const section = clamp(pos.section, counts.length - 1)
  return { section, block: clamp(pos.block, Math.max(counts[section] - 1, 0)) }
}

function edit(meta, fields) {
  meta.title = clean(fields.title, 512) || meta.title
  if (typeof fields.author === 'string') meta.author = clean(fields.author, 512)
  meta.lastRead = timestamp(fields.lastRead, meta.lastRead)
  meta.position = position(fields.position, meta.blockCounts) ?? meta.position
  if (Number.isFinite(fields.progress)) meta.progress = clamp(fields.progress, 100)
  if (Array.isArray(fields.bookmarks)) {
    const seen = new Set()
    meta.bookmarks = []
    for (const item of fields.bookmarks) {
      const pos = position(item, meta.blockCounts)
      if (!pos) continue
      const key = pos.section + '/' + pos.block
      if (!seen.has(key)) {
        meta.bookmarks.push({ ...pos, label: clean(item.label, 512) || 'Section ' + (pos.section + 1) })
        seen.add(key)
      }
    }
  }
}

export async function listBooks() {
  return transact([META], 'readonly', (meta, _, read, finish) => {
    read(meta.getAll(), rows => finish(rows.map(visible).sort((a, b) =>
      (b.lastRead || b.addedAt) - (a.lastRead || a.addedAt))))
  })
}

export async function getBook(id) {
  return transact([META, DATA], 'readonly', (meta, data, read, finish) => {
    read(meta.get(id), row => {
      if (!row) return finish(null)
      read(data.get(id), payload => {
        if (!payload) throw new Error('Book data is missing. Restore your backup.')
        // Older saves used Blob. Rebuild new originals from bytes for WebKit
        // profiles that permit IndexedDB but reject file-backed Blob records.
        const type = ({PDF:'application/pdf', EPUB:'application/epub+zip', TXT:'text/plain', MD:'text/markdown'})[row.format]
        const blob = payload.blob ?? new Blob([payload.bytes], { type })
        finish({ ...visible(row), blob, sections: payload.sections })
      })
    })
  })
}

async function digest(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('Open the library over HTTPS to import files safely.')
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('')
}

export async function hashFile(blob) {
  return digest(await blob.arrayBuffer())
}

export async function addBook(file, parsed, extras = {}) {
  if (!['MD', 'PDF', 'EPUB', 'TXT'].includes(parsed?.format) || !Array.isArray(parsed.sections) || !parsed.sections.length) {
    throw new Error('Cannot save a book without a recognized format and sections.')
  }
  const bytes = await file.arrayBuffer()
  const id = await digest(bytes)
  const row = {
    id, title: clean(parsed.title, 512) || clean(file.name, 512) || 'Untitled',
    author: clean(parsed.author, 512), format: parsed.format,
    ...(['MD','EPUB','TXT'].includes(parsed.format) ? { layout: parsed.layout ?? 1 } : {}),
    fileName: safeFileName(file.name, parsed.format),
    size: bytes.byteLength, addedAt: timestamp(extras.addedAt, Date.now()), lastRead: 0,
    position: { section: 0, block: 0 }, progress: 0, bookmarks: [],
    warning: clean(parsed.warning, 2048), sectionCount: parsed.sections.length,
    blockCounts: parsed.sections.map(section => section.blocks.length)
  }
  edit(row, extras)
  return transact([META, DATA], 'readwrite', (meta, data, read, finish) => {
    read(meta.get(id), existing => {
      if (existing) return finish({ book: visible(existing), duplicate: true })
      meta.add(row)
      data.add({ id, bytes, sections: parsed.sections })
      finish({ book: visible(row), duplicate: false })
    })
  })
}

export async function updateBook(id, partial) {
  return transact([META], 'readwrite', (meta, _, read, finish) => {
    read(meta.get(id), row => {
      if (!row) throw new Error('Book no longer in this library.')
      edit(row, partial)
      meta.put(row)
      finish(visible(row))
    })
  })
}

export async function deleteBook(id) {
  return transact([META, DATA], 'readwrite', (meta, data) => {
    meta.delete(id)
    data.delete(id)
  })
}
