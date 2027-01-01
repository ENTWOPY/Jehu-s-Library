// Created 2027-01-01. Local, rights-reviewed catalog; no remote request in this module.
const checked = '2027-01-01'
const searchPage = 'https://manycopies.org/library/'
const source = 'Many Copies'
const entries = [
  {
    id: 'pgtext:84', title: 'Frankenstein; or, The modern Prometheus',
    author: 'Mary Wollstonecraft Shelley', language: 'English', format: 'TXT',
    size: 448885, rights: 'Public domain (Project Gutenberg; check local applicability).',
    rightsUrl: 'https://www.gutenberg.org/ebooks/84',
    sourceUrl: searchPage + '?q=Frankenstein&source=gutenberg',
    reason: 'TXT can be imported manually; the verified official copy may also be available above.'
  },
  {
    id: 'pgbook:84', title: 'Frankenstein; or, The modern Prometheus',
    author: 'Mary Wollstonecraft Shelley', language: 'English', format: 'EPUB',
    size: 440216, rights: 'Public domain (Project Gutenberg; check local applicability).',
    rightsUrl: 'https://www.gutenberg.org/ebooks/84',
    sourceUrl: searchPage + '?q=Frankenstein&source=gutenberg',
    reason: 'EPUB text can be imported manually; the verified official copy may also be available above.'
  },
  {
    id: 'PMC12412986', title: 'Frankenstein, thematic analysis and generative artificial intelligence: Quality appraisal methods and considerations for qualitative research',
    author: 'Tanisha Jowsey et al.', language: 'English', format: 'PDF', size: 405918,
    doi: '10.1371/journal.pone.0330217',
    rights: 'Creative Commons Attribution (CC BY), verified at the publisher.',
    rightsUrl: 'https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0330217',
    sourceUrl: searchPage + '?q=10.1371%2Fjournal.pone.0330217',
    reason: 'Use the verified official publisher copy above if available, or download manually from this source. Many Copies automation is not enabled.'
  }
].map(entry => Object.freeze({ ...entry, source, checked, action: 'open-source' }))

export function reviewedEditions(query) {
  const words = String(query).trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return entries.filter(entry => {
    const text = [entry.title, entry.author, entry.id, entry.doi].join(' ').toLowerCase()
    return words.every(word => text.includes(word))
  })
}

// This is an ordinary human navigation, not an API or automated fetch.
// Build from a fixed origin; never accept a destination URL from the search field.
export function gutenbergSearchUrl(query) {
  const url = new URL(searchPage)
  url.searchParams.set('q', String(query).trim().slice(0, 512))
  url.searchParams.set('source', 'gutenberg')
  return url.href
}
