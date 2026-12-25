-- FEAT-2026-035, security round: what one phone or one IP can cost, and the service that does not answer. All data
-- invented. The wedding is on 2031-06-12.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
\set day '2031-06-12 18:00:00+02'
select no_plan();
delete from private.photo_traffic;  -- one count per installation (rolled back)
delete from private.photo_hits;

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest(t, 'sha256') $$;
create function pg_temp.start(p_dev text, p_n integer, p_bytes bigint, p_now timestamptz default '2031-06-12 18:00:00+02',
  p_ip text default 'ip', p_mime text default 'image/jpeg') returns jsonb language sql as $$
  select public.photo_upload_start(pg_temp.h('qr'), pg_temp.h(p_ip), pg_temp.h(p_dev), jsonb_build_object('kind', 'photo',
    'mime', p_mime, 'bytes', p_bytes, 'fingerprint', lpad(to_hex(p_n), 64, '0')), p_now) $$;
create function pg_temp.name(p_dev text, p_name text, p_now timestamptz default '2031-06-12 18:00:00+02',
  p_ip text default 'ip') returns jsonb language sql as $$
  select public.photo_identify(pg_temp.h('qr'), pg_temp.h(p_ip), pg_temp.h(p_dev), p_name, true, p_now) $$;
create function pg_temp.opened(p_id uuid, p_dev text) returns jsonb language sql as $$
  select public.photo_upload_opened(p_id, pg_temp.h(p_dev), 'rif-' || p_id, 'sessione-' || p_id, 'direct', '2031-06-12 18:00:00+02') $$;
create function pg_temp.room() returns bigint language sql as $$
  select private.photo_room(s, '2031-06-12 18:00:00+02') from public.photo_services s where s.kind = 'drive'
  and s.wedding_id = (select wedding_id from public.photo_settings where qr_hash = pg_temp.h('qr') limit 1) $$;

select * from tests.make_wedding('gps1') \gset w_
:su
select tests.login(:'w_founder'::uuid);
select public.complete_onboarding(
  '[{"kind": "fixed", "date_from": "2031-06-12", "label": "Giugno"}]'::jsonb,
  '[{"template_key": "scegli-data-e-location", "template_version": 1, "title": "Scegliere data e location", "offset": null}]'::jsonb);
:su
select d.id as dd from public.decisions d where d.wedding_id = :'w_wedding'::uuid and d.key = 'date' \gset
select o.id as od from public.decision_options o where o.decision_id = :'dd'::uuid \gset
select tests.login_service();
select public.photo_service_save(:'w_founder'::uuid, 'drive', 'activate', jsonb_build_object('account_key', repeat('d', 64),
  'config', '{"folderId": "finta"}'::jsonb, 'way', 'direct', 'space_limit', 15000000000, 'space_used', 0),
  decode(repeat('cd', 40), 'hex')) ->> 'id' as drive \gset
:su
select tests.login(:'w_founder'::uuid);
select public.choose_option(:'dd'::uuid, :'od'::uuid);
select gen_random_uuid() as qr \gset
select public.photo_qr_set(null, :'qr'::uuid, extensions.digest('qr', 'sha256'));
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}');
:su
select tests.login_service();
select pg_temp.name('tel-anna', 'Anna');

