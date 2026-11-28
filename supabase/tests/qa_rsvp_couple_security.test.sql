-- QA (T20, QA-26) FEAT-2026-005 / PR2: independent security matrix of the 5 couple RPCs of
-- 20261204100000_rsvp_couple.sql: rsvp_set_response, rsvp_mark_presence, rsvp_restore_responses,
-- rsvp_set_deadline, rsvp_dismiss_date_notice (plan "Solution -> PR2", ADR-0004, f2-qa QA-26).
-- Written from the CONTRACTS, independent of the developer's rsvp_couple.test.sql. HTTP twin:
-- tests/acceptance/rsvp.couple-api.test.ts. All data is FAKE (@example.test).
--
-- Roles (7): anon, authenticated without a wedding (stranger), read-only member (planner + a
-- guests/read row added inside this transaction), family, planner (no rows), partner of ANOTHER
-- wedding, partner of W1 (the only role with guests/write).
-- Contracts (confirmed by the migration, code-4 REV-53):
--  * `left` / `skipped` are COUNTS (no ids, hence no oracle); token = the `updated_at` text;
--  * invalid restore items raise P0001 `invalid_items`; the first deadline passes a null expected
--    version (:ver0, read as "never set" = deadline_version 0).
-- Inside one transaction now() is constant, so "stale" tokens are explicit old instants and the
-- "flag leaked" probe compares against fixtures with an old answered_at / source 'couple'.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
\set ver0 null
select plan(124);

-- ---------------------------------------------------------------------------------------------
-- Helpers (owner only: call them after :su)
-- ---------------------------------------------------------------------------------------------
-- an answer written exactly as given: only the restore flag lets the trigger keep source/answered_at
create function pg_temp.seed(p_id uuid, p_w uuid, p_status text, p_diet text[], p_source text, p_at timestamptz)
returns void language plpgsql as $$
begin
  perform set_config('r2y.rsvp_restore', 'on', true);
  insert into public.rsvp_responses (id, wedding_id, status, diet, source, answered_at) values (p_id, p_w, p_status, p_diet, p_source, p_at);
  perform set_config('r2y.rsvp_restore', 'off', true);
