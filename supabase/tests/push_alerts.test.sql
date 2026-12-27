-- FEAT-2026-039: phone alerts (ADR-0022). Permissions, devices, "one version told once", the couple's answers,
-- the daily and test limits, a temporary code and leaving the wedding. All data is FAKE. Rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select no_plan();

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest('push-' || t, 'sha256') $$;
create function pg_temp.key(n int) returns bytea language sql as $$ select '\x04'::bytea || decode(repeat(lpad(to_hex(n), 2, '0'), 64), 'hex') $$;
create function pg_temp.sec(n int) returns bytea language sql as $$ select decode(repeat(lpad(to_hex(n), 2, '0'), 16), 'hex') $$;
create function pg_temp.ep(t text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/' || t $$;
create function pg_temp.save(t text, n int default 1) returns jsonb language sql as
  $$ select public.push_device_save(pg_temp.ep(t), pg_temp.key(n), pg_temp.sec(n), 'iPhone') $$;
create function pg_temp.answer(p_guest uuid, p_status text) returns jsonb language sql as $$
  select public.rsvp_submit(pg_temp.h(case when p_guest = 'fa000000-0000-4000-8000-0000000000a3' then 'nina' else 'fam' end), null, jsonb_build_array(jsonb_build_object('id', p_guest, 'status', p_status,
    'diet', '["vegan"]'::jsonb, 'diet_note', case when p_status = 'yes' then 'ALLERGIA-FINTA' end, 'seen_at', null)), null) $$;
create function pg_temp.note() returns jsonb language sql as $$ select public.push_note(pg_temp.h('fam')) $$;

select * from tests.make_wedding('pa1') \gset w_
select * from tests.make_wedding('pa2') \gset o_
select tests.make_user('pa1.b@example.test') as b \gset
insert into public.memberships (wedding_id, user_id, role, partner_slot) values (:'w_wedding', :'b', 'partner', 'B');
insert into public.wedding_partners (wedding_id, slot, first_name, email, user_id)
values (:'w_wedding', 'B', 'Tito', 'pa1.b@example.test', :'b');

insert into public.guest_groups (id, wedding_id, name) values
  ('fa000000-0000-4000-8000-000000000001', :'w_wedding', 'Famiglia Finta');
insert into public.guests (id, wedding_id, first_name, last_name, group_id) values
  ('fa000000-0000-4000-8000-0000000000a1', :'w_wedding', 'Anna', 'Finta', 'fa000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-0000000000a2', :'w_wedding', 'Piero', 'Finto', 'fa000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-0000000000a3', :'w_wedding', 'Nina', 'Sola', null);
insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash) values
  ('fa000000-0000-4000-8000-0000000000b1', :'w_wedding', 'fa000000-0000-4000-8000-000000000001', null, pg_temp.h('fam')),
  ('fa000000-0000-4000-8000-0000000000b3', :'w_wedding', null, 'fa000000-0000-4000-8000-0000000000a3', pg_temp.h('nina'));
\set a1 '''fa000000-0000-4000-8000-0000000000a1'''
\set a2 '''fa000000-0000-4000-8000-0000000000a2'''
\set a3 '''fa000000-0000-4000-8000-0000000000a3'''

-- ===== Who can call what =====
select tests.login_anon();
select throws_ok(format($$select public.%I(%s)$$, f.n, f.a), '42501', null, 'anon: no ' || f.n)
  from (values ('push_device_save', 'null, null::bytea, null::bytea, null'), ('push_seen', 'null'),
               ('push_note', 'null::bytea'), ('push_take', ''), ('push_key_save', 'null::uuid')) f (n, a);
:su
select tests.login(:'w_founder'::uuid);
select throws_ok(format($$select public.%I(%s)$$, f.n, f.a), '42501', null, 'a signed-in partner: no ' || f.n)
  from (values ('push_key_save', 'null::uuid'), ('push_note', 'null::bytea'), ('push_take', ''),
               ('push_done', 'null::uuid, null::uuid, null'), ('push_test_take', 'null::uuid, null::uuid')) f (n, a);
select throws_ok('select * from public.push_keys', '42501', null, 'the keys are readable by no session');
:su
select tests.login_service();
select throws_ok('select * from public.push_devices', '42501', null, 'the secret key has no table grant');
select throws_ok($$select public.push_device_save('x', ''::bytea, ''::bytea, 'iPhone')$$, '42501', null,
  'the secret key cannot switch a device on');
:su

-- ===== Keys =====
select tests.login_service();
select is(public.push_key_save(:'w_wedding'), null, 'no keys yet');
select is(public.push_key_save(:'w_wedding', pg_temp.key(7), pg_temp.key(8)) ->> 'public_key', encode(pg_temp.key(7), 'hex'),
  'the first pair is saved');
select is(public.push_key_save(:'w_wedding', pg_temp.key(9), pg_temp.key(8)) ->> 'public_key', encode(pg_temp.key(7), 'hex'),
  'a second one is not');
:su

