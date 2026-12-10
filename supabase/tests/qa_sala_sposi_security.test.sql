-- QA (FEAT-2026-010 / T4): independent security matrix of M1 (sala e posti) and M2 (sposi e testimoni).
-- AC12, AC26, AC27, BR15, SEC-5, SEC-7. Eight identities against the new RPCs, columns, guards and admin functions:
--   anon, svc (service_role), owner (partner A of W1), other (partner of W2), stranger (no membership),
--   fam (family of W1), ro (planner of W1 with guests:read only: the real read-only member),
--   mw (multi-wedding: its own W3 and partner B of both W1 and W2, so it can WRITE in all three).
-- Planner rows are changed as test rows of private.role_permissions (rolled back at the end).
-- Every refusal is checked on the sqlstate; a refusal must also leave the data untouched (snapshot equality).
-- The PostgREST exposure of `private` (config.toml `schemas = ["public"]`) cannot be seen from SQL: here we
-- prove what it relies on (no usage on the schema, no EXECUTE, no public wrapper). All data is FAKE.
begin;
select plan(139);

-- Helpers ---------------------------------------------------------------------------------------
create temp table ctx (k text primary key, v text);
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
create function pg_temp.act(who text) returns void language plpgsql as $$
begin
  if who = 'anon' then perform tests.login_anon(); return; end if;
  if who = 'svc' then perform tests.login_service(); return; end if;
  perform tests.login((select v::uuid from ctx where k = 'u_' || who));
end $$;
-- Runs a statement as `who`: 'ok:<rows>' or 'ERR <sqlstate>' (full: with the message).
create function pg_temp.x(who text, p_sql text, p_full boolean default false) returns text language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); n bigint; r text;
begin
  perform pg_temp.act(who);
  begin
    execute v_sql;
    get diagnostics n = row_count;
    r := 'ok:' || n;
  exception when others then
    r := case when p_full then 'ERR ' || sqlstate || ' ' || sqlerrm else 'ERR ' || sqlstate end;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- Same, for one value ('NULL' for null, 'ERR <sqlstate> <message>' on error).
create function pg_temp.q(who text, p_sql text) returns text language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); v text; r text;
begin
  perform pg_temp.act(who);
  begin
    execute v_sql into v;
    r := coalesce(v, 'NULL');
  exception when others then
    r := 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- Where everybody of W1/W2 sits (owner only): any refused call must leave this unchanged.
create function pg_temp.snap() returns text language sql as $$
  select string_agg(g.id || ':' || coalesce(g.table_id::text, '-') || ':' || coalesce(g.seat::text, '-') || ':' || g.version
                    || ':' || (g.deleted_at is not null)::text, ',' order by g.id)
         || '|' || (select string_agg(t.id || ':' || t.seat_witnesses::text || ':' || t.version, ',' order by t.id)
                    from public.guest_tables t where t.wedding_id in (select v::uuid from ctx where k in ('w1', 'w2')))
  from public.guests g where g.wedding_id in (select v::uuid from ctx where k in ('w1', 'w2'))
$$;

-- Fixtures (as the owner) ----------------------------------------------------------------------------
select * from tests.make_wedding('sx1') \gset w1_
select * from tests.make_wedding('sx2') \gset w2_
select * from tests.make_wedding('sx3') \gset w3_
select tests.make_user('sx.stranger@example.test') as st \gset
select tests.make_user('sx.family@example.test') as fam \gset
select tests.make_user('sx.planner@example.test') as ro \gset
insert into public.memberships (wedding_id, user_id, role, partner_slot) values
  (:'w1_wedding'::uuid, :'w3_founder'::uuid, 'partner', 'B'), (:'w2_wedding'::uuid, :'w3_founder'::uuid, 'partner', 'B');
insert into public.memberships (wedding_id, user_id, role) values
  (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'ro'::uuid, 'planner');
delete from private.role_permissions where role = 'planner';
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
insert into ctx values ('u_owner', :'w1_founder'), ('u_other', :'w2_founder'), ('u_mw', :'w3_founder'), ('u_stranger', :'st'),
  ('u_fam', :'fam'), ('u_ro', :'ro'), ('w1', :'w1_wedding'), ('w2', :'w2_wedding'), ('w3', :'w3_wedding');
-- W1: Ta (cap 4) with g1, g2; Tb (cap 4) with g3; the wedding-party table P1 (made by the wedding) with the
-- two spouses; gw = a witness with no table. W2: Tc (cap 4) with g4, a witness; party table P2.
insert into public.guest_tables (id, wedding_id, name, capacity) values
  ('c1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Ta', 4),
  ('c1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Tb', 4),
  ('c1000000-0000-4000-8000-000000000003', :'w2_wedding'::uuid, 'Tc', 4);
