-- QA (FEAT-2026-026 / E6): security of the e-mail service chosen in the app (ADR-0010), AC20, AC21, BR17, BR19.
-- INDEPENDENT ORACLE: written from the brief (AC20, AC21, BR19) and plan section 0, not from the migration, and not a copy
-- of email_service.test.sql. Actors: pa (founder = partner A), pb (partner B), po (founder of ANOTHER wedding), fam (family),
-- pl (planner), str (no membership), anon, service (the secret key).
-- Brief: only the two partners read and write the service of their own wedding; the password or key is never readable by any
-- API role (not even as a filter or a sort key), never in the audit, and no function other than the known doors touches it.
-- All names and e-mails are FAKE; the "secret" is the byte pattern 7f7f... so a leak is easy to grep.
begin;
select plan(53);

select * from tests.make_wedding('qs1') \gset w1_
select * from tests.make_wedding('qs2') \gset w2_
select tests.make_user('qs.partnerb@example.test') as pb \gset
select tests.make_user('qs.family@example.test') as fam \gset
select tests.make_user('qs.planner@example.test') as pl \gset
select tests.make_user('qs.stranger@example.test') as st \gset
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

-- Saving is the secret key's alone and takes the actor: this stands for the server acting for the user logged in now.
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

-- ===== Nobody but a partner may write: the three write doors, four kinds of caller =====================
-- family, planner, a user with no wedding, anon: every write door answers 42501, in this order (save, switch, clear).
select tests.login(:'fam'::uuid);
select is((select string_agg(left(r, 8), ',') from (values
  (pg_temp.t($$select pg_temp.sv('gmail', null, '{"address":"x@example.test"}', decode(repeat('7f', 40), 'hex'), true)$$)),
  (pg_temp.t($$select public.email_service_activate('gmail', null)$$)),
  (pg_temp.t($$select public.email_service_clear('gmail', 1)$$))) v(r)),
  'E:42501:,E:42501:,E:42501:', 'family: save, switch and clear all refused');
reset role;
select tests.login(:'pl'::uuid);
select is((select string_agg(left(r, 8), ',') from (values
  (pg_temp.t($$select pg_temp.sv('gmail', null, '{"address":"x@example.test"}', decode(repeat('7f', 40), 'hex'), true)$$)),
  (pg_temp.t($$select public.email_service_activate(null, null)$$)),
  (pg_temp.t($$select public.email_service_clear('resend', 1)$$))) v(r)),
  'E:42501:,E:42501:,E:42501:', 'planner: save, switch and clear all refused');
reset role;
select tests.login(:'st'::uuid);
select is((select string_agg(left(r, 8), ',') from (values
  (pg_temp.t($$select pg_temp.sv('resend', null, '{"address":"x@example.test","reply_to":"y@example.test"}', decode(repeat('7f', 40), 'hex'), true)$$)),
  (pg_temp.t($$select public.email_service_activate('gmail', null)$$)),
  (pg_temp.t($$select public.email_service_clear('gmail', 1)$$))) v(r)),
  'E:42501:,E:42501:,E:42501:', 'a user with no wedding: save, switch and clear all refused');
reset role;
select tests.login_anon();
select is((select count(*)::int from (values
  (pg_temp.t($$select public.email_service_save(gen_random_uuid(), 'gmail', null, '{}', null, false)$$)),
  (pg_temp.t($$select public.email_service_activate(null, null)$$)),
  (pg_temp.t($$select public.email_service_clear('gmail', 1)$$)),
  (pg_temp.t($$select public.email_service_read(null, null)$$)),
  (pg_temp.t($$select public.email_service_report(gen_random_uuid(), 1, 'x')$$)),
  (pg_temp.t($$select public.email_service_test_take(gen_random_uuid())$$))) v(r) where r like 'E:42501:permission denied for function%'), 6,
  'anon: all six doors refused (permission denied for function)');
