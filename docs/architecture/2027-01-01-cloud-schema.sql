-- Created 2027-01-01 UTC. REVIEWABLE migration draft, not applied to any project.
-- Apply only in an explicitly authorized isolated Supabase test project first.
begin;

-- Pure validation only. No database reads, writes or privilege elevation.
create function public.jehu_library_reading_valid(pos jsonb, marks jsonb, sections integer, counts jsonb)
returns boolean language plpgsql immutable security invoker set search_path = ''
as $$
declare
  item jsonb;
  section_no integer;
  block_no integer;
  total_blocks integer := 0;
begin
  if pos is null or marks is null or sections is null or counts is null
      or jsonb_typeof(pos) is distinct from 'object'
      or jsonb_typeof(marks) is distinct from 'array'
      or jsonb_typeof(counts) is distinct from 'array'
      or octet_length(pos::text) > 128 or octet_length(marks::text) > 1048576
      or octet_length(counts::text) > 1048576 or sections not between 1 and 10000 then
    return false;
  end if;
  if jsonb_array_length(counts) <> sections or jsonb_array_length(marks) > 500
      or pos - 'section' - 'block' <> '{}'::jsonb then return false; end if;
  for item in select value from jsonb_array_elements(counts) loop
    if jsonb_typeof(item) is distinct from 'number'
        or (item #>> '{}') !~ '^[0-9]{1,6}$' then return false; end if;
    if (item #>> '{}')::integer > 100000 then return false; end if;
    total_blocks := total_blocks + (item #>> '{}')::integer;
    if total_blocks > 100000 then return false; end if;
  end loop;
  -- Validate the current position using the same shape and bounds as bookmarks.
  for item in select value from jsonb_array_elements(marks || jsonb_build_array(pos || '{"label":""}'::jsonb)) loop
    if jsonb_typeof(item) is distinct from 'object'
        or item - 'section' - 'block' - 'label' <> '{}'::jsonb
        or jsonb_typeof(item->'section') is distinct from 'number'
        or jsonb_typeof(item->'block') is distinct from 'number'
        or jsonb_typeof(item->'label') is distinct from 'string'
        or item->>'section' !~ '^[0-9]{1,5}$'
        or item->>'block' !~ '^[0-9]{1,6}$'
        or char_length(item->>'label') > 512 then return false; end if;
    section_no := (item->>'section')::integer;
    block_no := (item->>'block')::integer;
    if section_no >= sections or block_no >= greatest(1,(counts->>section_no)::integer) then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.jehu_library_reading_valid(jsonb,jsonb,integer,jsonb) from public, anon, authenticated;
grant execute on function public.jehu_library_reading_valid(jsonb,jsonb,integer,jsonb) to authenticated;

create table public.library_books (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[0-9a-f]{64}$'),
  title text not null check (char_length(title) between 1 and 512),
  author text not null default '' check (char_length(author) <= 512),
  file_name text not null check (char_length(file_name) between 1 and 512 and strpos(file_name,'/') = 0 and strpos(file_name,chr(92)) = 0 and file_name !~ '[[:cntrl:]]'),
  format text not null check (format in ('PDF','EPUB','TXT','MD')),
  size integer not null check (size between 1 and case format
    when 'PDF' then 52428800 when 'EPUB' then 20971520 else 5242880 end),
  layout smallint check ((format = 'MD' and layout in (1,2)) or (format = 'PDF' and layout is null)
    or (format in ('EPUB','TXT') and (layout is null or layout in (1,2,3)))),
  added_at bigint not null check (added_at between 0 and 8640000000000000),
  last_read bigint not null default 0 check (last_read between 0 and 8640000000000000),
  progress double precision not null default 0 check (progress between 0 and 100),
  position jsonb not null default '{"section":0,"block":0}'::jsonb,
  bookmarks jsonb not null default '[]'::jsonb,
  warning text not null default '' check (char_length(warning) <= 2048),
  section_count integer not null check (section_count between 1 and 10000),
  block_counts jsonb not null,
  -- Each independent action group is ordered by user-action timestamp and UUID.
  reading_action_at bigint not null default 0,
  reading_action_id uuid not null default '00000000-0000-0000-0000-000000000000',
  title_action_at bigint not null default 0,
  title_action_id uuid not null default '00000000-0000-0000-0000-000000000000',
  author_action_at bigint not null default 0,
  author_action_id uuid not null default '00000000-0000-0000-0000-000000000000',
  bookmark_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (user_id,id),
  constraint library_filename_format check (
    case format when 'PDF' then file_name ~* '\.pdf$'
      when 'EPUB' then file_name ~* '\.epub$'
      when 'TXT' then file_name ~* '\.txt$'
      else file_name ~* '\.(md|markdown)$' end),
  constraint library_layout_required check (format <> 'MD' or layout is not null),
  constraint library_reading_shape check (public.jehu_library_reading_valid(position,bookmarks,section_count,block_counts))
);

-- PK supports the owner prefix; the second index supports the reading shelf.
create index library_books_owner_recent on public.library_books(user_id,last_read desc,added_at desc);

-- Explicit least-privilege grants; no public/anon reads and no client writes
-- to ownership, content identity, parse structural metadata or server clock.
alter table public.library_books enable row level security;
revoke all on table public.library_books from public, anon, authenticated;
grant select, delete on table public.library_books to authenticated;
grant insert (user_id,id,title,author,file_name,format,size,layout,added_at,last_read,progress,position,bookmarks,warning,section_count,block_counts)
  on table public.library_books to authenticated;
grant update (title,author,last_read,progress,position,reading_action_at,reading_action_id,title_action_at,title_action_id,author_action_at,author_action_id,bookmark_state)
  on table public.library_books to authenticated;

create policy library_books_select_owner on public.library_books for select to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');
create policy library_books_insert_owner on public.library_books for insert to authenticated
  with check ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');
create policy library_books_update_owner on public.library_books for update to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false')
  with check ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');
create policy library_books_delete_owner on public.library_books for delete to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'false');

-- Invoker trigger: owner-only RLS remains in force. A direct authenticated UPDATE
-- cannot move a clock backward, change values at an equal clock, delete bookmark
-- tombstones, or supply a bookmark array (derived from authenticated key state).
create function public.jehu_library_books_touch() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  server_limit bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint + 300000;
  z uuid := '00000000-0000-0000-0000-000000000000';
  k text;
  entry jsonb;
  prior jsonb;
  section_no integer;
  block_no integer;
  stamp bigint;
  active integer;
begin
  if tg_op = 'INSERT' then
    new.last_read := least(new.last_read,server_limit);
    new.reading_action_at := new.last_read;
    new.title_action_at := least(new.added_at,server_limit);
    new.author_action_at := least(new.added_at,server_limit);
    new.reading_action_id := z; new.title_action_id := z; new.author_action_id := z;
    -- Imported bookmarks keep their labels; seed operation clocks from saved last read.
    if not public.jehu_library_reading_valid(new.position,new.bookmarks,new.section_count,new.block_counts)
      then raise exception 'Invalid initial reading data'; end if;
    new.bookmark_state := '{}'::jsonb;
    for entry in select value from jsonb_array_elements(new.bookmarks) loop
      k := (entry->>'section')||'/'||(entry->>'block');
      new.bookmark_state := jsonb_set(new.bookmark_state,array[k],
        jsonb_build_object('at',new.last_read,'id',z,'label',entry->>'label','remove',false));
    end loop;
    if (select count(*) from jsonb_object_keys(new.bookmark_state)) <> jsonb_array_length(new.bookmarks)
      then raise exception 'Duplicate initial bookmark positions'; end if;
  else
    if (new.reading_action_at,new.reading_action_id) < (old.reading_action_at,old.reading_action_id)
      or (new.title_action_at,new.title_action_id) < (old.title_action_at,old.title_action_id)
      or (new.author_action_at,new.author_action_id) < (old.author_action_at,old.author_action_id)
      or ((new.reading_action_at,new.reading_action_id) = (old.reading_action_at,old.reading_action_id)
        and (new.last_read,new.progress,new.position) is distinct from (old.last_read,old.progress,old.position))
      or ((new.title_action_at,new.title_action_id) = (old.title_action_at,old.title_action_id) and new.title is distinct from old.title)
      or ((new.author_action_at,new.author_action_id) = (old.author_action_at,old.author_action_id) and new.author is distinct from old.author)
      then raise exception 'Stale reading or metadata action'; end if;
    for k in select jsonb_object_keys(old.bookmark_state) loop
      if not new.bookmark_state ? k then raise exception 'Bookmark clocks cannot be discarded'; end if;
    end loop;
  end if;
  if new.reading_action_at not between 0 and server_limit or new.last_read <> new.reading_action_at
    or new.title_action_at not between 0 and server_limit or new.author_action_at not between 0 and server_limit
    then raise exception 'Invalid reading action timestamp'; end if;
  if jsonb_typeof(new.bookmark_state) is distinct from 'object'
    or octet_length(new.bookmark_state::text) > 2097152
    or (select count(*) from jsonb_object_keys(new.bookmark_state)) > 10000
    then raise exception 'Bookmark history limit exceeded'; end if;
  for k, entry in select key,value from jsonb_each(new.bookmark_state) loop
    if k !~ '^[0-9]{1,5}/[0-9]{1,6}$'
      or jsonb_typeof(entry) is distinct from 'object'
      or entry - 'at' - 'id' - 'label' - 'remove' <> '{}'::jsonb
      or jsonb_typeof(entry->'at') is distinct from 'number'
      or entry->>'at' !~ '^[0-9]{1,16}$'
      or jsonb_typeof(entry->'id') is distinct from 'string'
      or entry->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(entry->'label') is distinct from 'string'
      or char_length(entry->>'label') > 512
      or jsonb_typeof(entry->'remove') is distinct from 'boolean'
      then raise exception 'Malformed bookmark action'; end if;
    section_no := split_part(k,'/',1)::integer;
    block_no := split_part(k,'/',2)::integer;
    stamp := (entry->>'at')::bigint;
    if k <> section_no::text||'/'||block_no::text
      or section_no >= new.section_count or block_no >= greatest(1,(new.block_counts->>section_no)::integer)
      or stamp not between 0 and server_limit
      then raise exception 'Invalid bookmark action'; end if;
    if tg_op = 'UPDATE' then
      prior := old.bookmark_state->k;
      if prior is not null and (
        (stamp,(entry->>'id')::uuid) < ((prior->>'at')::bigint,(prior->>'id')::uuid)
        or ((stamp,(entry->>'id')::uuid) = ((prior->>'at')::bigint,(prior->>'id')::uuid) and entry is distinct from prior)
      ) then raise exception 'Stale bookmark action'; end if;
    end if;
  end loop;
  -- Preserve import ordering until first actual edit, then sort active keys by action.
  if tg_op = 'UPDATE' and new.bookmark_state is distinct from old.bookmark_state then
    select count(*) into active from jsonb_each(new.bookmark_state) where (value->>'remove')::boolean is false;
    if active > 500 then raise exception 'Bookmark limit exceeded'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('section',split_part(key,'/',1)::int,
      'block',split_part(key,'/',2)::int,'label',value->>'label')
      order by (value->>'at')::bigint desc,(value->>'id')::uuid desc,key), '[]'::jsonb)
      into new.bookmarks from jsonb_each(new.bookmark_state) where (value->>'remove')::boolean is false;
  end if;
  if tg_op = 'INSERT' then new.updated_at := clock_timestamp();
  else new.updated_at := greatest(clock_timestamp(),old.updated_at + interval '1 microsecond'); end if;
  return new;