insert into public.guests (id, wedding_id, first_name, last_name, notes, phone, email, table_id, witness) values
  ('d1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Zzsentinelnome1', 'Zzsentinelcognome', 'Zzsentinelnota', '3330000001', 'zzsentinel1@example.test', 'c1000000-0000-4000-8000-000000000001', false),
  ('d1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Zzsentinelnome2', 'Prova', null, null, null, 'c1000000-0000-4000-8000-000000000001', false),
  ('d1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Zzsentinelnome3', 'Prova', null, null, null, 'c1000000-0000-4000-8000-000000000002', false),
  ('d1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'Zzsentinelnome4', 'Prova', null, null, null, null, true),
  ('d2000000-0000-4000-8000-000000000001', :'w2_wedding'::uuid, 'Zzsentinelaltro', 'Prova', null, null, null, 'c1000000-0000-4000-8000-000000000003', true);
select id as p1 from public.guest_tables where wedding_id = :'w1_wedding'::uuid and spouses \gset
select id as p2 from public.guest_tables where wedding_id = :'w2_wedding'::uuid and spouses \gset
select id as sa from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'A' \gset
select id as sb from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'B' \gset
insert into ctx values ('p1', :'p1'), ('p2', :'p2'), ('sa', :'sa'), ('sb', :'sb'),
  ('ta', 'c1000000-0000-4000-8000-000000000001'), ('tb', 'c1000000-0000-4000-8000-000000000002'), ('tc', 'c1000000-0000-4000-8000-000000000003'),
  ('g1', 'd1000000-0000-4000-8000-000000000001'), ('g2', 'd1000000-0000-4000-8000-000000000002'),
  ('g3', 'd1000000-0000-4000-8000-000000000003'), ('gw', 'd1000000-0000-4000-8000-000000000004'),
  ('g4', 'd2000000-0000-4000-8000-000000000001');
select 'c1000000-0000-4000-8000-000000000001' as ta, 'c1000000-0000-4000-8000-000000000002' as tb, 'c1000000-0000-4000-8000-000000000003' as tc,
       'd1000000-0000-4000-8000-000000000001' as g1, 'd1000000-0000-4000-8000-000000000002' as g2, 'd2000000-0000-4000-8000-000000000001' as g4 \gset
select pg_temp.snap() as s0 \gset

-- ===== 1. EXECUTE and surface (anon, PUBLIC, app roles) =========================================
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('guests_set_seat', 'guests_restore_seats', 'set_seat_witnesses', 'guests_bulk', 'guests_bulk_undo',
                           'rsvp_create_links', 'rsvp_mark_presence', 'rsvp_restore_responses', 'location_estimate_counts')), 9,
  'the 3 new and the 6 rebuilt RPCs exist (the lists below are complete)');
select is((select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}') from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('guests_set_seat', 'guests_restore_seats', 'set_seat_witnesses', 'guests_bulk', 'guests_bulk_undo',
                               'rsvp_create_links', 'rsvp_mark_presence', 'rsvp_restore_responses', 'location_estimate_counts')
             and (has_function_privilege('anon', p.oid, 'execute')
                  or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0))),
  '{}'::text[], 'AC26: no new or rebuilt RPC is executable by anon or by PUBLIC');
select is((select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}') from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('guests_set_seat', 'guests_restore_seats', 'set_seat_witnesses', 'guests_bulk', 'guests_bulk_undo',
                               'rsvp_create_links', 'rsvp_mark_presence', 'rsvp_restore_responses', 'location_estimate_counts')
             and not has_function_privilege('authenticated', p.oid, 'execute')), '{}'::text[],
  'the new and rebuilt RPCs are executable by authenticated (the grants survived the rebuild)');
select is((select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}') from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('guests_set_seat', 'guests_restore_seats', 'set_seat_witnesses')
             and p.prosecdef), '{}'::text[],
  'the 3 new RPCs are SECURITY INVOKER (RLS and column grants apply)');

-- the M1 and M2 private functions: exactly 17, none executable by anyone but the owner
select is((select count(*)::int from pg_proc where pronamespace = 'private'::regnamespace and proname in (
  'bump_version_except', 'guests_backfill_seats', 'guests_first_free_seat', 'guests_a_seat', 'guest_tables_trim_seats',
  'guest_tables_guard_spouses', 'guests_guard_spouse', 'rsvp_responses_guard_spouse', 'ensure_spouses_table', 'create_spouses',
  'weddings_after_insert', 'wedding_partners_sync_spouse', 'admin_mark_spouse', 'admin_unmark_spouse')), 14,
  'the M1/M2 private functions: the 14 of the list below (a rename or a new one fails here)');
select is((select coalesce(array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text), '{}') from pg_proc p
           where p.pronamespace = 'private'::regnamespace and p.proname in (
  'bump_version_except', 'guests_backfill_seats', 'guests_first_free_seat', 'guests_a_seat', 'guest_tables_trim_seats',
  'guest_tables_guard_spouses', 'guests_guard_spouse', 'rsvp_responses_guard_spouse', 'ensure_spouses_table', 'create_spouses',
  'weddings_after_insert', 'wedding_partners_sync_spouse', 'admin_mark_spouse', 'admin_unmark_spouse')
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
       or has_function_privilege('service_role', p.oid, 'execute')
       or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0))),
  '{}'::text[], 'guards, trigger functions, helpers and the admin functions: no EXECUTE for anon, authenticated, service_role or PUBLIC');
