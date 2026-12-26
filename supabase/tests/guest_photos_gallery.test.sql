-- FEAT-2026-035 / G1: what guests see (20270101100000): the one rule, list, pictures, videos, reports, the couple's
-- "Nascondi" / "Mostra", review, last day and ceilings. All data invented. The wedding is on 2031-06-12.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
\set day '2031-06-12 18:00:00+02'
select no_plan();
-- the local database is shared with the integration tests: their rows go, inside this rolled back transaction
delete from private.photo_trash;
delete from public.photos;
delete from private.photo_phones;
delete from public.photo_uploaders;
delete from public.photo_services;
delete from public.photo_events;
delete from public.photo_settings;
delete from private.photo_traffic;
delete from private.photo_hits;

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest(t, 'sha256') $$;
create function pg_temp.keys(j jsonb) returns text[] language sql as
  $$ select array_agg(k order by k collate "C") from jsonb_object_keys(j) k $$;
create function pg_temp.gallery(p_dev text default 'guarda', p_mine boolean default false,
  p_now timestamptz default '2031-06-12 18:00:00+02', p_token text default 'qr') returns jsonb language sql as $$
  select public.photo_gallery(pg_temp.h(p_token), pg_temp.h('ip'), pg_temp.h(p_dev), p_mine, null, null, 120, p_now) $$;
create function pg_temp.seen(p_id uuid, p_dev text default 'guarda') returns text language sql as $$
  select f ->> 'seen' from jsonb_array_elements(pg_temp.gallery(p_dev) -> 'files') f where f ->> 'id' = p_id::text $$;
create function pg_temp.take(p_id uuid, p_what text default 's', p_n integer default 0,
  p_now timestamptz default '2031-06-12 18:00:00+02') returns jsonb language sql as $$
  select public.photo_gallery_take(p_id, p_what, p_n, p_now) $$;
create function pg_temp.report(p_dev text, p_id uuid, p_ip text default 'ip') returns jsonb language sql as $$
  select public.photo_report(pg_temp.h('qr'), pg_temp.h(p_ip), pg_temp.h(p_dev), p_id, '2031-06-12 18:00:00+02') $$;
-- a finished file with its previews, written directly (the upload is proved by release 1's tests)
create function pg_temp.photo(p_uploader uuid, p_service uuid, p_n integer, p_kind text default 'photo',
  p_bytes bigint default 1000, p_trial boolean default false) returns uuid language sql as $$
  insert into public.photos (wedding_id, uploader_id, service_id, state, trial, kind, mime, declared_bytes, real_bytes,
    fingerprint, remote_ref, s_ref, s_bytes, m_ref, m_bytes, finished_at, created_at)
  select u.wedding_id, u.id, p_service, 'ready', p_trial, p_kind,
    case p_kind when 'photo' then 'image/jpeg' else 'video/mp4' end, p_bytes, p_bytes, lpad(to_hex(p_n), 64, '0'),
    'rif-' || p_n, 's-' || p_n, 100, 'm-' || p_n, 500, now(), timestamptz '2031-06-12 12:00:00+02' + p_n * interval '1 minute'
  from public.photo_uploaders u where u.id = p_uploader
  returning id $$;
create function pg_temp.phone(p_wedding uuid, p_dev text, p_name text, p_trial boolean default false) returns uuid
language sql as $$
  insert into public.photo_uploaders (wedding_id, device_hash, name, trial, notice_at, created_at)
  values (p_wedding, pg_temp.h(p_dev), p_name, p_trial, now(),
    timestamptz '2031-06-12 09:00:00+02' + (select count(*) from public.photo_uploaders) * interval '1 second')
  returning id $$;

select * from tests.make_wedding('gpg1') \gset w1_
select * from tests.make_wedding('gpg2') \gset w2_
select tests.login(:'w1_founder'::uuid);
select public.complete_onboarding(
  '[{"kind": "fixed", "date_from": "2031-06-12", "label": "Giugno"}]'::jsonb,
  '[{"template_key": "scegli-data-e-location", "template_version": 1, "title": "Scegliere data e location", "offset": null}]'::jsonb);
:su
select d.id as dd from public.decisions d where d.wedding_id = :'w1_wedding'::uuid and d.key = 'date' \gset
select o.id as od from public.decision_options o where o.decision_id = :'dd'::uuid \gset
select tests.login(:'w1_founder'::uuid);
select public.choose_option(:'dd'::uuid, :'od'::uuid);
:su
select tests.login_service();
select public.photo_service_save(:'w1_founder'::uuid, 'drive', 'activate', jsonb_build_object('account_key', repeat('d', 64),
  'config', '{"folderId": "finta"}'::jsonb, 'way', 'direct', 'space_limit', 15000000000, 'space_used', 0),
  decode(repeat('cd', 40), 'hex')) ->> 'id' as drive \gset
select public.photo_service_save(:'w1_founder'::uuid, 'b2', 'activate', jsonb_build_object('account_key', repeat('b', 64),
  'config', '{"bucket": "finto"}'::jsonb, 'way', 'direct', 'space_used', 0), decode(repeat('cd', 40), 'hex')) ->> 'id' as b2 \gset
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('qr', 'sha256'));
select is(public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}') ->> 'version', '2', 'on');
select is((select row(gallery, drive_videos, review_first, guests_until)::text from public.photo_settings), '(f,f,f,)',
  'the gallery and Drive''s videos start off (R2-1)');
