// Created 2027-01-01 UTC. Isolated SQL semantics check, NOT a Supabase emulator.
// Run using an independently installed, pinned PGlite module:
// PGLITE_MODULE=/absolute/path/to/node_modules/@electric-sql/pglite/dist/index.js node docs/testing/2027-01-01-cloud-schema-check.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE))
const db = new PGlite()
const a = '00000000-0000-4000-8000-000000000001'
const b = '00000000-0000-4000-8000-000000000002'
const c = '00000000-0000-4000-8000-000000000003'
const id = 'a'.repeat(64), id2 = 'b'.repeat(64), id3 = 'c'.repeat(64)
const op = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0')
let checks = 0, activeOwner
async function verify(label, body) {
  await body(); checks++; console.log('PASS', label)
}
const exec = sql => db.exec(sql)
async function account(uid, anon = false, role = 'authenticated') {
  activeOwner=uid
  const claims = uid ? {sub:uid,...(anon === undefined ? {} : {is_anonymous:anon})} : {}
  await exec("reset role; set request.jwt.claims = '" + JSON.stringify(claims) + "'; set role " + role)
}
async function count(sql, n) { assert.equal((await db.query(sql)).rows.length,n) }
const row = (uid, digest=id, position='{"section":0,"block":0}', marks='[]', name='test.txt') =>
  "insert into public.library_books(user_id,id,title,author,file_name,format,size,added_at,position,bookmarks,section_count,block_counts) values ('"+uid+"','"+digest+"','Test','Author','"+name+"','TXT',12,1,'"+position+"','"+marks+"',1,'[3]')"