select is((select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p
           where p.pronamespace = 'private'::regnamespace and p.proname in ('admin_mark_spouse', 'admin_unmark_spouse')
             and p.prosecdef is false), '{}'::text[], 'BR15: the admin functions are DEFINER (they run as the owner, the app roles cannot reach them)');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
           and proname ~ '^(admin_|ensure_spouses|create_spouses|guests_guard|guests_backfill|guests_first_free|guests_a_|rsvp_responses_guard|weddings_after|wedding_partners_sync)'),
  0, 'BR15: no public wrapper of an admin function or a guard (PostgREST /rpc exposes only public)');
select ok(not has_schema_privilege('anon', 'private', 'usage') and not has_schema_privilege('authenticated', 'private', 'usage')
          and not has_schema_privilege('service_role', 'private', 'usage'),
  'private: no USAGE for anon, authenticated or service_role (so not exposed through the API)');
select is((select count(*)::int from pg_class c where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'f')
           and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))), 0,
  'private: no table readable by anon or authenticated');

-- calling them for real, with every role: a refusal on the schema, not a wrong answer
select is(pg_temp.x('anon', $$select private.admin_mark_spouse('{g1}'::uuid, 'A', '{w1}'::uuid)$$), 'ERR 42501', 'BR15: anon cannot call admin_mark_spouse');
select is(pg_temp.x('owner', $$select private.admin_mark_spouse('{g1}'::uuid, 'A', '{w1}'::uuid)$$), 'ERR 42501', 'BR15: a partner cannot call admin_mark_spouse');
select is(pg_temp.x('mw', $$select private.admin_unmark_spouse('{}'::jsonb, '{w1}'::uuid)$$), 'ERR 42501', 'BR15: a multi-wedding partner cannot call admin_unmark_spouse');
select is(pg_temp.x('svc', $$select private.admin_mark_spouse('{g1}'::uuid, 'A', '{w1}'::uuid)$$), 'ERR 42501', 'BR15: service_role cannot call admin_mark_spouse');
select is(pg_temp.x('svc', $$select private.admin_unmark_spouse('{}'::jsonb, '{w1}'::uuid)$$), 'ERR 42501', 'BR15: service_role cannot call admin_unmark_spouse');
select is(pg_temp.x('owner', $$select private.create_spouses('{w1}'::uuid)$$), 'ERR 42501', 'a partner cannot call create_spouses (it would add spouses to a wedding)');
select is(pg_temp.x('owner', $$select private.ensure_spouses_table('{w1}'::uuid)$$), 'ERR 42501', 'a partner cannot call ensure_spouses_table');
select is(pg_temp.x('anon', $$select private.guests_backfill_seats('{w1}'::uuid)$$), 'ERR 42501', 'anon cannot call guests_backfill_seats');
select is(pg_temp.x('owner', $$select private.guests_first_free_seat('{ta}'::uuid, null, 4, 1)$$), 'ERR 42501', 'a partner cannot call guests_first_free_seat');
select is(pg_temp.x('owner', $$select private.guests_guard_spouse()$$), 'ERR 42501', 'a partner cannot call a guard directly');
select is(pg_temp.x('mw', $$select private.rsvp_responses_guard_spouse()$$), 'ERR 42501', 'a multi-wedding partner cannot call a guard directly');
select is(pg_temp.x('anon', $$select * from private.role_permissions$$), 'ERR 42501', 'anon cannot read the private tables');