:su
select pg_temp.phone(:'w1_wedding'::uuid, 'anna', 'Anna') as anna \gset
select pg_temp.phone(:'w1_wedding'::uuid, 'anna2', 'anna') as anna2 \gset
select pg_temp.phone(:'w1_wedding'::uuid, 'guarda', 'Guido') as guido \gset
insert into public.guests (wedding_id, first_name, last_name) values (:'w1_wedding'::uuid, 'Marta', 'Finta') returning id as marta \gset
insert into public.photo_uploaders (wedding_id, guest_id) values (:'w1_wedding'::uuid, :'marta'::uuid) returning id as um \gset
select pg_temp.photo(:'anna'::uuid, :'drive'::uuid, 1) as p1 \gset
select pg_temp.photo(:'anna2'::uuid, :'b2'::uuid, 2) as p2 \gset
select pg_temp.photo(:'um'::uuid, :'drive'::uuid, 3) as p3 \gset

-- ===== off, then on =====
select tests.login_service();
select is(pg_temp.gallery(), '{"ok": false, "reason": "off"}'::jsonb, 'switch off: no gallery');
select is(pg_temp.take(:'p1'::uuid), '{"ok": false, "reason": "gone"}'::jsonb, 'nor its pictures');
select is(public.photo_gallery(pg_temp.h('boh'), pg_temp.h('ip'), null, false, null, null, 120, :'day'), '{"ok": false}'::jsonb, 'unknown address');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"gallery": true}');
select is((select count(*)::int from public.photo_events where kind = 'gallery_on'), 1, 'told in the news');
:su
select tests.login_service();
select is(pg_temp.keys(pg_temp.gallery()), array['files', 'last_day', 'more', 'ok', 'photos', 'videos']::text[], 'list: closed keys');
select is(pg_temp.keys(pg_temp.gallery() -> 'files' -> 0),
  array['at', 'bytes', 'duration_ms', 'id', 'kind', 'm_bytes', 'mine', 'name', 'play', 's_bytes', 'seen']::text[], 'a file: closed keys');
select is((select jsonb_agg(f ->> 'name' order by f ->> 'at') from jsonb_array_elements(pg_temp.gallery() -> 'files') f),
  '["Anna", "anna (2)", "Marta"]'::jsonb, 'two Annas, and a first name without surname (BR5)');
select is(pg_temp.gallery() -> 'files' -> 0 ->> 'id', :'p3', 'newest first');
select is(pg_temp.gallery() ->> 'photos', '3', 'counted');
select is(pg_temp.gallery() ->> 'last_day', '2031-07-12', 'the last day');
select is(pg_temp.gallery('anna') -> 'files' -> 2 ->> 'mine', 'true', 'my own is marked');
select is(jsonb_array_length(pg_temp.gallery('anna', true) -> 'files'), 1, 'Le mie');
select is(pg_temp.gallery('anna', true) ->> 'photos', '1', 'Le mie: its own total');
select is(public.photo_gallery(pg_temp.h('qr'), null, null, false, null, null, 2, :'day') ->> 'more', 'true', 'there is more');
select is(public.photo_gallery(pg_temp.h('qr'), null, null, false,
  (public.photo_gallery(pg_temp.h('qr'), null, null, false, null, null, 2, :'day') -> 'files' -> 1 ->> 'at')::timestamptz,
  :'p2'::uuid, 2, :'day') -> 'files' -> 0 ->> 'id', :'p1', 'the next page');

-- ===== the one rule, a condition at a time =====
:su
update public.photos set state = 'hidden', hidden_why = 'couple' where id = :'p1'::uuid;
select tests.login_service();
select is(pg_temp.seen(:'p1'::uuid), null, 'hidden: not listed');
select is(pg_temp.seen(:'p1'::uuid, 'anna'), 'you', 'but to who sent it, as Solo tu');
select is(array[pg_temp.gallery() ->> 'photos', pg_temp.gallery('anna') ->> 'photos'], array['2', '3'], 'the total is what the list shows');
select is(pg_temp.take(:'p1'::uuid) ->> 'reason', 'gone', 'hidden: not taken');
:su
update public.photos set state = 'ready', hidden_why = null where id = :'p1'::uuid;
update public.photo_uploaders set blocked_at = now() where id = :'anna'::uuid;
select tests.login_service();
select is(pg_temp.seen(:'p1'::uuid), null, 'blocked uploader: not listed');
select is(pg_temp.seen(:'p1'::uuid, 'anna'), 'you', 'own');
:su
update public.photo_uploaders set blocked_at = null where id = :'anna'::uuid;
update public.photo_services set failed_code = 'D5-403', failed_at = now() where id = :'drive'::uuid;
select tests.login_service();
select is(pg_temp.seen(:'p1'::uuid), null, 'service down: not listed');
select is(pg_temp.seen(:'p1'::uuid, 'anna'), null, 'not even to who sent it');
:su
update public.photo_services set failed_code = 'D5-PIENO' where id = :'drive'::uuid;
select tests.login_service();
select is(pg_temp.seen(:'p1'::uuid), 'all', 'a full service still shows');
:su
update public.photo_services set failed_code = null, failed_at = null, state = 'paused' where id = :'drive'::uuid;
select tests.login_service();
select is(pg_temp.seen(:'p1'::uuid), 'all', 'paused too');
:su
update public.photo_services set state = 'off', secret_box = null where id = :'drive'::uuid;
select tests.login_service();
select is(pg_temp.seen(:'p1'::uuid), null, 'disconnected: not listed');
select is(pg_temp.take(:'p1'::uuid) ->> 'reason', 'gone', 'nor taken');
:su
update public.photo_services set state = 'on', secret_box = decode(repeat('cd', 40), 'hex') where id = :'drive'::uuid;
update public.photo_settings set enabled = false where wedding_id = :'w1_wedding'::uuid;
select tests.login_service();
select is(pg_temp.take(:'p1'::uuid) ->> 'reason', 'gone', 'feature off: nothing');
:su
update public.photo_settings set enabled = true where wedding_id = :'w1_wedding'::uuid;

