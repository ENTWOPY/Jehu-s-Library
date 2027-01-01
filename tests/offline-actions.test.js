// 2027-01-01. Metadata overlay must never visually roll back newer server state.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyAction } from '../src/offline-pins.js'
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const newer='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
test('older reading/title/author/bookmark changes cannot override newer winner; independent keys merge',()=>{
 const meta={position:{section:1,block:0},progress:10,lastRead:200,readingActionAt:200,readingActionId:newer,title:'New title',titleActionAt:200,titleActionId:newer,author:'New author',authorActionAt:200,authorActionId:newer,bookmarks:[],bookmarkState:{'1/0':{at:200,id:newer,label:'old',remove:true}}}
 const stale={actionAt:100,actionId:id,partial:{position:{section:9,block:0},progress:90,title:'Old',author:'Old',bookmarkChanges:[{section:1,block:0,label:'Old',remove:false},{section:2,block:0,label:'Independent',remove:false}]}}
 const merged=applyAction(meta,stale)
 assert.deepEqual(merged.position,meta.position);assert.equal(merged.title,meta.title);assert.equal(merged.author,meta.author)
 assert.deepEqual(merged.bookmarks,[{section:2,block:0,label:'Independent'}])
 assert.equal(merged.bookmarkState['1/0'].remove,true)
 const backward=applyAction(merged,{actionAt:300,actionId:id,partial:{position:{section:0,block:0},progress:0,bookmarkChanges:[{section:2,block:0,label:'',remove:true}]}})
 assert.equal(backward.position.section,0);assert.deepEqual(backward.bookmarks,[])
 assert.equal(backward.bookmarkState['2/0'].remove,true)
})