-- ===== 2. guests_set_seat (AC26, SEC-5, SEC-7): the matrix ==========================================
select is(pg_temp.x('anon', $$select public.guests_set_seat('{g1}', '{ta}', 3, null)$$), 'ERR 42501', 'AC26: guests_set_seat: anon refused (no EXECUTE)');
select is(pg_temp.x('stranger', $$select public.guests_set_seat('{g1}', '{ta}', 3, null)$$), 'ERR P0001', 'AC26: guests_set_seat: a user with no wedding does not see the person (invalid_target)');
select is(pg_temp.x('fam', $$select public.guests_set_seat('{g1}', '{ta}', 3, null)$$), 'ERR P0001', 'AC26: guests_set_seat: family has no guests area (invalid_target)');
select is(pg_temp.x('other', $$select public.guests_set_seat('{g1}', '{ta}', 3, null)$$), 'ERR P0001', 'AC26: guests_set_seat: another wedding''s person is invisible (invalid_target)');
select is(pg_temp.x('other', $$select public.guests_set_seat('{g4}', '{ta}', 3, null)$$), 'ERR 42501', 'AC26: guests_set_seat: own person to ANOTHER wedding''s table (forbidden)');
select is(pg_temp.x('other', $$select public.guests_set_seat('{g4}', '{ta}', 1, '{g1}')$$), 'ERR 42501', 'AC26: guests_set_seat: another wedding''s table with a guessed occupant (forbidden, no oracle)');
select is(pg_temp.x('ro', $$select public.guests_set_seat('{g1}', '{ta}', 3, null)$$), 'ERR 42501', 'AC12/SEC-5: guests_set_seat: read-only member refused (forbidden)');
select is(pg_temp.x('ro', $$select public.guests_set_seat('{g1}', '{ta}', 2, '{g2}')$$), 'ERR 42501', 'AC12/SEC-5: guests_set_seat: read-only member cannot swap either');
select is(pg_temp.x('mw', $$select public.guests_set_seat('{g1}', '{tc}', 3, null)$$), 'ERR 42501', 'SEC-5: guests_set_seat: multi-wedding user, W1 person to a W2 table (forbidden)');
select is(pg_temp.x('mw', $$select public.guests_set_seat('{g4}', '{ta}', 3, null)$$), 'ERR 42501', 'SEC-5: guests_set_seat: multi-wedding user, W2 person to a W1 table (forbidden)');
select is(pg_temp.x('mw', $$select public.guests_set_seat('{g1}', '{tc}', 1, '{g4}')$$), 'ERR 42501', 'SEC-5: guests_set_seat: multi-wedding user cannot swap a W1 person with a W2 occupant');
select is(pg_temp.x('owner', $$select public.guests_set_seat('{sa}', '{ta}', 3, null)$$), 'ERR P0001', 'SEC-7: guests_set_seat: a spouse cannot leave the wedding-party table (spouse_locked)');
select is(pg_temp.q('owner', $$select public.guests_set_seat('{sa}', '{ta}', 3, null)$$), 'ERR P0001 spouse_locked', 'SEC-7: ... with the stable code spouse_locked');
select is(pg_temp.x('owner', $$select public.guests_set_seat('{g1}', '{ta}', 2, null)$$), 'ERR P0001', 'AC26: guests_set_seat: occupied seat without the expected occupant (seat_taken)');
select is(pg_temp.x('owner', $$select public.guests_set_seat('{g1}', '{ta}', 5, null)$$), 'ERR P0001', 'AC26: guests_set_seat: seat above the capacity (seat_out_of_range)');
select is(pg_temp.x('owner', $$select public.guests_set_seat('{g1}', '{ta}', 0, null)$$), 'ERR P0001', 'AC26: guests_set_seat: seat 0 (seat_out_of_range)');
select is(pg_temp.snap(), :'s0', 'AC26/SEC-5: every refusal above left every person and table untouched');
select is(pg_temp.x('mw', $$select public.guests_set_seat('{g1}', '{ta}', 3, null)$$), 'ok:1', 'SEC-5 control: the same multi-wedding user CAN seat a W1 person at a W1 table');
select is(pg_temp.x('owner', $$select public.guests_set_seat('{g1}', '{ta}', 2, '{g2}')$$), 'ok:1', 'AC26 control: the owner swaps with the expected occupant');