end;
$$;
revoke all on function public.jehu_library_books_touch() from public, anon, authenticated;
create trigger library_books_touch before insert or update on public.library_books
for each row execute function public.jehu_library_books_touch();

-- Row-level lock serializes all requests for one owner and digest. Strict tuple
-- ordering ensures retries and delayed writes are deterministic no-ops. A later
-- user action may move toward the beginning of a book, unlike max(page) merge.
create function public.jehu_library_update_book(p_user_id uuid,p_id text,p_patch jsonb,p_action_at bigint,p_action_id uuid)
returns setof public.library_books
language plpgsql security invoker set search_path = ''
as $$
declare
  current_row public.library_books;
  next_row public.library_books;
  change jsonb;
  prior jsonb;
  k text;
  section_no integer;
  block_no integer;
  server_limit bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint + 300000;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() or (auth.jwt()->>'is_anonymous') is distinct from 'false'
    then raise exception 'Sign in to update cloud reading details'; end if;
  if p_id is null or p_id !~ '^[0-9a-f]{64}$'
    or p_action_at is null or p_action_at not between 0 and server_limit or p_action_id is null
    or jsonb_typeof(p_patch) is distinct from 'object' or octet_length(p_patch::text) > 1048576
    or p_patch - array['title','author','last_read','progress','position','bookmark_changes'] <> '{}'::jsonb
    then raise exception 'Invalid cloud action'; end if;
  select * into current_row from public.library_books
    where user_id = p_user_id and id = p_id for update;
  if not found then return; end if;
  next_row := current_row;
  if p_patch ? 'title' then
    if jsonb_typeof(p_patch->'title') is distinct from 'string' or char_length(p_patch->>'title') not between 1 and 512
      then raise exception 'Invalid title'; end if;
    if (p_action_at,p_action_id) > (current_row.title_action_at,current_row.title_action_id) then
      next_row.title := p_patch->>'title'; next_row.title_action_at := p_action_at; next_row.title_action_id := p_action_id;
    end if;
  end if;
  if p_patch ? 'author' then
    if jsonb_typeof(p_patch->'author') is distinct from 'string' or char_length(p_patch->>'author') > 512
      then raise exception 'Invalid author'; end if;
    if (p_action_at,p_action_id) > (current_row.author_action_at,current_row.author_action_id) then
      next_row.author := p_patch->>'author'; next_row.author_action_at := p_action_at; next_row.author_action_id := p_action_id;
    end if;
  end if;
  if p_patch ?| array['last_read','progress','position'] then
    if jsonb_typeof(p_patch->'last_read') is distinct from 'number' or p_patch->>'last_read' <> p_action_at::text
      or jsonb_typeof(p_patch->'progress') is distinct from 'number' or (p_patch->>'progress')::double precision not between 0 and 100
      or not public.jehu_library_reading_valid(p_patch->'position','[]'::jsonb,current_row.section_count,current_row.block_counts)
      then raise exception 'Invalid reading action'; end if;
    if (p_action_at,p_action_id) > (current_row.reading_action_at,current_row.reading_action_id) then
      next_row.last_read := p_action_at; next_row.reading_action_at := p_action_at; next_row.reading_action_id := p_action_id;
      next_row.progress := (p_patch->>'progress')::double precision;
      next_row.position := p_patch->'position';
    end if;
  end if;
  if p_patch ? 'bookmark_changes' then
    if jsonb_typeof(p_patch->'bookmark_changes') is distinct from 'array' or jsonb_array_length(p_patch->'bookmark_changes') > 500
      then raise exception 'Invalid bookmark changes'; end if;
    for change in select value from jsonb_array_elements(p_patch->'bookmark_changes') loop
      if jsonb_typeof(change) is distinct from 'object'
        or change - 'section' - 'block' - 'label' - 'remove' <> '{}'::jsonb
        or jsonb_typeof(change->'remove') is distinct from 'boolean'
        or not public.jehu_library_reading_valid(current_row.position,jsonb_build_array(change - 'remove'),current_row.section_count,current_row.block_counts)
        then raise exception 'Invalid bookmark change'; end if;
      k := (change->>'section')||'/'||(change->>'block');
      prior := next_row.bookmark_state->k;
      if prior is null or (p_action_at,p_action_id) > ((prior->>'at')::bigint,(prior->>'id')::uuid) then
        next_row.bookmark_state := jsonb_set(next_row.bookmark_state,array[k],jsonb_build_object(
          'at',p_action_at,'id',p_action_id,'label',case when (change->>'remove')::boolean then '' else change->>'label' end,'remove',(change->>'remove')::boolean));
      end if;
    end loop;
  end if;
  if next_row is distinct from current_row then
    update public.library_books set title=next_row.title,author=next_row.author,last_read=next_row.last_read,
      progress=next_row.progress,position=next_row.position,reading_action_at=next_row.reading_action_at,
      reading_action_id=next_row.reading_action_id,title_action_at=next_row.title_action_at,title_action_id=next_row.title_action_id,
      author_action_at=next_row.author_action_at,author_action_id=next_row.author_action_id,bookmark_state=next_row.bookmark_state
      where user_id=p_user_id and id=p_id returning * into current_row;
  end if;
  return next current_row;