-- ===== last day (BR2) =====
select tests.login_service();
select is(pg_temp.gallery('guarda', false, '2031-07-12 23:59:59 Europe/Rome') ->> 'ok', 'true', 'day 30, last second');
select is(pg_temp.gallery('guarda', false, '2031-07-13 00:00:00 Europe/Rome') ->> 'reason', 'off', 'then over');
:su
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.photo_settings_save((select version from public.photo_settings), '{"guests_until": "2032-06-13"}')$$,
  'P0001', 'invalid_field', 'beyond one year after the wedding');
select throws_ok($$select public.photo_settings_save((select version from public.photo_settings), '{"guests_until": "2031-02-31"}')$$,
  'P0001', 'invalid_field', 'not a day');
select throws_ok($$select public.photo_settings_save((select version from public.photo_settings), '{"gallery": "si"}')$$,
  'P0001', 'invalid_field', 'not a boolean');
select public.photo_settings_save((select version from public.photo_settings), '{"guests_until": "2032-06-12"}');
:su
select tests.login_service();
select is(pg_temp.gallery('guarda', false, '2032-06-12 23:59:59 Europe/Rome') ->> 'ok', 'true', 'extended to one year');
select is(pg_temp.gallery('guarda', false, '2032-06-13 00:00:00 Europe/Rome') ->> 'reason', 'off', 'and no more');
:su
update public.photo_settings set guests_until = '2040-01-01' where wedding_id = :'w1_wedding'::uuid;
select is(private.photo_last_day(:'w1_wedding'::uuid), date '2032-06-12', 'clamped even if the date moved');
update public.photo_settings set guests_until = '2031-01-01' where wedding_id = :'w1_wedding'::uuid;
select is(private.photo_last_day(:'w1_wedding'::uuid), date '2031-07-12', 'never before the end of the uploads');
update public.photo_settings set guests_until = null where wedding_id = :'w1_wedding'::uuid;

-- ===== trial: apart, with everything on =====
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"gallery": false}');
select public.photo_trial_set(gen_random_uuid(), extensions.digest('prova', 'sha256'));
:su
select pg_temp.phone(:'w1_wedding'::uuid, 'prova', 'Prova', true) as uprova \gset
select pg_temp.photo(:'uprova'::uuid, :'drive'::uuid, 4, 'video', 9000000, true) as pt \gset
select tests.login_service();
select is(pg_temp.gallery('guarda', false, now(), 'prova') -> 'files' -> 0 ->> 'id', :'pt', 'the trial lists only its own');
select is(pg_temp.gallery('guarda', false, now(), 'prova') -> 'files' -> 0 ->> 'play', 'true', 'and plays Drive''s videos');
select is(pg_temp.take(:'pt'::uuid, 's', 0, now()) ->> 'ok', 'true', 'its pictures');
select is(pg_temp.take(:'pt'::uuid, 's', 0, now() + interval '73 hours') ->> 'reason', 'gone', 'until the trial ends');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"gallery": true}');
:su
select tests.login_service();
select is(pg_temp.gallery() ->> 'videos', '0', 'the real gallery has no trial file');

-- ===== pictures and pieces from the shared cache =====
select is(pg_temp.take(:'p1'::uuid), jsonb_build_object('ok', true, 'service',
  jsonb_build_object('id', :'drive', 'kind', 'drive', 'version', (public.photo_service_read(:'drive'::uuid) ->> 'version')::int,
    'state', 'on', 'way', 'direct'),
  'ref', 's-1', 'version', null, 'mime', 'image/jpeg', 'bytes', 100, 'start', null, 'total', 100), 'small picture: where to read');
select is(pg_temp.take(:'p1'::uuid, 'm') ->> 'ref', 'm-1', 'large');
select is(pg_temp.take(:'p1'::uuid, 'piece') ->> 'reason', 'gone', 'a photo has no pieces');
select is(pg_temp.take(gen_random_uuid()) ->> 'reason', 'gone', 'unknown');
select throws_ok($$select public.photo_gallery_take(gen_random_uuid(), 'o')$$, 'P0001', 'invalid_field', 'no originals');
select count(pg_temp.take(:'p2'::uuid)) from generate_series(1, 7);
select is(pg_temp.take(:'p2'::uuid) ->> 'ok', 'true', '8th run of an address');
select is(pg_temp.take(:'p2'::uuid) ->> 'reason', 'runs', '9th');
select is(pg_temp.take(:'p2'::uuid, 'm') ->> 'ok', 'true', 'another address');
select is(pg_temp.take(:'p2'::uuid, 's', 0, '2031-06-13 05:59:59+02') ->> 'reason', 'runs', 'until 04:00 UTC');
select is(pg_temp.take(:'p2'::uuid, 's', 0, '2031-06-13 06:00:00+02') ->> 'ok', 'true', 'then a new day');
:su
select is((select sum(bytes)::int from private.photo_traffic where purpose = 'gallery' and day >= '2031-06-01'), 2000, 'counted before they leave');

