-- FEAT-2026-005 / T9: the couple's RSVP RPCs (set_response, mark_presence, restore_responses, set_deadline,
-- dismiss_date_notice), the restore-only flag of the stamp trigger (D7, ADR-0004), the deadline rule in
-- SQL (DST instants), rsvp_settings audit. AC4-AC7, AC9, AC14, AC15; BR3, BR6-BR9; P1, P2, P9, P11.
-- Clock note: inside this transaction now() is constant, so "time passes" is simulated by moving the
-- stamped columns of a row with the user triggers disabled (fixtures, as P11 says), never by sleeping.
-- All names, notes and emails are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(212);

select * from tests.make_wedding('rc1') \gset w1_
select * from tests.make_wedding('rc2') \gset w2_
select * from tests.make_wedding('rc3') \gset w3_
select tests.make_user('rc.family@example.test') as fam \gset
select tests.make_user('rc.reader@example.test') as rd \gset
select tests.make_user('rc.stranger@example.test') as stranger \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'rd'::uuid, 'planner');
create temp table rc_ctx (k text primary key, v uuid);
insert into rc_ctx values ('f', :'w1_founder'::uuid), ('f2', :'w2_founder'::uuid), ('f3', :'w3_founder'::uuid),
  ('fam', :'fam'::uuid), ('rd', :'rd'::uuid), ('stranger', :'stranger'::uuid);

-- "@001" in a call string = the guest id c7000000-0000-4000-8000-000000000001
create function pg_temp.u(n text) returns uuid language sql as $$ select ('c7000000-0000-4000-8000-000000000' || n)::uuid $$;
-- Runs a call as a user (or anon / the secret key) and returns its jsonb result; role and claims are reset.
create function pg_temp.c(p_sql text, p_who text default 'f') returns jsonb language plpgsql as $$
declare v jsonb; u uuid;
begin
  select x.v into u from rc_ctx x where x.k = p_who;
  if p_who = 'anon' then perform tests.login_anon();
  elsif p_who = 'svc' then perform tests.login_service();
  else perform tests.login(u); end if;
  execute regexp_replace(p_sql, '@([0-9]{3})', 'c7000000-0000-4000-8000-000000000\1', 'g') into v;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
end $$;
create function pg_temp.run(p_sql text, p_who text default 'f') returns void language plpgsql as $$
declare u uuid;
begin
  select x.v into u from rc_ctx x where x.k = p_who;
  perform tests.login(u);
  execute regexp_replace(p_sql, '@([0-9]{3})', 'c7000000-0000-4000-8000-000000000\1', 'g');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
-- Move the stamped instants of an answer (P11): returns the new updated_at as text (the "token the client read").
create function pg_temp.fix(p_id uuid, p_answered timestamptz default null, p_updated timestamptz default null) returns text language plpgsql as $$
declare v text;
begin
  alter table public.rsvp_responses disable trigger user;
  update public.rsvp_responses set answered_at = coalesce(p_answered, answered_at), updated_at = coalesce(p_updated, updated_at - interval '1 minute')
  where id = p_id returning updated_at::text into v;
  alter table public.rsvp_responses enable trigger user;
  return v;
end $$;
create function pg_temp.keys(p jsonb) returns text[] language sql as $$ select array_agg(k order by k) from jsonb_object_keys(p) k $$;
create function pg_temp.rm_rows(p_sql text) returns int language plpgsql as
  $$ declare n int; begin execute p_sql; get diagnostics n = row_count; return n; end $$;

-- Fixtures (owner). W1: live people 001-006, 008 (loose, with a personal link), 009, 010; 007 deleted;
-- 011-016 for mark_presence; 021-026 for restore; 1000 "Bulk" people. W2: 099.
insert into public.guests (id, wedding_id, first_name, deleted_at)
  select pg_temp.u(lpad(n::text, 3, '0')), :'w1_wedding'::uuid, 'P' || n, case when n = 7 then now() end
  from unnest(array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26]) n;
insert into public.guests (id, wedding_id, first_name) values (pg_temp.u('099'), :'w2_wedding'::uuid, 'PW2');
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values
  ('d7000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, pg_temp.u('008'), extensions.digest('rc-bk', 'sha256'));

-- ===== Structure =========================================================================================
select is((select array_agg(a.attname::text order by a.attname::text) from pg_attribute a
  where a.attrelid = 'public.rsvp_settings'::regclass and a.attnum > 0 and not a.attisdropped),
  array['created_at', 'created_by', 'date_notice_dismissed_for', 'deadline_version', 'responses_until', 'updated_at', 'updated_by', 'version', 'wedding_id']::text[],
  'rsvp_settings: the columns (a new one must be classified here)');
select is((select array_agg(distinct x.arg) from pg_trigger t cross join lateral unnest(string_to_array(encode(t.tgargs, 'escape'), '\000')) x(arg)
  where t.tgrelid = 'public.rsvp_settings'::regclass and t.tgname = 'rsvp_settings_audit' and x.arg <> ''), null,
  'rsvp_settings audit excludes no column (a deadline is not personal data)');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname in ('rsvp_set_response', 'rsvp_mark_presence', 'rsvp_restore_responses', 'rsvp_set_deadline', 'rsvp_dismiss_date_notice')
    and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=pg_catalog, pg_temp')
    and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')),
  array['rsvp_dismiss_date_notice', 'rsvp_mark_presence', 'rsvp_restore_responses', 'rsvp_set_deadline', 'rsvp_set_response']::text[],
  'the five RPCs: SECURITY DEFINER, fixed search_path, authenticated yes, anon no');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('rsvp_deadline_closed', 'rsvp_resp_json')
  and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))), 0, 'the new private functions are not executable by API roles');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'rsvp\_%' and p.proname <> 'rsvp_status'
  and p.proname in ('rsvp_set_response', 'rsvp_mark_presence', 'rsvp_restore_responses', 'rsvp_set_deadline', 'rsvp_dismiss_date_notice')
  and exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)), 0, 'nothing granted to PUBLIC on the five RPCs');

-- ===== Denials: anon, family, reader without write, the secret key =======================================
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');  -- rolled back at the end
select throws_ok(format($$select pg_temp.c(%L, %L)$$, v.s, w.k), '42501', case when w.k = 'anon' then null else 'forbidden' end,
  w.k || ': ' || v.n)
from (values
  ('set_response', $q$select public.rsvp_set_response('@001', 'yes', '{}', null, null)$q$),
  ('mark_presence', $q$select public.rsvp_mark_presence(array['@001']::uuid[], 'yes')$q$),
  ('restore_responses', $q$select public.rsvp_restore_responses('[]')$q$),
  ('set_deadline', $q$select public.rsvp_set_deadline('2031-01-01', 0)$q$),
  ('dismiss_date_notice', $q$select public.rsvp_dismiss_date_notice(now())$q$)) v (n, s)
cross join (values ('anon'), ('fam'), ('rd'), ('svc'), ('stranger')) w (k);
select is((select count(*)::int from public.rsvp_responses where wedding_id = :'w1_wedding'::uuid), tests.spouses(), 'every refusal wrote nothing (only the answers of the spouses are there)');