reset role;
select tests.login(:'w1_founder'::uuid);
select is((select count(*)::int from (values
  (pg_temp.t($$select public.email_service_save(gen_random_uuid(), 'gmail', null, '{"address":"x@example.test"}', decode(repeat('7f', 40), 'hex'), true)$$)),
  (pg_temp.t($$select public.email_service_read(null, null, false)$$)),
  (pg_temp.t($$select public.email_service_report(gen_random_uuid(), 1, 'x')$$)),
  (pg_temp.t($$select public.email_service_test_take(gen_random_uuid())$$))) v(r) where r like 'E:42501:permission denied for function%'), 4,
  'a partner''s own session cannot run save, read, report or test_take (a stolen session cannot write the box, the test stamp or an address)');
reset role;
select tests.login_service();
select is((select count(*)::int from (values
  (pg_temp.t($$select public.email_service_save(gen_random_uuid(), 'gmail', null, '{"address":"x@example.test"}', decode(repeat('7f', 40), 'hex'), true)$$)),
  (pg_temp.t($$select public.email_service_activate('gmail', null)$$)),
  (pg_temp.t($$select public.email_service_clear('gmail', 1)$$))) v(r) where r like 'E:42501:%'), 3,
  'the secret key alone writes nothing: save needs an actor who is a partner, switch and clear need a signed-in partner');
reset role;

-- ===== A partner creates the service; the secret is a recognisable pattern =============================
select tests.login(:'w1_founder'::uuid);
select is((select pg_temp.sv('gmail', null,
  '{"address":"qa.coppia@example.test","sender_name":"Anna e Luca","guest_daily_cap":300}',
  decode(repeat('7f', 40), 'hex'), true) ->> 'version'), '1', 'partner A saves the gmail service after a test');
reset role;
select tests.login(:'pb'::uuid);
select is((select count(*)::int from public.email_services), 1, 'partner B reads the same row');
reset role;
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.email_services), 0, 'family reads nothing');
reset role;
select tests.login(:'pl'::uuid);
select is((select count(*)::int from public.email_services), 0, 'planner reads nothing');
reset role;
select tests.login(:'st'::uuid);
select is((select count(*)::int from public.email_services), 0, 'a user with no wedding reads nothing');
reset role;
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.email_services), 0, 'the founder of another wedding reads nothing of this one');
reset role;

-- ===== The secret cannot be read, probed, filtered on or sorted by, by anybody =========================
select tests.login(:'w1_founder'::uuid);
select is((select left(pg_temp.t($$select count(*) from public.email_services where secret_box is not null$$), 8)), 'E:42501:',
  'a partner cannot probe the secret with a filter (no yes/no oracle)');
select is((select left(pg_temp.t($$select id from public.email_services order by secret_box$$), 8)), 'E:42501:', 'nor sort by it');
select is((select left(pg_temp.t($$select to_jsonb(e) from public.email_services e$$), 8)), 'E:42501:', 'nor take the whole row as json');
select is((select left(pg_temp.t($$select length(secret_box) from public.email_services$$), 8)), 'E:42501:', 'nor ask for its length');
select is((select left(pg_temp.t($$select (e).secret_box from public.email_services e$$), 8)), 'E:42501:', 'nor through a row alias');
select is((select left(pg_temp.t($$update public.email_services set secret_box = decode(repeat('00', 40), 'hex')$$), 8)), 'E:42501:',
  'nor overwrite it by a direct UPDATE');
reset role;
select tests.login(:'pb'::uuid);
select is((select left(pg_temp.t($$select count(*) from public.email_services where secret_box is not null$$), 8)), 'E:42501:',
  'partner B cannot probe it either');
reset role;
select tests.login_anon();
select is((select left(pg_temp.t($$select count(*) from public.email_services$$), 8)), 'E:42501:', 'anon cannot even count the rows');
reset role;
select tests.login_service();
select is((select left(pg_temp.t($$select count(*) from public.email_services where secret_box is not null$$), 8)), 'E:42501:',
  'the secret key cannot filter on it (it reads the box only through the one door)');
select is((select left(pg_temp.t($$select address from public.email_services$$), 8)), 'E:42501:', 'nor read the address (only id and wedding_id are readable)');
reset role;