-- ===== SEC-5: how often =====
select pg_temp.name('tel-x', 'Xeno');
select pg_temp.name('tel-y', 'Yara');
select is(public.photo_hit('next', pg_temp.h('tel-x'), pg_temp.h('ip-x'), :'day'), true, 'a call is counted');
select count(public.photo_hit('next', pg_temp.h('tel-x'), pg_temp.h('ip-x'), :'day')) from generate_series(1, 59);
select is(public.photo_hit('next', pg_temp.h('tel-x'), pg_temp.h('ip-x'), :'day'), false, 'the 61st next in 10 minutes');
select is(public.photo_hit('next', pg_temp.h('tel-y'), pg_temp.h('ip-x'), :'day'), true, 'the phone next to it goes on');
select is(public.photo_hit('next', pg_temp.h('tel-x'), pg_temp.h('ip-x'), timestamptz '2031-06-12 18:10:00+02'), true, 'ten minutes later');
select count(public.photo_hit('next', pg_temp.h('tel-x'), null, timestamptz '2031-06-12 18:00:00+02' + n * interval '10 minutes'))
from (select n from generate_series(2, 100) n, generate_series(1, 6) order by n) t;  -- time only goes forward
select is(public.photo_hit('next', pg_temp.h('tel-x'), null, timestamptz '2031-06-13 17:00:00+02'), false, '600 a day');
select is(public.photo_hit('cancel', pg_temp.h('tel-x'), null, :'day'), true, 'each kind of call apart');
-- 150 guests behind one Wi-Fi, 40 files each in 10 minutes: never refused
:su
insert into private.photo_hits (key, what, slot, n) values (pg_temp.h('ip-sala'), 'start:ip', date_bin('10 minutes', timestamptz '2031-06-12 18:00:00+02', timestamptz '2000-01-01 00:00:00+00'), 5999);
select tests.login_service();
select is(public.photo_hit('start', pg_temp.h('tel-x'), pg_temp.h('ip-sala'), :'day'), true, 'the 6000th start of an IP');
select is(public.photo_hit('start', pg_temp.h('tel-y'), pg_temp.h('ip-sala'), :'day'), false, 'the 6001st');
select throws_ok($$select public.photo_hit('boh', null)$$, 'P0001', 'invalid_field', 'an unknown call');

-- ===== SEC-12: invented cookies and wrong addresses write no row per phone =====
:su
select count(*) as rows from private.photo_hits \gset
select tests.login_service();
select count(public.photo_hit('start', pg_temp.h('inventato-' || n), pg_temp.h('ip-x'), :'day')) from generate_series(1, 500) n;
select count(public.photo_upload_start(pg_temp.h('sbagliato'), pg_temp.h('ip-guess'), pg_temp.h('inventato-' || n),
  '{"kind": "photo", "mime": "image/jpeg", "bytes": 10}'::jsonb, :'day')) from generate_series(1, 500) n;
select count(public.photo_identify(pg_temp.h('sbagliato'), pg_temp.h('ip-guess'), pg_temp.h('inventato-' || n), 'Ugo', true, :'day'))
from generate_series(1, 100) n;
:su
select is((select count(*) from private.photo_hits), :rows::bigint, '500 invented cookies: not one counter row');
select is((select count(*)::int from private.rsvp_attempts where key_hash = pg_temp.h('ip-guess')), 1, 'wrong addresses: one row for the IP');
select is((select count(*)::int from public.photo_uploaders where device_hash = pg_temp.h('inventato-1')), 0, 'and no phone');
-- call counters live one day, the byte ones a month
insert into private.photo_hits (key, what, slot, n) values (pg_temp.h('vecchio'), 'start', timestamptz '2031-06-11 17:00:00+02', 1),
  (pg_temp.h('vecchio'), 'bytes', timestamptz '2031-06-11 17:00:00+02', 1);
select tests.login_service();
select public.photo_hit('finish', pg_temp.h('tel-y'), null, :'day');
:su
select is((select array_agg(what) from private.photo_hits where key = pg_temp.h('vecchio')), array['bytes'], 'pruned on the way');
-- the hard cap of the table
insert into private.photo_hits (key, what, slot, n)
select pg_temp.h('pieno'), 'start', :'day'::timestamptz - n * interval '1 second', 1 from generate_series(1, 50000) n;
select tests.login_service();
select is(public.photo_hit('finish', pg_temp.h('tel-y'), null, :'day'), false, 'full table: a phone with no file waits');
:su
delete from private.photo_hits where key = pg_temp.h('pieno');
select tests.login_service();

-- ===== SEC-9: only what the content check accepts =====
select is(pg_temp.start('tel-anna', 1, 10, :'day', 'ip', 'image/x-icon') ->> 'reason', 'not_media', 'a type we would refuse at the end');

