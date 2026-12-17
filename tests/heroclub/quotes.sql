-- Hero Club personal quotes: run in the SQL editor; everything rolls back.
begin;
insert into public.hub_hc_quotes (code, name, size, plans) values ('TESTCASE22', 'Test Person', 'large', '{"bronze":{"annual":1520,"down":152,"monthly":114}}');
select
  hub_private.hc_plans_ok('{"bronze":{"annual":1520,"down":152,"monthly":114},"silver":{"annual":2530,"down":250,"monthly":190},"gold":{"annual":4510,"down":454,"monthly":338}}') as adds_up,          -- true
  hub_private.hc_plans_ok('{"bronze":{"annual":1520,"down":152,"monthly":114},"silver":{"annual":2530,"down":253,"monthly":190},"gold":{"annual":4510,"down":454,"monthly":338}}') as off_by_three,     -- false
  hub_private.hc_new_code() ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' as code_ok,                                                                                                                     -- true
  public.hero_club_quote_get('testcase22') ->> 'name' as found,                                                                                                                                          -- Test Person
  public.hero_club_quote_get('ZZZZZZZZZZ') is null as unknown_is_null;                                                                                                                                  -- true
select public.hero_club_quote_mark_submitted('TESTCASE22', 'Silver');
select open_count, submitted_plan from public.hub_hc_quotes where code = 'TESTCASE22';                                                                                                                  -- 1, Silver
rollback;
