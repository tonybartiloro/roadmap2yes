-- FEAT-2026-035 / H1 (20270102100000): Cloudflare beside Drive and Backblaze. The one order, Backblaze's watching
-- ceiling on its own files only, Cloudflare's videos with no ceiling. All data invented. The wedding is on 2031-06-12.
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
create function pg_temp.pick(p_wedding uuid, p_after integer default 0) returns text language sql as $$
  select s.kind from public.photo_services s
  where s.id = private.photo_pick(p_wedding, 1000000, now(), p_after) $$;
create function pg_temp.play(p_id uuid, p_dev text default 'guarda', p_ip text default 'ip') returns jsonb
language sql as $$
  select public.photo_play(pg_temp.h('qr'), p_id, '2031-06-12 18:00:00+02', pg_temp.h(p_ip), pg_temp.h(p_dev)) $$;
create function pg_temp.video(p_uploader uuid, p_service uuid, p_n integer, p_bytes bigint) returns uuid
language sql as $$
  insert into public.photos (wedding_id, uploader_id, service_id, state, trial, kind, mime, declared_bytes, real_bytes,
    fingerprint, remote_ref, s_ref, s_bytes, m_ref, m_bytes, finished_at, created_at)
  select u.wedding_id, u.id, p_service, 'ready', false, 'video', 'video/mp4', p_bytes, p_bytes,
    lpad(to_hex(p_n), 64, '0'), 'rif-' || p_n, 's-' || p_n, 100, 'm-' || p_n, 500, now(),
    timestamptz '2031-06-12 12:00:00+02' + p_n * interval '1 minute'
  from public.photo_uploaders u where u.id = p_uploader
  returning id $$;

select * from tests.make_wedding('gpc1') \gset w1_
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
select public.photo_service_save(:'w1_founder'::uuid, 'r2', 'activate', jsonb_build_object('account_key', repeat('a', 64),
  'config', '{"bucket": "finto"}'::jsonb, 'way', 'direct', 'space_used', 0), decode(repeat('cd', 40), 'hex')) ->> 'id' as r2 \gset

-- ===== the order of the three =====
:su
select is(pg_temp.pick(:'w1_wedding'::uuid), 'drive', 'Drive first');
select is(pg_temp.pick(:'w1_wedding'::uuid, 1), 'r2', 'then Cloudflare');
select is(pg_temp.pick(:'w1_wedding'::uuid, 2), 'b2', 'then Backblaze');
update public.photo_services set space_used = 15000000000 where id = :'drive'::uuid;
select is(pg_temp.pick(:'w1_wedding'::uuid), 'r2', 'Drive full: Cloudflare');
update public.photo_services set space_used = 9499000000 where id = :'r2'::uuid;
select is(pg_temp.pick(:'w1_wedding'::uuid), 'r2', 'Cloudflare: 9.5 GB, to the byte');
update public.photo_services set space_used = 9499000001 where id = :'r2'::uuid;
select is(pg_temp.pick(:'w1_wedding'::uuid), 'b2', 'one byte more: Backblaze');
update public.photo_services set space_used = 0, failed_code = 'R5-CHIAVE', failed_at = now() where id = :'r2'::uuid;
select is(pg_temp.pick(:'w1_wedding'::uuid), 'b2', 'Cloudflare failed: Backblaze');
update public.photo_services set failed_code = null, failed_at = null, state = 'paused' where id = :'r2'::uuid;
select is(pg_temp.pick(:'w1_wedding'::uuid), 'b2', 'Cloudflare paused: Backblaze');
update public.photo_services set state = 'on' where id = :'r2'::uuid;
update public.photo_services set space_used = 0 where id = :'drive'::uuid;

-- ===== videos =====
select tests.login(:'w1_founder'::uuid);
select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('qr', 'sha256'));
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}');
select public.photo_settings_save((select version from public.photo_settings), '{"gallery": true}');
:su
insert into public.photo_uploaders (wedding_id, device_hash, name, trial, notice_at, created_at)
values (:'w1_wedding'::uuid, pg_temp.h('anna'), 'Anna', false, now(), now()) returning id as anna \gset
select pg_temp.video(:'anna'::uuid, :'b2'::uuid, 1, 1000) as vb \gset
select pg_temp.video(:'anna'::uuid, :'r2'::uuid, 2, 9000000000) as vr \gset

select is(private.photo_far_ceiling(), 2000::numeric, 'Cloudflare full does not count: twice what Backblaze holds');
insert into private.photo_traffic values ('2031-06-01', 'watch_far', 2000);
select tests.login_service();
select is(pg_temp.play(:'vb'::uuid) ->> 'how', 'none', 'Backblaze: its month is used up');
select is(pg_temp.play(:'vr'::uuid) - 'service',
  '{"ok": true, "how": "far", "mime": "video/mp4", "bytes": 9000000000, "ref": "rif-2", "version": null}'::jsonb,
  'Cloudflare: far beyond that ceiling, and beyond the address share');
select is(pg_temp.play(:'vr'::uuid, 'luca') ->> 'how', 'far', 'and again, another phone of the same address');
select is((select f ->> 'play' from jsonb_array_elements(public.photo_gallery(pg_temp.h('qr'), pg_temp.h('ip'),
  pg_temp.h('guarda'), false, null, null, 120, :'day') -> 'files') f where f ->> 'id' = :'vr'), 'true',
  'the list says it can be watched');
:su
select is((select sum(bytes)::bigint from private.photo_traffic where purpose = 'watch_far'), 2000::bigint,
  'nothing added for Cloudflare');
select is((select count(*)::int from private.photo_hits where what = 'bytes'
  and key = extensions.digest('watch_far:'::bytea || pg_temp.h('ip'), 'sha256')), 0, 'nor to the address');
select is((select count(*)::int from private.photo_hits where what like 'seen:%'), 0, 'nothing to remember');
select is(private.photo_hit_sum(pg_temp.h('guarda'), 'play', timestamptz '2031-06-12 00:00+02')::int, 2,
  'but each request of the phone is counted');
select is(private.photo_hit_sum(pg_temp.h('ip'), 'play:ip', timestamptz '2031-06-12 00:00+02')::int, 3,
  'and of the address');

-- the limits per phone and per address stay
select private.photo_hit_add(pg_temp.h('tanti'), 'play',
  date_bin(interval '1 hour', timestamptz :'day', timestamptz '2000-01-01 00:00:00+00'), 60);
select tests.login_service();
select is(pg_temp.play(:'vr'::uuid, 'tanti') ->> 'reason', 'busy', 'a phone: 60 in the hour');
:su
select private.photo_hit_add(pg_temp.h('piena'), 'play:ip',
  date_bin(interval '1 hour', timestamptz :'day', timestamptz '2000-01-01 00:00:00+00'), 1500);
select tests.login_service();
select is(pg_temp.play(:'vr'::uuid, 'nuovo', 'piena') ->> 'reason', 'busy', 'an address: 1500 in the hour');

-- hidden is hidden on Cloudflare too
:su
update public.photos set state = 'hidden', hidden_why = 'couple' where id = :'vr'::uuid;
select tests.login_service();
select is(pg_temp.play(:'vr'::uuid) ->> 'how', 'none', 'hidden: not played');

select * from finish();
rollback;