-- ===== rsvp_set_response (AC4, AC5, AC6, BR3, P1, P9) ====================================================
select pg_temp.c($$select public.rsvp_set_response('@001', 'yes', '{vegan}', 'NOTA-CANARY-7731', null)$$) as r \gset s1_
select is(:'s1_r'::jsonb ->> 'ok', 'true', 'first answer written');
select is(:'s1_r'::jsonb ->> 'changed', 'true', 'changed');
select is(:'s1_r'::jsonb -> 'previous', 'null'::jsonb, 'no previous answer');
select is(pg_temp.keys(:'s1_r'::jsonb), array['changed', 'ok', 'previous', 'response']::text[], 'exact result keys');
select is(pg_temp.keys(:'s1_r'::jsonb -> 'response'), array['answered_at', 'diet', 'diet_note', 'source', 'status', 'updated_at']::text[], 'Resp: exact keys');
select is(:'s1_r'::jsonb -> 'response' ->> 'source', 'couple', 'origin "inserita da voi"');
select is((select answered_at = now() and source = 'couple' and version = 1 from public.rsvp_responses where id = pg_temp.u('001')), true, 'row: couple, answered_at = now, version 1');
select is(:'s1_r'::jsonb -> 'response' ->> 'updated_at', (select to_jsonb(updated_at) #>> '{}' from public.rsvp_responses where id = pg_temp.u('001')), 'the token is the row''s updated_at as an opaque string (microseconds kept)');
select :'s1_r'::jsonb -> 'response' ->> 'updated_at' as t1 \gset s1_
select pg_temp.c(format($$select public.rsvp_set_response('@001', 'yes', '{vegan}', 'NOTA-CANARY-7731', %L)$$, :'s1_t1')) as r \gset s2_
select is(:'s2_r'::jsonb ->> 'changed', 'false', 'identical answer: changed false');
select is((select version from public.rsvp_responses where id = pg_temp.u('001')), 1, 'and the row is untouched (version)');
select is(:'s2_r'::jsonb -> 'response', :'s1_r'::jsonb -> 'response', 'response = what is stored');
select pg_temp.c($$select public.rsvp_set_response('@001', 'no', '{}', null, null)$$) as r \gset s3_
select is(:'s3_r'::jsonb ->> 'conflict', 'true', 'token null on an existing row: conflict (a row appeared)');
select is(:'s3_r'::jsonb -> 'current' ->> 'status', 'yes', 'with the current answer');
select is(pg_temp.keys(:'s3_r'::jsonb), array['conflict', 'current', 'ok']::text[], 'conflict keys');
select is((select status from public.rsvp_responses where id = pg_temp.u('001')), 'yes', 'and nothing was overwritten');
select pg_temp.c(format($$select public.rsvp_set_response('@001', 'no', '{}', null, %L)$$, (:'s1_t1'::timestamptz - interval '1 second')::text)) as r \gset s4_
select is(:'s4_r'::jsonb ->> 'conflict', 'true', 'a different token: conflict');
select pg_temp.c(format($$select public.rsvp_set_response('@001', 'no', '{}', null, %L)$$, :'s1_t1')) as r \gset s5_
select is((:'s5_r'::jsonb ->> 'changed') || ':' || (:'s5_r'::jsonb -> 'previous' ->> 'status') || ':' || (:'s5_r'::jsonb -> 'response' ->> 'status'), 'true:yes:no', 'the right token: written, previous returned');
select is((:'s5_r'::jsonb -> 'response' -> 'diet')::text || ':' || coalesce(:'s5_r'::jsonb -> 'response' ->> 'diet_note', '-'), '[]:-', '"no" clears preferences (BR11)');
select is((select version from public.rsvp_responses where id = pg_temp.u('001')), 2, 'version bumped');
-- In attesa (null) deletes the row (D4)
select :'s5_r'::jsonb -> 'response' ->> 'updated_at' as t \gset s5_
select pg_temp.c(format($$select public.rsvp_set_response('@001', null, null, null, %L)$$, :'s5_t')) as r \gset s6_
select is((:'s6_r'::jsonb ->> 'changed') || ':' || (:'s6_r'::jsonb -> 'previous' ->> 'status') || ':' || (:'s6_r'::jsonb -> 'response')::text, 'true:no:null', 'null status: the row is deleted, previous returned');
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('001')), 0, 'row gone');
select is(pg_temp.c($$select public.rsvp_set_response('@001', null, null, null, null)$$) ->> 'changed', 'false', 'In attesa on no row: changed false');
select is(pg_temp.c(format($$select public.rsvp_set_response('@001', 'yes', '{}', null, %L)$$, :'s5_t')) ->> 'conflict', 'true', 'a token for a row that is gone: conflict');
select is(pg_temp.c(format($$select public.rsvp_set_response('@001', 'yes', '{}', null, %L)$$, :'s5_t')) -> 'current', 'null'::jsonb, 'with current = null');
-- another writer between read and save: the token differs (simulated: the row is "read" one minute ago)
select pg_temp.c($$select public.rsvp_set_response('@002', 'yes', '{}', null, null)$$) as r \gset s7_
select pg_temp.fix(pg_temp.u('002')) as seen \gset s7_
select is(pg_temp.c(format($$select public.rsvp_set_response('@002', 'no', '{}', null, %L)$$, :'s7_seen')) ->> 'ok', 'true', 'the partner saves with the token they read');
select is(pg_temp.c(format($$select public.rsvp_set_response('@002', 'yes', '{vegan}', null, %L)$$, :'s7_seen')) ->> 'conflict', 'true', 'the second save with the same token: conflict (no silent overwrite)');
select is((select status from public.rsvp_responses where id = pg_temp.u('002')), 'no', 'and the first save stands');
-- removed and put back (ABA): the same content, a different token
select pg_temp.c($$select public.rsvp_set_response('@003', 'yes', '{}', null, null)$$) as r \gset s8_
select pg_temp.fix(pg_temp.u('003')) as seen \gset s8_
select pg_temp.run(format($$select public.rsvp_set_response('@003', null, null, null, %L)$$, :'s8_seen'));
select pg_temp.run($$select public.rsvp_set_response('@003', 'yes', '{}', null, null)$$);
select is(pg_temp.c(format($$select public.rsvp_set_response('@003', 'yes', '{}', null, %L)$$, :'s8_seen')) ->> 'conflict', 'true', 'removed and put back with the same content: still a conflict (updated_at, not version)');
-- errors
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_response(gen_random_uuid(), 'yes', '{}', null, null)$q$)$$, 'P0001', 'guest_not_found', 'unknown person');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_response('c7000000-0000-4000-8000-000000000099', 'yes', '{}', null, null)$q$)$$, 'P0001', 'guest_not_found', 'a person of another wedding: the same code (no oracle)');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_response('@007', 'yes', '{}', null, null)$q$)$$, 'P0001', 'guest_deleted', 'a deleted person');
select throws_ok(format($$select pg_temp.c(%L)$$, v.s), 'P0001', 'invalid_response', 'invalid_response: ' || v.n)
from (values
  ('status maybe', $q$select public.rsvp_set_response('@004', 'maybe', '{}', null, null)$q$),
  ('no with preferences', $q$select public.rsvp_set_response('@004', 'no', '{vegan}', null, null)$q$),
  ('no with a note', $q$select public.rsvp_set_response('@004', 'no', '{}', 'x', null)$q$),
  ('In attesa with preferences', $q$select public.rsvp_set_response('@004', null, '{vegan}', null, null)$q$),
  ('diet value outside the four', $q$select public.rsvp_set_response('@004', 'yes', '{kosher}', null, null)$q$),
  ('duplicate diet', $q$select public.rsvp_set_response('@004', 'yes', '{vegan,vegan}', null, null)$q$),
  ('note of 201', $q$select public.rsvp_set_response('@004', 'yes', '{}', repeat('n', 201), null)$q$),
  ('blank note', $q$select public.rsvp_set_response('@004', 'yes', '{}', '   ', null)$q$)) v (n, s);
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('004')), 0, 'and none of them wrote');
select is(pg_temp.c($$select public.rsvp_set_response('@004', 'yes', null, repeat('n', 200), null)$$) -> 'response' ->> 'diet', '[]', 'a null diet is the empty list; a note of exactly 200 is accepted');
-- BR3: the guest answering after the couple replaces the answer and the origin goes back to "guest"
select pg_temp.c($$select public.rsvp_set_response('@008', 'yes', '{}', null, null)$$) as r \gset s9_
select pg_temp.fix(pg_temp.u('008'), timestamptz '2026-03-12 10:00:00+00', null);
select public.rsvp_submit(extensions.digest('rc-bk', 'sha256'), null, jsonb_build_array(jsonb_build_object('id', pg_temp.u('008'), 'status', 'no'))) ->> 'ok' as ok \gset s9_
select is((select source || ':' || status || ':' || (answered_at = now())::text from public.rsvp_responses where id = pg_temp.u('008')), 'guest:no:true', 'BR3: set_response then rsvp_submit: origin guest and a new date');

