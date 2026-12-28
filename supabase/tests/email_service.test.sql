-- FEAT-2026-026 / E1: public.email_services (the e-mail service chosen in the app, ADR-0010) and its five functions.
-- Catalog first (production gives service_role no table privilege, the local stack gives all: grants are checked,
-- not only behaviour), then behaviour: errors, two partners together, one active service, audit without secrets.
-- Expected values are written by hand from brief AC20, AC21, BR19 and plan section 0. All data is FAKE.
begin;
select plan(129);

select * from tests.make_wedding('es1') \gset w1_
select * from tests.make_wedding('es2') \gset w2_
select tests.make_user('es.partnerb@example.test') as pb \gset
select tests.make_user('es.family@example.test') as fam \gset
select tests.make_user('es.planner@example.test') as pl \gset
select tests.make_user('es.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role, partner_slot) values
  (:'w1_wedding'::uuid, :'pb'::uuid, 'partner', 'B'),
  (:'w1_wedding'::uuid, :'fam'::uuid, 'family', null),
  (:'w1_wedding'::uuid, :'pl'::uuid, 'planner', null);

-- 'ok' or 'E:<sqlstate>:<message>:<detail>' for any statement run as the current role.
create function pg_temp.t(p_sql text) returns text language plpgsql as $$
declare
  v_state text;
  v_msg text;
  v_detail text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text, v_detail = pg_exception_detail;
  return 'E:' || v_state || ':' || v_msg || ':' || coalesce(v_detail, '');
end;
$$;

-- Saving is the secret key's alone and takes the actor: this stands for the server, acting for the user logged in now.
create function pg_temp.sv(p_service text, p_ver integer, p_fields jsonb, p_secret bytea, p_tested boolean)
returns jsonb language plpgsql as $$
declare
  v_actor uuid := auth.uid();
  v_role text := current_user;
  r jsonb;
begin
  perform set_config('role', 'service_role', true);
  r := public.email_service_save(v_actor, p_service, p_ver, p_fields, p_secret, p_tested);
  perform set_config('role', v_role, true);
  return r;
end;
$$;

-- ===== Catalog ======================================================================================
select has_table('public', 'email_services', 'email_services exists');
select is((select relrowsecurity from pg_class where oid = 'public.email_services'::regclass), true, 'RLS is on');
select is((select array_agg(role || ':' || area || ':' || action order by role, action) from private.role_permissions where area = 'email_service'),
  array['partner:email_service:read', 'partner:email_service:write']::text[], 'area email_service: partner read and write, nobody else');

-- secret_box: nobody, every privilege, every role
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r,
  unnest(array['select', 'insert', 'update', 'references']) p
  where has_column_privilege(r, 'public.email_services', 'secret_box', p)), 0,
  'secret_box: no API role has any privilege on it');
select ok(not has_table_privilege('authenticated', 'public.email_services', 'select'), 'authenticated has no table-wide SELECT');
select is((select count(*)::int from pg_attribute a where a.attrelid = 'public.email_services'::regclass and a.attnum > 0
  and not a.attisdropped and has_column_privilege('authenticated', a.attrelid, a.attname, 'select')),
  (select count(*)::int - 1 from pg_attribute a where a.attrelid = 'public.email_services'::regclass and a.attnum > 0 and not a.attisdropped),
  'authenticated reads every column but secret_box');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r, pg_attribute a,
  unnest(array['insert', 'update']) p
  where a.attrelid = 'public.email_services'::regclass and a.attnum > 0 and not a.attisdropped
  and has_column_privilege(r, a.attrelid, a.attname, p)), 0, 'no API role may INSERT or UPDATE any column');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r,
  unnest(array['delete', 'truncate', 'trigger', 'references']) p
  where has_table_privilege(r, 'public.email_services', p)), 0, 'no API role has DELETE, TRUNCATE, TRIGGER or REFERENCES');
select is((select count(*)::int from pg_attribute a where a.attrelid = 'public.email_services'::regclass and a.attnum > 0
  and not a.attisdropped and has_column_privilege('anon', a.attrelid, a.attname, 'select')), 0, 'anon reads nothing');
