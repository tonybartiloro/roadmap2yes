-- FEAT-2026-020 / T3: public.recovery_take and private.recovery_attempts (ADR-0009 point 4, brief B7, AC13).
-- 5 per email and 20 per network in 15 minutes, 10 per email in 24 hours, ROLLING windows, a refusal writes
-- nothing, independent from the login and RSVP limiters, service_role only. Expected values are written by hand.
-- Time: rows are moved back with pg_temp.shift (margins of 30 seconds or more); the edge itself is left open on
-- purpose. recovery_take stamps `at` with clock_timestamp(), NOT now() (now() is frozen in this transaction).
-- Keys are fresh per test (HMAC-like digests of fixed labels: this transaction is rolled back). Fake data only.
begin;
select plan(82);

create function pg_temp.k(p text) returns bytea language sql as $$ select extensions.digest('rl-' || p, 'sha256') $$;
create function pg_temp.take(p_email text, p_ip text default null) returns boolean language sql as
  $$ select (public.recovery_take(pg_temp.k(p_email), case when p_ip is null then null else pg_temp.k('ip-' || p_ip) end) ->> 'allowed')::boolean $$;
-- moves the rows of an email key (or a network key) back in time; runs as the owner
create function pg_temp.shift_email(p_email text, p_by interval) returns void language sql security definer as
  $$ update private.recovery_attempts set at = at - p_by where email_key = pg_temp.k(p_email) $$;
create function pg_temp.shift_ip(p_ip text, p_by interval) returns void language sql security definer as
  $$ update private.recovery_attempts set at = at - p_by where ip_key = pg_temp.k('ip-' || p_ip) $$;
create function pg_temp.rows_email(p_email text) returns integer language sql security definer as
  $$ select count(*)::int from private.recovery_attempts where email_key = pg_temp.k(p_email) $$;
create function pg_temp.rows_ip(p_ip text) returns integer language sql security definer as
  $$ select count(*)::int from private.recovery_attempts where ip_key = pg_temp.k('ip-' || p_ip) $$;
create function pg_temp.rows_all() returns integer language sql security definer as
  $$ select count(*)::int from private.recovery_attempts $$;
create function pg_temp.n(p_table text) returns integer language plpgsql security definer as
  $$ declare r integer; begin execute format('select count(*) from %s', p_table) into r; return r; end $$;
create function pg_temp.q(p_sql text) returns integer language plpgsql security definer as
  $$ declare r bigint; begin execute p_sql into r; return r::integer; end $$;
-- takes it n times for n distinct emails from one network, and returns how many were accepted
create function pg_temp.burst(p_prefix text, p_n integer, p_ip text) returns integer language sql as
  $$ select count(*) filter (where pg_temp.take(p_prefix || g, p_ip))::int from generate_series(1, p_n) g $$;