select pg_temp.photo(:'anna'::uuid, :'drive'::uuid, 5, 'video', 10000000) as v1 \gset
select pg_temp.photo(:'anna'::uuid, :'b2'::uuid, 6, 'video', 1000) as v2 \gset
select pg_temp.photo(:'anna'::uuid, :'drive'::uuid, 7, 'video', 150000001) as v3 \gset
select tests.login_service();
select is(pg_temp.take(:'v1'::uuid, 'piece') ->> 'reason', 'gone', 'Drive''s videos off: no pieces');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day'), '{"ok": true, "how": "none"}'::jsonb, 'still picture');
:su
update public.photo_settings set drive_videos = true where wedding_id = :'w1_wedding'::uuid;
select tests.login_service();
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day'),
  '{"ok": true, "how": "pieces", "mime": "video/mp4", "bytes": 10000000, "pieces": 3, "piece_bytes": 4194304}'::jsonb, 'Drive: pieces');
select is(pg_temp.take(:'v1'::uuid, 'piece', 2) - 'service', jsonb_build_object('ok', true, 'ref', 'rif-5', 'version', null,
  'mime', 'video/mp4', 'bytes', 1611392, 'start', 8388608, 'total', 10000000), 'the last piece');
select is(pg_temp.take(:'v1'::uuid, 'piece', 3) ->> 'reason', 'gone', 'no such piece');
select is(public.photo_play(pg_temp.h('qr'), :'v3'::uuid, :'day') ->> 'how', 'none', 'over 150 MB');
select is(pg_temp.keys(public.photo_play(pg_temp.h('qr'), :'v2'::uuid, :'day')),
  array['bytes', 'how', 'mime', 'ok', 'ref', 'service', 'version']::text[], 'Backblaze: far');
select is(public.photo_play(pg_temp.h('qr'), :'p1'::uuid, :'day') ->> 'how', 'none', 'a photo');
select is(public.photo_play(pg_temp.h('boh'), :'v1'::uuid, :'day'), '{"ok": false}'::jsonb, 'unknown address');
:su
select is((select sum(bytes)::bigint from private.photo_traffic where purpose = 'watch'), 10000000::bigint, 'Drive: watched');
select is((select sum(bytes)::bigint from private.photo_traffic where purpose = 'watch_far'), 1000::bigint, 'Backblaze: watched');
update public.photo_services set upload_way = 'relay' where id = :'drive'::uuid;
select tests.login_service();
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day') ->> 'how', 'none', 'Drive through our server: no pieces');
:su
update public.photo_services set upload_way = 'direct' where id = :'drive'::uuid;
update public.photos set state = 'hidden', hidden_why = 'couple' where id = :'v1'::uuid;
select tests.login_service();
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day') ->> 'how', 'none', 'hidden: not played');

-- ===== ceilings, at and one byte over (today = 2031-06-12) =====
:su
delete from private.photo_traffic;
insert into private.photo_traffic values ('2031-06-12', 'gallery', 1199999900), ('2031-06-01', 'watch', 39990000000);
update public.photos set state = 'ready', hidden_why = null where id = :'v1'::uuid;
select tests.login_service();
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day') ->> 'how', 'pieces', 'exactly 40 GB watched');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day') ->> 'how', 'none', 'over');
select is(pg_temp.take(:'p3'::uuid) ->> 'ok', 'true', 'exactly 1.2 GB of pictures in a day');
select is(pg_temp.take(:'p3'::uuid) ->> 'reason', 'budget', 'over');
:su
select is(private.photo_traffic_fits('gallery', 100, '2031-06-13 12:00+02'), true, 'the next day again');
delete from private.photo_traffic;
insert into private.photo_traffic values ('2031-06-01', 'pieces', 2500000000);
select is(array[private.photo_traffic_fits('pieces', 0, :'day'), private.photo_traffic_fits('pieces', 1, :'day')],
  array[true, false], 'pieces: 2.5 GB');
insert into private.photo_traffic values ('2031-06-01', 'gallery', 2000000000);
select is(array[private.photo_traffic_fits('gallery', 0, :'day'), private.photo_traffic_fits('gallery', 1, :'day')],
  array[true, false], 'pictures and pieces: 4.5 GB');
select is(array[private.photo_traffic_fits('relay', 1500000000, :'day'), private.photo_traffic_fits('relay', 1500000001, :'day')],
  array[true, false], '1.5 GB left to who uploads');
update public.photo_services set upload_way = 'relay' where id = :'drive'::uuid;
delete from private.photo_traffic;
insert into private.photo_traffic values ('2031-06-01', 'gallery', 2000000000);
select is(array[private.photo_traffic_fits('gallery', 1, :'day'), private.photo_traffic_fits('relay', 4000000000, :'day')],
  array[false, true], 'Drive relayed: pictures 2 GB, uploads the rest');
update public.photo_services set upload_way = 'direct' where id = :'drive'::uuid;
delete from private.photo_traffic;
insert into private.photo_traffic values ('2031-06-01', 'shown', 29999999900), ('2031-06-01', 'watch_far', 2000);
-- Backblaze holds 2 files of 1000 bytes: under 1 GB stored, twice as much can be watched
select is(array[private.photo_traffic_fits('watch_far', 2000, :'day'), private.photo_traffic_fits('watch_far', 2001, :'day')],
  array[true, false], 'Backblaze: twice what is stored there');