select is((select count(*)::int from pg_attribute a where a.attrelid = 'public.email_services'::regclass and a.attnum > 0
  and not a.attisdropped and has_column_privilege('service_role', a.attrelid, a.attname, 'select')), 2,
  'service_role reads two columns only');
select is((select array_agg(a.attname::text order by a.attname::text) from pg_attribute a where a.attrelid = 'public.email_services'::regclass
  and a.attnum > 0 and not a.attisdropped and has_column_privilege('service_role', a.attrelid, a.attname, 'select')),
  array['id', 'wedding_id']::text[], 'they are id and wedding_id: nothing personal, nothing secret');
select is((select count(*)::int from pg_policy where polrelid = 'public.email_services'::regclass), 1, 'one RLS policy (SELECT)');
select is((select count(*)::int from pg_trigger t where t.tgrelid = 'public.email_services'::regclass and not t.tgisinternal), 4,
  'four triggers: audit cols, version, guard, audit');
select is((select encode(t.tgargs, 'hex') from pg_trigger t where t.tgrelid = 'public.email_services'::regclass and t.tgname = 'email_services_audit'),
  '7365637265745f626f7800616464726573730073656e6465725f6e616d65007265706c795f746f00',  -- secret_box NUL address NUL sender_name NUL reply_to NUL
  'the audit trigger excludes secret_box, address, sender_name, reply_to');
select is((select count(*)::int from pg_index i where i.indrelid = 'public.email_services'::regclass and i.indisunique
  and i.indpred is not null and i.indexrelid::regclass::text = 'email_services_one_active'), 1,
  'one partial unique index: one active service per installation');

-- functions: EXECUTE per role, SECURITY DEFINER, fixed search_path, never `immutable`
create temp table fn (sig text, klass text);
insert into fn values
  ('public.email_service_save(uuid,text,integer,jsonb,bytea,boolean)', 'service'),
  ('public.email_service_activate(text,text)', 'user'),
  ('public.email_service_clear(text,integer)', 'user'),
  ('public.email_service_read(uuid,text,boolean)', 'service'),
  ('public.email_service_report(uuid,integer,text)', 'service'),
  ('public.email_service_test_take(uuid)', 'service');
select is((select count(*)::int from fn where has_function_privilege('authenticated', sig, 'execute') <> (klass = 'user')), 0,
  'authenticated may execute exactly switch-on/off and clear (save is the secret key''s alone)');
select is((select count(*)::int from fn where not has_function_privilege('service_role', sig, 'execute')), 0,
  'service_role may execute all six (the matrix rule); activate and clear refuse it without a signed-in partner');
select is((select count(*)::int from fn where has_function_privilege('anon', sig, 'execute')), 0, 'anon executes none');
select is((select count(*)::int from fn where has_function_privilege('public', sig, 'execute')), 0, 'PUBLIC executes none');
select ok(not has_function_privilege('authenticated', 'private.email_service_clean(text,text)', 'execute')
  and not has_function_privilege('anon', 'private.email_service_clean(text,text)', 'execute'), 'the private helper is not executable by API roles');
