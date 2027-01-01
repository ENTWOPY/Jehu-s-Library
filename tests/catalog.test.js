// Created 2027-01-01. Verify only full licensed books enter the search index.
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFeed } from '../scripts/catalog.js'
import { prefixes, bucket, queryBucket, selectRows, safePdf, safeLicense, catalogText } from '../src/catalog.js'
const header=['publication_title','title_id','title_url','notes','access_type','coverage_depth','publication_type','embargo_info','first_author','first_editor','publisher_name','date_monograph_published_print','print_identifier','online_identifier','other_ISBNs','doi_identifier']
const row=['The Essence of Software Engineering','20.500.12657/27814','https://library.oapen.org/bitstream/20.500.12657/27814/1/1002191.pdf','Publication licence: https://creativecommons.org/licenses/by/4.0/','F','fulltext','monograph','','','Gruhn, Volker','Springer','2018','','9783319738970','','10.1007/978-3-319-73897-0']
const line=r=>r.join('\t')
test('index excludes chapters, embargoed/partial/unknown-rights records and invalid file destinations',()=>{
 const mutate=(i,v)=>row.map((x,n)=>i===n?v:x)
 const source=[header,row,mutate(6,'chapter'),mutate(7,'2027'),mutate(5,'partial'),mutate(3,'unknown'),mutate(2,'https://private.invalid/a.pdf'),mutate(2,'https://library.oapen.org/bitstream/20.500.12657/99999/1/x.pdf')]
 const rows=parseFeed(source.map(line).join('\n'))
 assert.equal(rows.length,1)
 assert.equal(rows[0].author,'Gruhn, Volker')
 assert.equal(selectRows(rows,'software engineering').length,1)
 assert.equal(selectRows(rows,'Suzuki Raider J110').length,0)
 assert.equal(selectRows(rows,'9783319738970').length,1)
 assert.ok(prefixes(catalogText(rows[0])).map(bucket).includes(queryBucket('software engineering')))
})
test('scope guards reject arbitrary URL, unknown license and mismatched handle',()=>{
 assert.equal(safePdf('https://evil.invalid/bitstream/20.500.12657/1/1/x.pdf','20.500.12657/1'),null)
 assert.equal(safePdf('https://library.oapen.org/bitstream/20.500.12657/2/1/x.pdf','20.500.12657/1'),null)
 assert.equal(safeLicense('https://evil.invalid/licenses/by/4.0'),null)
 assert.equal(safeLicense('http://creativecommons.org/licenses/by/4.0/legalcode'),'https://creativecommons.org/licenses/by/4.0/')
})