end $$;
-- put the probe row back to (yes, couple, 2026-01-01) and the flag off
create function pg_temp.forge(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('r2y.rsvp_restore', 'on', true);
  update public.rsvp_responses set status = 'yes', diet = '{}', diet_note = null, source = 'couple', answered_at = '2026-01-01 00:00+00' where id = p_id;
  perform set_config('r2y.rsvp_restore', 'off', true);
end $$;
-- a plain write by the owner (auth.uid() null): the trigger must stamp 'guest' and now(). If the flag
-- had leaked as 'on' it would keep 'couple' and the old date instead.
create function pg_temp.probe(p_id uuid) returns text language plpgsql as $$
declare r text;
begin
  update public.rsvp_responses set status = case status when 'yes' then 'no' else 'yes' end where id = p_id;
  select source || ':' || (answered_at = now())::text into r from public.rsvp_responses where id = p_id;
  return r;
end $$;
-- fingerprint of the rows of the two tables (whole tables or one wedding)
create function pg_temp.snap(p_w uuid default null) returns text language plpgsql as $$
declare a text; b text;
begin
  select md5(coalesce(string_agg(r::text, '|' order by r.id), '')) into a from public.rsvp_responses r where p_w is null or r.wedding_id = p_w;
  select md5(coalesce(string_agg(s::text, '|' order by s.wedding_id), '')) into b from public.rsvp_settings s where p_w is null or s.wedding_id = p_w;
  return a || b;
end $$;
create function pg_temp.flag_off() returns boolean language sql as
  $$ select coalesce(current_setting('r2y.rsvp_restore', true), '') is distinct from 'on' $$;
-- the same call for every role: dummy but well-formed arguments aimed at a W1 person
create temp table qc_calls (fn text, args text);

-- ---------------------------------------------------------------------------------------------
-- Fixtures: W1 (partner = founder), W2, stranger, family, planner, read-only planner
-- ---------------------------------------------------------------------------------------------
select * from tests.make_wedding('qc1') \gset w1_
select * from tests.make_wedding('qc2') \gset w2_
select tests.make_user('qc.stranger@example.test') as stranger \gset
select tests.make_user('qc.family@example.test') as fam \gset
select tests.make_user('qc.planner@example.test') as plan_user \gset
select tests.make_user('qc.readonly@example.test') as ro \gset
insert into public.memberships (wedding_id, user_id, role) values
  (:'w1_wedding'::uuid, :'fam'::uuid, 'family'),
  (:'w1_wedding'::uuid, :'plan_user'::uuid, 'planner'),
  (:'w1_wedding'::uuid, :'ro'::uuid, 'planner');

select 'c7000000-0000-4000-8000-000000000001'::uuid as g1, 'c7000000-0000-4000-8000-000000000002'::uuid as g2,
  'c7000000-0000-4000-8000-000000000003'::uuid as g3, 'c7000000-0000-4000-8000-000000000004'::uuid as g4,
  'c7000000-0000-4000-8000-000000000005'::uuid as gdel, 'c7000000-0000-4000-8000-000000000006'::uuid as gp,
  'c7000000-0000-4000-8000-000000000009'::uuid as gw2, 'c7000000-0000-4000-8000-0000000000ff'::uuid as gnone \gset
insert into public.guests (id, wedding_id, first_name) values
  (:'g1', :'w1_wedding'::uuid, 'Uno'), (:'g2', :'w1_wedding'::uuid, 'Due'), (:'g3', :'w1_wedding'::uuid, 'Tre'),
  (:'g4', :'w1_wedding'::uuid, 'Quattro'), (:'gdel', :'w1_wedding'::uuid, 'Eliminato'), (:'gp', :'w1_wedding'::uuid, 'Sonda'),
  (:'gw2', :'w2_wedding'::uuid, 'AltroMatrimonio');
update public.guests set deleted_at = now() where id = :'gdel';
select pg_temp.seed(:'g1', :'w1_wedding'::uuid, 'yes', '{vegan}', 'guest', '2026-01-01 00:00+00');
select pg_temp.seed(:'g2', :'w1_wedding'::uuid, 'no', '{}', 'guest', '2026-01-01 00:00+00');
select pg_temp.seed(:'g4', :'w1_wedding'::uuid, 'yes', '{}', 'couple', '2026-01-01 00:00+00');
select pg_temp.seed(:'gp', :'w1_wedding'::uuid, 'yes', '{}', 'couple', '2026-01-01 00:00+00');
select pg_temp.seed(:'gw2', :'w2_wedding'::uuid, 'yes', '{}', 'guest', '2026-01-01 00:00+00');
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash)
  values ('d7000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, :'g4', extensions.digest('qc-g4', 'sha256'));
select updated_at::text as t1 from public.rsvp_responses where id = :'g1' \gset
select updated_at::text as t2 from public.rsvp_responses where id = :'g2' \gset

insert into qc_calls values
  ('rsvp_set_response', format('%L::uuid, ''yes'', ''{}''::text[], null, null::timestamptz', :'g1')),
  ('rsvp_mark_presence', format('array[%L]::uuid[], ''yes''', :'g1')),
  ('rsvp_restore_responses', format('jsonb_build_array(jsonb_build_object(''id'', %L, ''token'', null, ''previous'', null))', :'g1')),
  ('rsvp_set_deadline', 'current_date + 60, null::int, null::timestamptz'),
  ('rsvp_dismiss_date_notice', 'now()');
grant select on qc_calls to public;

-- ===== 1. Catalog: privileges, SECURITY DEFINER, fixed search_path, no write grant ==============
select is(to_regprocedure(f.sig) is not null, true, 'exists: ' || f.sig)
  from (values ('public.rsvp_set_response(uuid,text,text[],text,timestamptz)'), ('public.rsvp_mark_presence(uuid[],text)'),
    ('public.rsvp_restore_responses(jsonb)'), ('public.rsvp_set_deadline(date,integer,timestamptz)'),
    ('public.rsvp_dismiss_date_notice(timestamptz)')) f (sig);
create temp table qc_sigs as select f.sig from (values ('public.rsvp_set_response(uuid,text,text[],text,timestamptz)'), ('public.rsvp_mark_presence(uuid[],text)'),
    ('public.rsvp_restore_responses(jsonb)'), ('public.rsvp_set_deadline(date,integer,timestamptz)'),
    ('public.rsvp_dismiss_date_notice(timestamptz)')) f (sig);
select is((select p.prosecdef from pg_proc p where p.oid = to_regprocedure(sig)), true, 'SECURITY DEFINER: ' || sig) from qc_sigs;
select ok(coalesce((select p.proconfig from pg_proc p where p.oid = to_regprocedure(sig)) @> array['search_path=pg_catalog, pg_temp'], false), 'search_path fixed: ' || sig) from qc_sigs;
select is(has_function_privilege('anon', to_regprocedure(sig), 'execute'), false, 'anon cannot EXECUTE ' || sig) from qc_sigs;
select is(has_function_privilege('authenticated', to_regprocedure(sig), 'execute'), true, 'authenticated can EXECUTE ' || sig) from qc_sigs;
select is((select count(*)::int from pg_proc p, aclexplode(p.proacl) a where p.oid = to_regprocedure(sig) and a.grantee = 0), 0, 'no PUBLIC grant: ' || sig) from qc_sigs;
select ok(coalesce((select p.proconfig from pg_proc p where p.oid = 'private.rsvp_responses_stamp'::regproc) @> array['search_path=pg_catalog, pg_temp'], false), 'the stamp trigger function has a fixed search_path');

select is((has_table_privilege(r, 'public.' || t, 'insert, update, delete, truncate') or has_any_column_privilege(r, 'public.' || t, 'insert, update')), false,
  r || ' has no write grant on ' || t)
  from unnest(array['rsvp_responses', 'rsvp_settings']) t, unnest(array['anon', 'authenticated']) r;
select is(has_table_privilege('anon', 'public.rsvp_settings', 'select') or has_any_column_privilege('anon', 'public.rsvp_settings', 'select'), false, 'anon cannot read rsvp_settings');
select is(has_table_privilege('authenticated', 'public.rsvp_settings', 'select'), true, 'authenticated reads rsvp_settings (RLS filters)');
select is((select relrowsecurity from pg_class where oid = 'public.rsvp_settings'::regclass), true, 'rsvp_settings has RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('rsvp_responses', 'rsvp_settings') and cmd <> 'SELECT'), 0,
  'no write policy on rsvp_responses / rsvp_settings');

-- the partner creates the first deadline (also gives the other roles something they must not see)
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$select public.rsvp_set_deadline(current_date + 60, %s::int, null)$$, :'ver0'), 'partner: first deadline');
:su