update private.photo_traffic set bytes = 500000000 where purpose = 'watch_far';
update public.photos set real_bytes = 999999000 where id = :'p2'::uuid;
select is(array[private.photo_traffic_fits('watch_far', 500000000, :'day'), private.photo_traffic_fits('watch_far', 500000001, :'day')],
  array[true, false], 'from 1 GB stored, once');
update public.photos set real_bytes = 599999000 where id = :'p2'::uuid;
select is(array[private.photo_traffic_fits('watch_far', 500000000, :'day'), private.photo_traffic_fits('watch_far', 500000001, :'day')],
  array[true, false], '600 MB stored: up to 1 GB, no step');
delete from private.photo_traffic where purpose = 'watch_far';
select is(array[private.photo_traffic_fits('watch_far', 666666666, :'day'), private.photo_traffic_fits('watch_far', 666666667, :'day')],
  array[true, false], 'in one day two thirds of it');
select is(array[private.photo_traffic_fits('watch', 20000000000, :'day'), private.photo_traffic_fits('watch', 20000000001, :'day')],
  array[true, false], 'watched: 20 GB a day');
insert into private.photo_traffic values ('2031-06-12', 'shown', 0) on conflict (day, purpose) do nothing;
delete from private.photo_traffic where purpose = 'shown' and day = '2031-06-01';
select is(array[private.photo_traffic_fits('shown', 15000000000, :'day'), private.photo_traffic_fits('shown', 15000000001, :'day')],
  array[true, false], 'small pictures: 15 GB a day');
insert into private.photo_traffic values ('2031-06-01', 'shown', 29999999900);
update public.photos set real_bytes = 1000 where id = :'p2'::uuid;
select is(array[private.photo_traffic_fits('shown', 100, :'day'), private.photo_traffic_fits('shown', 101, :'day')],
  array[true, false], 'small pictures: 30 GB');
select tests.login_service();
select is(pg_temp.gallery(), '{"ok": false, "reason": "paused"}'::jsonb, 'then the gallery pauses');
:su
select is(private.photo_traffic_fits('preview', 8000000000, :'day'), true, 'the CDN is not the functions');
delete from private.photo_traffic;

-- ===== review (P1) =====
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"review_first": true}');
:su
select tests.login_service();
select (public.photo_upload_start(pg_temp.h('qr'), null, pg_temp.h('anna2'), jsonb_build_object('kind', 'photo',
  'mime', 'image/jpeg', 'bytes', 10, 'fingerprint', repeat('e', 64)), :'day') ->> 'photo_id') as r1 \gset
select public.photo_upload_opened(:'r1'::uuid, pg_temp.h('anna2'), 'rif-r', 's-r', 'direct', :'day');
select is(public.photo_upload_finished(:'r1'::uuid, pg_temp.h('anna2'), 10, 'image/jpeg', null, :'day') ->> 'ok', 'true', 'arrived');
:su
select is((select row(state, hidden_why, to_decide)::text from public.photos where id = :'r1'::uuid), '(hidden,review,t)', 'it waits');
select tests.login_service();
select is(pg_temp.seen(:'r1'::uuid), null, 'nobody else sees it');
select is(pg_temp.seen(:'r1'::uuid, 'anna2'), 'review', 'In attesa');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"review_first": false}');
select is((select state from public.photos where id = :'r1'::uuid), 'hidden', 'switching review off shows nothing (R2-8)');
select is(public.photos_show(array[:'r1']::uuid[]), '{"count": 1}'::jsonb, 'Mostra');
select is(public.photos_show(array[:'r1']::uuid[]), '{"count": 0}'::jsonb, 'again: no error (BR20)');
select is(public.photos_hide(array[:'r1', :'p3']::uuid[]), '{"count": 2}'::jsonb, 'Nascondi, on many');
select is(public.photos_hide(array[:'r1', :'p3']::uuid[]), '{"count": 0}'::jsonb, 'again');
select is((select row(state, hidden_why, to_decide)::text from public.photos where id = :'r1'::uuid), '(hidden,couple,f)', 'decided');
select is((select array_agg(kind || ':' || n order by id) from public.photo_events where kind like 'files%'),
  array['files_shown:1', 'files_hidden:2'], 'numbers only');
select public.photos_show(array[:'p3']::uuid[]);
:su

-- ===== reports (AC11) =====
delete from private.photo_reports;
create temporary table qa_files as
  select n, pg_temp.photo(:'um'::uuid, :'b2'::uuid, 100 + n) as id from generate_series(1, 60) n;