-- ===== SEC-3: reservations with nothing sent =====
select (pg_temp.start('tel-anna', 2, 1000000) ->> 'photo_id') as p2 \gset
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), timestamptz '2031-06-12 18:14:59+02') -> 'me' ->> 'space_left', '199000000', 'held for 15 minutes');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), timestamptz '2031-06-12 18:15:01+02') -> 'me' ->> 'space_left', '200000000', 'then free');
-- SEC-15: a phone that says it is still sending keeps the space
select public.photo_upload_seen(:'p2'::uuid, pg_temp.h('tel-anna'), false, timestamptz '2031-06-12 18:10:00+02');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), timestamptz '2031-06-12 18:24:00+02') -> 'me' ->> 'space_left', '199000000', 'renewed');
select public.photo_upload_seen(:'p2'::uuid, pg_temp.h('tel-anna'), false, :'day', true);
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), timestamptz '2031-06-12 19:59:00+02') -> 'me' ->> 'space_left', '199000000', 'with bytes received: 2 hours');
select count(pg_temp.start('tel-anna', n, 1000)) from generate_series(10, 19) n;
select is(pg_temp.start('tel-anna', 20, 1000) ->> 'reason', 'busy', 'ten files with nothing sent: the 11th waits');
select is(pg_temp.start('tel-anna', 20, 1000, timestamptz '2031-06-12 18:16:00+02') ->> 'action', 'send', 'until they lapse');
:su
delete from public.photos;
select tests.login_service();
select pg_temp.name('tel-b' || n, 'Ospite', :'day', 'ip-uno') from generate_series(1, 4) n;
:su
select tests.login(:'w_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"max_guest_mb": 5000, "max_photo_mb": 50}');
:su
select tests.login_service();
select count(pg_temp.start('tel-b' || (1 + n / 10), 100 + n, 50000000, :'day', 'ip-uno')) from generate_series(0, 29) n;
:su
update public.photos set declared_bytes = 200000000 where fingerprint >= lpad(to_hex(100), 64, '0');
select tests.login_service();
select is(pg_temp.start('tel-b4', 200, 50000000, :'day', 'ip-uno') ->> 'reason', 'busy', 'one IP holds 6 GB with nothing sent');
select is(pg_temp.start('tel-anna', 200, 50000000) ->> 'action', 'send', 'another IP goes on');
:su
select tests.login(:'w_founder'::uuid);
:su
update public.photos set seen_at = now(), reserved_at = now();
:su
select tests.login(:'w_founder'::uuid);
select is((select count(*)::int from jsonb_array_elements(public.photo_overview() -> 'uploaders') u
  where (u ->> 'sending')::int > 0), 4, 'the couple sees who holds space without a file');
select public.photo_uploader_block((select (u ->> 'id')::uuid from jsonb_array_elements(public.photo_overview() -> 'uploaders') u limit 1), true);
select is((select count(*)::int from jsonb_array_elements(public.photo_overview() -> 'uploaders') u
  where (u ->> 'sending')::int > 0), 3, 'blocking gives the space back');
:su
update public.photos set seen_at = now(), reserved_at = now(), address_id = :'qr'::uuid;
:su
select tests.login(:'w_founder'::uuid);
select public.photo_qr_set(:'qr'::uuid, gen_random_uuid(), extensions.digest('qr2', 'sha256'));
select is((select count(*)::int from jsonb_array_elements(public.photo_overview() -> 'uploaders') u
  where (u ->> 'sending')::int > 0), 0, 'a new code releases what never sent a byte');
:su
-- ===== SEC-7: the old code's uploads are not linked any more =====
select p.id as old, encode(u.device_hash, 'hex') as dev from public.photos p join public.photo_uploaders u on u.id = p.uploader_id limit 1 \gset
select tests.login_service();
select is(public.photo_upload_read(:'old'::uuid, decode(:'dev', 'hex'), :'day') ->> 'linked', 'false', 'started with the old code');
:su
delete from public.photos;
update public.photo_settings set qr_id = :'qr'::uuid, qr_hash = pg_temp.h('qr') where wedding_id = :'w_wedding'::uuid;
update public.photo_uploaders set blocked_at = null;
select tests.login_service();