-- ===== 2. Role matrix: every denied role x 5 RPCs -> 42501 and no effect ==========================
select pg_temp.snap() as s_all \gset
select tests.login_anon();
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', null, 'anon: ' || fn) from qc_calls;
:su
select tests.login(:'stranger'::uuid);
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'no wedding: ' || fn) from qc_calls;
:su
select tests.login(:'fam'::uuid);
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'family: ' || fn) from qc_calls;
select is((select count(*)::int from public.rsvp_responses) + (select count(*)::int from public.rsvp_settings), 0, 'family reads no answer and no deadline');
:su
select tests.login(:'plan_user'::uuid);
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'planner (no rows): ' || fn) from qc_calls;
select is((select count(*)::int from public.rsvp_responses) + (select count(*)::int from public.rsvp_settings), 0, 'planner without rows reads nothing');
:su
-- read-only member: a guests/read row for the planner role exists only inside this transaction
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
select tests.login(:'ro'::uuid);
select is(public.has_permission(:'w1_wedding'::uuid, 'guests', 'read'), true, 'fixture: the read-only member can read guests');
select is(public.has_permission(:'w1_wedding'::uuid, 'guests', 'write'), false, 'fixture: ... and cannot write them');
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'read-only: ' || fn) from qc_calls;
select ok((select count(*) from public.rsvp_responses) > 0, 'the read-only member does read the answers (the denial is about writing)');
:su
select is(pg_temp.snap(), :'s_all', 'no denied role changed a single row of rsvp_responses / rsvp_settings');
-- a denied restore never leaves the flag on
select pg_temp.forge(:'gp');
select tests.login(:'fam'::uuid);
select throws_ok(format($$select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', %L, 'token', %L, 'previous', null)))$$, :'gp', :'t1'), '42501', 'forbidden', 'denied restore');
:su
select is(pg_temp.probe(:'gp'), 'guest:true', 'after a denied (42501) restore the trigger still stamps guest + now()');

-- ===== 3. Even the partner has no direct write path ===============================================
select tests.login(:'w1_founder'::uuid);
select set_config('r2y.rsvp_restore', 'on', true) as _f \gset
select throws_ok(format($$insert into public.rsvp_responses (id, wedding_id, status) values (%L, %L, 'yes')$$, :'g3', :'w1_wedding'::uuid), '42501', null, 'partner: no INSERT into rsvp_responses');
select throws_ok(format($$update public.rsvp_responses set source = 'guest', answered_at = '2020-01-01' where id = %L$$, :'g1'), '42501', null, 'partner: no UPDATE of rsvp_responses, even with the flag preset on');
select throws_ok($$delete from public.rsvp_responses$$, '42501', null, 'partner: no DELETE from rsvp_responses');
select throws_ok(format($$insert into public.rsvp_settings (wedding_id, responses_until) values (%L, current_date)$$, :'w2_wedding'::uuid), '42501', null, 'partner: no INSERT into rsvp_settings');
select throws_ok($$update public.rsvp_settings set responses_until = current_date + 1$$, '42501', null, 'partner: no UPDATE of rsvp_settings');
select throws_ok($$delete from public.rsvp_settings$$, '42501', null, 'partner: no DELETE from rsvp_settings');
select throws_ok($$truncate public.rsvp_responses$$, '42501', null, 'partner: no TRUNCATE');
:su

-- ===== 4. Partner of ANOTHER wedding: no effect, no existence oracle ===============================
select pg_temp.snap(:'w1_wedding'::uuid) as s_w1 \gset
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$select public.rsvp_set_response(%L, 'no', '{}', null, %L)$$, :'g1', :'t1'), 'P0001', 'guest_not_found', 'other wedding: set_response on a W1 person');
select throws_ok(format($$select public.rsvp_set_response(%L, 'no', '{}', null, null)$$, :'gdel'), 'P0001', 'guest_not_found', 'other wedding: a deleted W1 person looks like a missing one (no guest_deleted oracle)');
select throws_ok(format($$select public.rsvp_set_response(%L, 'no', '{}', null, null)$$, :'gnone'), 'P0001', 'guest_not_found', 'other wedding: a random id');
select public.rsvp_mark_presence(array[:'g1'::uuid], 'no') as r \gset mf_
select public.rsvp_mark_presence(array[:'gdel'::uuid], 'no') as r \gset md_
select public.rsvp_mark_presence(array[:'gnone'::uuid], 'no') as r \gset mn_
select is(replace(:'mf_r', :'g1', 'X'), replace(:'mn_r', :'gnone', 'X'), 'mark_presence: foreign id = random id (same answer)');
select is(replace(:'md_r', :'gdel', 'X'), replace(:'mn_r', :'gnone', 'X'), 'mark_presence: foreign deleted id = random id');
select is((:'mf_r'::jsonb ->> 'skipped')::int, 1, 'mark_presence: the foreign id is counted in skipped');
select is(:'mf_r'::jsonb -> 'changed', '[]'::jsonb, 'mark_presence: nothing changed');
-- the attacker even holds the right token and a null previous (which would DELETE the answer)
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'g1', 'token', :'t1', 'previous', null))) as r \gset rf_
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'gdel', 'token', :'t1', 'previous', null))) as r \gset rd_
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'gnone', 'token', :'t1', 'previous', null))) as r \gset rn_
select is(replace(:'rf_r', :'g1', 'X'), replace(:'rn_r', :'gnone', 'X'), 'restore: foreign id = random id (same answer)');
select is(replace(:'rd_r', :'gdel', 'X'), replace(:'rn_r', :'gnone', 'X'), 'restore: foreign deleted id = random id');
select is((:'rf_r'::jsonb ->> 'left')::int, 1, 'restore: the foreign id is counted in left');
select lives_ok(format($$select public.rsvp_set_deadline(current_date + 90, %s::int, null)$$, :'ver0'), 'other wedding: its own deadline is its business');
do $x$ begin perform public.rsvp_dismiss_date_notice('2020-01-01 00:00+00'); exception when others then null; end $x$;
:su
select is(pg_temp.snap(:'w1_wedding'::uuid), :'s_w1', 'W1 answers and deadline untouched by every W2 attempt');
select is((select count(*)::int from public.rsvp_settings where wedding_id = :'w2_wedding'::uuid), 1, 'W2 deadline exists only for W2');

