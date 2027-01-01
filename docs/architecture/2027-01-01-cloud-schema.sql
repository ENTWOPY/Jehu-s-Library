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
  layout smallint check ((format = 'MD' and layout in (1,2)) or (format <> 'MD' and layout is null)),
  added_at bigint not null check (added_at between 0 and 8640000000000000),
  last_read bigint not null default 0 check (last_read between 0 and 8640000000000000),
  progress double precision not null default 0 check (progress between 0 and 100),
  position jsonb not null default '{"section":0,"block":0}'::jsonb,
  bookmarks jsonb not null default '[]'::jsonb,
  warning text not null default '' check (char_length(warning) <= 2048),
  section_count integer not null check (section_count between 1 and 10000),
  block_counts jsonb not null,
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
grant update (title,author,last_read,progress,position,bookmarks)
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

-- No SECURITY DEFINER, no privilege elevation and no exposed callable write API.
create function public.jehu_library_books_touch() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
revoke all on function public.jehu_library_books_touch() from public, anon, authenticated;
create trigger library_books_touch before update on public.library_books
for each row execute function public.jehu_library_books_touch();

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
