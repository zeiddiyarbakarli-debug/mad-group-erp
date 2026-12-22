-- Reverses database/mad_engineer.sql. This deletes saved reviews, master-file facts and the knowledge base: export them first.
drop function if exists public.me_record_fact(uuid,text,text,text,text,text,text,text,text,date,text,text,text),
  public.me_decide_fact(uuid,boolean,text), public.me_decide_reference(uuid,text,text);
drop table if exists public.me_runs, public.me_facts, public.me_references;