-- ===== The restore flag (D7, P2) ==========================================================================
-- as a writer other than restore, a preset flag is ignored: set_response, mark_presence and submit force it off
insert into public.rsvp_responses (id, wedding_id, status) values (pg_temp.u('009'), :'w1_wedding'::uuid, 'no'), (pg_temp.u('010'), :'w1_wedding'::uuid, 'no'), (pg_temp.u('012'), :'w1_wedding'::uuid, 'no');
select pg_temp.fix(pg_temp.u('009'), timestamptz '2026-03-12 10:00:00+00');
select pg_temp.fix(pg_temp.u('010'), timestamptz '2026-03-12 10:00:00+00');
select pg_temp.fix(pg_temp.u('012'), timestamptz '2026-03-12 10:00:00+00');
select is((select source from public.rsvp_responses where id = pg_temp.u('009')), 'guest', 'fixture: a guest-sourced old answer');
select set_config('r2y.rsvp_restore', 'on', true);
select is(pg_temp.c($$select public.rsvp_set_response('@009', 'yes', '{}', null, null)$$) ->> 'ok', 'false', 'preset flag + set_response with a null token on an existing row: conflict (sanity)');
select pg_temp.c(format($$select public.rsvp_set_response('@009', 'yes', '{}', null, %L)$$, (select updated_at::text from public.rsvp_responses where id = pg_temp.u('009')))) as r \gset f1_
select is((select source || ':' || (answered_at = now())::text from public.rsvp_responses where id = pg_temp.u('009')), 'couple:true', 'set_response with the flag preset: source couple and now() anyway');
select is(current_setting('r2y.rsvp_restore'), 'off', 'and the flag is off afterwards');
select set_config('r2y.rsvp_restore', 'on', true);
select pg_temp.c($$select public.rsvp_mark_presence(array['@010']::uuid[], 'yes')$$) as r \gset f2_
select is((select source || ':' || (answered_at = now())::text from public.rsvp_responses where id = pg_temp.u('010')), 'couple:true', 'mark_presence with the flag preset: couple and now()');
-- (rsvp_submit with a preset flag is proved in rsvp_public.test.sql, with the public part of the migration)
-- the trigger itself: with the flag on source and answered_at stay as written; without it they are stamped
select set_config('request.jwt.claim.sub', :'w1_founder', true);
insert into public.rsvp_responses (id, wedding_id, status, source, answered_at) values (pg_temp.u('013'), :'w1_wedding'::uuid, 'yes', 'guest', timestamptz '2026-02-02 08:00:00+00');
select is((select source || ':' || (answered_at = now())::text from public.rsvp_responses where id = pg_temp.u('013')), 'couple:true', 'flag off: an INSERT is stamped from auth.uid() and now(), whatever was written');
select set_config('r2y.rsvp_restore', 'on', true);
insert into public.rsvp_responses (id, wedding_id, status, source, answered_at) values (pg_temp.u('014'), :'w1_wedding'::uuid, 'yes', 'guest', timestamptz '2026-02-02 08:00:00+00');
select is((select source || ':' || answered_at::text from public.rsvp_responses where id = pg_temp.u('014')), 'guest:2026-02-02 08:00:00+00', 'flag on: an INSERT keeps source and answered_at as written');
update public.rsvp_responses set source = 'couple', answered_at = timestamptz '2026-02-03 08:00:00+00' where id = pg_temp.u('014');
select is((select source || ':' || answered_at::text from public.rsvp_responses where id = pg_temp.u('014')), 'couple:2026-02-03 08:00:00+00', 'flag on: an UPDATE keeps them too');
select is(pg_temp.rm_rows($$update public.rsvp_responses set source = 'couple', answered_at = timestamptz '2026-02-03 08:00:00+00' where id = '$$ || pg_temp.u('014') || $$'$$), 0, 'flag on: an identical rewrite (source and date included) writes nothing');
select set_config('r2y.rsvp_restore', 'off', true);
update public.rsvp_responses set status = 'no', diet = '{}', source = 'guest', answered_at = timestamptz '2026-02-09 08:00:00+00' where id = pg_temp.u('014');
select is((select source || ':' || answered_at::text from public.rsvp_responses where id = pg_temp.u('014')), 'couple:2026-02-09 08:00:00+00', 'flag off: an UPDATE stamps the source again (a date set by the writer itself is kept, as in R-04)');
select set_config('request.jwt.claim.sub', '', true);

