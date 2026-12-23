-- MAD knowledge: every file uploaded to a private bucket is queued, read in the background and made searchable.
-- Who may read the extracted text is decided by the storage rules of the file itself, at the moment of reading.
-- The worker is supabase/functions/knowledge; database/knowledge_worker.sql connects it. Reverse: database/rollback/knowledge.sql.

-- The Studio offers DXF, DWG and WebP, but the bucket refused them. Office files are for quotations and lists.
update storage.buckets set allowed_mime_types = array(select distinct unnest(allowed_mime_types || array[
  'image/webp','image/vnd.dxf','application/acad','application/x-step','text/csv','text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document']) order by 1)
  where id = 'project-files' and allowed_mime_types is not null;

-- One spelling for search: Arabic letter forms, vowel marks and the article are levelled, for the text and the question alike.
create function public.kn_norm(t text) returns text language sql immutable parallel safe set search_path = pg_catalog as $$
  select regexp_replace(translate(regexp_replace(lower(t), '[\u064B-\u0652\u0640]', '', 'g'), 'أإآٱةىؤئ٠١٢٣٤٥٦٧٨٩', 'ااااهيوي0123456789'),
    '(^|[^\u0621-\u064A])[وف]?(?:[بك]?ال|لل)(?=[\u0621-\u064A]{3})', '\1', 'g') $$;

create table public.kn_documents (
  id uuid primary key default gen_random_uuid(),
  object_id uuid not null unique,
  bucket text not null,
  path text not null,
  -- Rises when the file is replaced or read again. Text of an older revision is never searched.
  revision integer not null default 1,
  owner_id uuid,
  mime text,
  bytes bigint,
  -- The ERP record that uses the file. Filled in by the background run, because the upload comes first.
  source text check (source in ('drawing','blueprint','attachment','legal','photo')),
  source_id uuid,
  fs_project_id uuid references public.fs_projects(id) on delete set null,
  title text,
  state text not null default 'queued' check (state in ('queued','ready','needs_ocr','unsupported','failed')),
  -- A guess from words in the text, never a verified fact.
  kind text check (kind in ('quotation','invoice','contract','drawing','catalog','specification','table','image','model','other')),
  pages integer,
  unread_pages integer not null default 0,
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index kn_documents_fs_idx on public.kn_documents(fs_project_id);

create table public.kn_jobs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.kn_documents(id) on delete cascade,
  revision integer not null,
  state text not null default 'queued' check (state in ('queued','running','done','dead','superseded')),
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  claimed_until timestamptz,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  -- The same revision is never queued twice.
  unique (document_id, revision)
);
create index kn_jobs_due_idx on public.kn_jobs(run_after) where state in ('queued','running');

create table public.kn_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.kn_documents(id) on delete cascade,
  revision integer not null,
  seq integer not null,
  locator text not null,
  content text not null check (char_length(content) between 1 and 4000),
  search tsvector generated always as (to_tsvector('simple'::regconfig, public.kn_norm(content))) stored,
  unique (document_id, revision, seq)
);
create index kn_chunks_search_idx on public.kn_chunks using gin (search);

-- Values found in the text, each with the words around it. They stay unverified until a person decides.
create table public.kn_claims (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.kn_documents(id) on delete cascade,
  revision integer not null,
  kind text not null check (kind in ('price','dimension','date','power','ip_rating','warranty')),
  value text not null check (char_length(value) between 1 and 200),
  unit text,
  evidence text not null check (char_length(evidence) between 1 and 400),
  locator text not null,
  status text not null default 'unverified' check (status in ('unverified','verified','rejected')),
  decision_note text,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  check (status = 'unverified' or char_length(btrim(decision_note)) >= 3)
);
create index kn_claims_document_idx on public.kn_claims(document_id);
create index kn_claims_decided_by_idx on public.kn_claims(decided_by);

-- One-time passes: the database hands one to the worker with each call, so no secret is stored anywhere.
create table public.kn_tickets (id uuid primary key default gen_random_uuid(), expires_at timestamptz not null default now() + interval '5 minutes');
create table public.kn_worker (only_row boolean primary key default true check (only_row), url text not null check (url ~ '^https://[a-z]{20}\.supabase\.co/functions/v1/knowledge$'));