select is((select count(*)::int from fn join pg_proc p on p.oid = fn.sig::regprocedure
  where p.prosecdef and p.prolang = (select oid from pg_language where lanname = 'plpgsql') and p.provolatile <> 'i'
  and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=pg_catalog, pg_temp')), 6,
  'six functions: plpgsql, SECURITY DEFINER, fixed search_path, not immutable');

-- ===== Writes: permission, validation ================================================================
select tests.login(:'w1_founder'::uuid);
select is(pg_temp.t(format($$select pg_temp.sv('gmail', null, %L, decode(repeat('ab', 40), 'hex'), false)$$,
  '{"address":"coppia@example.test"}')), 'E:P0001:test_needed:', 'a new row needs an accepted test');
select is((select count(*)::int from public.email_services), 0, 'nothing was saved without the test');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', null, %L, null, true)$$, '{"address":"coppia@example.test"}')),
  'E:P0001:invalid_field:secret:required', 'a new row needs a secret');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', null, %L, decode(repeat('ab', 40), 'hex'), true)$$, '{"address":"nonmail"}')),
  'E:P0001:invalid_field:address:invalid_email', 'address must look like an address');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', null, %L, decode(repeat('ab', 40), 'hex'), true)$$,
  '{"address":"coppia@example.test","sender_name":"Anna\nBcc: x@example.test"}')), 'E:P0001:invalid_field:sender_name:control_char',
  'a line break in the sender name is refused (header injection)');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', null, %L, decode(repeat('ab', 40), 'hex'), true)$$,
  '{"address":"coppia@example.test","guest_daily_cap":401}')), 'E:P0001:invalid_field:guest_daily_cap:too_high', 'gmail cap is at most 400');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', null, %L, decode(repeat('ab', 40), 'hex'), true)$$,
  '{"address":"coppia@example.test","extra":1}')), 'E:P0001:invalid_field:fields:unknown', 'unknown field key refused');
select is(pg_temp.t($$select pg_temp.sv('other', null, '{}', decode(repeat('ab', 40), 'hex'), true)$$),
  'E:P0001:invalid_field:service:unknown', 'unknown service refused');
select is(pg_temp.t($$select pg_temp.sv('gmail', null, '{"address":"coppia@example.test"}', decode(repeat('ab', 10), 'hex'), true)$$),
  'E:P0001:invalid_field:secret:invalid', 'a box too short to be a ciphertext is refused');
select is(pg_temp.t($$select pg_temp.sv('resend', null, '{"address":"info@example.test"}', decode(repeat('cd', 40), 'hex'), true)$$),
  'E:P0001:invalid_field:reply_to:required', 'resend needs the reply-to address');

-- create gmail (partner A)
select is((select pg_temp.sv('gmail', null,
  '{"address":"coppia@example.test","sender_name":"Anna e Luca","guest_daily_cap":300}', decode(repeat('ab', 40), 'hex'), true) ->> 'version'),
  '1', 'partner A creates the gmail row: version 1');
select is(pg_temp.t($$select pg_temp.sv('gmail', null, '{"address":"coppia@example.test"}', decode(repeat('ab', 40), 'hex'), true)$$),
  'E:P0001:changed_elsewhere:', 'creating a row that exists: changed_elsewhere');
select is((select count(*)::int from public.email_services where service = 'gmail' and secret_saved_at is not null and tested_at is not null
  and not is_active and secret_saved_by = :'w1_founder'::uuid and guest_daily_cap = 300), 1, 'row stored: secret and test stamped, not active');
select throws_ok($$select secret_box from public.email_services$$, '42501', null, 'secret_box: SELECT refused to partner A');
select throws_ok($$select * from public.email_services$$, '42501', null, 'select * is refused too (no wildcard around the column grant)');
select is((select count(*)::int from public.email_services where address = 'coppia@example.test'), 1, 'the rest is readable by a partner');
select throws_ok($$insert into public.email_services (wedding_id, service) select wedding_id, 'resend' from public.email_services$$,
  '42501', null, 'no direct INSERT');
select throws_ok($$update public.email_services set sender_name = 'x'$$, '42501', null, 'no direct UPDATE');
select throws_ok($$delete from public.email_services$$, '42501', null, 'no direct DELETE');

-- two partners together: the second one never overwrites silently
reset role;
select tests.login(:'pb'::uuid);
select is((select count(*)::int from public.email_services), 1, 'partner B reads the same row');
select is((select pg_temp.sv('gmail', 1, '{"sender_name":"Luca e Anna"}', null, false) ->> 'version'), '2',
  'partner B changes only the sender name: no test needed, version 2');
reset role;
select tests.login(:'w1_founder'::uuid);
select is(pg_temp.t($$select pg_temp.sv('gmail', 1, '{"sender_name":"Anna"}', null, false)$$),
  'E:P0001:changed_elsewhere:', 'partner A still on version 1: changed_elsewhere');