-- ===== Only the known services =====
select tests.login(:'w_founder'::uuid);
select throws_ok(format('select public.push_device_save(%L, pg_temp.key(1), pg_temp.sec(1), %L)', u, 'iPhone'),
    '23514', null, 'refused: ' || u)
  from unnest(array['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/x',
    'https://fcm.googleapis.com' || chr(64) || 'evil.test/x', 'https://evil.test/?u=https://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x', 'https://push.apple.com.evil.test/x', 'https://evilpush.apple.com/x',
    'https://127.0.0.1/x', 'https://fcm.googleapis.com/a b']) u;
select lives_ok(format('select public.push_device_save(%L, pg_temp.key(1), pg_temp.sec(1), %L)', u, 'Mac'), 'accepted: ' || u)
  from unnest(array['https://web.push.apple.com/QF-abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2b']) u;
:su
delete from public.push_devices where wedding_id = :'w_wedding';

-- an answer written before the first device is "already seen"
select tests.login_service();
select pg_temp.answer(:a3, 'yes');
:su
select tests.login(:'w_founder'::uuid);
select pg_temp.save('a-phone') ->> 'id' as da \gset
select is(pg_temp.save('a-phone') ->> 'id', :'da', 'saving again is the same device');
select is((select show_names from public.push_devices where id = :'da'), false, 'names are off');
select throws_ok('select endpoint from public.push_devices', '42501', null, 'the address is readable by no session');
select throws_ok('select p256dh from public.push_devices', '42501', null, 'nor are the keys');
select throws_ok($$update public.push_devices set show_names = true$$, '42501', null, 'no direct write');
:su
select tests.login(:'b'::uuid);
select pg_temp.save('b-phone', 2) ->> 'id' as dbb \gset
select is((select array_agg(id) from public.push_devices), array[:'dbb'::uuid], 'each partner sees only their own');
select is(public.push_device_names(:'da', true), false, 'the other''s device: no names switch');
select is(public.push_device_remove(:'da'), false, 'the other''s device: no removal');
select is(public.push_device_remove(null, pg_temp.ep('a-phone')), false, 'nor by address');
select throws_ok($$select pg_temp.save('a-phone', 3)$$, 'P0001', 'invalid_device',
  'knowing the address is not enough to move a device');
:su
select tests.login(:'o_founder'::uuid);
select is((select count(*)::int from public.push_devices), 0, 'another wedding sees nothing');
select is(public.push_seen(pg_temp.ep('a-phone')), null, 'another wedding does not learn the id');
:su

-- ===== A guest answers =====
select tests.login_service();
select is(pg_temp.note(), '{"waiting": false}'::jsonb, 'what was there before the first device is not told');
select pg_temp.answer(:a1, 'yes');
select is(pg_temp.note() ->> 'waiting', 'true', 'a new answer waits');
select is(pg_temp.note() ->> 'waiting', 'false', 'looked at once');
select pg_temp.answer(:a1, 'yes');
select is(pg_temp.note() ->> 'waiting', 'false', 'an identical resend says nothing');
select pg_temp.answer(:a2, 'no');
select pg_temp.note();
select public.push_take(:'w_wedding') as t1 \gset
select is(jsonb_array_length(:'t1'), 2, 'one alert for each device');
select is(:'t1'::jsonb -> 0 -> 'invites', '1'::jsonb, 'two people of one invitation count once');
select is((:'t1'::jsonb -> 0 ->> 'yes')::int + (:'t1'::jsonb -> 0 ->> 'no')::int, 2, 'with their yes and no');
select is(:'t1'::jsonb -> 0 ->> 'who', null, 'no name while names are off');
select ok(:'t1' !~* 'ALLERGIA|vegan|Anna', 'never a diet, an allergy or a name');
select is(public.push_take(:'w_wedding'), '[]'::jsonb, 'a second run takes nothing');
:su

select tests.login(:'w_founder'::uuid);
select is(public.push_device_names(:'da', true), true, 'names on');
:su
select tests.login(:'b'::uuid);
select is(public.push_seen(pg_temp.ep('b-phone')), :'dbb'::uuid, 'opening the app: this device is known');
:su
select tests.login_service();
select pg_temp.answer(:a3, 'no');
:su
-- one transaction has one clock: make this answer the latest
update public.rsvp_responses set answered_at = answered_at + interval '1 minute' where id = :a3;
select tests.login_service();
select pg_temp.note();
select public.push_take(:'w_wedding') as t2 \gset
select is((select e ->> 'invites' from jsonb_array_elements(:'t2') e where e ->> 'id' = :'da'), '2',
  'not opened: both invitations still count');
select is((select e ->> 'invites' from jsonb_array_elements(:'t2') e where e ->> 'id' = :'dbb'), '1',
  'opened: the count starts again');
select is((select e ->> 'who' from jsonb_array_elements(:'t2') e where e ->> 'id' = :'da'), 'Nina Sola',
  'with names on: the latest invitation');