grant select on qa_files to service_role, authenticated;
update public.photos set shown_at = null, reported_at = null;
select pg_temp.phone(:'w1_wedding'::uuid, 'tel' || n, 'Tel ' || n) from generate_series(1, 6) n;
select tests.login_service();
select is(pg_temp.report('anna', :'p1'::uuid) ->> 'reason', 'own', 'one''s own is deleted, not reported');
select is(pg_temp.report('guarda', :'r1'::uuid) ->> 'reason', 'gone', 'hidden by the couple');
select is(pg_temp.report('guarda', :'p1'::uuid), '{"ok": true, "hidden": true}'::jsonb, 'hidden at once');
select is(pg_temp.seen(:'p1'::uuid), null, 'gone from the gallery');
select is(pg_temp.seen(:'p1'::uuid, 'anna'), 'you', 'its sender still has it');
select is(pg_temp.take(:'p1'::uuid) ->> 'reason', 'gone', 'and no picture');
select is(pg_temp.report('guarda', :'p1'::uuid), '{"ok": true, "hidden": true}'::jsonb, 'repeated');
select is(pg_temp.report('tel1', :'p1'::uuid), '{"ok": true, "hidden": true}'::jsonb, 'asked by another');
:su
select is((select row(state, reports, to_decide)::text from public.photos where id = :'p1'::uuid), '(reported,1,t)', 'first to decide');
delete from private.photo_reports;
update public.photos set state = 'ready' where id = :'p1'::uuid;
update public.photos set reported_at = null, reports = 0 where id = :'p1'::uuid;
select tests.login_service();
select is((select count(*)::int from qa_files f where f.n <= 5 and pg_temp.report('tel1', f.id, 'a') ->> 'hidden' = 'true'), 5, 'five a day');
select is(pg_temp.report('tel1', (select id from qa_files where n = 6), 'a') ->> 'hidden', 'false', '6th: the couple is told');
:su
select is((select row(state, reports, to_decide)::text from public.photos where id = (select id from qa_files where n = 6)),
  '(ready,1,t)', 'it stays visible and to decide');
select tests.login_service();
select is((select count(*)::int from generate_series(1, 14) g(k) where pg_temp.report('tel' || (2 + (k - 1) / 5),
  (select id from qa_files where n = k + 6), 'a') ->> 'hidden' = 'true'), 14, 'up to 20 from one address');
-- the address counts every request of the day, the one over the phone's number too
select is(pg_temp.report('tel5', (select id from qa_files where n = 21), 'a') ->> 'hidden', 'false', '21st of an IP');
select is(pg_temp.report('tel5', (select id from qa_files where n = 22), 'b') ->> 'hidden', 'true', 'another address');
-- a phone with no name counts by IP
select is((select count(*)::int from generate_series(1, 6) g(k) where pg_temp.report('ignoto' || k,
  (select id from qa_files where n = k + 22), 'c') ->> 'hidden' = 'true'), 5, 'invented cookies share their IP''s five');
:su
update public.photos set state = 'reported' where id in (select id from qa_files where n between 29 and 60)
  and (select count(*) from public.photos where state = 'reported') < 30
  and id in (select id from qa_files where n between 29
    and 28 + (30 - (select count(*)::int from public.photos where state = 'reported')));
select is((select count(*)::int from public.photos where state = 'reported'), 30, '30 waiting');
select tests.login_service();
select is(pg_temp.report('tel6', (select id from qa_files where n = 60), 'd') ->> 'hidden', 'false', '31st waiting: it stays');
:su
select tests.login(:'w1_founder'::uuid);
select is(public.photos_show(array[(select id from qa_files where n = 1)]), '{"count": 1}'::jsonb, 'Rimettila');
:su
delete from private.photo_reports;
update public.photos set state = 'ready' where state = 'reported';
update public.photos set reported_at = shown_at - interval '1 minute' where id = (select id from qa_files where n = 1);
select tests.login_service();
select is(pg_temp.report('tel6', (select id from qa_files where n = 1), 'd'), '{"ok": true, "hidden": false}'::jsonb, 'put back: not hidden again');
:su
update public.photos set reported_at = shown_at + interval '1 second' where id = (select id from qa_files where n = 1);
select is((select row(state, to_decide)::text from public.photos where id = (select id from qa_files where n = 1)),
  '(ready,t)', 'but the couple is told');
select tests.login(:'w1_founder'::uuid);
select is(public.photos_show(array[(select id from qa_files where n = 1)]), '{"count": 1}'::jsonb, 'Va bene cosi');
:su

-- ===== security review: how much one can write, look and spend =====
-- SEC2-1: past 20 a day of a phone or 60 of an IP, the same answer and nothing written
delete from private.photo_reports;
update public.photos set state = 'ready', reports = 0, reported_at = null, shown_at = null
  where state in ('ready', 'reported');
select tests.login_service();
select count(pg_temp.report('tel1', f.id, 'z')) from qa_files f where f.n <= 20;
select is(pg_temp.report('tel1', (select id from qa_files where n = 21), 'z'), '{"ok": false, "reason": "busy"}'::jsonb,
  'the 21st of a phone: wait, not "the couple knows" (SEC2-9)');
:su
select is((select count(*)::int from private.photo_reports), 20, 'no row written');
select is((select row(state, reports, reported_at, to_decide)::text from public.photos
  where id = (select id from qa_files where n = 21)), '(ready,0,,f)', 'nor the file touched');
select tests.login_service();
select count(pg_temp.report('tel' || (2 + (f.n - 21) / 20), f.id, 'z')) from qa_files f where f.n between 21 and 60;
select is(pg_temp.report('tel5', :'p2'::uuid, 'z'), '{"ok": false, "reason": "busy"}'::jsonb, 'the 61st of an IP');
:su
select is((select count(*)::int from private.photo_reports), 60, 'sixty rows from one address, no more');
select is((select reports from public.photos where id = :'p2'::uuid), 0, 'untouched');