select is((select sender_name from public.email_services), 'Luca e Anna', 'the first change stayed');
select is(pg_temp.t($$select pg_temp.sv('gmail', 2, '{"address":"altro@example.test"}', null, false)$$),
  'E:P0001:test_needed:', 'a new address needs the test, secret kept');
select is((select address from public.email_services), 'coppia@example.test', 'nothing saved: the previous address stays');
select is((select pg_temp.sv('gmail', 2, '{"address":"altro@example.test"}', null, true) ->> 'version'), '3',
  'new address with an accepted test: saved');

-- ===== Roles without the area ========================================================================
reset role;
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.email_services), 0, 'family reads nothing');
select is(pg_temp.t($$select pg_temp.sv('gmail', 3, '{"sender_name":"x"}', null, false)$$), 'E:42501:insufficient_privilege:', 'family cannot save');
select is(pg_temp.t($$select public.email_service_activate(null, null)$$), 'E:42501:insufficient_privilege:', 'family cannot activate');
select is(pg_temp.t($$select public.email_service_clear('gmail', 3)$$), 'E:42501:insufficient_privilege:', 'family cannot clear');
reset role;
select tests.login(:'pl'::uuid);
select is(pg_temp.t($$select pg_temp.sv('gmail', 3, '{"sender_name":"x"}', null, false)$$), 'E:42501:insufficient_privilege:', 'planner cannot save');
reset role;
select tests.login(:'st'::uuid);
select is(pg_temp.t($$select pg_temp.sv('gmail', null, '{"address":"x@example.test"}', decode(repeat('ab', 40), 'hex'), true)$$),
  'E:42501:insufficient_privilege:', 'a user without a wedding cannot save');
reset role;
select tests.login_anon();
select throws_ok($$select public.email_service_save(gen_random_uuid(), 'gmail', 3, '{}', null, false)$$, '42501', 'permission denied for function email_service_save', 'anon cannot execute save');
select throws_ok($$select public.email_service_read(null, null)$$, '42501', null, 'anon cannot execute read');
reset role;
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.email_service_save(gen_random_uuid(), 'gmail', null, '{"address":"x@example.test"}', decode(repeat('ab', 40), 'hex'), true)$$,
  '42501', 'permission denied for function email_service_save', 'authenticated cannot execute save: a stolen session cannot write the box, the test stamp or an address');
select throws_ok($$select public.email_service_test_take(gen_random_uuid())$$, '42501', 'permission denied for function email_service_test_take', 'authenticated cannot execute test_take');
select throws_ok($$select public.email_service_read(null, null)$$, '42501', null, 'authenticated cannot execute read (the only door to the secret)');
select throws_ok($$select public.email_service_report(gen_random_uuid(), 1, 'x')$$, '42501', null, 'authenticated cannot execute report');

-- ===== Activation ====================================================================================
select is(pg_temp.t($$select public.email_service_activate('resend', null)$$), 'E:P0001:not_configured:', 'a service never configured cannot be activated');
select is(pg_temp.t($$select public.email_service_activate('gmail', 'resend')$$), 'E:P0001:changed_elsewhere:', 'expected active that is not the real one: changed_elsewhere');
reset role;
update public.email_services set tested_at = now() - interval '25 hours';
select tests.login(:'w1_founder'::uuid);
select is(pg_temp.t($$select public.email_service_activate('gmail', null)$$), 'E:P0001:test_needed:', 'a test older than 24 hours: test_needed');
reset role;
update public.email_services set tested_at = now() - interval '23 hours';
select tests.login(:'w1_founder'::uuid);
select is((select public.email_service_activate('gmail', null) ->> 'active'), 'gmail', 'a test of 23 hours: gmail is on');
select is((select count(*)::int from public.email_services where is_active), 1, 'one active row');

-- the other service, a second wedding
select is((select pg_temp.sv('resend', null,
  '{"address":"info@example.test","reply_to":"coppia@example.test","sender_name":"Anna e Luca","guest_daily_cap":1000}',
  decode(repeat('cd', 40), 'hex'), true) ->> 'version'), '1', 'resend row created');