-- ===== 5. Partner of W1: the flag cannot be preset, leaked or abused ==============================
-- 5.1 set_response with the flag preset on: source = couple and now(), never what the flag allows
select tests.login(:'w1_founder'::uuid);
select set_config('r2y.rsvp_restore', 'on', true) as _f \gset
select public.rsvp_set_response(:'g1', 'no', '{}', null, :'t1'::timestamptz) as r \gset s1_
select is(:'s1_r'::jsonb ->> 'ok', 'true', 'set_response (flag preset on) writes');
select is(pg_temp.flag_off(), true, 'set_response: flag is not on afterwards');
:su
select is((select source || ':' || (answered_at = now())::text from public.rsvp_responses where id = :'g1'), 'couple:true', 'set_response with the flag preset on: couple + now()');
-- 5.2 mark_presence with the flag preset on
select tests.login(:'w1_founder'::uuid);
select set_config('r2y.rsvp_restore', 'on', true) as _f \gset
select public.rsvp_mark_presence(array[:'g2'::uuid], 'yes') as r \gset m1_
select is(pg_temp.flag_off(), true, 'mark_presence: flag is not on afterwards');
:su
select is((select source || ':' || (answered_at = now())::text from public.rsvp_responses where id = :'g2'), 'couple:true', 'mark_presence with the flag preset on: couple + now()');
select is((select status || ':' || diet::text from public.rsvp_responses where id = :'g2'), 'yes:{}', 'mark_presence: yes without preferences');
-- 5.3 rsvp_submit (service role) with the flag preset on: guest + now()
select tests.login_service();
select set_config('r2y.rsvp_restore', 'on', true) as _f \gset
select public.rsvp_submit(extensions.digest('qc-g4', 'sha256'), null, jsonb_build_array(jsonb_build_object('id', :'g4', 'status', 'no'))) as r \gset sub_
select is(:'sub_r'::jsonb ->> 'ok', 'true', 'rsvp_submit (flag preset on) writes');
select is(pg_temp.flag_off(), true, 'rsvp_submit: flag is not on afterwards');
:su
select is((select source || ':' || (answered_at = now())::text from public.rsvp_responses where id = :'g4'), 'guest:true', 'rsvp_submit with the flag preset on: guest + now()');
select is(:'sub_r'::jsonb ? 'closed', false, 'rsvp_submit: open answers carry no "closed" key');