-- SEC2-6: with the gallery off nothing takes reports, a file already reported neither
update public.photos set state = 'reported' where id = :'p2'::uuid;
update public.photo_settings set gallery = false where wedding_id = :'w1_wedding'::uuid;
select tests.login_service();
select is(pg_temp.report('tel6', :'p2'::uuid, 'y'), '{"ok": false, "reason": "off"}'::jsonb, 'off');
:su
update public.photo_settings set gallery = true where wedding_id = :'w1_wedding'::uuid;
update public.photos set state = 'ready' where state = 'reported';
delete from private.photo_reports;

-- SEC2-3: the totals are those of the list, with hidden and blocked files about
update public.photos set state = 'hidden', hidden_why = 'couple' where id = :'p2'::uuid;
update public.photo_uploaders set blocked_at = now() where id = :'anna2'::uuid;
select tests.login_service();
select is((pg_temp.gallery() ->> 'photos')::int + (pg_temp.gallery() ->> 'videos')::int,
  jsonb_array_length(pg_temp.gallery() -> 'files'), 'totals equal to the list');
select is((pg_temp.gallery('anna') ->> 'photos')::int + (pg_temp.gallery('anna') ->> 'videos')::int,
  jsonb_array_length(pg_temp.gallery('anna') -> 'files'), 'also with one''s own');
:su
update public.photo_uploaders set blocked_at = null where id = :'anna2'::uuid;

-- SEC2-2: calls per phone and per IP
delete from private.photo_hits;
delete from private.photo_traffic;
select private.photo_hit_add(pg_temp.h('curioso'), 'list', :'day', 149);
select tests.login_service();
select is(pg_temp.gallery('curioso') ->> 'ok', 'true', 'the 150th list of the hour');
select is(pg_temp.gallery('curioso'), '{"ok": false, "reason": "busy"}'::jsonb, 'then wait');
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('ip'), pg_temp.h('curioso'), false, null, null, 120,
  '2031-06-12 19:00:00+02') ->> 'ok', 'true', 'the next hour again');
:su
delete from private.photo_hits;
select private.photo_hit_add(pg_temp.h('wifi'), 'list:ip', :'day', 6000);
select private.photo_hit_add(pg_temp.h('wifi'), 'play:ip', :'day', 1500);
select tests.login_service();
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('wifi'), null, false, null, null, 120, :'day') ->> 'reason',
  'busy', 'no cookie: the IP alone');
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('wifi'), pg_temp.h('nuovo'), false, null, null, 120, :'day')
  ->> 'reason', 'busy', 'an invented cookie changes nothing');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('wifi'), null),
  '{"ok": false, "reason": "busy"}'::jsonb, 'nor "Guarda"');
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('wifi'), pg_temp.h('anna'), false, null, null, 120, :'day')
  ->> 'ok', 'true', 'who has sent a file is not stopped by the Wi-Fi''s number');
:su
select is((select count(*)::int from private.photo_hits where key = pg_temp.h('nuovo')), 0, 'refused: nothing written');
delete from private.photo_hits;
select private.photo_hit_add(pg_temp.h('curioso'), 'play', :'day', 60);
select tests.login_service();
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('ip'), pg_temp.h('curioso')) ->> 'reason',
  'busy', '60 "Guarda" an hour a phone');

-- SEC2-10: per address in 24 hours too, and nothing of the phone is written
:su
delete from private.photo_hits;
select private.photo_hit_add(pg_temp.h('wifi'), 'list:ip', timestamptz '2031-06-11 20:00:00+02', 20000);
select private.photo_hit_add(pg_temp.h('wifi'), 'play:ip', timestamptz '2031-06-11 20:00:00+02', 3000);
select tests.login_service();
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('wifi'), pg_temp.h('nuovo'), false, null, null, 120, :'day')
  ->> 'reason', 'busy', '20,000 lists a day from one address');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('wifi'), pg_temp.h('nuovo')) ->> 'reason',
  'busy', '3,000 "Guarda"');
:su
select is((select count(*)::int from private.photo_hits where key = pg_temp.h('nuovo')), 0, 'no row of the phone');

-- SEC2-2: one address spends at most a day's ceiling in 30 days, also across midnight
delete from private.photo_hits;
delete from private.photo_traffic;
select private.photo_address_add('shown', pg_temp.h('solo'), 14999999999, :'day');
select private.photo_address_add('watch', pg_temp.h('solo'), 19990000000, :'day');
select tests.login_service();
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('solo'), pg_temp.h('anna'), false, null, null, 120,
  '2031-06-12 23:59:00+02') ->> 'reason', 'busy', 'before midnight, also for who has sent a file');
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('solo'), pg_temp.h('tel2'), false, null, null, 120,
  '2031-06-13 00:01:00+02') ->> 'reason', 'busy', 'and after it');
select is(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('altro-ip'), pg_temp.h('tel2'), false, null, null, 120,
  '2031-06-13 00:01:00+02') ->> 'ok', 'true', 'another address is served');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, '2031-06-13 06:00:00+02', pg_temp.h('solo'),
  pg_temp.h('tel1')) ->> 'how', 'pieces', '10 MB left of its 20 GB');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, '2031-06-13 06:00:00+02', pg_temp.h('solo'),
  pg_temp.h('tel2')) ->> 'reason', 'busy', 'then no more');
select is(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, '2031-06-13 06:00:00+02', pg_temp.h('altro-ip'),
  pg_temp.h('tel2')) ->> 'how', 'pieces', 'another address watches');