select is((select count(*)::int from public.email_services), 2, 'both services kept, one row each');
reset role;
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.email_services), 0, 'the other wedding reads nothing of the first');
select is((select pg_temp.sv('resend', null, '{"address":"info@example.test","reply_to":"altro@example.test"}',
  decode(repeat('ef', 40), 'hex'), true) ->> 'version'), '1', 'the second wedding saves its own row');
select is(pg_temp.t($$select public.email_service_activate('resend', null)$$), 'E:P0001:other_wedding:',
  'the second wedding cannot take the service while the first one has it');
select is(pg_temp.t($$select public.email_service_activate(null, 'gmail')$$), 'E:P0001:other_wedding:', 'nor switch the first wedding off');
select is((select count(*)::int from public.email_services), 1, 'it still reads only its own row');
reset role;
select tests.login(:'w1_founder'::uuid);

select is((select public.email_service_activate('resend', 'gmail') ->> 'active'), 'resend', 'switch gmail to resend');
select is((select string_agg(service, ',' order by service) from public.email_services where is_active), 'resend', 'only resend is on');
select is((select count(*)::int from public.email_services where service = 'gmail' and address = 'altro@example.test' and secret_saved_at is not null),
  1, 'gmail data kept while resend is on');
select is((select public.email_service_activate('gmail', 'resend') ->> 'active'), 'gmail', 'and back to gmail');
select is((select public.email_service_activate(null, 'gmail') ->> 'active'), null, 'switch off');
select is((select count(*)::int from public.email_services where is_active), 0, 'nothing active');
select is((select public.email_service_activate(null, null) ->> 'active'), null, 'switching off when nothing is on is a no-op');

-- ===== Re-test of unchanged data after 24 hours ======================================================
reset role;
update public.email_services set tested_at = now() - interval '25 hours' where service = 'gmail';
select tests.login(:'w1_founder'::uuid);
select version as rv from public.email_services where service = 'gmail' \gset
select is(pg_temp.t($$select public.email_service_activate('gmail', null)$$), 'E:P0001:test_needed:', 'test of 25 hours: cannot switch on');
select is((select pg_temp.sv('gmail', :rv, '{}', null, true) ->> 'version'), :'rv', 'accepted re-test of the same data: version does not move');
select is((select count(*)::int from public.email_services where service = 'gmail' and tested_at > now() - interval '1 minute'), 1, 'the re-test refreshed tested_at');
select is((select public.email_service_activate('gmail', null) ->> 'active'), 'gmail', 'then the service switches on');
select public.email_service_activate(null, 'gmail');
reset role;
select tests.login(:'pb'::uuid);
select is((select pg_temp.sv('gmail', :rv + 2, '{"sender_name":"Luca e Anna"}', null, false) ->> 'version'), (:rv + 3)::text,
  'only the two real changes (on, off) bumped the version; the next save with the current version works');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', %s, '{"sender_name":"x"}', null, false)$$, :rv)), 'E:P0001:changed_elsewhere:',
  'a form opened before the real changes still conflicts');
reset role;
select tests.login(:'w1_founder'::uuid);

