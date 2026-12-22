-- Proposal snapshots always hold arrays, so the public proposal page never meets a null list.
-- Runs after finishing_studio_p2.sql. Production migration: `finishing_studio_snapshot_arrays`.
create or replace function public.fs_version_normalize() returns trigger language plpgsql set search_path = public as $$
declare k text;
begin
  foreach k in array array['rooms','drawings','boq','open_flags'] loop
    if jsonb_typeof(new.snapshot->k) is distinct from 'array' then
      new.snapshot := new.snapshot || jsonb_build_object(k, '[]'::jsonb);
    end if;
  end loop;
  return new;
end $$;
create trigger fs_version_normalize before insert on public.fs_proposal_versions for each row execute function public.fs_version_normalize();