-- ---------- queue ----------
create function public.kn_on_object() returns trigger language plpgsql security definer set search_path = public as $$
declare d public.kn_documents;
begin
  if tg_op = 'DELETE' then
    delete from public.kn_documents where object_id = old.id;
    return old;
  end if;
  if new.bucket_id not in ('project-files','site-photos') then return new; end if;
  insert into public.kn_documents (object_id, bucket, path, owner_id, mime, bytes)
    values (new.id, new.bucket_id, new.name, case when new.owner_id ~ '^[0-9a-f-]{36}$' then new.owner_id::uuid end, new.metadata->>'mimetype', (new.metadata->>'size')::bigint)
    on conflict (object_id) do update set path = excluded.path, bucket = excluded.bucket, mime = excluded.mime, bytes = excluded.bytes,
      revision = kn_documents.revision + 1, state = 'queued', error = null, source = null, source_id = null, fs_project_id = null, title = null
    returning * into d;
  update public.kn_jobs set state = 'superseded', finished_at = now() where document_id = d.id and state in ('queued','running');
  insert into public.kn_jobs (document_id, revision) values (d.id, d.revision) on conflict do nothing;
  return new;
exception when others then
  -- Indexing must never stop an upload or a deletion.
  raise warning 'kn_on_object: %', sqlerrm;
  return coalesce(new, old);
end $$;
create trigger kn_object_added after insert or delete on storage.objects for each row execute function public.kn_on_object();
create trigger kn_object_changed after update on storage.objects for each row
  when (old.version is distinct from new.version or old.name is distinct from new.name or old.bucket_id is distinct from new.bucket_id
    or old.metadata->>'eTag' is distinct from new.metadata->>'eTag')
  execute function public.kn_on_object();

-- Finds the ERP record of a file. Runs again until there is one.
create function public.kn_link(_ids uuid[] default null) returns void language sql security definer set search_path = public as $$
  update public.kn_documents d set source = s.source, source_id = s.id, title = s.title, fs_project_id = s.fs
  from (select 'drawing' source, id, title || ' · ' || revision title, fs_project_id fs, file_path from public.fs_drawings
    union all select 'blueprint', id, coalesce(title_ar, title_en) || ' · ' || version, null, file_path from public.blueprints
    union all select 'attachment', id, file_name, null, file_path from public.file_attachments
    union all select 'legal', id, title, null, file_path from public.legal_documents
    union all select 'photo', id, coalesce(caption_ar, caption_en), null, file_path from public.site_photos) s
  where s.file_path = d.path and d.source is null and (s.source = 'photo') = (d.bucket = 'site-photos') and (_ids is null or d.id = any(_ids)) $$;

create function public.kn_take(_ticket uuid) returns boolean language sql security definer set search_path = public as $$
  with t as (delete from public.kn_tickets where id = _ticket returning expires_at) select coalesce(bool_or(expires_at > now()), false) from t $$;

-- Gives one file to the worker. A worker that stopped half way loses its claim; after five tries the file is set aside.
create function public.kn_claim() returns jsonb language plpgsql security definer set search_path = public as $$
declare j public.kn_jobs; d public.kn_documents;
begin
  with x as (update public.kn_jobs set state = 'dead', finished_at = now(), error = coalesce(error, 'STOPPED')
      where state = 'running' and claimed_until < now() and attempts >= 5 returning document_id, revision, error)
    update public.kn_documents k set state = 'failed', error = x.error from x where k.id = x.document_id and k.revision = x.revision;
  select * into j from public.kn_jobs where (state = 'queued' and run_after <= now()) or (state = 'running' and claimed_until < now())
    order by run_after for update skip locked limit 1;
  if not found then return null; end if;
  update public.kn_jobs set state = 'running', attempts = attempts + 1, claimed_until = now() + interval '3 minutes' where id = j.id;
  select * into d from public.kn_documents where id = j.document_id;
  return jsonb_build_object('job', j.id, 'attempt', j.attempts + 1, 'bucket', d.bucket, 'path', d.path, 'mime', d.mime, 'bytes', d.bytes);