-- ===== Outcomes =====
select e ->> 'claim' as ca from jsonb_array_elements(:'t2') e where e ->> 'id' = :'da' \gset
select public.push_done(:'da', gen_random_uuid(), 'gone');
:su
select is((select count(*)::int from public.push_devices where id = :'da'), 1, 'an old claim changes nothing');
select tests.login_service();
select public.push_done(:'da', :'ca', 'retry');
select is(jsonb_array_length(public.push_take(:'w_wedding')), 1, 'a retry is still to say');
:su
select is((select sent_count from public.push_devices where id = :'da'), 2, 'a failed send does not use the day');
update public.push_devices set pending = true, sent_count = 60 where id = :'da';
select tests.login_service();
select is(public.push_take(:'w_wedding'), '[]'::jsonb, 'at most 60 a day');
select is(jsonb_array_length(public.push_take(:'w_wedding', now() + interval '1 day')), 1, 'the next day again');

-- ===== Test alerts =====
select is(public.push_test_take(:'da', :'b') ->> 'reason', 'gone', 'only the owner''s device');
select is(public.push_test_take(:'da', :'w_founder') ->> 'ok', 'true', 'test ' || n) from generate_series(1, 5) n;
select is(public.push_test_take(:'da', :'w_founder') ->> 'reason', 'limit', 'at most 5 in 10 minutes');
select is(public.push_test_take(:'da', :'w_founder', now() + interval '11 minutes') ->> 'ok', 'true', 'then again');
:su

-- ===== A test tapped while a real alert is on its way (REV-5) =====
update public.push_devices set pending = true, sent_count = 0, tests = '{}' where id = :'da';
select tests.login_service();
select public.push_take(:'w_wedding') as t3 \gset
select e ->> 'claim' as real from jsonb_array_elements(:'t3') e where e ->> 'id' = :'da' \gset
select public.push_test_take(:'da', :'w_founder') ->> 'claim' as probe \gset
select public.push_done(:'da', :'real', 'retry');
:su
select is((select pending from public.push_devices where id = :'da'), true, 'the real alert is still to say');
select tests.login_service();
select public.push_done(:'da', :'probe', 'refused');
:su
select is((select last_status from public.push_devices where id = :'da'), 'refused', 'the test is recorded too');
select tests.login_service();
select public.push_test_take(:'da', :'w_founder') ->> 'claim' as probe2 \gset
select public.push_done(:'da', :'probe2', 'retry');
:su
select is((select last_status from public.push_devices where id = :'da'), 'refused',
  'a test that did not leave changes nothing');

-- ===== A new code: only the device in use keeps its alerts =====
select tests.login(:'b'::uuid);
select pg_temp.save('b-second', 4);
select is(public.push_keep_only(pg_temp.ep('b-second')), 1, 'the others go');
select is((select count(*)::int from public.push_devices), 1, 'the one in use stays');
select is(public.push_keep_only(pg_temp.ep('a-phone')), 1, 'another person''s address keeps nothing of mine');
select pg_temp.save('b-phone', 2) ->> 'id' as dbb \gset
:su
select is((select count(*)::int from public.push_devices where user_id = :'w_founder'), 1, 'the partner keeps theirs');
select tests.login(:'b'::uuid);
select is(public.push_keep_only(), 1, 'no device in use: all of mine go');
select pg_temp.save('b-phone', 2) ->> 'id' as dbb \gset
:su

-- ===== The couple's own answers are not told =====
update public.push_devices set pending = false, unseen = '{}' where wedding_id = :'w_wedding';
select tests.login(:'w_founder'::uuid);
select public.rsvp_set_response(:a1, 'no', '{}', null,
  (select updated_at from public.rsvp_responses where id = :a1));
:su
select tests.login_service();
select is(pg_temp.note() ->> 'waiting', 'false', 'written by the couple');
:su

-- ===== At most 5 devices per person =====
select tests.login(:'b'::uuid);
select pg_temp.save('b-' || n, 10 + n) from generate_series(1, 6) n;
select is((select count(*)::int from public.push_devices), 5, 'five at most');
:su

-- ===== A temporary code, then leaving the wedding =====
select tests.login(:'w_founder'::uuid);
select public.authorize_account_op('set_temp_code', 'B');
:su
select is((select count(*)::int from public.push_devices where user_id = :'b'), 0, 'a temporary code: no more alerts');
select is((select count(*)::int from public.push_devices where user_id = :'w_founder'), 1, 'the other keeps theirs');
delete from public.wedding_partners where wedding_id = :'w_wedding' and user_id = :'w_founder';
delete from public.memberships where wedding_id = :'w_wedding' and user_id = :'w_founder';
select is((select count(*)::int from public.push_devices where user_id = :'w_founder'), 0, 'leaving the wedding too');

-- ===== New keys in place of the unreadable ones =====
select tests.login(:'b'::uuid);
select pg_temp.save('b-phone', 2);
:su
select tests.login_service();
select is(public.push_key_save(:'w_wedding', pg_temp.key(9), pg_temp.key(8), pg_temp.key(7)) ->> 'public_key',
  encode(pg_temp.key(9), 'hex'), 'replaced');
:su
select is((select count(*)::int from public.push_devices where wedding_id = :'w_wedding'), 0,
  'the devices bound to the old pair go');

select * from finish();
rollback;