:su
select is(private.photo_traffic_fits('shown', 15000000000 - (select coalesce(sum(bytes), 0)::bigint
  from private.photo_traffic where purpose = 'shown' and day = '2031-06-13'), '2031-06-13 12:00+02'), true,
  'the month and the next day stay open');
select is(private.photo_address_fits('shown', pg_temp.h('solo'), 1000000, 15000000000, '2031-07-12 12:00+02'), true,
  '30 days later the address counts again');
delete from private.photo_hits;
delete from private.photo_traffic;

-- a video counts once per phone and day
select count(public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('ip'), pg_temp.h('tel1')))
  from generate_series(1, 5);
:su
select is((select sum(bytes)::bigint from private.photo_traffic where purpose = 'watch'), 10000000::bigint,
  'five times from one phone: once');
select tests.login_service();
select public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('ip'), pg_temp.h('tel2'));
select public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('ip'), null);
select public.photo_play(pg_temp.h('qr'), :'v1'::uuid, :'day', pg_temp.h('ip'), null);
select public.photo_play(pg_temp.h('qr'), :'v1'::uuid, '2031-06-13 06:00:00+02', pg_temp.h('ip'), pg_temp.h('tel1'));
:su
select is((select sum(bytes)::bigint from private.photo_traffic where purpose = 'watch'), 40000000::bigint,
  'another phone, the IP with no cookie, and the next day');

-- SEC2-8: a failed read gives the run back, not for ever
delete from private.photo_hits;
delete from private.photo_traffic;
select tests.login_service();
select count(pg_temp.take(:'p3'::uuid)) from generate_series(1, 8);
select public.photo_gallery_give_back(:'p3'::uuid, 's', 0, :'day');
select is(pg_temp.take(:'p3'::uuid) ->> 'ok', 'true', 'given back');
select is(pg_temp.take(:'p3'::uuid) ->> 'reason', 'runs', 'one only');
select count(x) from (select public.photo_gallery_give_back(:'p3'::uuid, 's', 0, :'day') as x,
  pg_temp.take(:'p3'::uuid) from generate_series(1, 23)) y;
select public.photo_gallery_give_back(:'p3'::uuid, 's', 0, :'day');
select is(pg_temp.take(:'p3'::uuid) ->> 'reason', 'runs', 'after 24 failures the runs stay spent');
:su
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.photo_gallery_give_back(gen_random_uuid(), 's')$$, '42501', null, 'not the couple''s');
:su

-- ===== names after a deletion, the job, the month =====
delete from public.guests where id = :'marta'::uuid;
select tests.login_service();
select is((select distinct f -> 'name' from jsonb_array_elements(pg_temp.gallery() -> 'files') f where f ->> 'id' = :'p3'),
  'null'::jsonb, 'deleted for good: no name (BR8)');
select is(public.photo_file_read(:'p3'::uuid) -> 'name', 'null'::jsonb, 'nor on a download');
:su
insert into private.photo_reports values (:'p1'::uuid, pg_temp.h('x'), null, '2031-06-01'), (:'p2'::uuid, pg_temp.h('x'), null, :'day');
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash)
  select gen_random_uuid(), wedding_id, id, pg_temp.h('link') from public.guests
  where id = (select id from public.guests where wedding_id = :'w2_wedding'::uuid limit 1);
insert into public.guests (wedding_id, first_name) values (:'w1_wedding'::uuid, 'Elia') returning id as elia \gset
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash)
  values (gen_random_uuid(), :'w1_wedding'::uuid, :'elia'::uuid, pg_temp.h('link-elia')) returning id as link \gset
insert into private.photo_phones values (pg_temp.h('x'), :'link'::uuid, :'um'::uuid, now());
select tests.login_service();
select is(public.photo_tidy(:'day'), '{"reports": 1, "phones": 1}'::jsonb, 'old reports, phones of deleted people');
:su
delete from private.photo_traffic;
insert into private.photo_traffic values ((now() at time zone 'Europe/Rome')::date, 'relay', 5),
  ((now() at time zone 'Europe/Rome')::date, 'shown', 7);
select tests.login(:'w1_founder'::uuid);
select is(public.photo_traffic_month(), '{"total": 5, "limit": 8000000000, "by": {"relay": 5, "guest": 0, "preview": 0,
  "original": 0, "gallery": 0, "pieces": 0, "watch": 0, "shown": 7, "watch_far": 0}}'::jsonb, 'Traffico del mese');

-- ===== who may call what =====
select throws_ok($$select public.photo_gallery(null)$$, '42501', null, 'a signed-in user: no gallery');
select throws_ok($$select public.photo_report(null, null, null, null)$$, '42501', null, 'a signed-in user: no report');
:su
select tests.login_anon();
select throws_ok($$select public.photo_gallery_take(gen_random_uuid(), 's')$$, '42501', null, 'anon: no pictures');
select throws_ok($$select public.photos_show('{}')$$, '42501', null, 'anon: no Mostra');
:su
select tests.login_service();
select throws_ok($$select public.photos_hide('{}')$$, '42501', null, 'secret key: not the couple''s');
select throws_ok($$select public.photo_traffic_month()$$, '42501', null, 'secret key: not the month');
:su
select tests.login(:'w2_founder'::uuid);
select is(public.photos_hide(array[:'p2']::uuid[]), '{"count": 0}'::jsonb, 'another wedding: ignored');
select throws_ok($$select public.photos_show(null)$$, 'P0001', 'invalid_field', 'no list');
:su

select * from finish();
rollback;
