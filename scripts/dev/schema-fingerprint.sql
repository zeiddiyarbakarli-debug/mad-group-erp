-- One short hash per table, function and policy group, to compare the repository's schema with production. Read-only.
-- Run it on production and compare with the output of scripts/dev/db-test.sh --fingerprint. Any differing line is drift.
with parts as (
  select 'function ' || left(p.proname, 5) as grp, p.proname || md5(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')
    || p.prosecdef || pg_get_function_identity_arguments(p.oid) || has_function_privilege('anon', p.oid, 'execute')
    || has_function_privilege('authenticated', p.oid, 'execute')) as h
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all
  select 'policies ' || tablename, policyname || md5(cmd || permissive || roles::text || regexp_replace(coalesce(qual, '') || '|' || coalesce(with_check, ''), '\s+', '', 'g'))
  from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'table ' || c.relname, md5(
    (select string_agg(attname || format_type(atttypid, atttypmod) || attnotnull, ',' order by attname collate "C") from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped)
    || coalesce((select string_agg(d, ',' order by d collate "C") from (select regexp_replace(pg_get_constraintdef(oid), '\s+', '', 'g') d from pg_constraint where contype <> 'n' and conrelid = c.oid) x), '')
    || coalesce((select string_agg(tgname, ',' order by tgname collate "C") from pg_trigger where not tgisinternal and tgrelid = c.oid), '')
    || c.relrowsecurity || (select string_agg(r || p || has_table_privilege(r, c.oid, p), ',' order by r, p)
        from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p))
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
)
select grp || ' ' || left(md5(string_agg(h, ',' order by h collate "C")), 8) as line from parts group by grp order by grp collate "C";