-- 5.4 a legitimate restore puts back source and date, and leaves the flag off
select updated_at::text as t2b from public.rsvp_responses where id = :'g2' \gset
select pg_temp.forge(:'gp');
select tests.login(:'w1_founder'::uuid);
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'g2', 'token', :'t2b',
  'previous', jsonb_build_object('status', 'no', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'guest', 'answered_at', '2026-01-01T00:00:00+00:00')))) as r \gset r1_
select is(pg_temp.flag_off(), true, 'restore: flag is off when it returns');
select is((:'r1_r'::jsonb ->> 'left')::int, 0, 'restore: nobody left');
:su
select is((select status || ':' || source || ':' || answered_at::text from public.rsvp_responses where id = :'g2'), 'no:guest:2026-01-01 00:00:00+00', 'restore: status, source and date exactly as before');
select is(pg_temp.probe(:'gp'), 'guest:true', 'after a successful restore the trigger still stamps guest + now()');

-- 5.5 stale token: left, nothing written
select pg_temp.forge(:'gp');
select pg_temp.snap() as s_pre2 \gset
select tests.login(:'w1_founder'::uuid);
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'g1', 'token', '2020-01-01 00:00:00+00',
  'previous', jsonb_build_object('status', 'yes', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'guest', 'answered_at', '2026-01-01T00:00:00+00:00')))) as r \gset st_
select is((:'st_r'::jsonb ->> 'left')::int, 1, 'restore with a stale token: left');
:su
select is(pg_temp.snap(), :'s_pre2', 'restore with a stale token writes nothing');
select is(pg_temp.probe(:'gp'), 'guest:true', 'after a stale-token restore the flag is not on');