-- ===== The doors: no other function mentions the box, no view or table copies it ========================
select is((select string_agg(p.proname::text, ',' order by p.proname::text) from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f' and p.prosrc ilike '%secret_box%'),
  'email_service_activate,email_service_clear,email_service_read,email_service_save,photo_service_disconnect,photo_service_read,photo_service_save,push_key_save,push_take,push_test_take',
  'exactly these functions touch a secret_box: four of the email service, three of the photo spaces (FEAT-2026-035), three of the phone alerts (ADR-0022); a new one fails this test on purpose');
select is((select count(*)::int from pg_views v where v.schemaname in ('public', 'private') and v.definition ilike '%email_services%'), 0,
  'no view reads the table');
select is((select count(*)::int from pg_matviews v where v.schemaname in ('public', 'private') and v.definition ilike '%email_services%'), 0,
  'no materialized view reads the table');
select is((select string_agg(c.relname::text || '.' || a.attname::text, ',' order by c.relname::text, a.attname::text)
  from pg_attribute a join pg_class c on c.oid = a.attrelid
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
  and a.attname in ('secret_box', 'secret', 'app_password', 'api_key', 'password')), 'email_services.secret_box,photo_services.secret_box,push_keys.secret_box',
  'only three columns hold a secret in the whole application schema, all encrypted boxes');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r(role)
  where has_any_column_privilege(r.role, 'public.photo_services', 'SELECT')
    and has_column_privilege(r.role, 'public.photo_services', 'secret_box', 'SELECT')), 0,
  'and nobody reads the box of the photo spaces directly');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'email_service%' and p.prokind = 'f'
  and not p.prosecdef), 0, 'every email_service function is SECURITY DEFINER');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'email_service%'
  and p.pronargs > 0 and pg_get_function_result(p.oid) not in ('jsonb', 'boolean')), 0,
  'their results are jsonb or boolean (never a row type that could carry the box)');

-- ===== Another wedding cannot touch this service, nor take its version =================================
select tests.login(:'w2_founder'::uuid);
select is(pg_temp.t($$select public.email_service_clear('gmail', 1)$$), 'E:P0001:not_configured:',
  'the other wedding cannot clear it: it has no such service of its own');
select is(pg_temp.t($$select pg_temp.sv('gmail', 1, '{"sender_name":"Intruso"}', null, false)$$), 'E:P0001:changed_elsewhere:',
  'nor save on its version: its own gmail row does not exist yet');
select is(pg_temp.t($$select public.email_service_activate('gmail', null)$$), 'E:P0001:not_configured:', 'nor switch it on');
select is((select pg_temp.sv('gmail', null, '{"address":"qa.altro@example.test"}', decode(repeat('55', 40), 'hex'), true) ->> 'version'),
  '1', 'it saves a gmail service of its own: a separate row');
reset role;
select is((select count(*)::int from public.email_services where service = 'gmail' and wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid)), 2,
  'two rows, one per wedding');
select is((select sender_name from public.email_services where wedding_id = :'w1_wedding'::uuid), 'Anna e Luca',
  'the first wedding''s row is untouched by the attempts');
select is((select secret_box = decode(repeat('7f', 40), 'hex') from public.email_services where wedding_id = :'w1_wedding'::uuid), true,
  'and so is its secret');
select is((select version from public.email_services where wedding_id = :'w1_wedding'::uuid), 1, 'and its version');

-- ===== Two partners together =============================================================================
select tests.login(:'w1_founder'::uuid);
select is((select public.email_service_activate('gmail', null) ->> 'active'), 'gmail', 'partner A switches it on');
reset role;
select tests.login(:'pb'::uuid);
select is(pg_temp.t($$select public.email_service_activate('gmail', null)$$), 'E:P0001:changed_elsewhere:',
  'partner B, with the old view ("off"), switching on again: changed_elsewhere, nothing duplicated');