-- ===== Server side: read and report ==================================================================
select public.email_service_activate('gmail', null);
reset role;
select tests.login_service();
select is((select public.email_service_read() ->> 'service'), 'gmail', 'no argument: the active service');
select is((select public.email_service_read() ->> 'secret_box'), encode(decode(repeat('ab', 40), 'hex'), 'base64'), 'the secret box comes back, base64');
select is((select public.email_service_read(:'w1_wedding'::uuid, 'resend') ->> 'address'), 'info@example.test', 'by wedding and service');
select is((select public.email_service_read(:'w2_wedding'::uuid, 'gmail')), null, 'a service not configured: null');
select is((select public.email_service_read(:'w1_wedding'::uuid, null) ->> 'service'), 'gmail', 'wedding only: its active one');
select is(pg_temp.t($$select public.email_service_activate(null, 'gmail')$$), 'E:42501:insufficient_privilege:', 'the secret key cannot switch the service off: no signed-in partner');
select is(pg_temp.t($$select secret_box from public.email_services$$), 'E:42501:permission denied for table email_services:', 'service_role cannot select secret_box directly');
select is(pg_temp.t($$select * from public.email_services$$), 'E:42501:permission denied for table email_services:', 'nor with select *');
select is(pg_temp.t($$select address from public.email_services$$), 'E:42501:permission denied for table email_services:', 'nor the address');
select is(pg_temp.t($$select id, wedding_id from public.email_services$$), 'ok', 'the identifiers are readable');
reset role;
select public.email_service_read(:'w1_wedding'::uuid, 'gmail') ->> 'id' as gid \gset
select (public.email_service_read(:'w1_wedding'::uuid, 'gmail') ->> 'version')::int as gver \gset
select tests.login_service();
select is((select public.email_service_report(:'gid'::uuid, :gver + 5, 'gmail_auth_failed')), false, 'a failure reported on another version is ignored');
select is(pg_temp.t(format($$select public.email_service_report(%L, %s, 'Bad Code')$$, :'gid', :gver)), 'E:P0001:invalid_field:code:invalid', 'a code must be a short slug');
select is((select public.email_service_report(:'gid'::uuid, :gver, 'gmail_auth_failed')), true, 'a failure on the right version is marked');
select is((select public.email_service_report(:'gid'::uuid, :gver, 'gmail_auth_failed')), true, 'a failure mark does not move the version: it can be repeated, never conflicts');
select is((select (public.email_service_read(:'w1_wedding'::uuid, 'gmail') ->> 'version')::int), :gver, 'the version did not move');
select is((select public.email_service_read(:'w1_wedding'::uuid, 'gmail') ->> 'failed_code'), 'gmail_auth_failed', 'read shows the failure');

-- ===== After a failure: test again, then clear ========================================================
reset role;
select tests.login(:'w1_founder'::uuid);
select is(pg_temp.t($$select public.email_service_activate(null, 'gmail')$$), 'ok', 'switch off');
select is(pg_temp.t($$select public.email_service_activate('gmail', null)$$), 'E:P0001:test_needed:', 'a service with a failure needs a new test before it is on');
select version as v from public.email_services where service = 'gmail' \gset
select is((select pg_temp.sv('gmail', :v, '{"address":"nuovo@example.test"}', decode(repeat('12', 40), 'hex'), true) ->> 'version'),
  (:v + 1)::text, 'new password and address with an accepted test');
select is((select count(*)::int from public.email_services where service = 'gmail' and failed_code is null and failed_at is null
  and tested_at > now() - interval '1 minute'), 1, 'the failure is cleared by the new test');
select is((select public.email_service_activate('gmail', null) ->> 'active'), 'gmail', 'on again');
select is(pg_temp.t(format($$select public.email_service_clear('gmail', %s)$$, :v)), 'E:P0001:changed_elsewhere:', 'clear on an old version: changed_elsewhere');
select is(pg_temp.t($$select public.email_service_clear('other', 1)$$), 'E:P0001:not_configured:', 'clear of an unknown row: not_configured');
select version as v2 from public.email_services where service = 'gmail' \gset
select is((select public.email_service_clear('gmail', :v2) ->> 'version'), (:v2 + 1)::text, 'clear removes the password');
select is((select count(*)::int from public.email_services where service = 'gmail' and not is_active and secret_saved_at is null
  and tested_at is null and address = 'nuovo@example.test'), 1, 'cleared: off, no secret, no test; address kept');
select is(pg_temp.t($$select public.email_service_activate('gmail', null)$$), 'E:P0001:not_configured:', 'a cleared service cannot be switched on');
reset role;
select tests.login_service();
select is((select public.email_service_read(:'w1_wedding'::uuid, 'resend', false) ? 'secret_box'), false, 'with_secret = false: the box is not in the object');
select is((select public.email_service_read(:'w1_wedding'::uuid, 'resend', false) ->> 'address'), 'info@example.test', 'with_secret = false: the rest is there');