end $$;

create function public.kn_done(_job uuid, _attempt integer, _result jsonb) returns boolean language plpgsql security definer set search_path = public as $$
declare j public.kn_jobs;
begin
  select * into j from public.kn_jobs where id = _job for update;
  -- Replaced, deleted or taken over in the meantime: this result is no longer wanted.
  if not found or j.state <> 'running' or j.attempts <> _attempt then return false; end if;
  delete from public.kn_chunks where document_id = j.document_id;
  delete from public.kn_claims where document_id = j.document_id and status = 'unverified';
  insert into public.kn_chunks (document_id, revision, seq, locator, content)
    select j.document_id, j.revision, n, c->>'locator', c->>'content' from jsonb_array_elements(_result->'chunks') with ordinality x(c, n);
  insert into public.kn_claims (document_id, revision, kind, value, unit, evidence, locator)
    select j.document_id, j.revision, c->>'kind', c->>'value', c->>'unit', c->>'evidence', c->>'locator' from jsonb_array_elements(_result->'claims') c;
  update public.kn_documents set state = _result->>'state', kind = _result->>'kind', pages = (_result->>'pages')::int, unread_pages = coalesce((_result->>'unread')::int, 0),
    sha256 = _result->>'sha256', error = null, processed_at = now() where id = j.document_id and revision = j.revision;
  update public.kn_jobs set state = 'done', finished_at = now(), claimed_until = null, error = null where id = _job;
  perform public.kn_link(array[j.document_id]);
  return true;
end $$;

create function public.kn_fail(_job uuid, _attempt integer, _error text) returns text language plpgsql security definer set search_path = public as $$
declare j public.kn_jobs; st text;
begin
  select * into j from public.kn_jobs where id = _job for update;
  if not found or j.state <> 'running' or j.attempts <> _attempt then return 'superseded'; end if;
  st := case when j.attempts >= 5 then 'dead' else 'queued' end;
  -- 1, 4, 16 and 64 minutes.
  update public.kn_jobs set state = st, error = left(_error, 300), claimed_until = null, finished_at = case when st = 'dead' then now() end,
    run_after = now() + interval '1 minute' * 4 ^ (j.attempts - 1) where id = _job;
  if st = 'dead' then update public.kn_documents set state = 'failed', error = left(_error, 300) where id = j.document_id and revision = j.revision; end if;
  return st;
end $$;

-- Called every minute by the database scheduler. One call to the worker per waiting file, at most five.
create function public.kn_kick() returns integer language plpgsql security definer set search_path = public as $$
declare n integer; u text; t uuid;
begin
  delete from public.kn_tickets where expires_at < now();
  perform public.kn_link();
  select url into u from public.kn_worker;
  select least(count(*), 5) into n from public.kn_jobs where (state = 'queued' and run_after <= now()) or (state = 'running' and claimed_until < now());
  if u is null then return 0; end if;
  for i in 1..n loop
    insert into public.kn_tickets default values returning id into t;
    execute 'select net.http_post(url := $1, body := $2, timeout_milliseconds := 60000)' using u, jsonb_build_object('ticket', t);
  end loop;
  return n;
end $$;

