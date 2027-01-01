// Created 2027-01-01 UTC. Review metadata and fixed-destination navigation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewedEditions, gutenbergSearchUrl } from '../src/discovery.js'

test('reviewed editions retain separate formats, rights evidence and manual action', () => {
  const matches = reviewedEditions('  Mary Shelley ')
  assert.deepEqual(matches.map(x => x.format), ['TXT', 'EPUB'])
  assert.equal(new Set(matches.map(x => x.id)).size, 2)
  for (const item of matches) {
    assert.equal(item.action, 'open-source')
    assert.equal(item.rightsUrl, 'https://www.gutenberg.org/ebooks/84')
    assert.equal(item.checked, '2027-01-01')
    assert.match(item.reason, /not yet supported/)
  }
  const pdf = reviewedEditions('10.1371/journal.pone.0330217')
  assert.equal(pdf.length, 1)
  assert.equal(pdf[0].format, 'PDF')
  assert.equal(pdf[0].size, 405918)
  assert.match(pdf[0].rights, /CC BY/)
  assert.match(pdf[0].reason, /manually/)
  assert.deepEqual(reviewedEditions(''), [])
  assert.deepEqual(reviewedEditions('unreviewed commercial textbook'), [])
})

test('external navigation uses fixed source and only submitted search text', () => {
  const input = 'https://example.invalid/?source=all&x=<script>'
  const url = new URL(gutenbergSearchUrl(input))
  assert.equal(url.origin, 'https://manycopies.org')
  assert.equal(url.pathname, '/library/')
  assert.deepEqual([...url.searchParams], [['q', input], ['source', 'gutenberg']])
  assert.equal(new URL(gutenbergSearchUrl('a'.repeat(800))).searchParams.get('q').length, 512)
})