-- ===== rsvp_mark_presence (AC7, BR8, D10) =================================================================
-- 011 no row, 012 already no (guest, old date), 013 already yes (couple), 015 yes+vegan from the guest, 016 no row
insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note) values (pg_temp.u('015'), :'w1_wedding'::uuid, 'yes', '{vegan}', 'NOTA-CANARY-7731');
select pg_temp.fix(pg_temp.u('015'), timestamptz '2026-03-12 10:00:00+00', null) as _ \gset
select pg_temp.fix(pg_temp.u('012'), timestamptz '2026-03-12 10:00:00+00', null) as _ \gset
select pg_temp.c(format($$select public.rsvp_mark_presence(array['@011', '@012', '@013', '@015', '@011', '@099', '@007', %L]::uuid[], 'yes')$$, gen_random_uuid())) as r \gset m1_
select is(pg_temp.keys(:'m1_r'::jsonb), array['changed', 'skipped', 'skipped_spouses', 'unchanged']::text[], 'exact keys');
select is((select array_agg(e ->> 'id' order by e ->> 'id') from jsonb_array_elements(:'m1_r'::jsonb -> 'changed') e), array[pg_temp.u('011')::text, pg_temp.u('012')::text]::text[], 'changed: the person with no row and the one who said no');
select is((:'m1_r'::jsonb ->> 'unchanged') || ':' || (:'m1_r'::jsonb ->> 'skipped'), '2:3', 'unchanged 2 (already yes), skipped 3 (other wedding, deleted, unknown: not told apart; the duplicate counts once)');
select is((select e -> 'previous' from jsonb_array_elements(:'m1_r'::jsonb -> 'changed') e where e ->> 'id' = pg_temp.u('011')::text), 'null'::jsonb, 'no row before: previous null');
select is((select e -> 'previous' ->> 'status' from jsonb_array_elements(:'m1_r'::jsonb -> 'changed') e where e ->> 'id' = pg_temp.u('012')::text), 'no', 'a no before: previous has it');
select is((select pg_temp.keys(e -> 'previous') from jsonb_array_elements(:'m1_r'::jsonb -> 'changed') e where e ->> 'id' = pg_temp.u('012')::text), array['answered_at', 'diet', 'diet_note', 'source', 'status', 'updated_at']::text[], 'previous is a Resp');
select is((select count(*)::int from jsonb_array_elements(:'m1_r'::jsonb -> 'changed') e join public.rsvp_responses r on r.id = (e ->> 'id')::uuid where e ->> 'token' = (to_jsonb(r.updated_at) #>> '{}')), 2, 'token = the updated_at the write left');
select is((select status || ':' || diet::text || ':' || source from public.rsvp_responses where id = pg_temp.u('012')), 'yes:{}:couple', 'no -> yes: yes without preferences, origin couple');
select is((select status || ':' || diet::text || ':' || coalesce(diet_note, '-') || ':' || source || ':' || answered_at::text from public.rsvp_responses where id = pg_temp.u('015')), 'yes:{vegan}:NOTA-CANARY-7731:guest:2026-03-12 10:00:00+00', 'BR8: who already said yes keeps preferences, origin and date');
select is((select count(*)::int from public.rsvp_responses where id in (pg_temp.u('099'), pg_temp.u('007'))), 0, 'other wedding and deleted: nothing written');
select pg_temp.c($$select public.rsvp_mark_presence(array['@011', '@015']::uuid[], 'no')$$) as r \gset m2_
select is((:'m2_r'::jsonb -> 'changed' -> 0 ->> 'id') is not null and jsonb_array_length(:'m2_r'::jsonb -> 'changed') = 2, true, 'no: both change');
select is((select status || ':' || diet::text || ':' || coalesce(diet_note, '-') from public.rsvp_responses where id = pg_temp.u('015')), 'no:{}:-', 'no clears preferences and note');
select is(pg_temp.c($$select public.rsvp_mark_presence(array['@011']::uuid[], 'no')$$) ->> 'unchanged', '1', 'D10: already no: unchanged');
select pg_temp.c($$select public.rsvp_mark_presence(array['@011', '@016', '@099']::uuid[], null)$$) as r \gset m3_
select is((:'m3_r'::jsonb ->> 'unchanged') || ':' || (:'m3_r'::jsonb ->> 'skipped') || ':' || jsonb_array_length(:'m3_r'::jsonb -> 'changed'), '1:1:1', 'In attesa: deletes the one with a row, the one without is unchanged');
select is(:'m3_r'::jsonb -> 'changed' -> 0 -> 'token', 'null'::jsonb, 'after a delete the token is null (no row)');
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('011')), 0, 'row deleted');
select is(pg_temp.c($$select public.rsvp_mark_presence('{}', 'yes')$$)::text, '{"changed": [], "skipped": 0, "unchanged": 0, "skipped_spouses": 0}', 'an empty list does nothing');
select throws_ok($$select pg_temp.c($q$select public.rsvp_mark_presence(array['@011']::uuid[], 'maybe')$q$)$$, 'P0001', 'invalid_response', 'status maybe');
select throws_ok($$select pg_temp.c($q$select public.rsvp_mark_presence(null, 'yes')$q$)$$, 'P0001', 'invalid_items', 'null ids');
insert into public.guests (wedding_id, first_name) select :'w1_wedding'::uuid, 'Bulk' || n from generate_series(1, 1000) n;
select pg_temp.c($$select public.rsvp_mark_presence((select array_agg(id) from public.guests where first_name like 'Bulk%'), 'yes')$$) as r \gset m4_
select is(jsonb_array_length(:'m4_r'::jsonb -> 'changed'), 1000, '1000 ids are accepted');
select is((select count(*)::int from public.rsvp_responses r join public.guests g on g.id = r.id where g.first_name like 'Bulk%' and r.status = 'yes' and r.source = 'couple'), 1000, 'and all written');
select throws_ok($$select pg_temp.c($q$select public.rsvp_mark_presence((select array_agg(gen_random_uuid()) from generate_series(1, 1001)), 'yes')$q$)$$, 'P0001', 'too_many_items', '1001 ids: too_many_items');

-- ===== rsvp_restore_responses (BR7, D7, P11) ==============================================================
-- 021: guest-sourced yes+vegan with a fixed old date; 022: no row; 023: couple yes; 024 deleted later; 025/026 spare
insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note) values (pg_temp.u('021'), :'w1_wedding'::uuid, 'yes', '{vegan}', 'NOTA-CANARY-7731');
select pg_temp.run($$select public.rsvp_set_response('@023', 'yes', '{}', null, null)$$);
select pg_temp.fix(pg_temp.u('021'), timestamptz '2026-03-12 10:00:00+00', null) as _ \gset
select pg_temp.c($$select public.rsvp_mark_presence(array['@021', '@022', '@023']::uuid[], 'no')$$) as r \gset r1_
select is(jsonb_array_length(:'r1_r'::jsonb -> 'changed'), 3, 'fixture: three changes to undo');
select is((select source from public.rsvp_responses where id = pg_temp.u('021')), 'couple', 'the mark made 021 "couple" and the date now');
select pg_temp.c(format($$select public.rsvp_restore_responses(%L::jsonb)$$, (select jsonb_agg(jsonb_build_object('id', e -> 'id', 'token', e -> 'token', 'previous', e -> 'previous')) from jsonb_array_elements(:'r1_r'::jsonb -> 'changed') e))) as r \gset r2_
select is(:'r2_r'::jsonb::text, '{"left": 0, "restored": 3, "left_spouses": 0}', 'Annulla: all three restored, none left');
select is((select status || ':' || diet::text || ':' || diet_note || ':' || source || ':' || answered_at::text from public.rsvp_responses where id = pg_temp.u('021')), 'yes:{vegan}:NOTA-CANARY-7731:guest:2026-03-12 10:00:00+00', 'D7: preferences, origin "guest" and the original date are back');
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('022')), 0, 'previous null: the row is deleted again');
select is((select status || ':' || source from public.rsvp_responses where id = pg_temp.u('023')), 'yes:couple', 'a couple-sourced answer comes back as couple');
select is(current_setting('r2y.rsvp_restore'), 'off', 'the flag is off after a successful restore');
-- changed meanwhile: left (BR7); other wedding, unknown, deleted: left too, not told apart
select pg_temp.c($$select public.rsvp_mark_presence(array['@021', '@023']::uuid[], 'no')$$) as r \gset r3_
select pg_temp.fix(pg_temp.u('023')) as _ \gset
select pg_temp.c(format($$select public.rsvp_restore_responses(%L::jsonb)$$, (select jsonb_agg(jsonb_build_object('id', e -> 'id', 'token', e -> 'token', 'previous', e -> 'previous')) from jsonb_array_elements(:'r3_r'::jsonb -> 'changed') e)
  || jsonb_build_array(jsonb_build_object('id', pg_temp.u('099'), 'token', null, 'previous', null), jsonb_build_object('id', gen_random_uuid(), 'token', null, 'previous', null),
       jsonb_build_object('id', pg_temp.u('007'), 'token', null, 'previous', jsonb_build_object('status', 'yes', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'couple', 'answered_at', now()))))) as r \gset r4_