select is(pg_temp.t($$select public.email_service_activate(null, null)$$), 'E:P0001:changed_elsewhere:',
  'partner B, with the old view, switching off blindly: changed_elsewhere (no accidental off)');
select is((select count(*)::int from public.email_services where is_active), 1, 'one service is on (partner B reads the row of the couple)');
reset role;

-- ===== Limits: boundaries of the daily cap, header injection =============================================
select tests.login(:'w1_founder'::uuid);
-- Each call reads the current version itself (inside the function), so a save in the same statement is not stale.
create function pg_temp.cap(p_json text) returns text language plpgsql as $$
declare v integer;
begin
  select version into v from public.email_services where service = 'gmail';
  return pg_temp.t(format($q$select pg_temp.sv('gmail', %s, '{"guest_daily_cap":%s}', null, false)$q$, v, p_json));
end;
$$;
select is((select count(*)::int from (values ('400'), ('1')) c(n) where pg_temp.cap(n) = 'ok'), 2, 'gmail accepts 1 and 400');
select is((select count(*)::int from (values ('401'), ('0'), ('-5'), ('12.5'), ('"300"'), ('true')) c(n)
  where pg_temp.cap(n) like 'E:P0001:invalid_field:guest_daily_cap:%'), 6,
  'gmail refuses 401, 0, a negative, a fraction, a string and a boolean');
select is(pg_temp.cap('1'), 'ok', 'harness: the cap can still be set after the refusals');
select is(pg_temp.cap('400'), 'ok', 'and set back to 400');
select is((select guest_daily_cap from public.email_services where service = 'gmail' and wedding_id = :'w1_wedding'::uuid), 400,
  'a refused value left the last good cap in place');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', %s, '{"address":"a@example.test\r\nBcc: x@example.test"}', null, true)$$,
  (select version from public.email_services where service = 'gmail'))), 'E:P0001:invalid_field:address:control_char',
  'a line break in the address is refused');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', %s, jsonb_build_object('sender_name', 'Anna' || chr(13) || chr(10)), null, false)$$,
  (select version from public.email_services where service = 'gmail'))), 'E:P0001:invalid_field:sender_name:control_char',
  'a trailing line break in the sender name is refused too');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', %s, jsonb_build_object('sender_name', 'Anna' || chr(8238) || 'Luca'), null, false)$$,
  (select version from public.email_services where service = 'gmail'))), 'E:P0001:invalid_field:sender_name:control_char',
  'a right-to-left override in the sender name is refused');
select is(pg_temp.t(format($$select pg_temp.sv('gmail', %s, '{"address":"x@example.test>, <y@example.test"}', null, true)$$,
  (select version from public.email_services where service = 'gmail'))), 'E:P0001:invalid_field:address:invalid_email',
  'a second address smuggled into the first is refused');
reset role;

-- ===== Audit: who and when, never the address, the names or the box ======================================
select tests.login(:'w1_founder'::uuid);
select pg_temp.sv('gmail', (select version from public.email_services where service = 'gmail'),
  '{"address":"qa.nuovo@example.test"}', decode(repeat('7f', 41), 'hex'), true);
select public.email_service_activate(null, 'gmail');
select public.email_service_clear('gmail', (select version from public.email_services where service = 'gmail'));
select is((select count(*)::int from public.audit_log where table_name = 'email_services' and wedding_id = :'w1_wedding'::uuid) >= 6, true,
  'a partner can read the audit of the service through the policy (the changes are there)');
select is((select count(*)::int from public.audit_log where table_name = 'email_services'
  and (new_data::text || coalesce(old_data::text, '')) ~* '(7f7f|f39/|qa\.|example\.test|Anna|Luca|Intruso)'), 0,
  'what the partner reads of the audit has no secret, address or name');
reset role;
select is((select count(*)::int from public.audit_log where table_name = 'email_services'
  and (new_data::text || coalesce(old_data::text, '')) ~* '(7f7f|f39/|55555|VVVV|qa\.|example\.test|Anna|Luca|Intruso)'), 0,
  'and the same for the whole table, the other wedding included');

select * from finish();
rollback;