end;
$$;
revoke all on function public.jehu_library_update_book(uuid,text,jsonb,bigint,uuid) from public, anon, authenticated;
grant execute on function public.jehu_library_update_book(uuid,text,jsonb,bigint,uuid) to authenticated;

-- Deliberately no ON CONFLICT: an existing bucket or table must be reviewed
-- instead of silently adopting/reconfiguring an unknown production object.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('jehu-books','jehu-books',false,52428800,
  array['application/pdf','application/epub+zip','text/plain','text/markdown','application/octet-stream']);

-- Defense in depth: restrictive gates scoped to this bucket prevent another
-- unrelated broad permissive policy on storage.objects from widening access.
create policy jehu_books_owner_gate on storage.objects as restrictive for all to public
  using (bucket_id <> 'jehu-books' or
    ((select auth.jwt()->>'is_anonymous') = 'false' and
     name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}$')))
  with check (bucket_id <> 'jehu-books' or
    ((select auth.jwt()->>'is_anonymous') = 'false' and
     name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}$')));

-- Explicitly deny UPDATE (including rename/move/upsert) for this bucket.
create policy jehu_books_immutable on storage.objects as restrictive for update to public
  using (bucket_id <> 'jehu-books')
  with check (bucket_id <> 'jehu-books');

create policy jehu_books_select_owner on storage.objects for select to authenticated
  using (bucket_id = 'jehu-books' and
    (select auth.jwt()->>'is_anonymous') = 'false' and
    name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}$'));
create policy jehu_books_insert_owner on storage.objects for insert to authenticated
  with check (bucket_id = 'jehu-books' and
    (select auth.jwt()->>'is_anonymous') = 'false' and
    name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}$'));
create policy jehu_books_delete_owner on storage.objects for delete to authenticated
  using (bucket_id = 'jehu-books' and
    (select auth.jwt()->>'is_anonymous') = 'false' and
    name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}$'));

commit;