select is(:'r4_r'::jsonb::text, '{"left": 4, "restored": 1, "left_spouses": 0}', 'one restored; the changed one, the other wedding, the unknown and the deleted are all just "left"');
select is((select status from public.rsvp_responses where id = pg_temp.u('023')), 'no', 'the changed person was not touched');
select is((select count(*)::int from public.rsvp_responses where id in (pg_temp.u('099'), pg_temp.u('007'))), 0, 'nothing written for other wedding and deleted');
-- a deleted row is put back (token null) with its origin and date
select pg_temp.c($$select public.rsvp_mark_presence(array['@021']::uuid[], null)$$) as r \gset r5_
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('021')), 0, 'fixture: the mark deleted the row (In attesa)');
select pg_temp.c(format($$select public.rsvp_restore_responses(%L::jsonb)$$, (select jsonb_agg(jsonb_build_object('id', e -> 'id', 'token', e -> 'token', 'previous', e -> 'previous')) from jsonb_array_elements(:'r5_r'::jsonb -> 'changed') e))) as r \gset r5b_
select is((:'r5b_r'::jsonb ->> 'restored') || ':' || (select source || ':' || answered_at::text from public.rsvp_responses where id = pg_temp.u('021')), '1:guest:2026-03-12 10:00:00+00', 'a deleted row (token null) is put back with its origin and date');
select pg_temp.c(format($$select public.rsvp_restore_responses(%L::jsonb)$$, jsonb_build_array(jsonb_build_object('id', pg_temp.u('025'), 'token', null,
  'previous', jsonb_build_object('status', 'yes', 'diet', '["vegetarian"]'::jsonb, 'diet_note', 'x', 'source', 'guest', 'answered_at', '2026-01-05T09:00:00.123456Z'))))) as r \gset r6_
select is((:'r6_r'::jsonb ->> 'restored') || ':' || (select source || ':' || answered_at::text || ':' || diet::text from public.rsvp_responses where id = pg_temp.u('025')), '1:guest:2026-01-05 09:00:00.123456+00:{vegetarian}', 'no row + token null: the row is created with the given origin and the date, microseconds kept');
-- D7 (documented risk): a partner can restore "guest" over their own answer
select pg_temp.c($$select public.rsvp_mark_presence(array['@026']::uuid[], 'yes')$$) as r \gset r7_
select pg_temp.c(format($$select public.rsvp_restore_responses(%L::jsonb)$$, jsonb_build_array(jsonb_build_object('id', pg_temp.u('026'), 'token', :'r7_r'::jsonb -> 'changed' -> 0 -> 'token',
  'previous', jsonb_build_object('status', 'no', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'guest', 'answered_at', now()))))) as r \gset r8_
select is((select source || ':' || status from public.rsvp_responses where id = pg_temp.u('026')), 'guest:no', 'D7 accepted risk: restore may write source "guest" (answered_at = now() of the DB is accepted)');
-- invalid items refuse the whole call and leave the flag off
select pg_temp.c($$select public.rsvp_mark_presence(array['@001']::uuid[], 'yes')$$) as r \gset r9_
select throws_ok(format($$select pg_temp.c(%L)$$, format(v.s, :'r9_r'::jsonb -> 'changed' -> 0 ->> 'token', pg_temp.u('001'))), 'P0001', 'invalid_items', 'invalid_items: ' || v.n)
from (values
  ('not an array', $q$select public.rsvp_restore_responses('{}')$q$),
  ('null', $q$select public.rsvp_restore_responses(null)$q$),
  ('item not an object', $q$select public.rsvp_restore_responses('["x"]')$q$),
  ('bad id', $q$select public.rsvp_restore_responses('[{"id":"nope","token":null,"previous":null}]')$q$),
  ('bad token', $q$select public.rsvp_restore_responses('[{"id":"@001","token":"ieri","previous":null}]')$q$),
  ('token number', $q$select public.rsvp_restore_responses('[{"id":"@001","token":5,"previous":null}]')$q$),
  ('answered_at in the future', $q$select public.rsvp_restore_responses('[{"id":"@001","token":null,"previous":{"status":"yes","diet":[],"diet_note":null,"source":"couple","answered_at":"2999-01-01T00:00:00Z"}}]')$q$),
  ('source robot', $q$select public.rsvp_restore_responses('[{"id":"@001","token":null,"previous":{"status":"yes","diet":[],"diet_note":null,"source":"robot","answered_at":"2026-01-01T00:00:00Z"}}]')$q$),
  ('status maybe', $q$select public.rsvp_restore_responses('[{"id":"@001","token":null,"previous":{"status":"maybe","diet":[],"diet_note":null,"source":"couple","answered_at":"2026-01-01T00:00:00Z"}}]')$q$),
  ('diet value', $q$select public.rsvp_restore_responses('[{"id":"@001","token":null,"previous":{"status":"yes","diet":["kosher"],"diet_note":null,"source":"couple","answered_at":"2026-01-01T00:00:00Z"}}]')$q$),
  ('previous is a string', $q$select public.rsvp_restore_responses('[{"id":"@001","token":null,"previous":"x"}]')$q$),
  ('bad answered_at', $q$select public.rsvp_restore_responses('[{"id":"@001","token":null,"previous":{"status":"yes","diet":[],"diet_note":null,"source":"couple","answered_at":"ieri"}}]')$q$)) v (n, s);
select is(current_setting('r2y.rsvp_restore', true), 'off', 'after the refusals the flag is off');
select throws_ok($$select pg_temp.c($q$select public.rsvp_restore_responses((select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'token', null, 'previous', null)) from generate_series(1, 1001)))$q$)$$, 'P0001', 'too_many_items', '1001 items: too_many_items');
-- "no" with preferences passes the shape checks but not the table CHECK: invalid_items, nothing written
select throws_ok(format($$select pg_temp.c(%L)$$, format($q$select public.rsvp_restore_responses('[{"id":"@025","token":%s,"previous":{"status":"no","diet":["vegan"],"diet_note":null,"source":"couple","answered_at":"2026-01-01T00:00:00Z"}}]')$q$,
  (select to_jsonb(updated_at)::text from public.rsvp_responses where id = pg_temp.u('025')))), 'P0001', 'invalid_items', 'a "no" with preferences (matching token): invalid_items from the table CHECK');
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('025') and status = 'yes'), 1, 'and the row of that item is untouched');
-- a good item in front of a bad one is rolled back with it
select is((select count(*)::int from public.rsvp_responses where id = pg_temp.u('001')), 1, 'the answer used by the refused calls still exists');