async function action(at,opId,patch,digest=id,owner=activeOwner) {
  const result=await db.query('select * from public.jehu_library_update_book($1::uuid,$2,$3::jsonb,$4::bigint,$5::uuid)',
    [owner,digest,JSON.stringify(patch),at,opId])
  return result.rows[0] || null
}
const object = (uid,digest=id) => "insert into storage.objects(bucket_id,name) values ('jehu-books','"+uid+"/"+digest+"')"
try {
  // Minimal SQL-role/JWT/Storage metadata stubs only. No network or real data.
  await exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${a}'), ('${b}'), ('${c}');
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
    grant usage on schema auth,storage to anon,authenticated;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text not null references storage.buckets(id),name text not null,primary key(bucket_id,name));
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to anon,authenticated;
    create policy test_unrelated_broad_policy on storage.objects for all to public using (true) with check(true);
  `)
  await verify('draft compiles; bucket private and capped', async()=>{
    await exec(await readFile(new URL('../architecture/2027-01-01-cloud-schema.sql', import.meta.url),'utf8'))
    const [bucket]=(await db.query("select * from storage.buckets where id='jehu-books'")).rows
    assert.equal(bucket.public,false); assert.equal(Number(bucket.file_size_limit),52428800)
  })
  await verify('owner can insert metadata and immutable object', async()=>{
    await account(a); await exec(row(a)); await exec(object(a))
    await count('select * from public.library_books',1); await count('select * from storage.objects',1)
    await exec(row(a)+' on conflict(user_id,id) do nothing')
    await count('select * from public.library_books',1)
  })
  await verify('atomic action uses user timestamp, not maximum page or request arrival', async()=>{
    const before=(await db.query("select updated_at::text as updated_at from public.library_books")).rows[0].updated_at
    const first=await action(1000,op(1),{progress:80,position:{section:0,block:2},last_read:1000})
    assert.equal(first.progress,80);assert.equal(first.last_read,1000)
    const backwards=await action(3000,op(2),{progress:20,position:{section:0,block:0},last_read:3000})
    assert.equal(backwards.progress,20);assert.equal(backwards.position.block,0)
    const delayed=await action(2000,op(3),{progress:95,position:{section:0,block:2},last_read:2000})
    assert.equal(delayed.progress,20);assert.equal(delayed.reading_action_at,3000);assert.equal(delayed.updated_at.getTime(),backwards.updated_at.getTime())
    const winner=await action(3000,op(4),{progress:30,position:{section:0,block:1},last_read:3000})
    assert.equal(winner.progress,30);assert.equal(winner.reading_action_id,op(4))
    const retry=await action(3000,op(4),{progress:99,position:{section:0,block:2},last_read:3000})
    assert.equal(retry.progress,30);assert.equal(retry.updated_at.getTime(),winner.updated_at.getTime())
    const after=(await db.query("select updated_at::text as updated_at from public.library_books")).rows[0].updated_at
    assert.ok(after>before)
  })
  await verify('independent metadata clocks and per-key bookmark tombstones', async()=>{
    await action(5000,op(5),{title:'New title'})
    const stale=await action(4000,op(6),{title:'Old title',author:'New author'})
    assert.equal(stale.title,'New title');assert.equal(stale.author,'New author');assert.equal(stale.progress,30)
    const mark=(block,label,remove=false)=>({section:0,block,label,remove})
    await action(4000,op(7),{bookmark_changes:[mark(0,'First')]})
    const merged=await action(2000,op(8),{bookmark_changes:[mark(1,'Other device')]})
    assert.equal(merged.bookmarks.length,2)
    const remove=await action(6000,op(9),{bookmark_changes:[mark(0,'',true)]})
    assert.equal(remove.bookmarks.length,1);assert.equal(remove.bookmark_state['0/0'].remove,true)
    const noResurrection=await action(5500,op(10),{bookmark_changes:[mark(0,'Stale resurrection')]})
    assert.deepEqual(noResurrection.bookmarks,[{section:0,block:1,label:'Other device'}])
    const restored=await action(7000,op(11),{bookmark_changes:[mark(0,'Restored')]})
    assert.equal(restored.bookmarks.length,2);assert.equal(restored.bookmarks[0].label,'Restored')
    const replay=await action(7000,op(11),{bookmark_changes:[mark(0,'',true)]})
    assert.equal(replay.bookmarks[0].label,'Restored')
  })
  await verify('direct writes cannot bypass clock/order, shape or ownership guards',async()=>{
    await assert.rejects(exec("update public.library_books set progress=99"))
    await assert.rejects(exec("update public.library_books set bookmarks='[]'"))
    await assert.rejects(exec("update public.library_books set bookmark_state='{}'"))
    await assert.rejects(exec("update public.library_books set reading_action_at=1"))
    await assert.rejects(exec("update public.library_books set id='"+id2+"'"))
    await assert.rejects(exec("update public.library_books set updated_at=now()"))
    await assert.rejects(action(Date.now()+600000,op(12),{title:'Far future'}))
    await assert.rejects(action(8000,op(13),{user_id:b}))
    await assert.rejects(action(8000,op(13),{last_read:7000,progress:20}))
    await assert.rejects(action(8000,op(13),{last_read:8000,progress:20}))
    await assert.rejects(action(8000,op(13),{bookmark_changes:[{section:0,block:3,label:'Invalid',remove:false}]}))
    await count("update storage.objects set name='"+a+"/"+id2+"' returning *",0)
  })
  await verify('malformed metadata and paths are refused',async()=>{
    await assert.rejects(exec(row(a,id2,'{"section":1,"block":0}')))
    await assert.rejects(exec(row(a,id2,'{"section":0,"block":3}')))
    await assert.rejects(exec(row(a,id2,'{"section":0,"block":0}','[{"section":0,"block":0}]')))
    await assert.rejects(exec(row(a,id2,'{"section":0,"block":0}','[]','../test.txt')))
    await assert.rejects(exec(row(a,id2,'{"section":0,"block":0}','[]','\\test.txt')))
    await assert.rejects(exec(object(a,'../test')))
    await assert.rejects(exec("update public.library_books set progress=101"))
  })
  await verify('second owner isolated for every operation even under broader storage policy',async()=>{
    await account(b)
    await count('select * from public.library_books',0); await count('select * from storage.objects',0)
    await count("update public.library_books set title='changed' returning *",0)
    assert.equal(await action(9000,op(15),{title:'Other owner'}),null)
    await assert.rejects(action(9000,op(15),{title:'Spoofed owner'},id,a))
    await count('delete from public.library_books returning *',0)
    await count('delete from storage.objects returning *',0)
    await assert.rejects(exec(row(a,id2))); await assert.rejects(exec(object(a,id2)))
    await exec(row(b)); await exec(object(b))
    await count('select * from public.library_books',1); await count('select * from storage.objects',1)
  })
  await verify('anonymous sign-in, missing claim and signed-out access fail closed',async()=>{
    await account(c,true)
    await assert.rejects(action(9000,op(17),{title:'Anonymous account'}))
    await count('select * from public.library_books',0); await count('select * from storage.objects',0)
    await assert.rejects(exec(row(c,id3))); await assert.rejects(exec(object(c,id3)))
    await exec("reset role; set request.jwt.claims = '"+JSON.stringify({sub:a})+"'; set role authenticated")
    await count('select * from public.library_books',0); await count('select * from storage.objects',0)
    await account(null,false,'anon')
    await assert.rejects(db.query('select * from public.library_books'))
    await assert.rejects(action(9000,op(16),{title:'Anonymous'}))
    await count('select * from storage.objects',0); await assert.rejects(exec(object(a,id3)))
  })
  await verify('owner deletion does not touch another owner; restrictive policy leaves other bucket alone',async()=>{
    await account(a)
    await count('delete from public.library_books returning *',1); await count('delete from storage.objects returning *',1)
    await account(b)
    await count('select * from public.library_books',1); await count('select * from storage.objects',1)
    await exec("reset role; insert into storage.buckets(id,name,public) values ('other','other',false)")
    await account(b); await exec("insert into storage.objects values ('other','example')")
    await count("update storage.objects set name='changed' where bucket_id='other' returning *",1)
  })
  console.log(checks + ' isolated SQL checks passed. Real Supabase integration remains untested.')
} finally { await db.close() }