-- ===== SEC-1: previews and bytes =====
select (pg_temp.start('tel-anna', 300, 1000000) ->> 'photo_id') as p3 \gset
select pg_temp.opened(:'p3'::uuid, 'tel-anna');
select is(public.photo_upload_read(:'p3'::uuid, pg_temp.h('tel-anna'), :'day') ->> 'linked', 'true', 'the code in use');
select is(public.photo_guest_take(:'p3'::uuid, 's', 1000, :'day'), 'ok', 'first try of a preview');
select count(public.photo_guest_take(:'p3'::uuid, 's', 1000, :'day')) from generate_series(1, 2);
select is(public.photo_guest_take(:'p3'::uuid, 's', 1000, :'day'), 'file', 'three tries per size');
select is(public.photo_guest_take(:'p3'::uuid, 'relay', 10000000, :'day'), 'ok', 'pieces: twice the file and 8 MB');
select is(public.photo_guest_take(:'p3'::uuid, 'relay', 388608, :'day'), 'ok', 'exactly');
select is(public.photo_guest_take(:'p3'::uuid, 'relay', 1, :'day'), 'file', 'one byte more');
select is(public.photo_guest_take(:'p3'::uuid, 'view', 589000000, :'day'), 'ok', 'looks count for the phone');
select is(public.photo_guest_take(:'p3'::uuid, 'view', 1000000, :'day'), 'phone', '600 MB a day');
:su
select is((select sum(bytes)::bigint from private.photo_traffic where purpose in ('preview', 'original')), null, 'nothing of it in the couple''s part');
insert into private.photo_traffic (day, purpose, bytes) values ('2031-06-10', 'guest', 5400000000);
delete from private.photo_hits;
select tests.login_service();
select is(public.photo_guest_take(:'p3'::uuid, 'view', 1000000, :'day'), 'budget', 'guests stop at 6 GB of the 8');
select is(public.photo_traffic_take('original', 1900000000, :'day'), true, 'the couple still has theirs');
select is(public.photo_upload_previews(:'p3'::uuid, pg_temp.h('tel-anna'), 's', 'ant-1', null, 100000), '{"ok": true}'::jsonb, 'stored');
select is(public.photo_upload_previews(:'p3'::uuid, pg_temp.h('tel-anna'), 's', 'ant-2', null, 100000), '{"ok": true}'::jsonb, 'replaced while sending');
:su
select is((select bytes from private.photo_trash where ref = 'ant-1'), 100000::bigint, 'the old one waits with its size');
select pg_temp.room() as before \gset
delete from private.photo_trash;
select is(pg_temp.room() - :before::bigint, 100000::bigint, 'until removed it takes room');
select tests.login_service();
select public.photo_upload_finished(:'p3'::uuid, pg_temp.h('tel-anna'), 1000000, 'image/jpeg', null, :'day');
select is(public.photo_upload_previews(:'p3'::uuid, pg_temp.h('tel-anna'), 's', 'ant-3', null, 10), '{"ok": false}'::jsonb, 'finished: never replaced');
select is(public.photo_guest_take(:'p3'::uuid, 's', 10, :'day'), 'file', 'nor taken in');

-- ===== REV-4: a service that does not answer =====
select (pg_temp.start('tel-anna', 301, 100) ->> 'photo_id') as p4 \gset
select pg_temp.name('tel-c', 'Carla');
select (pg_temp.start('tel-c', 302, 100) ->> 'photo_id') as p5 \gset
select is(public.photo_service_trouble(:'p4'::uuid, pg_temp.h('tel-anna'), false, :'day'), '{"mark": false, "move": false}'::jsonb, 'one failure: try again');
select is(public.photo_service_trouble(:'p4'::uuid, pg_temp.h('tel-anna'), false, :'day'), '{"mark": false, "move": false}'::jsonb, 'one phone never marks; no next service to move to');
select is(public.photo_service_trouble(:'p5'::uuid, pg_temp.h('tel-c'), false, :'day'), '{"mark": true, "move": false}'::jsonb, 'a second phone: marked');
select is(public.photo_service_trouble(:'p5'::uuid, pg_temp.h('tel-c'), true, :'day') ->> 'move', 'true', 'gone for good: no waiting');