-- ===== Deadline: rsvp_deadline_closed on the DST days (P11: exact UTC instants) ============================
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2030-01-01 12:00:00+00'), false, 'no row: never closed');
insert into public.rsvp_settings (wedding_id, responses_until) values (:'w3_wedding'::uuid, null);
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2030-01-01 12:00:00+00'), false, 'null deadline: never closed');
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid), false, 'p_now null (the DB clock): no deadline, still open');
update public.rsvp_settings set responses_until = date '2027-03-27' where wedding_id = :'w3_wedding'::uuid;
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-03-27 22:59:59+00'), false, '2027-03-27: 22:59:59Z (23:59:59 Rome) is open');
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-03-27 23:00:00+00'), true, '23:00Z (00:00 Rome) is closed');
update public.rsvp_settings set responses_until = date '2027-03-28' where wedding_id = :'w3_wedding'::uuid;
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-03-28 21:59:59+00'), false, '2027-03-28 (DST starts): 21:59:59Z (23:59:59 CEST) is open');
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-03-28 22:00:00+00'), true, '22:00Z (00:00 CEST) is closed');
update public.rsvp_settings set responses_until = date '2027-10-31' where wedding_id = :'w3_wedding'::uuid;
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-10-31 22:59:59+00'), false, '2027-10-31 (DST ends): 22:59:59Z (23:59:59 CET) is open');
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-10-31 23:00:00+00'), true, '23:00Z (00:00 CET) is closed');
select is(private.rsvp_deadline_closed(:'w3_wedding'::uuid, timestamptz '2027-10-31 21:30:00+00'), false, 'the repeated hour of the day itself stays open');
select is(private.rsvp_deadline_closed(:'w1_wedding'::uuid, timestamptz '2030-01-01 12:00:00+00'), false, 'another wedding has its own (no) deadline');

-- ===== rsvp_set_deadline (AC9, BR6) ======================================================================
select pg_temp.c($$select public.rsvp_set_deadline(null, 0, '2027-01-01 12:00:00+00')$$) as r \gset d0_
select is(:'d0_r'::jsonb::text, '{"version": 0, "responses_until": null}', 'removing a deadline that does not exist: version 0, nothing created');
select is((select count(*)::int from public.rsvp_settings where wedding_id = :'w1_wedding'::uuid), 0, 'no row was created');
select pg_temp.c($$select public.rsvp_set_deadline('2027-06-12', 0, '2027-01-01 12:00:00+00')$$) as r \gset d1_
select is(:'d1_r'::jsonb::text, '{"version": 1, "responses_until": "2027-06-12"}', 'first save: version 1');
select is((select created_by is not null and responses_until = date '2027-06-12' from public.rsvp_settings where wedding_id = :'w1_wedding'::uuid), true, 'the row is created by the partner');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-06-20', 0, '2027-01-01 12:00:00+00')$q$)$$, 'P0001', 'deadline_changed', 'a stale version (0, but the row exists): deadline_changed');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-06-20', null, '2027-01-01 12:00:00+00')$q$)$$, 'P0001', 'deadline_changed', 'null counts as "no row yet"');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-06-20', 7, '2027-01-01 12:00:00+00')$q$)$$, 'P0001', 'deadline_changed', 'a wrong version');
select is(pg_temp.c($$select public.rsvp_set_deadline('2027-06-20', 1, '2027-01-01 12:00:00+00')$$)::text, '{"version": 2, "responses_until": "2027-06-20"}', 'the right version: changed, version 2');
select is(pg_temp.c($$select public.rsvp_set_deadline('2027-06-20', 2, '2027-01-01 12:00:00+00')$$)::text, '{"version": 2, "responses_until": "2027-06-20"}', 'the same date again: no write, no bump');
select is(pg_temp.c($$select public.rsvp_set_deadline(null, 2, '2027-01-01 12:00:00+00')$$)::text, '{"version": 3, "responses_until": null}', 'null removes it (BR6)');
select is((select count(*)::int from public.rsvp_settings where wedding_id = :'w1_wedding'::uuid and responses_until is null), 1, 'the row stays, without a date');
-- the past is refused, today accepted until 23:59:59 Rome
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-03-09', 3, '2027-03-10 12:00:00+00')$q$)$$, 'P0001', 'deadline_past', 'yesterday: deadline_past');
select is(pg_temp.c($$select public.rsvp_set_deadline('2027-05-10', 3, '2027-05-10 21:30:00+00')$$) ->> 'responses_until', '2027-05-10', '"oggi" accepted at 23:30 Rome');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-05-10', 4, '2027-05-10 22:30:00+00')$q$)$$, 'P0001', 'deadline_past', '"oggi" refused at 00:30 Rome of the next day');
select is((select (pg_temp.c(format($$select public.rsvp_set_deadline('2027-03-27', 4, %L)$$, '2027-03-27 22:59:59+00')) ->> 'responses_until')), '2027-03-27', 'DST: 2027-03-27 accepted at 22:59:59Z (23:59:59 Rome)');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-03-27', 5, '2027-03-27 23:00:00+00')$q$)$$, 'P0001', 'deadline_past', 'DST: refused at 23:00Z');
select is((select (pg_temp.c(format($$select public.rsvp_set_deadline('2027-03-28', 5, %L)$$, '2027-03-28 21:59:59+00')) ->> 'responses_until')), '2027-03-28', 'DST starts: 2027-03-28 accepted at 21:59:59Z');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-03-28', 6, '2027-03-28 22:00:00+00')$q$)$$, 'P0001', 'deadline_past', 'DST starts: refused at 22:00Z');
select is((select (pg_temp.c(format($$select public.rsvp_set_deadline('2027-10-31', 6, %L)$$, '2027-10-31 22:59:59+00')) ->> 'responses_until')), '2027-10-31', 'DST ends: 2027-10-31 accepted at 22:59:59Z');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2027-10-31', 7, '2027-10-31 23:00:00+00')$q$)$$, 'P0001', 'deadline_past', 'DST ends: refused at 23:00Z');
select is((select responses_until::text from public.rsvp_settings where wedding_id = :'w1_wedding'::uuid), '2027-10-31', 'the refusals changed nothing');
-- the other wedding is not touched, and one wedding cannot read or write the other's row
select is((select count(*)::int from public.rsvp_settings where wedding_id = :'w2_wedding'::uuid), 0, 'W2 untouched');
-- rsvp_status with p_now
select pg_temp.c($$select public.rsvp_status('2027-10-31 22:59:59+00')$$) as r \gset st1_
select pg_temp.c($$select public.rsvp_status('2027-10-31 23:00:00+00')$$) as r \gset st2_
select is((:'st1_r'::jsonb ->> 'deadline_closed') || ':' || (:'st2_r'::jsonb ->> 'deadline_closed'), 'false:true', 'rsvp_status.deadline_closed follows p_now (the same rule)');
select is((:'st1_r'::jsonb ->> 'responses_until') || ':' || (:'st1_r'::jsonb ->> 'deadline_version'), '2027-10-31:' || (select deadline_version from public.rsvp_settings where wedding_id = :'w1_wedding'::uuid), 'responses_until and deadline_version');
select is(:'st1_r'::jsonb ? 'settings_version', false, 'the old settings_version key is gone (nothing released used it)');
select is(pg_temp.c($$select public.rsvp_status()$$, 'f2') ->> 'deadline_version', '0', 'no row: deadline_version 0 (what set_deadline expects)');
select is(pg_temp.c($$select public.rsvp_status()$$, 'f2') -> 'responses_until', 'null'::jsonb, 'and responses_until is present as null (writesReady)');
-- answers are written even when the deadline is closed (AC4, PO-4)
update public.rsvp_settings set responses_until = date '2020-01-01' where wedding_id = :'w1_wedding'::uuid;
select is(private.rsvp_deadline_closed(:'w1_wedding'::uuid), true, 'the deadline of W1 is in the past: closed');
select is(pg_temp.c($$select public.rsvp_set_response('@005', 'yes', '{}', null, null)$$) ->> 'changed', 'true', 'set_response works when the responses are closed, with no link at all');
select is(pg_temp.c($$select public.rsvp_mark_presence(array['@006']::uuid[], 'no')$$) -> 'changed' -> 0 ->> 'id', pg_temp.u('006')::text, 'mark_presence works too');