-- ===== 3. guests_restore_seats (Annulla): same matrix, SEC-5 =======================================
select pg_temp.snap() as s1 \gset
select is(pg_temp.x('anon', $$select public.guests_restore_seats('[]'::jsonb)$$), 'ERR 42501', 'AC26: guests_restore_seats: anon refused (no EXECUTE)');
select is(pg_temp.q('stranger', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{tb}","seat":1}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: a user with no wedding restores nothing (RLS hides the person)');
select is(pg_temp.q('fam', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{tb}","seat":1}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: family restores nothing');
select is(pg_temp.q('other', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{tb}","seat":1},{"id":"{g3}","table_id":null,"seat":null}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: another wedding''s people are not touched');
select is(pg_temp.q('other', $$select public.guests_restore_seats('[{"id":"{g4}","table_id":"{ta}","seat":1}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: own person, another wedding''s table: skipped');
select is(pg_temp.x('ro', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{tb}","seat":1}]'::jsonb)$$), 'ERR 42501', 'AC12/SEC-5: guests_restore_seats: a read-only member can see the person but not lock it (forbidden)');
select is(pg_temp.x('ro', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":null,"seat":null},{"id":"{g4}","table_id":null,"seat":null}]'::jsonb)$$), 'ERR 42501', 'AC12/SEC-5: guests_restore_seats: read-only, with a hidden person in the array too (forbidden)');
select is(pg_temp.q('mw', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{tc}","seat":1}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: multi-wedding user, W1 person back to a W2 table: skipped');
select is(pg_temp.q('mw', $$select public.guests_restore_seats('[{"id":"{g4}","table_id":"{ta}","seat":3}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: multi-wedding user, W2 person back to a W1 table: skipped');
select is(pg_temp.q('mw', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{tc}","seat":1},{"id":"{g4}","table_id":"{ta}","seat":3}]'::jsonb)::text$$), '{"restored": 0}', 'SEC-5: guests_restore_seats: a whole array of crossed ids restores nothing');
select is(pg_temp.snap(), :'s1', 'SEC-5: no crossed or refused undo changed a person or a table');
select is(pg_temp.x('owner', $$select public.guests_restore_seats('{"id":"{g1}"}'::jsonb)$$), 'ERR P0001', 'guests_restore_seats: not an array (invalid_previous)');
select is(pg_temp.x('owner', $$select public.guests_restore_seats('[{"id":"not-a-uuid","table_id":null,"seat":null}]'::jsonb)$$), 'ERR P0001', 'guests_restore_seats: a bad id (invalid_previous)');
select is(pg_temp.x('owner', $$select public.guests_restore_seats('[{"id":"{sa}","table_id":"{ta}","seat":3}]'::jsonb)$$), 'ERR P0001', 'SEC-7: guests_restore_seats: a spouse in the undo aborts it with spouse_locked');
select is(pg_temp.snap(), :'s1', 'SEC-7: ... and nothing of it stays');
select is(pg_temp.q('owner', $$select public.guests_restore_seats('[{"id":"{g1}","table_id":"{ta}","seat":2},{"id":"{g2}","table_id":"{ta}","seat":3}]'::jsonb)::text$$), '{"restored": 2}', 'AC26 control: the owner restores a real undo');

-- ===== 4. set_seat_witnesses (AC18, AC19) ==========================================================
select pg_temp.snap() as s2 \gset
select is(pg_temp.x('anon', $$select public.set_seat_witnesses('{p1}', true, '{}')$$), 'ERR 42501', 'AC18: set_seat_witnesses: anon refused (no EXECUTE)');
select is(pg_temp.x('stranger', $$select public.set_seat_witnesses('{p1}', true, '{}')$$), 'ERR P0001', 'AC18: set_seat_witnesses: a user with no wedding does not see the table (invalid_target)');
select is(pg_temp.x('fam', $$select public.set_seat_witnesses('{p1}', true, '{"{gw}"}')$$), 'ERR P0001', 'AC18: set_seat_witnesses: family does not see the table (invalid_target)');
select is(pg_temp.x('other', $$select public.set_seat_witnesses('{p1}', true, '{"{gw}"}')$$), 'ERR P0001', 'AC18: set_seat_witnesses: another wedding''s table is invisible (invalid_target)');
select is(pg_temp.x('ro', $$select public.set_seat_witnesses('{p1}', true, '{}')$$), 'ERR 42501', 'AC12: set_seat_witnesses: read-only member cannot switch the table on (forbidden)');
select is(pg_temp.x('ro', $$select public.set_seat_witnesses('{p1}', true, '{"{gw}"}')$$), 'ERR 42501', 'AC12: set_seat_witnesses: read-only member cannot move a witness (forbidden)');
select is(pg_temp.x('ro', $$select public.set_seat_witnesses('{p1}', false, '{}')$$), 'ERR 42501', 'AC12: set_seat_witnesses: read-only member cannot switch it off (forbidden)');
select is(pg_temp.x('owner', $$select public.set_seat_witnesses('{ta}', true, '{}')$$), 'ERR P0001', 'AC18: set_seat_witnesses: a table that is not the wedding-party one (not_spouses_table)');
select is(pg_temp.x('owner', $$select public.set_seat_witnesses(null, true, '{}')$$), 'ERR P0001', 'set_seat_witnesses: null table (invalid_target)');
select is(pg_temp.x('owner', $$select public.set_seat_witnesses('{p1}', null, '{}')$$), 'ERR P0001', 'set_seat_witnesses: null switch (invalid_target)');
select is(pg_temp.snap(), :'s2', 'AC18/AC12: every refusal above left every person and table untouched');
select is(pg_temp.q('mw', $$select (public.set_seat_witnesses('{p1}', true, '{"{g4}"}') ->> 'changed')$$), '0', 'SEC-5: set_seat_witnesses: multi-wedding user cannot pull a W2 witness to the W1 table');
select is((select table_id::text from public.guests where id = :'g4'::uuid), :'tc', 'SEC-5: ... the W2 witness is still at its own table');
select is(pg_temp.q('mw', $$select (public.set_seat_witnesses('{p1}', true, '{"{g4}","{sa}"}') ->> 'changed')$$), '0', 'AC17: a spouse in the list of people to move is ignored (not a witness to move)');
select is((select table_id::text from public.guests where id = :'sa'::uuid), (select table_id::text from public.guests where id = :'sb'::uuid), 'AC17: ... and both spouses are still at the party table');
select is(pg_temp.q('owner', $$select (public.set_seat_witnesses('{p1}', true, '{"{gw}"}') ->> 'changed')$$), '1', 'AC18 control: the owner moves its own witness (the switch was already on from the multi-wedding user: same wedding)');
select is(pg_temp.x('other', $$select public.set_seat_witnesses('{p2}', true, '{"{g4}"}')$$), 'ok:1', 'AC18 control: another wedding''s owner uses its own table');

-- ===== 5. Columns that are not granted (AC26, ARC-13) ==============================================
select is((select count(*)::int from information_schema.column_privileges where grantee in ('anon', 'authenticated', 'PUBLIC')
           and table_schema = 'public' and ((table_name = 'guests' and column_name = 'spouse')
                                           or (table_name = 'guest_tables' and column_name = 'spouses'))
           and privilege_type in ('INSERT', 'UPDATE')), 0, 'ARC-13: guests.spouse and guest_tables.spouses have no INSERT or UPDATE grant (catalog)');
select ok(has_column_privilege('authenticated', 'public.guests', 'witness', 'insert') and has_column_privilege('authenticated', 'public.guests', 'witness', 'update')
          and has_column_privilege('authenticated', 'public.guest_tables', 'seat_witnesses', 'update')
          and not has_column_privilege('authenticated', 'public.guest_tables', 'seat_witnesses', 'insert'),
  'AC18: witness is insertable and updatable, seat_witnesses only updatable (catalog)');
select ok(not has_column_privilege('anon', 'public.guests', 'witness', 'update') and not has_column_privilege('anon', 'public.guest_tables', 'seat_witnesses', 'update')
          and not has_column_privilege('anon', 'public.guests', 'witness', 'insert'), 'anon: no write grant on the M2 columns');
select is(pg_temp.x('owner', $$update public.guests set spouse = 'A' where id = '{g1}'$$), 'ERR 42501', 'ARC-13: a partner cannot make a person a spouse (UPDATE spouse)');
select is(pg_temp.x('owner', $$update public.guests set spouse = null where id = '{sa}'$$), 'ERR 42501', 'ARC-13: a partner cannot unmake a spouse (UPDATE spouse)');
select is(pg_temp.x('mw', $$update public.guests set spouse = 'B' where id = '{g1}'$$), 'ERR 42501', 'ARC-13: nor a multi-wedding partner');
select is(pg_temp.x('owner', $$insert into public.guests (wedding_id, first_name, spouse) values ('{w1}', 'Zzsentinelnuovo', 'A')$$), 'ERR 42501', 'ARC-13: nor insert a person with spouse');
select is(pg_temp.x('owner', $$update public.guest_tables set spouses = true where id = '{ta}'$$), 'ERR 42501', 'AC26: a partner cannot make a table the wedding-party one (UPDATE spouses)');
select is(pg_temp.x('owner', $$update public.guest_tables set spouses = false where id = '{p1}'$$), 'ERR 42501', 'AC26: nor unmake it (UPDATE spouses)');
select is(pg_temp.x('owner', $$insert into public.guest_tables (wedding_id, name, spouses) values ('{w1}', 'Secondo sposi', true)$$), 'ERR 42501', 'AC26: nor insert a second wedding-party table through the API');
select is(pg_temp.x('owner', $$insert into public.guest_tables (wedding_id, name, seat_witnesses) values ('{w1}', 'Tx', true)$$), 'ERR 42501', 'seat_witnesses is not insertable');
select is(pg_temp.x('anon', $$update public.guests set witness = true where id = '{g1}'$$), 'ERR 42501', 'anon cannot write witness');
select is(pg_temp.x('owner', $$update public.guests set witness = true where id = '{g2}'$$), 'ok:1', 'AC18: a partner can set witness (granted column)');
select is(pg_temp.x('owner', $$insert into public.guests (wedding_id, first_name, witness) values ('{w1}', 'Zzsentinelte', true)$$), 'ok:1', 'AC18: a partner can insert a witness');
select is(pg_temp.x('owner', $$update public.guest_tables set seat_witnesses = true where id = '{p1}'$$), 'ok:1', 'AC18: a partner can switch seat_witnesses on the party table (granted column)');
select is(pg_temp.x('owner', $$update public.guest_tables set seat_witnesses = true where id = '{ta}'$$), 'ERR 23514', 'AC18: seat_witnesses on a table that is not the party one is a check violation');
select is(pg_temp.x('other', $$update public.guests set witness = true where id = '{g1}'$$), 'ok:0', 'AC12: another wedding cannot set witness (RLS filters the row)');
select is(pg_temp.x('other', $$update public.guest_tables set seat_witnesses = false where id = '{p1}'$$), 'ok:0', 'AC12: another wedding cannot switch seat_witnesses (RLS)');
select is(pg_temp.x('ro', $$update public.guests set witness = true where id = '{g3}'$$), 'ok:0', 'AC12: read-only cannot set witness (RLS)');
select is(pg_temp.x('ro', $$update public.guests set seat = 3 where id = '{g3}'$$), 'ok:0', 'AC12: read-only cannot set seat (RLS)');
select is(pg_temp.x('ro', $$update public.guest_tables set pos_x = 1, pos_y = 1 where id = '{ta}'$$), 'ok:0', 'AC12: read-only cannot move a table (RLS)');
select is(pg_temp.x('ro', $$update public.guest_tables set seat_witnesses = false where id = '{p1}'$$), 'ok:0', 'AC12: read-only cannot switch seat_witnesses (RLS)');
select is(pg_temp.x('ro', $$insert into public.guest_tables (wedding_id, name, pos_x, pos_y, shape) values ('{w1}', 'Zz', 1, 1, 'rect_v')$$), 'ERR 42501', 'AC12: read-only cannot create a table (RLS)');
select is(pg_temp.q('ro', $$select count(*)::text from public.guests where wedding_id = '{w1}' and (spouse is not null or table_id is not null)$$), '6', 'AC12: read-only still SEES spouses, tables and seats (g1, g2, g3, the moved witness and the 2 spouses)');
select is(pg_temp.q('other', $$select count(*)::text from public.guests where wedding_id = '{w1}'$$), '0', 'AC12: another wedding sees no person of W1, spouses included');
select is(pg_temp.q('anon', $$select count(*)::text from public.guests$$), 'ERR 42501 permission denied for table guests', 'anon cannot read guests at all');

-- ===== 6. Guards seen by the app (AC26): stable codes ==============================================
select pg_temp.snap() as s3 \gset
select is(pg_temp.x('owner', $$update public.guests set first_name = 'Zzsentinelmodificato' where id = '{sa}'$$, true), 'ERR P0001 spouse_locked', 'AC26: a spouse''s name cannot be edited by hand (spouse_locked)');
select is(pg_temp.x('owner', $$update public.guests set deleted_at = now() where id = '{sa}'$$, true), 'ERR P0001 spouse_locked', 'AC26: a spouse cannot be deleted (spouse_locked)');
select is(pg_temp.x('owner', $$update public.guests set table_id = '{ta}' where id = '{sb}'$$, true), 'ERR P0001 spouse_locked', 'AC26: a spouse cannot go to another table (spouse_locked)');
select is(pg_temp.x('owner', $$update public.guests set table_id = null where id = '{sb}'$$, true), 'ERR P0001 spouse_locked', 'AC26: a spouse cannot leave the table (spouse_locked)');
select is(pg_temp.x('owner', $$update public.guests set witness = true where id = '{sa}'$$), 'ERR P0001', 'AC26: a spouse cannot be a witness (guard, before the check)');
select is(pg_temp.x('owner', $$update public.guests set category = 'child' where id = '{sa}'$$), 'ERR P0001', 'AC26: a spouse stays an adult');
insert into public.guest_groups (id, wedding_id, name) values ('e1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Zzsentinelgruppo');
select is(pg_temp.x('owner', $$update public.guests set group_id = 'e1000000-0000-4000-8000-000000000001' where id = '{sa}'$$), 'ERR P0001', 'AC26: a spouse cannot be put in a group (spouse_locked)');
select is(pg_temp.x('owner', $$update public.guest_tables set deleted_at = now() where id = '{p1}'$$, true), 'ERR P0001 spouses_table_locked', 'AC26: the party table cannot be deleted (spouses_table_locked)');
select is(pg_temp.x('owner', $$update public.rsvp_responses set status = 'no' where id = '{sa}'$$), 'ERR 42501', 'AC26: a spouse''s answer is not writable by the app at all (no grant)');
select is(pg_temp.x('owner', $$delete from public.guests where id = '{sa}'$$), 'ok:0', 'AC26: a spouse is not hard-deletable (RLS: only soft-deleted rows)');
select is(pg_temp.snap(), :'s3', 'AC26: every guard refusal left the data untouched');
reset role;
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, spouses) values (%L, 'Secondo', true)$$, :'w1_wedding'::uuid), '23505', null, 'AC26: a second wedding-party table is refused even for the table owner (unique)');
select throws_ok(format($$delete from public.guest_tables where id = %L$$, :'p1'), 'P0001', 'spouses_table_locked', 'AC26: the party table cannot be hard-deleted even by the owner of the table');
select throws_ok(format($$update public.rsvp_responses set status = 'no' where id = %L$$, :'sa'), 'P0001', 'spouse_presence_locked', 'AC26: a spouse''s answer cannot become "no" even for the owner of the table (spouse_presence_locked)');
select throws_ok(format($$delete from public.guests where id = %L$$, :'sa'), 'P0001', 'spouse_locked', 'AC26: a spouse cannot be hard-deleted even by the owner of the table (spouse_locked)');
select is(coalesce(current_setting('r2y.spouse_admin', true), 'off') || coalesce(current_setting('r2y.spouse_sync', true), 'off'), 'offoff', 'the spouse flags are off after all of the above');

-- No function an app role can execute may switch the guard flags on (they are plain GUCs: only SQL with
-- set_config could, and PostgREST offers no way to run it)
select is((select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}') from pg_proc p
           where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
             and p.prosrc ~ 'spouse_admin|spouse_sync' and p.proname not in ('admin_mark_spouse', 'admin_unmark_spouse', 'wedding_partners_sync_spouse',
               'guests_guard_spouse', 'rsvp_responses_guard_spouse', 'bump_version', 'bump_version_except', 'guests_a_seat', 'create_spouses')), '{}'::text[],
  'BR15: no other function reads or sets r2y.spouse_admin / r2y.spouse_sync (the list of users of the flags is closed)');
select is((select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}') from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prosrc ~ 'set_config\(''r2y\.spouse_(admin|sync)'''), '{}'::text[],
  'BR15: no public (API) function sets the spouse flags');

-- ===== 7. The one-off admin functions, as the owner (BR15): behaviour, not only access =============
select * from tests.existing_wedding('sx4') \gset w4_
insert into public.guests (id, wedding_id, first_name, last_name, notes, email) values
  ('d4000000-0000-4000-8000-000000000001', :'w4_wedding'::uuid, 'Zzsentinelsposo', 'Prova', 'Zzsentinelnota', 'zzsentinel4@example.test'),
  ('d4000000-0000-4000-8000-000000000002', :'w4_wedding'::uuid, 'Zzsentinelsposa', 'Prova', null, null);
insert into ctx values ('w4', :'w4_wedding'), ('e1', 'd4000000-0000-4000-8000-000000000001'), ('e2', 'd4000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.guests where wedding_id = :'w4_wedding'::uuid and spouse is not null), 0, 'AC28/BR15: an existing wedding has no spouse (the app never creates one)');
select is((select count(*)::int from public.guest_tables where wedding_id = :'w4_wedding'::uuid and spouses), 1, 'AC28: ... but it has the wedding-party table');
select lives_ok($$select private.admin_mark_spouse('d4000000-0000-4000-8000-000000000001'::uuid, 'A', (select v::uuid from ctx where k = 'w4'))$$, 'BR15: the admin function marks the first spouse');
select is((select spouse from public.guests where id = 'd4000000-0000-4000-8000-000000000001'), 'A', 'BR15: ... it is spouse A');
select is(private.admin_mark_spouse('d4000000-0000-4000-8000-000000000001'::uuid, 'A', (select v::uuid from ctx where k = 'w4'))::text, '{"unchanged": true}', 'BR15: idempotent (second call changes nothing)');
select throws_ok($$select private.admin_mark_spouse('d4000000-0000-4000-8000-000000000002'::uuid, 'A', (select v::uuid from ctx where k = 'w4'))$$, 'P0001', 'spouse_slot_taken', 'BR15: the slot of A is taken (spouse_slot_taken)');
select throws_ok($$select private.admin_mark_spouse('d4000000-0000-4000-8000-000000000002'::uuid, 'B', (select v::uuid from ctx where k = 'w1'))$$, 'P0001', 'guest_not_found', 'BR15: a person of ANOTHER wedding is refused when the wedding is given (guest_not_found)');
select throws_ok($$select private.admin_mark_spouse('d4000000-0000-4000-8000-000000000002'::uuid, 'C', (select v::uuid from ctx where k = 'w4'))$$, 'P0001', 'invalid_slot', 'BR15: a slot other than A/B is refused (invalid_slot)');
select is((select count(*)::int from public.guests where wedding_id = :'w1_wedding'::uuid and spouse is not null), 2, 'BR15: the other weddings are not touched: W1 still has its 2 spouses');
select ok(private.admin_mark_spouse('d4000000-0000-4000-8000-000000000002'::uuid, 'B', (select v::uuid from ctx where k = 'w4'))::text !~* 'zzsentinel','BR15: the `previous` of the admin function holds no name, note or contact');

-- ===== 8. The audit holds no names (AC27) ==========================================================
-- Everything above ran with sentinel values in names, notes, phone, email and group names. The partner names
-- are synced into the spouses (spouse_sync) as the last step.
update public.guest_tables set pos_x = 10, pos_y = 5, shape = 'rect_v' where id = :'ta'::uuid;
update public.wedding_partners set first_name = 'Zzsentinelpartner', last_name = 'Zzsentinelcognome' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
select is((select string_agg(table_name || op || coalesce(new_data::text,old_data::text), E'\n') from public.audit_log where table_name <> 'wedding_partners' and to_jsonb(audit_log)::text ~* 'zzsentinel'), null, 'AC27: no audit row of guests, groups, tables, answers or links holds a sentinel value (names, notes, phone, email, group names; wedding_partners, a table of R-01 that audits its own names, is out of scope)');
select ok((select first_name from public.guests where id = :'sa'::uuid) = 'Zzsentinelpartner', 'AC27 control: the sentinel DID reach the spouse (the previous test is not vacuous)');
select ok(exists (select 1 from public.audit_log where table_name = 'guests' and row_id = :'g1' and op = 'UPDATE' and new_data ? 'seat' and new_data ? 'table_id'), 'AC27: a seat change is audited as structural data');
select ok(exists (select 1 from public.audit_log where table_name = 'guests' and row_id = :'g2' and new_data ->> 'witness' = 'true'), 'AC27: the witness flag is audited');
select ok(exists (select 1 from public.audit_log where table_name = 'guests' and row_id = :'sa' and new_data ->> 'spouse' = 'A'), 'AC27: the spouse mark is audited');
select ok(exists (select 1 from public.audit_log where table_name = 'guest_tables' and row_id = :'ta' and new_data ->> 'pos_x' = '10' and new_data ->> 'shape' = 'rect_v'), 'AC27: position and shape are audited');
select ok(exists (select 1 from public.audit_log where table_name = 'guest_tables' and row_id = :'p1' and new_data ->> 'seat_witnesses' = 'true'), 'AC27: seat_witnesses is audited');
select is((select array_agg(k order by k) from (select distinct jsonb_object_keys(new_data) k from public.audit_log where table_name = 'guests') s),
  array['category', 'created_at', 'created_by', 'deleted_at', 'deleted_by', 'group_id', 'id', 'import_batch_id', 'party_only', 'seat', 'side', 'spouse',
        'table_id', 'updated_at', 'updated_by', 'version', 'wedding_id', 'witness']::text[],
  'AC27: the keys of the guests audit rows are exactly the structural allowlist (no name, note, phone, email)');
select is((select array_agg(k order by k) from (select distinct jsonb_object_keys(new_data) k from public.audit_log where table_name = 'guest_tables') s),
  array['capacity', 'created_at', 'created_by', 'deleted_at', 'deleted_by', 'id', 'pos_x', 'pos_y', 'seat_witnesses', 'shape', 'spouses',
        'updated_at', 'updated_by', 'version', 'wedding_id']::text[],
  'AC27: the keys of the guest_tables audit rows are exactly the structural allowlist (no table name)');
select is((select count(*)::int from public.audit_log where table_name = 'guests' and old_data is not null and old_data ?| array['first_name', 'last_name', 'notes', 'phone', 'email']), 0, 'AC27: old_data holds no personal column either');
select is(coalesce(current_setting('r2y.spouse_admin', true), 'off') || coalesce(current_setting('r2y.spouse_sync', true), 'off') || coalesce(current_setting('r2y.seat_mode', true), 'off'), 'offoffoff', 'every flag is off again after the admin calls and the name sync');

select * from finish();
rollback;
