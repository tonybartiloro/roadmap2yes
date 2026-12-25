-- FEAT-2026-035 / T1: tables, grants and the couple's RPCs of the guest photos (20261231100000). All data invented.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select no_plan();
-- the local database is shared with the integration tests: their rows go, inside this rolled back transaction
delete from private.photo_trash;
delete from public.photos;
delete from public.photo_uploaders;
delete from public.photo_services;
delete from public.photo_events;
delete from public.photo_settings;

select * from tests.make_wedding('gph1') \gset w1_
select * from tests.make_wedding('gph2') \gset w2_
select tests.make_user('gph.family@example.test') as fam \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest(t, 'sha256') $$;
create function pg_temp.box() returns bytea language sql as $$ select decode(repeat('cd', 40), 'hex') $$;

-- ===== grants =====
select is((select count(*)::int from information_schema.role_table_grants
  where table_name in ('photo_settings', 'photo_services', 'photo_uploaders', 'photos', 'photo_events', 'photo_trash', 'photo_traffic')
    and grantee in ('anon', 'service_role')), 0, 'anon and service_role have no table grant');
select is((select count(*)::int from information_schema.column_privileges
  where table_name like 'photo%' and grantee in ('anon', 'service_role')), 0, 'nor any column grant');
select is((select coalesce(array_agg(t || '.' || c order by t, c), '{}') from (values
    ('photo_settings', 'qr_hash'), ('photo_settings', 'trial_hash'), ('photo_services', 'account_key'),
    ('photo_services', 'secret_box'), ('photo_services', 'pending_box'), ('photos', 'upload_ref'),
    ('photo_uploaders', 'device_hash'), ('photo_uploaders', 'ip_key')) x(t, c)
  where has_column_privilege('authenticated', 'public.' || t, c, 'select')), '{}'::text[],
  'no hash, box, upload address or device is readable by a signed-in user');

-- ===== anon, other wedding, no permission, secret key =====
select tests.login_anon();
select throws_ok($$select public.photo_overview()$$, '42501', null, 'anon: no overview');
select throws_ok($$select public.photo_settings_save(0, '{}')$$, '42501', null, 'anon: no settings');
select throws_ok($$select count(*) from public.photos$$, '42501', null, 'anon: no table');
:su
select tests.login_service();
select throws_ok($$select public.photo_settings_save(0, '{}')$$, '42501', null, 'secret key: not the couple''s RPCs');
select throws_ok($$select public.photos_delete_all(false)$$, '42501', null, 'secret key: no delete all');
select throws_ok($$select count(*) from public.photo_services$$, '42501', null, 'secret key: no table');
:su
select tests.login(:'fam'::uuid);
select throws_ok($$select public.photo_overview()$$, '42501', null, 'family: no overview');
select throws_ok($$select public.photo_settings_save(0, '{}')$$, '42501', null, 'family: no settings');
select throws_ok($$select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('a', 'sha256'))$$, '42501', null, 'family: no QR');
select throws_ok($$select public.photo_trial_set(gen_random_uuid(), extensions.digest('a', 'sha256'))$$, '42501', null, 'family: no trial');
select throws_ok($$select public.photo_service_pause('drive', 1)$$, '42501', null, 'family: no pause');
select throws_ok($$select public.photo_service_disconnect('drive', 1)$$, '42501', null, 'family: no disconnect');
select throws_ok($$select public.photos_delete(array[gen_random_uuid()])$$, '42501', null, 'family: no delete');
select throws_ok($$select public.photos_delete_all(true)$$, '42501', null, 'family: no delete all');
select throws_ok($$select public.photo_uploader_rename(gen_random_uuid(), 'Anna')$$, '42501', null, 'family: no rename');
select throws_ok($$select public.photo_uploader_block(gen_random_uuid(), true)$$, '42501', null, 'family: no block');
:su

-- ===== settings =====
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.photo_settings_save(0, '{"enabled": true}')$$, 'P0001', 'no_service', 'cannot switch on with no service');
select is((select count(*)::int from public.photo_settings), 0, 'and nothing was written');
select is(public.photo_settings_save(0, '{}'), '{"version": 1}'::jsonb, 'first save creates the row');
select is((select row(enabled, stopped, allow_videos, max_photo_mb, max_video_mb, max_guest_mb, max_total_mb)::text
  from public.photo_settings), '(f,f,t,15,100,200,)', 'defaults of D3: off, 15, 100, 200 MB, all the space, videos too');