-- ===== Date notice (AC14, BR9) ============================================================================
select pg_temp.run(format($q$select public.complete_onboarding(%L::jsonb, %L::jsonb)$q$,
  jsonb_build_array(jsonb_build_object('kind', 'fixed', 'date_from', (private.rome_today() + 200)::text, 'label', 'Settembre')),
  jsonb_build_array(jsonb_build_object('template_key', 'scegli-data-e-location', 'template_version', 1, 'title', 'Scegliere data e location', 'offset', null))), 'f3');
select d.id as dd from public.decisions d where d.wedding_id = :'w3_wedding'::uuid and d.key = 'date' \gset
select o.id as od from public.decision_options o where o.decision_id = :'dd'::uuid \gset
select pg_temp.c(format($$select public.rsvp_status()$$), 'f3') as r \gset n0_
select is((:'n0_r'::jsonb -> 'wedding_date') = 'null'::jsonb and (:'n0_r'::jsonb -> 'date_chosen_at') = 'null'::jsonb, true, 'date not chosen: wedding_date and date_chosen_at are null');
select throws_ok(format($$select pg_temp.c(%L, 'f3')$$, format($q$select public.rsvp_dismiss_date_notice(%L)$q$, now())), 'P0001', 'date_changed', 'nothing to dismiss before the date is taken');
select pg_temp.run(format($q$select public.choose_option(%L, %L)$q$, :'dd', :'od'), 'f3');
alter table public.decisions disable trigger user;
update public.decisions set chosen_at = timestamptz '2026-12-01 10:00:00+00' where id = :'dd'::uuid;
alter table public.decisions enable trigger user;
select pg_temp.c($$select public.rsvp_status()$$, 'f3') as r \gset n1_
select is(:'n1_r'::jsonb ->> 'wedding_date', (private.rome_today() + 200)::text, 'wedding_date = the chosen date');
select is(:'n1_r'::jsonb ->> 'date_chosen_at', '2026-12-01T10:00:00+00:00', 'date_chosen_at = when it was chosen (opaque string)');
select is(:'n1_r'::jsonb -> 'date_notice_dismissed_for', 'null'::jsonb, 'not dismissed yet');
select throws_ok(format($$select pg_temp.c(%L, 'f3')$$, $q$select public.rsvp_dismiss_date_notice('2026-12-01T10:00:01Z')$q$), 'P0001', 'date_changed', 'a different chosen_at: date_changed');
select throws_ok(format($$select pg_temp.c(%L, 'f3')$$, $q$select public.rsvp_dismiss_date_notice(null)$q$), 'P0001', 'date_changed', 'null: date_changed');
select is(pg_temp.c(format($$select public.rsvp_dismiss_date_notice(%L)$$, :'n1_r'::jsonb ->> 'date_chosen_at'), 'f3')::text, '{"date_notice_dismissed_for": "2026-12-01T10:00:00+00:00"}', '"Ho capito" with the current chosen_at: saved');
select pg_temp.c($$select public.rsvp_status()$$, 'f3') as r \gset n2_
select is(:'n2_r'::jsonb ->> 'date_notice_dismissed_for', :'n2_r'::jsonb ->> 'date_chosen_at', 'for both partners: dismissed_for = chosen_at (one row per wedding)');
select version as v_dis, deadline_version as dv_dis from public.rsvp_settings where wedding_id = :'w3_wedding'::uuid \gset
select is(pg_temp.c(format($$select public.rsvp_dismiss_date_notice(%L)$$, :'n1_r'::jsonb ->> 'date_chosen_at'), 'f3') ->> 'date_notice_dismissed_for', '2026-12-01T10:00:00+00:00', 'dismissing again: idempotent');
select is((select version from public.rsvp_settings where wedding_id = :'w3_wedding'::uuid), :v_dis::int, 'and writes nothing (the row version stays)');
select is((select deadline_version from public.rsvp_settings where wedding_id = :'w3_wedding'::uuid), :dv_dis::int, 'REV-50: the dismissal never moves deadline_version');
-- dismiss, then set_deadline with the token read BEFORE the dismissal: no false conflict (a fresh wedding)
select is(pg_temp.c($$select public.rsvp_set_deadline('2027-12-01', 0, '2027-01-01 12:00:00+00')$$, 'f3')::text, '{"version": 1, "responses_until": "2027-12-01"}', 'REV-50: "Ho capito" saved, then set_deadline with the token read before it (0): accepted, no false conflict');
-- SEC-12: finite, at most 3 years ahead; REV-51: token is mandatory in a restore item
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('infinity', 1, '2027-01-01 12:00:00+00')$q$, 'f3')$$, 'P0001', 'deadline_invalid', 'SEC-12: infinity is refused');
select throws_ok($$select pg_temp.c($q$select public.rsvp_set_deadline('2031-01-02', 1, '2027-01-01 12:00:00+00')$q$, 'f3')$$, 'P0001', 'deadline_invalid', 'SEC-12: more than 3 years ahead is refused');
select is(pg_temp.c($$select public.rsvp_set_deadline('2030-01-01', 1, '2027-01-01 12:00:00+00')$$, 'f3') ->> 'responses_until', '2030-01-01', 'SEC-12: three years ahead is fine');
select throws_ok($$select pg_temp.c($q$select public.rsvp_restore_responses('[{"id":"@025","previous":null}]')$q$)$$, 'P0001', 'invalid_items', 'REV-51: an item without token is invalid');
select throws_ok($$select pg_temp.c($q$select public.rsvp_restore_responses('[{"id":"@025","token":null,"previous":{"status":"yes","source":"couple","answered_at":"2026-01-01T00:00:00Z","diet_note":null}}]')$q$)$$, 'P0001', 'invalid_items', 'REV-51: a previous without diet is invalid');
select throws_ok($$select pg_temp.c($q$select public.rsvp_restore_responses('[{"id":"@025","token":null,"previous":{"status":"yes","diet":[],"diet_note":"x","source":"couple","answered_at":"-infinity"}}]')$q$)$$, 'P0001', 'invalid_items', 'SEC-12: answered_at -infinity is refused');
select throws_ok(format($$select pg_temp.c(%L)$$, format($q$select public.rsvp_restore_responses('[{"id":"@025","token":null,"previous":{"status":"yes","diet":[],"diet_note":"%s","source":"couple","answered_at":"2026-01-01T00:00:00Z"}}]')$q$, repeat('n', 201))), 'P0001', 'invalid_items', 'SEC-11: a note over 200 is refused by the function itself');
select throws_ok($$select pg_temp.c($q$select public.rsvp_restore_responses('[{"id":"@025","token":null,"previous":{"status":"yes","diet":[],"diet_note":"   ","source":"couple","answered_at":"2026-01-01T00:00:00Z"}}]')$q$)$$, 'P0001', 'invalid_items', 'SEC-11: a blank note is refused');
-- SEC-11: a guest's insert meanwhile (the row exists, token null) is "left", not a failure of the chunk
select is(pg_temp.c(format($$select public.rsvp_restore_responses(%L::jsonb)$$, jsonb_build_array(
  jsonb_build_object('id', pg_temp.u('025'), 'token', null, 'previous', jsonb_build_object('status', 'no', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'guest', 'answered_at', '2026-01-01T00:00:00Z'))))) ->> 'left', '1', 'SEC-11: the row exists although the token says "no row": left');