-- ---------- for people ----------
create function public.kn_can_manage(_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user(_uid) and (public.has_role(_uid, 'super_admin') or public.has_role(_uid, 'engineering_supervisor')) $$;

create function public.kn_retry(_document uuid) returns void language plpgsql security definer set search_path = public as $$
declare d public.kn_documents;
begin
  if not public.kn_can_manage(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.kn_documents set revision = revision + 1, state = 'queued', error = null
    where id = _document and state <> 'queued' returning * into d;
  if not found then raise exception 'NOT_POSSIBLE' using errcode = 'P0001'; end if;
  insert into public.kn_jobs (document_id, revision) values (d.id, d.revision);
end $$;

create function public.kn_decide(_claim uuid, _status text, _note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.kn_can_manage(auth.uid()) then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  update public.kn_claims set status = _status, decision_note = _note, decided_by = auth.uid(), decided_at = now()
    where id = _claim and status = 'unverified' and _status in ('verified','rejected');
  if not found then raise exception 'NOT_POSSIBLE' using errcode = 'P0001'; end if;
end $$;

-- Runs with the caller's own rights, so only text of files the caller may open is found. Equal files count once.
create function public.kn_search(_words text, _fs uuid default null, _max integer default 20)
returns table (document_id uuid, title text, source text, bucket text, path text, kind text, locator text, content text, rank real)
language sql stable security invoker set search_path = public as $$
  with q as (select to_tsquery('simple', string_agg('''' || w || ''':*', ' & ')) q
      from regexp_split_to_table(regexp_replace(public.kn_norm(left(_words, 200)), '[''\\:&|!()<>*]', ' ', 'g'), '\s+') w where w <> ''),
    hit as (select d.*, c.locator, c.content, ts_rank(c.search, q.q) r,
        dense_rank() over (partition by coalesce(d.sha256, d.id::text) order by d.created_at, d.id) copy
      from q join public.kn_chunks c on c.search @@ q.q join public.kn_documents d on d.id = c.document_id and d.revision = c.revision
      where _fs is null or d.fs_project_id = _fs)
  select id, title, source, bucket, path, kind, locator, content, r from hit where copy = 1 order by r desc, id, locator limit least(greatest(_max, 1), 50) $$;

-- ---------- access ----------
alter table public.kn_documents enable row level security;
alter table public.kn_jobs enable row level security;
alter table public.kn_chunks enable row level security;
alter table public.kn_claims enable row level security;
alter table public.kn_tickets enable row level security;
alter table public.kn_worker enable row level security;
revoke all on public.kn_documents, public.kn_jobs, public.kn_chunks, public.kn_claims, public.kn_tickets, public.kn_worker from public, anon, authenticated;
grant select on public.kn_documents, public.kn_jobs, public.kn_chunks, public.kn_claims to authenticated;
grant all on public.kn_documents, public.kn_jobs, public.kn_chunks, public.kn_claims, public.kn_tickets, public.kn_worker to service_role;
create policy kn_documents_read on public.kn_documents for select to authenticated using (exists (select 1 from storage.objects o where o.id = object_id));
create policy kn_jobs_read on public.kn_jobs for select to authenticated using ((select public.kn_can_manage((select auth.uid()))) and exists (select 1 from public.kn_documents d where d.id = document_id));
create policy kn_chunks_read on public.kn_chunks for select to authenticated using (exists (select 1 from public.kn_documents d where d.id = document_id));
create policy kn_claims_read on public.kn_claims for select to authenticated using (exists (select 1 from public.kn_documents d where d.id = document_id));
revoke all on function public.kn_on_object(), public.kn_link(uuid[]), public.kn_take(uuid), public.kn_claim(), public.kn_done(uuid,integer,jsonb),
  public.kn_fail(uuid,integer,text), public.kn_kick(), public.kn_can_manage(uuid), public.kn_retry(uuid), public.kn_decide(uuid,text,text),
  public.kn_search(text,uuid,integer), public.kn_norm(text) from public, anon, authenticated;
grant execute on function public.kn_take(uuid), public.kn_claim(), public.kn_done(uuid,integer,jsonb), public.kn_fail(uuid,integer,text) to service_role;
grant execute on function public.kn_can_manage(uuid), public.kn_retry(uuid), public.kn_decide(uuid,text,text), public.kn_search(text,uuid,integer), public.kn_norm(text) to authenticated, service_role;

-- Files that were there before.
insert into public.kn_documents (object_id, bucket, path, owner_id, mime, bytes)
  select id, bucket_id, name, case when owner_id ~ '^[0-9a-f-]{36}$' then owner_id::uuid end, metadata->>'mimetype', (metadata->>'size')::bigint
  from storage.objects where bucket_id in ('project-files','site-photos');
insert into public.kn_jobs (document_id, revision) select id, 1 from public.kn_documents;