select is(public.photo_settings_save(1, '{"max_photo_mb": 20, "max_total_mb": 500}'), '{"version": 2}'::jsonb, 'limits saved');
select throws_ok($$select public.photo_settings_save(1, '{"max_photo_mb": 21}')$$, 'P0001', 'changed_elsewhere', 'stale version');
select is(public.photo_settings_save(2, '{"max_photo_mb": 20}'), '{"version": 2}'::jsonb, 'same values: no new version');
select is(public.photo_settings_save(2, '{"max_total_mb": null}'), '{"version": 3}'::jsonb, 'null total = all the space');
select throws_ok($$select public.photo_settings_save(3, '{"max_photo_mb": 0}')$$, 'P0001', 'invalid_field', 'photo below 1');
select throws_ok($$select public.photo_settings_save(3, '{"max_photo_mb": 51}')$$, 'P0001', 'invalid_field', 'photo over 50');
select throws_ok($$select public.photo_settings_save(3, '{"max_video_mb": 501}')$$, 'P0001', 'invalid_field', 'video over 500');
select throws_ok($$select public.photo_settings_save(3, '{"max_guest_mb": 9}')$$, 'P0001', 'invalid_field', 'guest below 10');
select throws_ok($$select public.photo_settings_save(3, '{"max_guest_mb": 10.5}')$$, 'P0001', 'invalid_field', 'not a whole number');
select throws_ok($$select public.photo_settings_save(3, '{"qr_id": "x"}')$$, 'P0001', 'invalid_field', 'unknown field');
select throws_ok($$select public.photo_settings_save(3, '{"enabled": "yes"}')$$, 'P0001', 'invalid_field', 'not a boolean');

-- ===== QR and trial =====
select gen_random_uuid() as qr1 \gset
select gen_random_uuid() as qr2 \gset
select lives_ok(format($$select public.photo_qr_set(null, %L, extensions.digest('qr-one', 'sha256'))$$, :'qr1'), 'first QR');
select throws_ok(format($$select public.photo_qr_set(null, %L, extensions.digest('qr-x', 'sha256'))$$, :'qr2'), 'P0001', 'changed_elsewhere', 'there is one already');
select lives_ok(format($$select public.photo_qr_set(%L, %L, extensions.digest('qr-two', 'sha256'))$$, :'qr1', :'qr2'), 'change the code');
select is((select qr_id::text || ' ' || version from public.photo_settings), :'qr2' || ' 3', 'new id, the version does not move');
select throws_ok($$select public.photo_qr_set(null, gen_random_uuid(), '\x01')$$, 'P0001', 'invalid_field', 'a hash is 32 bytes');
select cmp_ok(public.photo_trial_set(gen_random_uuid(), extensions.digest('trial', 'sha256')), '=', now() + interval '72 hours', 'the trial lasts 72 hours');

-- ===== services =====
:su
select tests.login_service();
select is(public.photo_service_save(:'w1_founder'::uuid, 'drive', 'pending', '{}', pg_temp.box()) ->> 'version', '1', 'credentials waiting');
select is(public.photo_service_save(:'w1_founder'::uuid, 'drive', 'activate',
  jsonb_build_object('account_key', repeat('a', 64), 'config', '{"folderId": "cartella-finta"}'::jsonb, 'way', 'relay',
    'space_limit', 15000000000, 'space_used', 1000000000), pg_temp.box()) ->> 'version', '2', 'connected');
select throws_ok(format($$select public.photo_service_save(%L, 'drive', 'pending', '{}', decode(repeat('cd', 40), 'hex'))$$, :'fam'),
  '42501', null, 'a family member cannot be the actor');
:su
select tests.login(:'w1_founder'::uuid);
select is((select row(kind, state, upload_way, check_code)::text from public.photo_services), '(drive,on,relay,)', 'one row, on');
select is(public.photo_settings_save(3, '{"enabled": true}'), '{"version": 4}'::jsonb, 'now it can be switched on');
select throws_ok($$select public.photo_service_pause('drive', 99)$$, 'P0001', 'changed_elsewhere', 'pause: stale version');
select lives_ok($$select public.photo_service_pause('drive', 2)$$, 'pause');
select is((select state from public.photo_services), 'paused', 'no new files go there');
select is((public.photo_overview() ->> 'usable'), 'false', 'nothing usable');
select lives_ok($$select public.photo_service_disconnect('drive', 3)$$, 'disconnect');
:su
select is((select row(state, secret_box is null)::text from public.photo_services), '(off,t)', 'off, the secret is gone');
select tests.login_service();
select lives_ok(format($$select public.photo_service_save(%L, 'drive', 'activate', %L::jsonb, decode(repeat('ef', 40), 'hex'))$$,
  :'w1_founder', jsonb_build_object('account_key', repeat('a', 64), 'way', 'direct')), 'same account again');
:su
select is((select count(*)::int || ' ' || min(state) from public.photo_services), '1 on', 'the same row, not a new one (AC13)');
select id as svc from public.photo_services \gset

-- ===== files, people, deletion (rows written as the owner: the upload path is in guest_photos_public) =====
insert into public.photo_uploaders (wedding_id, device_hash, name, notice_at) values
  (:'w1_wedding'::uuid, pg_temp.h('tel-anna'), 'Anna Segretissima', now()) returning id as anna \gset
insert into public.photo_uploaders (wedding_id, device_hash, name, trial, notice_at) values
  (:'w1_wedding'::uuid, pg_temp.h('tel-prova'), 'Prova', true, now()) returning id as tryer \gset
insert into public.photos (wedding_id, uploader_id, service_id, state, kind, mime, declared_bytes, real_bytes,
  fingerprint, remote_ref, finished_at)