-- the date is reopened and chosen again: a new chosen_at, the old dismissal no longer matches
select pg_temp.run(format($q$select public.reopen_decision(%L, 'cambio')$q$, :'dd'), 'f3');
select is(pg_temp.c($$select public.rsvp_status()$$, 'f3') -> 'date_chosen_at', 'null'::jsonb, 'reopened: date_chosen_at null, wedding_date null');
select throws_ok(format($$select pg_temp.c(%L, 'f3')$$, $q$select public.rsvp_dismiss_date_notice('2026-12-01T10:00:00Z')$q$), 'P0001', 'date_changed', 'reopened: the old chosen_at cannot be dismissed');
select pg_temp.run(format($q$select public.choose_option(%L, %L)$q$, :'dd', :'od'), 'f3');
select pg_temp.c($$select public.rsvp_status()$$, 'f3') as r \gset n3_
select is((:'n3_r'::jsonb ->> 'date_chosen_at') is distinct from (:'n3_r'::jsonb ->> 'date_notice_dismissed_for'), true, 'chosen again: a new chosen_at, the dismissal is stale (the notice shows again)');
select throws_ok(format($$select pg_temp.c(%L, 'f3')$$, $q$select public.rsvp_dismiss_date_notice('2026-12-01T10:00:00Z')$q$), 'P0001', 'date_changed', 'and the old value is refused');
-- AC14 with fixed instants: who answered before chosen_at (answered_at < chosen_at) is counted
select pg_temp.c(format($$select public.rsvp_dismiss_date_notice(%L)$$, :'n3_r'::jsonb ->> 'date_chosen_at'), 'f3') as r \gset n4_
select is(:'n4_r'::jsonb ->> 'date_notice_dismissed_for', :'n3_r'::jsonb ->> 'date_chosen_at', 'the new date can be dismissed in turn');
insert into public.guests (id, wedding_id, first_name) values (pg_temp.u('031'), :'w3_wedding'::uuid, 'Q1'), (pg_temp.u('032'), :'w3_wedding'::uuid, 'Q2'), (pg_temp.u('033'), :'w3_wedding'::uuid, 'Q3');
insert into public.rsvp_responses (id, wedding_id, status) values (pg_temp.u('031'), :'w3_wedding'::uuid, 'yes'), (pg_temp.u('032'), :'w3_wedding'::uuid, 'no'), (pg_temp.u('033'), :'w3_wedding'::uuid, 'yes');
select pg_temp.fix(pg_temp.u('031'), (:'n3_r'::jsonb ->> 'date_chosen_at')::timestamptz - interval '1 microsecond', null) as _ \gset
select pg_temp.fix(pg_temp.u('032'), (:'n3_r'::jsonb ->> 'date_chosen_at')::timestamptz, null) as _ \gset
select pg_temp.fix(pg_temp.u('033'), (:'n3_r'::jsonb ->> 'date_chosen_at')::timestamptz + interval '1 microsecond', null) as _ \gset
select is((select count(*)::int from public.rsvp_responses r where r.wedding_id = :'w3_wedding'::uuid
  and r.answered_at < (public_status.v ->> 'date_chosen_at')::timestamptz), 1,
  'AC14 contract: only the answer strictly before chosen_at counts (equal and later do not), compared at microsecond precision')
from (select pg_temp.c($$select public.rsvp_status()$$, 'f3') v) public_status;

-- ===== Audit: the deadline is audited, answers and preferences never (AC15) ==============================
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'rsvp_settings' and wedding_id = :'w1_wedding'::uuid and op = 'INSERT'), '>=', 1, 'rsvp_settings INSERT is audited');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'rsvp_settings' and wedding_id = :'w1_wedding'::uuid and op = 'UPDATE'), '>=', 2, 'rsvp_settings UPDATE is audited');
select is((select count(*)::int from public.audit_log where table_name = 'rsvp_settings' and new_data ? 'responses_until' and new_data ? 'date_notice_dismissed_for'), (select count(*)::int from public.audit_log where table_name = 'rsvp_settings' and op <> 'DELETE'), 'the audit of rsvp_settings carries every column');
select is((select count(*)::int from public.audit_log a where a.table_name = 'rsvp_responses'
  and (coalesce(a.old_data, '{}'::jsonb) ?| array['status', 'diet', 'diet_note'] or coalesce(a.new_data, '{}'::jsonb) ?| array['status', 'diet', 'diet_note'])), 0, 'no audit row of rsvp_responses carries status, diet or diet_note (all RPCs of this file ran)');
select is((select count(*)::int from public.audit_log a where (coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '')) like '%CANARY%'), 0, 'the canary note appears nowhere in the audit');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'rsvp_responses' and actor_id = :'w1_founder'::uuid), '>', 0, 'the audit is not vacuous: the couple''s writes are attributed to them');
select is((select count(*)::int from public.audit_log a where a.table_name = 'rsvp_responses' and a.op = 'DELETE' and a.actor_id = :'w1_founder'::uuid), (select count(*)::int from public.audit_log a where a.table_name = 'rsvp_responses' and a.op = 'DELETE' and a.wedding_id = :'w1_wedding'::uuid), 'deletes are audited too (no answer content)');

select * from finish();
rollback;