-- ===== Catalog ======================================================================================
select has_function('public', 'recovery_take', array['bytea', 'bytea'], 'recovery_take(bytea, bytea) exists');
select ok(has_function_privilege('service_role', 'public.recovery_take(bytea,bytea)', 'execute'), 'service_role can execute it');
select ok(not has_function_privilege('authenticated', 'public.recovery_take(bytea,bytea)', 'execute'), 'authenticated cannot');
select ok(not has_function_privilege('anon', 'public.recovery_take(bytea,bytea)', 'execute'), 'anon cannot');
select is((select count(*)::int from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.recovery_take(bytea,bytea)'::regprocedure and a.grantee = 0), 0,
  'and PUBLIC has no EXECUTE');
select is((select array_agg(a.grantee::regrole::text order by a.grantee::regrole::text) from pg_proc p, aclexplode(p.proacl) a
  where p.oid = 'public.recovery_take(bytea,bytea)'::regprocedure), array['postgres', 'service_role']::text[], 'only the owner and service_role hold EXECUTE');
select is((select p.prosecdef and p.provolatile = 'v' and l.lanname = 'plpgsql' and 'search_path=pg_catalog, pg_temp' = any (p.proconfig)
  from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'public.recovery_take(bytea,bytea)'::regprocedure), true,
  'plpgsql, security definer, volatile, fixed search_path');
select is((select relrowsecurity from pg_class where oid = 'private.recovery_attempts'::regclass), true, 'recovery_attempts has RLS');
select ok(not has_table_privilege('authenticated', 'private.recovery_attempts', 'select')
  and not has_table_privilege('anon', 'private.recovery_attempts', 'select')
  and not has_table_privilege('authenticated', 'private.recovery_attempts', 'insert'), 'no table grant for the API roles');
select tests.login(tests.make_user('rl.auth@example.test'));
select throws_ok($$select public.recovery_take(extensions.digest('x', 'sha256'), null)$$, '42501', null, 'a signed-in user cannot call it');
reset role;
select tests.login_anon();
select throws_ok($$select public.recovery_take(extensions.digest('x', 'sha256'), null)$$, '42501', null, 'anon cannot call it');
reset role;
select tests.login_service();

-- ===== Per email: 5 in 15 minutes ===================================================================
select is(pg_temp.take('a1'), true, 'a1: 1st accepted');
select is(pg_temp.take('a1'), true, 'a1: 2nd accepted');
select is(pg_temp.take('a1'), true, 'a1: 3rd accepted');
select is(pg_temp.take('a1'), true, 'a1: 4th accepted');
select is(pg_temp.take('a1'), true, 'a1: 5th accepted');
select is(pg_temp.rows_email('a1'), 5, 'a1: five rows');
select is(pg_temp.take('a1'), false, 'a1: 6th refused');
select is(pg_temp.take('a1'), false, 'a1: 7th refused');
select is(pg_temp.rows_email('a1'), 5, 'a refusal writes nothing: still five rows');
select is(pg_temp.take('a2'), true, 'another email is not affected');
select is((public.recovery_take(pg_temp.k('a3')) ->> 'allowed'), 'true', 'the second argument is optional');
select is(pg_temp.rows_all(), 7, 'seven rows in total so far');

-- ip null: stored as null
select is(pg_temp.q($q$select count(*) from private.recovery_attempts where email_key = pg_temp.k('a2') and ip_key is null$q$), 1, 'no IP: the row has a null ip_key');

-- ===== Rolling 15 minutes ===========================================================================
select pg_temp.shift_email('a1', interval '14 minutes 30 seconds');
select is(pg_temp.take('a1'), false, 'a1 moved back 14m30s: the rows still count, refused');
select is(pg_temp.rows_email('a1'), 5, 'and nothing was written');
select pg_temp.shift_email('a1', interval '1 minute');
select is(pg_temp.take('a1'), true, 'a1 moved back 15m30s: the window is free, accepted');
select is(pg_temp.rows_email('a1'), 6, 'six rows (the old ones are inside 24 hours)');

-- ===== Per email: 10 in 24 hours ====================================================================
select is((select count(*)::int from generate_series(1, 5) where pg_temp.take('d1')), 5, 'd1: first five accepted');
select pg_temp.shift_email('d1', interval '16 minutes');
select is((select count(*)::int from generate_series(1, 4) where pg_temp.take('d1')), 4, 'd1: four more, nine in total (five in the last 15 minutes)');
select pg_temp.shift_email('d1', interval '16 minutes');
select is(pg_temp.take('d1'), true, 'd1: the 10th in 24 hours is accepted');
select pg_temp.shift_email('d1', interval '16 minutes');
select is(pg_temp.rows_email('d1'), 10, 'd1: ten rows, none in the last 15 minutes');
select is(pg_temp.take('d1'), false, 'd1: the 11th in 24 hours is refused although the 15 minutes are free');
select is(pg_temp.rows_email('d1'), 10, 'and nothing was written');
select pg_temp.shift_email('d1', interval '23 hours');
select is(pg_temp.take('d1'), false, 'd1: rows at about 23h50m still count: refused');
select pg_temp.shift_email('d1', interval '1 hour');
select is(pg_temp.take('d1'), true, 'd1: rows older than 24h30m no longer count: accepted');
select is(pg_temp.rows_email('d1'), 1, 'and the old rows were deleted on that accepted call');

-- ===== Per network: 20 in 15 minutes ================================================================
select is(pg_temp.burst('n', 20, 'net1'), 20, 'net1: 20 distinct emails accepted');
select is(pg_temp.rows_ip('net1'), 20, 'net1: twenty rows');
select is(pg_temp.take('n21', 'net1'), false, 'net1: the 21st email is refused');
select is(pg_temp.take('n22', 'net1'), false, 'net1: the 22nd too');
select is(pg_temp.rows_ip('net1'), 20, 'a network refusal writes nothing');
select is(pg_temp.rows_email('n21'), 0, 'and no row for the refused email either');
select is(pg_temp.take('n21', 'net2'), true, 'the same email from another network is accepted');
select is(pg_temp.take('n21'), true, 'the same email with no network is accepted');
select is(pg_temp.burst('m', 25, null), 25, 'no network key: no network limit (25 distinct emails accepted)');
select pg_temp.shift_ip('net1', interval '14 minutes 30 seconds');
select is(pg_temp.take('n23', 'net1'), false, 'net1 moved back 14m30s: still counted, refused');
select pg_temp.shift_ip('net1', interval '1 minute');
select is(pg_temp.take('n23', 'net1'), true, 'net1 moved back 15m30s: free, accepted');

-- the email limit refuses before the network is touched
select is((select count(*)::int from generate_series(1, 5) where pg_temp.take('q1', 'net3')), 5, 'q1: five accepted from net3');
select is(pg_temp.take('q1', 'net3'), false, 'q1: the 6th is refused by the email limit');
select is(pg_temp.rows_ip('net3'), 5, 'net3 counts the five accepted only');
select is(pg_temp.take('q2', 'net3'), true, 'another email on net3 is accepted');

-- ===== Clock: clock_timestamp(), not now() ==========================================================
select is(pg_temp.take('c1'), true, 'c1 accepted');
select pg_sleep(0.05);
select is(pg_temp.take('c2'), true, 'c2 accepted');
select is(pg_temp.q($q$select count(*) from private.recovery_attempts a where a.email_key in (pg_temp.k('c1'), pg_temp.k('c2')) and a.at > now()$q$), 2,
  'both rows are stamped after the start of the transaction (not with now())');
select is(pg_temp.q($q$select count(distinct a.at) from private.recovery_attempts a where a.email_key in (pg_temp.k('c1'), pg_temp.k('c2'))$q$), 2,
  'and with two different instants');

-- ===== Cleanup: at the start of every call, accepted or refused =============================================================
select is(pg_temp.take('g_old'), true, 'g_old accepted');
select pg_temp.shift_email('g_old', interval '25 hours');
select is((select count(*)::int from generate_series(1, 5) where pg_temp.take('g1')), 5, 'g1: five accepted');
select is(pg_temp.rows_email('g_old'), 0, 'the 25h-old row was already deleted by those accepted calls');
select is(pg_temp.take('g_old'), true, 'g_old again: accepted');
select pg_temp.shift_email('g_old', interval '25 hours');
select is(pg_temp.take('g1'), false, 'g1: refused');
select is(pg_temp.rows_email('g_old'), 0, 'a refused call also deletes rows older than 24 h (CR-1)');
select is(pg_temp.rows_email('g1'), 5, 'and writes no new row: g1 still has its five');
select is(pg_temp.take('g_old'), true, 'g_old: a refused call elsewhere did not block it');
select pg_temp.shift_email('g_old', interval '25 hours');
select is(pg_temp.take('g2'), true, 'g2 accepted');
select is(pg_temp.rows_email('g_old'), 0, 'an accepted call deletes the old row too');

-- ===== Independent from the login and RSVP limiters (B7) ============================================
select pg_temp.n('private.login_attempts') as la0, pg_temp.n('private.rsvp_attempts') as ra0 \gset
select is((select count(*)::int from generate_series(1, 5) where pg_temp.take('i1', 'neti1')), 5, 'i1: five recoveries accepted');
select is((public.login_gate(pg_temp.k('i1'), pg_temp.k('ip-neti1')) ->> 'blocked')::boolean, false, 'recovery attempts do not lock the login');
select is(pg_temp.take('i1', 'neti1'), false, 'i1: recovery is now blocked');
select is(pg_temp.n('private.login_attempts'), :la0, 'login_attempts untouched by recoveries');
select is(pg_temp.n('private.rsvp_attempts'), :ra0, 'rsvp_attempts untouched by recoveries');
select public.login_record(pg_temp.k('i2'), pg_temp.k('ip-neti2'), false);
select public.login_record(pg_temp.k('i2'), pg_temp.k('ip-neti2'), false);
select public.login_record(pg_temp.k('i2'), pg_temp.k('ip-neti2'), false);
select public.login_record(pg_temp.k('i2'), pg_temp.k('ip-neti2'), false);
select is((public.login_record(pg_temp.k('i2'), pg_temp.k('ip-neti2'), false) ->> 'blocked')::boolean, true, 'i2: the login is locked after five failures');
select is(pg_temp.take('i2', 'neti2'), true, 'i2: recovery still works (login failures are not counted)');
select is(pg_temp.rows_email('i2'), 1, 'and counts as one');
select is((select count(*)::int from generate_series(1, 11) g where (public.rsvp_page(extensions.digest('rl-bad-' || g, 'sha256'), pg_temp.k('ip-neti3')) ->> 'ok') = 'false'), 11,
  '11 invalid RSVP links from one network (the RSVP limiter is hit)');
select is(pg_temp.take('i3', 'neti3'), true, 'recovery from the same network is not affected by the RSVP limiter');
select is(pg_temp.rows_ip('neti3'), 1, 'only the recovery was counted for that network');

-- ===== Malformed keys ===============================================================================
select throws_ok($$select public.recovery_take(null, null)$$, 'P0001', 'invalid_key', 'null email key: invalid_key');
select throws_ok($$select public.recovery_take(decode(repeat('01', 31), 'hex'), null)$$, 'P0001', 'invalid_key', 'a 31-byte email key: invalid_key');
select throws_ok($$select public.recovery_take(decode(repeat('01', 33), 'hex'), null)$$, 'P0001', 'invalid_key', 'a 33-byte email key: invalid_key');
select throws_ok($$select public.recovery_take(decode(repeat('01', 32), 'hex'), decode(repeat('02', 5), 'hex'))$$, 'P0001', 'invalid_key', 'a short network key: invalid_key');
select is(pg_temp.q($q$select count(*) from private.recovery_attempts where email_key in (decode(repeat('01', 31), 'hex'), decode(repeat('01', 33), 'hex'))$q$), 0, 'a malformed key writes nothing');

select * from finish();
rollback;