select :'w1_wedding'::uuid, :'anna'::uuid, :'svc'::uuid, 'ready', k, m, 1000, 1000, lpad(n::text, 64, '0'), 'rif-' || n, now()
from (values (1, 'photo', 'image/jpeg'), (2, 'photo', 'image/png'), (3, 'video', 'video/mp4')) x(n, k, m);
insert into public.photos (wedding_id, uploader_id, service_id, state, trial, kind, mime, declared_bytes, real_bytes,
  fingerprint, remote_ref, finished_at)
values (:'w1_wedding'::uuid, :'tryer'::uuid, :'svc'::uuid, 'ready', true, 'photo', 'image/jpeg', 500, 500, lpad('4', 64, '0'), 'rif-4', now());
select id as p1 from public.photos where remote_ref = 'rif-1' \gset

select tests.login(:'w1_founder'::uuid);
select is(public.photo_overview() -> 'totals', '{"files": 3, "photos": 2, "videos": 1, "bytes": 3000, "trial_files": 1, "deleting": 0}'::jsonb, 'totals: trials apart');
select is(public.photo_overview() -> 'services' -> 0 ->> 'files', '4', 'the service holds four');
select is((select count(*)::int from jsonb_array_elements(public.photo_overview() -> 'uploaders')), 2, 'two people');
select is(public.photo_uploader_rename(:'anna'::uuid, '  Anna   Prova '), 'Anna Prova', 'name cleaned');
select throws_ok(format($$select public.photo_uploader_rename(%L, 'A')$$, :'anna'), 'P0001', 'invalid_field', 'too short');
select throws_ok(format($$select public.photo_uploader_rename(%L, E'Ann\na')$$, :'anna'), 'P0001', 'invalid_field', 'no line break');
select is(public.photo_uploader_block(:'anna'::uuid, true), true, 'blocked');
select isnt((select blocked_at from public.photo_uploaders where id = :'anna'::uuid), null, 'stamped');
select is(public.photo_uploader_block(:'anna'::uuid, false), false, 'unblocked');
select is(public.photos_delete(array[:'p1'::uuid]) ->> 'count', '1', 'one file marked');
select is(public.photos_delete(array[:'p1'::uuid]), jsonb_build_object('count', 0, 'ids', jsonb_build_array(:'p1')), 'again: not an error (BR20)');
select is(public.photos_delete_all(true) ->> 'count', '1', 'only the trials');
select is(public.photos_delete_all(false) ->> 'count', '2', 'all the rest');
select is((select count(*)::int from public.photos where state <> 'deleting'), 0, 'everything is being deleted');

-- ===== another wedding =====
:su
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.photos) + (select count(*)::int from public.photo_services)
  + (select count(*)::int from public.photo_settings) + (select count(*)::int from public.photo_uploaders)
  + (select count(*)::int from public.photo_events), 0, 'W2 reads nothing of W1');
select is(public.photos_delete(array[:'p1'::uuid]), '{"count": 0, "ids": []}'::jsonb, 'W2 deletes nothing of W1');
select is(public.photos_delete_all(false) ->> 'count', '0', 'delete all is of the own wedding');
select throws_ok(format($$select public.photo_uploader_rename(%L, 'Ladro')$$, :'anna'), 'P0001', 'not_found', 'W2 renames nobody');
select throws_ok(format($$select public.photo_uploader_block(%L, true)$$, :'anna'), 'P0001', 'not_found', 'W2 blocks nobody');
select throws_ok($$select public.photo_service_pause('drive', 1)$$, 'P0001', 'changed_elsewhere', 'W2 pauses nothing of W1');
select is(public.photo_overview() -> 'services', '[]'::jsonb, 'its own overview is empty');

-- ===== events and audit: who, what, how many; never names or secrets =====
:su
select is((select array_agg(distinct kind collate "C" order by kind collate "C") from public.photo_events
    where wedding_id = :'w1_wedding'::uuid),
  array['all_deleted', 'limits_changed', 'photos_deleted', 'qr_changed', 'qr_created', 'service_connected',
    'service_disconnected', 'service_paused', 'switched_on', 'trial_deleted', 'trial_started', 'uploader_blocked',
    'uploader_renamed', 'uploader_unblocked']::text[], 'what the couple did is recorded');
select is((select count(*)::int from public.photo_events where wedding_id = :'w1_wedding'::uuid and actor_id <> :'w1_founder'::uuid), 0, 'every event is by who did it');
select is((select n from public.photo_events where kind = 'all_deleted'), 2, 'with the number');
select cmp_ok((select count(*)::int from public.audit_log where table_name in ('photo_settings', 'photo_services')), '>', 0, 'settings and services are audited');
select is((select count(*)::int from public.audit_log where table_name in ('photos', 'photo_uploaders')), 0, 'files and people are not');
select is((select count(*)::int from public.audit_log where table_name like 'photo%'
  and coalesce(old_data::text, '') || coalesce(new_data::text, '') ~* 'qr_hash|trial_hash|secret_box|pending_box|account_key|Segretissima'), 0,
  'no hash, box, account key or name in the audit');
select is((select count(*)::int from public.photo_events e where e::text ~ 'Segretissima|Anna'), 0, 'no name in the events');

select * from finish();
rollback;