-- test-mail limiter: 5 in 10 minutes per wedding, a refusal writes nothing, another wedding is not touched
select is((select count(*)::int from generate_series(1, 5) where public.email_service_test_take(:'w1_founder'::uuid)), 5, 'five test mails are accepted');
select is((select public.email_service_test_take(:'w1_founder'::uuid)), false, 'the sixth within ten minutes is refused');
select is((select public.email_service_test_take(:'w2_founder'::uuid)), true, 'another wedding has its own count');
select is(pg_temp.t(format($$select public.email_service_test_take(%L)$$, :'fam')), 'E:42501:insufficient_privilege:', 'a family member has no test mail');
select is(pg_temp.t(format($$select public.email_service_test_take(%L)$$, :'st')), 'E:42501:insufficient_privilege:', 'nor a user without a wedding');
reset role;
select is((select count(*)::int from private.email_service_tests where wedding_id = :'w1_wedding'::uuid), 5, 'the refusal wrote no row');
update private.email_service_tests set at = at - interval '11 minutes' where wedding_id = :'w1_wedding'::uuid;
select tests.login_service();
select is((select public.email_service_test_take(:'w1_founder'::uuid)), true, 'ten minutes later it counts again');
reset role;
insert into private.email_service_tests (wedding_id, at) select :'w1_wedding'::uuid, now() - interval '2 hours' from generate_series(1, 19);
select tests.login_service();
select is((select public.email_service_test_take(:'w1_founder'::uuid)), false, 'and never 20 or more in 24 hours');
reset role;

-- ===== Audit: who and when, never the address, the names or the ciphertext ============================
select ok((select count(*) from public.audit_log where table_name = 'email_services') >= 8, 'every change is audited');
select is((select count(*)::int from public.audit_log where table_name = 'email_services' and op = 'INSERT' and wedding_id = :'w1_wedding'::uuid
  and actor_id = :'w1_founder'::uuid), 2, 'rows created through the server are audited with the actor, not as the system');

-- Novità: who and what kind, for both partners (account_events); never a value (the table has no value column)
select is((select count(*)::int from public.account_events where wedding_id = :'w1_wedding'::uuid and kind = 'email_service_secret'), 3, 'new secret: three events (gmail, resend, new gmail password)');
select is((select count(*)::int from public.account_events where wedding_id = :'w1_wedding'::uuid and kind = 'email_service_address'), 2, 'new address: two events');
select is((select count(*)::int from public.account_events where wedding_id = :'w1_wedding'::uuid and kind = 'email_service_removed'), 1, 'removed: one event');
select ok((select count(*) from public.account_events where wedding_id = :'w1_wedding'::uuid and kind = 'email_service_on') >= 3
  and (select count(*) from public.account_events where wedding_id = :'w1_wedding'::uuid and kind = 'email_service_off') >= 3, 'switched on and off: events');
select is((select count(*)::int from public.account_events where wedding_id = :'w1_wedding'::uuid and kind like 'email_service_%'
  and actor_id not in (:'w1_founder'::uuid, :'pb'::uuid)), 0, 'every event names a partner of the wedding');
select is((select count(*)::int from public.audit_log where table_name = 'email_services'
  and (coalesce(new_data, '{}'::jsonb) ?| array['secret_box', 'address', 'sender_name', 'reply_to']
    or coalesce(old_data, '{}'::jsonb) ?| array['secret_box', 'address', 'sender_name', 'reply_to'])), 0,
  'audit rows carry no secret_box, address, sender name or reply-to');
-- The ciphertexts are one byte repeated 40 times: eight digits of it are enough to know one, and all but never fit by chance in
-- the random ids of the rows (four digits did, about once in a thousand ids). An INSERT has no old_data, a DELETE no new_data.
select is((select count(*)::int from public.audit_log where table_name = 'email_services'
  and (coalesce(new_data::text, '') || coalesce(old_data::text, '')) ~* '(@example\.test|(ab){4}|(cd){4}|(ef){4}|(12){4}|Anna|Luca|YWJh)'), 0,
  'no address, name or ciphertext text anywhere in the audit rows');

select * from finish();
rollback;