-- ===== SEC-13: a silence expires, a refusal does not =====
:su
update public.photo_services set failed_code = 'D5-RETE', failed_at = :'day' where id = :'drive'::uuid;
select tests.login_service();
select is(pg_temp.start('tel-c', 303, 100, timestamptz '2031-06-12 18:09:00+02') ->> 'reason', 'unavailable', 'skipped for 10 minutes');
select is(pg_temp.start('tel-c', 303, 100, timestamptz '2031-06-12 18:10:01+02') ->> 'action', 'send', 'then the next guest tries it');
select is(public.photo_service_report(:'drive'::uuid, (select (public.photo_service_read(:'drive'::uuid) ->> 'version')::int), 'D5-RICOLLEGA'), true, 'a refusal takes its place');
select is(public.photo_service_report(:'drive'::uuid, (select (public.photo_service_read(:'drive'::uuid) ->> 'version')::int), 'D4-TEMPO'), false, 'a silence never replaces a refusal');
:su
update public.photo_services set failed_at = :'day' where id = :'drive'::uuid;
select tests.login_service();
select is(pg_temp.start('tel-c', 304, 100, timestamptz '2031-06-12 20:00:00+02') ->> 'reason', 'unavailable', 'a refusal stays');
:su
update public.photo_services set failed_code = 'B5-503', failed_at = now() - interval '11 minutes' where id = :'drive'::uuid;
select tests.login_service();
select is(public.photo_service_report(:'drive'::uuid, (select (public.photo_service_read(:'drive'::uuid) ->> 'version')::int), 'B5-503'), true, 'silent again: marked anew');
select public.photo_service_report(:'drive'::uuid, (select (public.photo_service_read(:'drive'::uuid) ->> 'version')::int), null);

-- ===== SEC-14: a phone with a file arrived is never stopped by the numbers of its IP =====
:su
insert into private.photo_hits (key, what, slot, n) values (pg_temp.h('ip-sala'), 'start:ip', date_bin('10 minutes', :'day'::timestamptz, timestamptz '2000-01-01 00:00:00+00'), 6000);
insert into private.photo_hits (key, what, slot, n)
select pg_temp.h('pieno'), 'start', :'day'::timestamptz - n * interval '1 second', 1 from generate_series(1, 50000) n;
select tests.login_service();
select is(public.photo_hit('start', pg_temp.h('tel-anna'), pg_temp.h('ip-sala'), :'day'), true, 'full IP and full table: Anna goes on');
select is(public.photo_hit('start', pg_temp.h('tel-c'), pg_temp.h('ip-sala'), :'day'), false, 'Carla has nothing arrived yet');
:su
delete from private.photo_hits where key in (pg_temp.h('pieno'), pg_temp.h('ip-sala'));

-- ===== REV-3: not another account while files are there =====
select throws_ok(format($$select public.photo_service_save(%L, 'drive', 'activate', jsonb_build_object('account_key',
  repeat('e', 64), 'way', 'direct'), decode(repeat('cd', 40), 'hex'))$$, :'w_founder'), 'P0001', 'other_account', 'refused');
select lives_ok(format($$select public.photo_service_save(%L, 'drive', 'activate', jsonb_build_object('account_key',
  repeat('d', 64), 'way', 'direct'), decode(repeat('cd', 40), 'hex'))$$, :'w_founder'), 'the same account is welcome');

-- ===== SEC-4: the trash is counted =====
:su
insert into private.photo_trash (wedding_id, service_id, ref) select :'w_wedding'::uuid, :'drive'::uuid, 't' || n from generate_series(1, 25) n;
select tests.login_service();
select is(public.photo_sweep(20, :'day', :'w_wedding'::uuid) ->> 'trash_left', '25', 'the job knows how much is left');

-- ===== SEC-2: empty phones go, and do not count =====
:su
delete from public.photos where state = 'uploading';
select tests.login_service();
select public.photo_sweep(1, timestamptz '2031-06-14 18:00:00+02', :'w_wedding'::uuid);
:su
select is((select array_agg(name) from public.photo_uploaders where wedding_id = :'w_wedding'::uuid), array['Anna'], 'only who has a file stays');
insert into public.photo_uploaders (wedding_id, device_hash, name, created_at, seen_at)
select :'w_wedding'::uuid, pg_temp.h('vecchio-' || n), 'Ospite', '2031-06-01', '2031-06-01' from generate_series(1, 2000) n;
select tests.login_service();
select is(pg_temp.name('tel-nuovo', 'Nuovo') ->> 'ok', 'true', '2000 empty old ones block nobody');

-- ===== REV-5 and SEC-10 =====
:su
select tests.login(:'w_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"max_total_mb": 1}');
:su
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-nuovo'), :'day') ->> 'full', 'true', 'the total is used up');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-nuovo'), :'day') ->> 'state', 'unavailable', 'and nobody is asked to delete');
:su
select tests.login(:'w_founder'::uuid);
select public.photos_delete_all(false);
:su
select is((select count(*)::int from public.photo_uploaders where wedding_id = :'w_wedding'::uuid and name is not null), 0, 'Elimina tutte: the names go too');

select * from finish();
rollback;