-- 5.6 D7, documented: a partner CAN restore a forged origin ("dall'invitato") in their own wedding.
-- ADR-0004 accepts it (partners are equals and could write the answer anyway); if this ever fails the
-- decision changed and the ADR, AC14 and this file must change together.
select updated_at::text as t1b from public.rsvp_responses where id = :'g1' \gset
select pg_temp.forge(:'gp');
select tests.login(:'w1_founder'::uuid);
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'g1', 'token', :'t1b',
  'previous', jsonb_build_object('status', 'yes', 'diet', jsonb_build_array('vegan'), 'diet_note', null, 'source', 'guest', 'answered_at', '2020-01-01T00:00:00+00:00')))) as r \gset fg_
:su
select is((select status || ':' || source || ':' || answered_at::text from public.rsvp_responses where id = :'g1'), 'yes:guest:2020-01-01 00:00:00+00',
  'D7: a forged source=guest with a past date IS accepted by the restore (documented risk, ADR-0004)');
select is(pg_temp.probe(:'gp'), 'guest:true', 'after the forged restore the flag is still not on');

-- 5.7 invalid restores: source out of list, future date; nothing written, flag off
select pg_temp.forge(:'gp');
select pg_temp.snap() as s_inv \gset
select updated_at::text as t1c from public.rsvp_responses where id = :'g1' \gset
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', %L, 'token', %L,
  'previous', jsonb_build_object('status', 'yes', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'admin', 'answered_at', '2026-01-01T00:00:00+00:00'))))$$, :'g1', :'t1c'),
  'P0001', 'invalid_items', 'restore: source outside {guest, couple} is refused');
select throws_ok(format($$select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', %L, 'token', %L,
  'previous', jsonb_build_object('status', 'yes', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'guest', 'answered_at', %L))))$$, :'g1', :'t1c', (now() + interval '1 day')::text),
  'P0001', 'invalid_items', 'restore: answered_at in the future is refused');
select is(pg_temp.flag_off(), true, 'after refused restores the flag is not on (session view)');
:su
select is(pg_temp.snap(), :'s_inv', 'refused restores write nothing');
select is(pg_temp.probe(:'gp'), 'guest:true', 'after refused restores the trigger still stamps guest + now()');

-- 5.8 insert then undo through restore with previous = null; the note never reaches the audit log
select tests.login(:'w1_founder'::uuid);
select public.rsvp_set_response(:'g3', 'yes', array['vegan'], 'QA-NOTE-7731', null) as r \gset n1_
select lives_ok(format($$select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', %L, 'token', %L, 'previous', null)))$$,
  :'g3', :'n1_r'::jsonb -> 'response' ->> 'updated_at'), 'restore of a created answer (previous null)');
:su
select is((select count(*)::int from public.rsvp_responses where id = :'g3'), 0, 'restore with previous null deletes the answer again');

-- 5.9 own deleted people: skipped / left, indistinguishable from a random id
select tests.login(:'w1_founder'::uuid);
select public.rsvp_mark_presence(array[:'gdel'::uuid], 'yes') as r \gset od_
select public.rsvp_mark_presence(array[:'gnone'::uuid], 'yes') as r \gset on_
select is(replace(:'od_r', :'gdel', 'X'), replace(:'on_r', :'gnone', 'X'), 'mark_presence: an own deleted person = a random id');
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'gdel', 'token', null, 'previous', null))) as r \gset ordl_
select public.rsvp_restore_responses(jsonb_build_array(jsonb_build_object('id', :'gnone', 'token', null, 'previous', null))) as r \gset ornd_
select is(replace(:'ordl_r', :'gdel', 'X'), replace(:'ornd_r', :'gnone', 'X'), 'restore: an own deleted person = a random id');
:su

-- ===== 6. Audit: structure only, never the answers; the deadline is audited ======================
select is((select count(*)::int from public.audit_log where table_name = 'rsvp_responses'
  and (coalesce(new_data, '{}') ?| array['status', 'diet', 'diet_note'] or coalesce(old_data, '{}') ?| array['status', 'diet', 'diet_note'])), 0,
  'audit_log: no status/diet/diet_note in any rsvp_responses row');
select is((select count(*)::int from public.audit_log where new_data::text like '%QA-NOTE-7731%' or old_data::text like '%QA-NOTE-7731%'), 0,
  'audit_log: the free-text note is nowhere');
select ok((select count(*) from public.audit_log where table_name = 'rsvp_settings' and wedding_id = :'w1_wedding'::uuid and new_data ? 'responses_until') > 0,
  'audit_log: the deadline (responses_until) is audited');

select * from finish();
rollback;
