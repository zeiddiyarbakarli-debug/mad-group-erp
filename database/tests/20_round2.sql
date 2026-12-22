-- Regression checks for the second security round. Raises (and so fails the run) when one is wrong.
DO $$
DECLARE r text; adm uuid := 'a0000000-0000-0000-0000-000000000001'; acct uuid := 'a0000000-0000-0000-0000-000000000002';
  eng uuid := 'a0000000-0000-0000-0000-000000000004'; cli uuid := 'a0000000-0000-0000-0000-000000000007';
  holder text;
BEGIN
  -- role helpers: a client learns nothing about someone else, still learns about itself
  IF t.probe(cli,'r',$q$select 1 where public.has_role('a0000000-0000-0000-0000-000000000001','super_admin')$q$) <> '0' THEN RAISE EXCEPTION 'FAIL client can enumerate roles'; END IF;
  IF t.probe(cli,'r',$q$select 1 where public.has_role(auth.uid(),'client')$q$) <> '1' THEN RAISE EXCEPTION 'FAIL client cannot see own role'; END IF;
  IF t.probe(eng,'r',$q$select 1 where public.has_role('a0000000-0000-0000-0000-000000000001','super_admin')$q$) <> '1' THEN RAISE EXCEPTION 'FAIL staff lookup broken'; END IF;
  -- deactivated account cannot edit its profile
  UPDATE public.profiles SET active=false WHERE id=eng;
  IF t.probe(eng,'w',$q$update public.profiles set phone='1' where id=auth.uid()$q$) <> '0' THEN RAISE EXCEPTION 'FAIL deactivated user edits profile'; END IF;
  UPDATE public.profiles SET active=true WHERE id=eng;
  IF t.probe(eng,'w',$q$update public.profiles set phone='1' where id=auth.uid()$q$) <> '1' THEN RAISE EXCEPTION 'FAIL active user cannot edit profile'; END IF;
  -- petty cash: with no limit configured a non-finance expense is pending
  DELETE FROM public.app_settings WHERE key='finance.petty_cash_approval_limit';
  PERFORM set_config('request.jwt.claim.sub', eng::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO public.petty_cash_logs (holder_id, entry_type, amount, currency, description, entry_date) VALUES (eng,'expense',50,'USD','r2 test',current_date);
  RESET ROLE;
  SELECT status::text INTO r FROM public.petty_cash_logs WHERE description='r2 test';
  IF r <> 'pending' THEN RAISE EXCEPTION 'FAIL petty cash without limit is %', r; END IF;
  RAISE NOTICE 'ROUND2 PASS';
END $$;
