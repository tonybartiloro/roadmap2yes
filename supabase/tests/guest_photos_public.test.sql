-- FEAT-2026-035 / T1: the server's RPCs of the guest photos (20261231200000): public page, uploads and their limits,
-- services, traffic, daily job. All data invented. The wedding is on 2031-06-12: uploads 06-11 .. 07-12.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
\set day '2031-06-12 18:00:00+02'
select no_plan();
-- the local database is shared with the integration tests: their rows go, inside this rolled back transaction
delete from private.photo_trash;
delete from public.photos;
delete from public.photo_uploaders;
delete from public.photo_services;
delete from public.photo_events;
delete from public.photo_settings;
delete from private.photo_traffic;  -- one count per installation (rolled back)

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest(t, 'sha256') $$;
create function pg_temp.keys(j jsonb) returns text[] language sql as
  $$ select array_agg(k order by k collate "C") from jsonb_object_keys(j) k $$;
create function pg_temp.file(p_n integer, p_bytes bigint, p_kind text default 'photo') returns jsonb language sql as $$
  select jsonb_build_object('kind', p_kind, 'mime', case p_kind when 'photo' then 'image/jpeg' else 'video/mp4' end,
    'bytes', p_bytes, 'fingerprint', lpad(to_hex(p_n), 64, '0')) $$;
create function pg_temp.start(p_dev text, p_n integer, p_bytes bigint, p_kind text default 'photo',
  p_now timestamptz default '2031-06-12 18:00:00+02', p_token text default 'qr') returns jsonb language sql as $$
  select public.photo_upload_start(pg_temp.h(p_token), pg_temp.h('ip'), pg_temp.h(p_dev), pg_temp.file(p_n, p_bytes, p_kind), p_now) $$;
-- start, open and finish one file as the server does
create function pg_temp.send(p_dev text, p_n integer, p_bytes bigint,
  p_now timestamptz default '2031-06-12 18:00:00+02') returns uuid language plpgsql as $$
declare v jsonb; v_id uuid;
begin
  v := pg_temp.start(p_dev, p_n, p_bytes, 'photo', p_now);
  if v ->> 'action' is distinct from 'send' then raise exception 'start: %', v; end if;
  v_id := (v ->> 'photo_id')::uuid;
  perform public.photo_upload_opened(v_id, pg_temp.h(p_dev), 'rif-' || p_n, 'sessione-' || p_n, v -> 'service' ->> 'way', p_now);
  v := public.photo_upload_finished(v_id, pg_temp.h(p_dev), p_bytes, 'image/jpeg', 'v1', p_now);
  if v ->> 'ok' <> 'true' then raise exception 'finish: %', v; end if;
  return v_id;
end $$;
create function pg_temp.name(p_dev text, p_name text, p_token text default 'qr',
  p_now timestamptz default '2031-06-12 18:00:00+02') returns jsonb language sql as $$
  select public.photo_identify(pg_temp.h(p_token), pg_temp.h('ip'), pg_temp.h(p_dev), p_name, true, p_now) $$;

-- ===== a wedding with a date, two services, the QR =====
select * from tests.make_wedding('gpp1') \gset w1_
select * from tests.make_wedding('gpp2') \gset w2_
select tests.login(:'w1_founder'::uuid);
select public.complete_onboarding(
  '[{"kind": "fixed", "date_from": "2031-06-12", "label": "Giugno"}]'::jsonb,
  '[{"template_key": "scegli-data-e-location", "template_version": 1, "title": "Scegliere data e location", "offset": null}]'::jsonb);
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
:su
select d.id as dd from public.decisions d where d.wedding_id = :'w1_wedding'::uuid and d.key = 'date' \gset
select o.id as od from public.decision_options o where o.decision_id = :'dd'::uuid \gset
select tests.login_service();
select public.photo_service_save(:'w1_founder'::uuid, 'b2', 'activate', jsonb_build_object('account_key', repeat('b', 64),
  'config', '{"bucket": "finto"}'::jsonb, 'way', 'direct', 'space_used', 0), decode(repeat('cd', 40), 'hex')) ->> 'id' as b2 \gset
select public.photo_service_save(:'w1_founder'::uuid, 'drive', 'activate', jsonb_build_object('account_key', repeat('d', 64),
  'config', '{"folderId": "finta"}'::jsonb, 'way', 'direct', 'space_limit', 15000000000, 'space_used', 0),
  decode(repeat('cd', 40), 'hex')) ->> 'id' as drive \gset
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('qr', 'sha256'));
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true, "max_guest_mb": 30, "max_video_mb": 20}');

-- ===== only the secret key =====
select throws_ok($$select public.photo_page(extensions.digest('qr', 'sha256'))$$, '42501', null, 'a signed-in user: no public page');
select throws_ok($$select public.photo_service_read(gen_random_uuid())$$, '42501', null, 'a signed-in user: no service secrets');
select throws_ok($$select public.photo_sweep(1)$$, '42501', null, 'a signed-in user: no job');
:su
select tests.login_anon();
select throws_ok($$select public.photo_page(extensions.digest('qr', 'sha256'))$$, '42501', null, 'anon: no public page');
select throws_ok($$select public.photo_upload_start(null, null, null, '{}')$$, '42501', null, 'anon: no upload');
:su

-- ===== not taken date, window edges, gate =====
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), null, null, :'day') ->> 'state', 'not_open', 'no chosen date: not open');
select is(public.photo_page(pg_temp.h('qr'), null, null, :'day') -> 'opens_on', 'null'::jsonb, 'and no opening day to say');
:su
select tests.login(:'w1_founder'::uuid);
select public.choose_option(:'dd'::uuid, :'od'::uuid);
:su
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), null, null, '2031-06-10 23:59:59 Europe/Rome') ->> 'state', 'not_open', 'two days before');
select is(public.photo_page(pg_temp.h('qr'), null, null, '2031-06-11 00:00:00 Europe/Rome') ->> 'state', 'open', 'opens 00:00 of the day before');
select is(public.photo_page(pg_temp.h('qr'), null, null, '2031-07-12 23:59:59 Europe/Rome') ->> 'state', 'open', 'last second of day 30');
select is(public.photo_page(pg_temp.h('qr'), null, null, '2031-07-13 00:00:00 Europe/Rome') ->> 'state', 'closed', 'then closed');
select is(pg_temp.keys(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day')),
  array['allow_videos', 'closes_on', 'couple', 'date', 'full', 'max_guest_bytes', 'max_photo_bytes', 'max_video_bytes', 'me',
    'ok', 'opens_on', 'palette', 'space_left', 'state', 'style', 'theme_id', 'trial']::text[], 'page: closed keys');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me', 'null'::jsonb, 'an unknown phone is nobody');
select is(public.photo_page(pg_temp.h('qr'), null, null, :'day') ->> 'date', '2031-06-12', 'the date');
select is(public.photo_gate(pg_temp.h('qr'), pg_temp.h('ip'), :'day'), '{"blocked": false, "retry_after_seconds": 0, "theme_id": "giardino"}'::jsonb, 'gate: theme of a working address');
select is(public.photo_gate(pg_temp.h('boh'), pg_temp.h('ip'), :'day'), '{"blocked": false, "retry_after_seconds": 0, "theme_id": null}'::jsonb, 'gate: nothing for an unknown one');

-- neutral answers and the IP limit
select is(public.photo_page(pg_temp.h('boh'), pg_temp.h('ip-bad'), null, :'day'), '{"ok": false}'::jsonb, 'unknown address');
select is(public.photo_identify(pg_temp.h('boh'), null, pg_temp.h('x'), 'Anna', true, :'day'), '{"ok": false}'::jsonb, 'unknown: identify');
select is(pg_temp.start('x', 1, 10, 'photo', :'day', 'boh'), '{"ok": false}'::jsonb, 'unknown: upload');
select count(public.photo_page(pg_temp.h('boh'), pg_temp.h('ip-bad'), null, :'day')) from generate_series(1, 12);
select is(public.photo_gate(pg_temp.h('boh'), pg_temp.h('ip-bad'), :'day') ->> 'blocked', 'true', 'ten wrong addresses: that IP waits');
select is(public.photo_gate(pg_temp.h('qr'), pg_temp.h('ip-bad'), :'day') ->> 'blocked', 'false', 'a working address is never blocked (BR3)');
select throws_ok($$select public.photo_page(null, '\x01')$$, 'P0001', 'invalid_key', 'a bad IP key is a server bug');

-- ===== identify =====
select is(public.photo_identify(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), 'Anna', false, :'day'),
  '{"ok": false, "reason": "notice_needed"}'::jsonb, 'without "Ho capito" nothing (AC3)');
select is(pg_temp.name('tel-anna', 'A') ->> 'reason', 'bad_name', 'one letter');
select is(pg_temp.name('tel-anna', repeat('a', 41)) ->> 'reason', 'bad_name', '41 letters');
select is(pg_temp.start('tel-anna', 1, 10) ->> 'reason', 'no_name', 'no upload before the name');
select is(pg_temp.name('tel-anna', 'Anna'), '{"ok": true, "name": "Anna", "blocked": false}'::jsonb, 'named');
select is(public.photo_identify(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), 'Anna B', false, :'day') ->> 'name', 'Anna B', 'rename: the notice was seen');
select pg_temp.name('tel-luca', 'Luca');

-- ===== file rules and limits (guest 30 MB, photo 15, video 20) =====
select is(pg_temp.start('tel-anna', 1, 15000001), '{"ok": false, "reason": "too_big", "max_bytes": 15000000}'::jsonb, 'photo one byte over');
select is(pg_temp.start('tel-anna', 1, 20000001, 'video') ->> 'reason', 'too_big', 'video one byte over');
select is(public.photo_upload_start(pg_temp.h('qr'), null, pg_temp.h('tel-anna'),
  pg_temp.file(1, 10) || '{"mime": "image/svg+xml"}', :'day') ->> 'reason', 'not_media', 'no SVG');
select is(public.photo_upload_start(pg_temp.h('qr'), null, pg_temp.h('tel-anna'),
  pg_temp.file(1, 10) || '{"mime": "video/mp4"}', :'day') ->> 'reason', 'not_media', 'kind and type must agree');
select throws_ok($$select public.photo_upload_start(extensions.digest('qr', 'sha256'), null, extensions.digest('tel-anna', 'sha256'),
  '{"kind": "photo", "mime": "image/jpeg", "bytes": -1, "fingerprint": "x"}', '2031-06-12 18:00:00+02')$$,
  'P0001', 'invalid_field', 'a malformed file is a server bug');

select pg_temp.start('tel-anna', 1, 15000000) as s \gset a_
select is(pg_temp.keys(:'a_s'::jsonb), array['action', 'ok', 'photo_id', 'service', 'upload']::text[], 'start: closed keys');
select is(:'a_s'::jsonb -> 'service' ->> 'id', :'drive', 'Drive comes first');
select is(:'a_s'::jsonb ->> 'action', 'send', 'exactly at the limit');
select (:'a_s'::jsonb ->> 'photo_id') as p1 \gset
select is(pg_temp.start('tel-anna', 1, 15000000) ->> 'action', 'send', 'same file, no session yet: send, same row');
select is(public.photo_upload_opened(:'p1'::uuid, pg_temp.h('tel-anna'), 'rif-1', 'sessione-1', 'direct', :'day'), '{"ok": true}'::jsonb, 'opened');
select pg_temp.start('tel-anna', 1, 15000000) as s \gset r_
select is(:'r_s'::jsonb ->> 'action', 'resume', 'same file half sent: resume');
select is(:'r_s'::jsonb -> 'upload', '{"ref": "rif-1", "upload_ref": "sessione-1", "bytes": 15000000, "way": "direct"}'::jsonb, 'with the session');

-- another device: nothing read, resumed or deleted
select is(public.photo_upload_read(:'p1'::uuid, pg_temp.h('tel-luca'), :'day'), '{"ok": false}'::jsonb, 'another phone: no read');
select is(public.photo_upload_opened(:'p1'::uuid, pg_temp.h('tel-luca'), 'x', 'y', 'direct', :'day'), '{"ok": false}'::jsonb, 'no open');
select is(public.photo_upload_seen(:'p1'::uuid, pg_temp.h('tel-luca'), false, :'day'), '{"ok": false}'::jsonb, 'no seen');
select is(public.photo_upload_moved(:'p1'::uuid, pg_temp.h('tel-luca'), 'D5-500', :'day'), '{"ok": false}'::jsonb, 'no move');
select is(public.photo_upload_finished(:'p1'::uuid, pg_temp.h('tel-luca'), 15000000, 'image/jpeg', null, :'day'), '{"ok": false}'::jsonb, 'no finish');
select is(public.photo_upload_previews(:'p1'::uuid, pg_temp.h('tel-luca'), 's', 'x', null, 10), '{"ok": false}'::jsonb, 'no preview');
select is(public.photo_delete_own(:'p1'::uuid, pg_temp.h('tel-luca')), '{"ok": false}'::jsonb, 'no delete');
select is(public.photo_upload_read(:'p1'::uuid, pg_temp.h('tel-anna'), :'day') -> 'upload' ->> 'ref', 'rif-1', 'the owner reads it');

-- reservations count
select is(pg_temp.start('tel-anna', 2, 15000000) ->> 'action', 'send', 'second reservation fills the 30 MB');
select is(pg_temp.start('tel-anna', 3, 1), '{"ok": false, "reason": "no_space", "space_left": 0}'::jsonb, 'one byte more: no');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' ->> 'space_left', '0', 'no space left shown');
select is(jsonb_array_length(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' -> 'files'), 2, 'her two files');
select is(jsonb_array_length(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-luca'), :'day') -> 'me' -> 'files'), 0, 'Luca sees none of them');
-- after 2 hours of silence they do not count; resuming takes them again if there is room
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), '2031-06-12 20:00:01+02') -> 'me' ->> 'space_left', '30000000', 'silent for 2 hours: space is back');
select is(public.photo_upload_seen(:'p1'::uuid, pg_temp.h('tel-anna'), false, '2031-06-12 20:00:01+02') ->> 'ok', 'true', 'seen again: reserved again');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), '2031-06-12 20:00:02+02') -> 'me' ->> 'space_left', '15000000', 'and it counts');
-- never after 24 hours, even if seen
:su
update public.photos set reserved_at = '2031-06-11 18:00:00+02', seen_at = :'day' where id = :'p1'::uuid;
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' ->> 'space_left', '15000000', 'after 24 hours it does not count');
select is(public.photo_upload_seen(:'p1'::uuid, pg_temp.h('tel-anna'), false, :'day') ->> 'ok', 'true', 'and is taken again');
-- lapsed and no room any more
select public.photo_delete_own((select (public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' -> 'files' -> 0 ->> 'id')::uuid), pg_temp.h('tel-anna'));

-- lowering a limit never stops a file on its way (BR4)
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"max_photo_mb": 10, "max_guest_mb": 10}');
:su
select tests.login_service();
select is(pg_temp.start('tel-anna', 1, 15000000) ->> 'action', 'resume', 'lowered while sending: resume');
select is(public.photo_upload_finished(:'p1'::uuid, pg_temp.h('tel-anna'), 15000000, 'image/jpeg', 'v1', :'day'),
  jsonb_build_object('ok', true, 'photo_id', :'p1'), 'and finishes');
select is(public.photo_upload_finished(:'p1'::uuid, pg_temp.h('tel-anna'), 15000000, 'image/jpeg', 'v1', :'day'),
  jsonb_build_object('ok', true, 'photo_id', :'p1'), 'finished twice: same answer');
select is(pg_temp.start('tel-anna', 1, 15000000), jsonb_build_object('ok', true, 'action', 'duplicate', 'photo_id', :'p1'), 'already sent (BR14)');
select is(pg_temp.start('tel-anna', 4, 1) ->> 'reason', 'no_space', 'over the new allowance');
select is(pg_temp.start('tel-luca', 1, 100) ->> 'action', 'send', 'the same file from another guest stays');
:su
select is((select upload_ref from public.photos where id = :'p1'::uuid), null, 'the session is forgotten once finished');
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings),
  '{"max_photo_mb": 15, "max_guest_mb": 5000, "max_total_mb": 16}');
:su
select tests.login_service();
-- total: 16 MB, 15000000 sent + 100 reserved
select is(pg_temp.start('tel-luca', 5, 999901) ->> 'reason', 'no_space', 'one byte over the total');
select is(pg_temp.start('tel-luca', 5, 999900) ->> 'action', 'send', 'exactly the total');
:su
delete from public.photos where state = 'uploading';
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"max_total_mb": null}');
:su
select tests.login_service();

-- ===== finished refuses what is not what was declared =====
select (pg_temp.start('tel-luca', 10, 100) ->> 'photo_id') as p10 \gset
select public.photo_upload_opened(:'p10'::uuid, pg_temp.h('tel-luca'), 'rif-10', 's-10', 'direct', :'day');
select is(public.photo_upload_finished(:'p10'::uuid, pg_temp.h('tel-luca'), 101, 'image/jpeg', null, :'day'), '{"ok": false, "reason": "size"}'::jsonb, 'wrong size');
select is(public.photo_upload_finished(:'p10'::uuid, pg_temp.h('tel-luca'), 101, 'image/jpeg', null, :'day'), '{"ok": false, "reason": "size"}'::jsonb, 'same answer again');
select (pg_temp.start('tel-luca', 11, 100) ->> 'photo_id') as p11 \gset
select public.photo_upload_opened(:'p11'::uuid, pg_temp.h('tel-luca'), 'rif-11', 's-11', 'direct', :'day');
select is(public.photo_upload_finished(:'p11'::uuid, pg_temp.h('tel-luca'), 100, null, null, :'day') ->> 'reason', 'not_media', 'not a photo inside');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"allow_videos": false}');
:su
select tests.login_service();
select is(pg_temp.start('tel-luca', 12, 100, 'video') ->> 'reason', 'videos_off', 'videos switched off');
select (pg_temp.start('tel-luca', 12, 100) ->> 'photo_id') as p12 \gset
select public.photo_upload_opened(:'p12'::uuid, pg_temp.h('tel-luca'), 'rif-12', 's-12', 'direct', :'day');
select is(public.photo_upload_finished(:'p12'::uuid, pg_temp.h('tel-luca'), 100, 'video/mp4', null, :'day') ->> 'reason', 'videos_off', 'a video sent as a photo');

-- ===== previews =====
select is(public.photo_upload_previews(:'p1'::uuid, pg_temp.h('tel-anna'), 's', 'ant-s', 'v', 1000, 400, 300), '{"ok": true}'::jsonb, 'small preview');
select is(public.photo_upload_previews(:'p1'::uuid, pg_temp.h('tel-anna'), 'm', 'ant-m', 'v', 5000), '{"ok": true}'::jsonb, 'large preview');
select is(pg_temp.keys(public.photo_file_read(:'p1'::uuid)), array['bytes', 'created_at', 'id', 'kind', 'm_bytes', 'm_ref',
  'm_version', 'mime', 'name', 'ok', 'ref', 's_bytes', 's_ref', 's_version', 'seq', 'service', 'state', 'trial', 'version',
  'wedding_id']::text[], 'file for the media routes: closed keys');
select is(public.photo_file_read(gen_random_uuid()), '{"ok": false}'::jsonb, 'unknown file');

-- ===== block, stop, switch off =====
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_uploader_block((select id from public.photo_uploaders where name = 'Luca'), true);
:su
select tests.login_service();
select is(pg_temp.start('tel-luca', 13, 100) ->> 'reason', 'blocked', 'a blocked phone sends nothing');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-luca'), :'day') -> 'me' ->> 'blocked', 'true', 'and the page knows');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_uploader_block((select id from public.photo_uploaders where name = 'Luca'), false);
select public.photo_settings_save((select version from public.photo_settings), '{"stopped": true, "allow_videos": true}');
:su
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), null, null, :'day') ->> 'state', 'stopped', 'stopped');
select is(pg_temp.start('tel-luca', 13, 100) ->> 'reason', 'stopped', 'no new file');
select is(pg_temp.start('tel-anna', 1, 15000000) ->> 'action', 'duplicate', 'what arrived is still recognised');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"stopped": false, "enabled": false}');
:su
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), pg_temp.h('ip'), null, :'day'), '{"ok": false}'::jsonb, 'switched off: the QR is closed (BR19)');
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}');

-- ===== trial: out of the window, apart from the guests =====
select public.photo_trial_set(gen_random_uuid(), extensions.digest('prova', 'sha256'));
:su
select tests.login_service();
select is(public.photo_page(pg_temp.h('prova'), null, null, now()) ->> 'trial', 'true', 'the trial page');
select is(public.photo_page(pg_temp.h('prova'), null, null, now()) ->> 'state', 'open', 'open before the window');
select is(public.photo_page(pg_temp.h('prova'), null, null, now() + interval '71 hours 59 minutes') ->> 'ok', 'true', 'within 72 hours');
select is(public.photo_page(pg_temp.h('prova'), null, null, now() + interval '72 hours 1 minute') ->> 'ok', 'false', 'after 72 hours: gone');
select is(pg_temp.name('tel-anna', 'Prova Anna', 'prova', now()) ->> 'ok', 'true', 'the same phone, a trial identity');
select is(pg_temp.start('tel-anna', 1, 15000000, 'photo', now(), 'prova') ->> 'action', 'send', 'and its own files and space');
select is(jsonb_array_length(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' -> 'files'), 1, 'the real page does not show the trial');
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' ->> 'name', 'Anna B', 'nor its name');

-- ===== a new code: the old one is dead, the files are found again (BR6) =====
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_qr_set((select qr_id from public.photo_settings), gen_random_uuid(), extensions.digest('qr-nuovo', 'sha256'));
:su
select tests.login_service();
select is(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day'), '{"ok": false}'::jsonb, 'the old code');
select is(jsonb_array_length(public.photo_page(pg_temp.h('qr-nuovo'), null, pg_temp.h('tel-anna'), :'day') -> 'me' -> 'files'), 1, 'the new code, same phone, same files');
:su
update public.photo_settings set qr_hash = pg_temp.h('qr') where wedding_id = :'w1_wedding'::uuid;
delete from public.photos where state = 'uploading';
select tests.login_service();

-- ===== order of the services, failure, full, none left =====
select (pg_temp.start('tel-luca', 20, 100) ->> 'photo_id') as p20 \gset
select public.photo_upload_opened(:'p20'::uuid, pg_temp.h('tel-luca'), 'rif-20', 's-20', 'direct', :'day');
select public.photo_upload_previews(:'p20'::uuid, pg_temp.h('tel-luca'), 's', 'ant-20', null, 10);
select pg_temp.keys(public.photo_upload_moved(:'p20'::uuid, pg_temp.h('tel-luca'), 'D5-500', :'day')) as k \gset m_
select is(:'m_k'::text[], array['action', 'ok', 'photo_id', 'service']::text[], 'moved: closed keys');
select is(public.photo_upload_read(:'p20'::uuid, pg_temp.h('tel-luca'), :'day') -> 'service' ->> 'id', :'b2', 'on to Backblaze');
select is(public.photo_upload_read(:'p20'::uuid, pg_temp.h('tel-luca'), :'day') ->> 'preview', 'false', 'previews start again too');
:su
select is((select array_agg(ref order by ref) from private.photo_trash where service_id = :'drive'::uuid), array['ant-20', 'rif-20']::text[], 'what was on Drive is to be removed');
select tests.login_service();
select is(public.photo_upload_moved(:'p20'::uuid, pg_temp.h('tel-luca'), 'B5-500', :'day'), '{"ok": false, "reason": "none_left"}'::jsonb, 'nobody after it');
select is(public.photo_upload_read(:'p20'::uuid, pg_temp.h('tel-luca'), :'day'), '{"ok": false}'::jsonb, 'the row is gone');

select is(public.photo_service_report(:'drive'::uuid, 99, 'D5-403'), false, 'report: stale version does nothing');
select is(public.photo_service_report(:'drive'::uuid, (public.photo_service_read(:'drive'::uuid) ->> 'version')::int, 'D5-403'), true, 'Drive refused');
select is(pg_temp.start('tel-luca', 21, 100) -> 'service' ->> 'id', :'b2', 'a failed service is skipped');
select is(public.photo_service_report(:'drive'::uuid, (public.photo_service_read(:'drive'::uuid) ->> 'version')::int, null), true, 'answers again');
select is(pg_temp.start('tel-luca', 22, 100) -> 'service' ->> 'id', :'drive', 'and comes first again');
-- full: 15 GB - 1 GB reserve - used
select public.photo_service_space(:'drive'::uuid, 15000000000, 13999999900);
:su
delete from public.photos;  -- refused files still waiting to be removed take room too
delete from private.photo_trash;  -- and so does what waits in the trash
select tests.login_service();
select is(pg_temp.start('tel-luca', 23, 101) -> 'service' ->> 'id', :'b2', 'one byte over the room of Drive: next');
select is(pg_temp.start('tel-luca', 24, 100) -> 'service' ->> 'id', :'drive', 'exactly the room left');
select public.photo_service_space(:'b2'::uuid, null, 9500000000);
select is(pg_temp.start('tel-luca', 25, 1) ->> 'reason', 'unavailable', 'all full (B2 stops at 9.5 GB)');
select is(public.photo_page(pg_temp.h('qr'), null, null, :'day') ->> 'state', 'unavailable', 'and the page says so');
select public.photo_service_space(:'drive'::uuid, 15000000000, 0);
select public.photo_service_space(:'b2'::uuid, null, 0);

-- paused: no new files; relay: over its budget the next one
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_service_pause('drive', (select version from public.photo_services where kind = 'drive'));
:su
select tests.login_service();
select is(pg_temp.start('tel-luca', 26, 100) -> 'service' ->> 'id', :'b2', 'paused is skipped');
:su
update public.photo_services set state = 'on', upload_way = 'relay' where id = :'drive'::uuid;
select tests.login_service();
select is(public.photo_traffic_take('relay', 4999999900, :'day'), true, 'relay counted');
select is(pg_temp.start('tel-luca', 27, 100) -> 'service' ->> 'id', :'drive', 'relay: still fits');
select is(pg_temp.start('tel-luca', 28, 101) -> 'service' ->> 'id', :'b2', 'relay budget used up: next');
select is(public.photo_traffic_take('relay', 101, :'day'), false, 'relay over 5 GB: refused');
select is(public.photo_traffic_take('original', 3000000100, :'day'), true, 'all together up to 8 GB');
select is(public.photo_traffic_take('preview', 1, :'day'), false, 'then nothing from the functions');
select is(public.photo_traffic_take('watch', 20000000000, :'day'), true, 'videos watched are counted apart');
select is(public.photo_traffic_take('watch', 1, :'day'), false, 'up to 20 GB a day');
select is(array[public.photo_traffic_take('watch', 20000000000, timestamptz '2031-06-13 18:00:00+02'),
  public.photo_traffic_take('watch', 20000000000, timestamptz '2031-06-14 18:00:00+02'),
  public.photo_traffic_take('watch', 1, timestamptz '2031-06-15 18:00:00+02')], array[true, true, false], 'and 60 GB in 30 days');
select is(public.photo_traffic_take('preview', 1, timestamptz '2031-07-12 18:00:00+02'), true, '30 days later it counts again');
:su
update public.photo_services set upload_way = 'direct' where id = :'drive'::uuid;
delete from private.photo_traffic;
delete from public.photos where state = 'uploading';
select tests.login_service();

-- a file that falls back to our server; three in a day mark the service
select (pg_temp.start('tel-luca', 30, 100) ->> 'photo_id') as f1 \gset
select (pg_temp.start('tel-luca', 31, 100) ->> 'photo_id') as f2 \gset
select (pg_temp.start('tel-luca', 32, 100) ->> 'photo_id') as f3 \gset
select is(public.photo_upload_seen(:'f1'::uuid, pg_temp.h('tel-luca'), true, :'day'), '{"ok": true, "way": "relay"}'::jsonb, 'this file goes through us');
select public.photo_upload_seen(:'f2'::uuid, pg_temp.h('tel-luca'), true, :'day');
select is(public.photo_service_read(:'drive'::uuid) -> 'check_code', 'null'::jsonb, 'two: nothing yet');
select public.photo_upload_seen(:'f3'::uuid, pg_temp.h('tel-luca'), true, :'day');
select is(public.photo_service_read(:'drive'::uuid) ->> 'check_code', 'D5-CORS', 'three: to be checked again');

-- 300 files per guest
:su
delete from public.photos;
insert into public.photos (wedding_id, uploader_id, service_id, state, kind, mime, declared_bytes, real_bytes, fingerprint, finished_at)
select :'w1_wedding'::uuid, u.id, :'drive'::uuid, 'ready', 'photo', 'image/jpeg', 1, 1, lpad(to_hex(1000 + n), 64, '0'), now()
from public.photo_uploaders u, generate_series(1, 299) n where u.name = 'Luca' and u.wedding_id = :'w1_wedding'::uuid;
select tests.login_service();
select is(pg_temp.start('tel-luca', 40, 1) ->> 'action', 'send', 'the 300th');
select is(pg_temp.start('tel-luca', 41, 1) ->> 'reason', 'too_many', 'the 301st');
:su
delete from public.photos;

-- 300 new phones an hour per IP
insert into public.photo_uploaders (wedding_id, device_hash, name, notice_at, ip_key, created_at)
select :'w1_wedding'::uuid, pg_temp.h('folla-' || n), 'Ospite', :'day', pg_temp.h('ip-sala'), :'day' from generate_series(1, 300) n;
select tests.login_service();
select is(public.photo_identify(pg_temp.h('qr'), pg_temp.h('ip-sala'), pg_temp.h('uno-in-piu'), 'Ospite', true, :'day') ->> 'reason', 'busy', 'the 301st phone of one IP in an hour');
select is(public.photo_identify(pg_temp.h('qr'), pg_temp.h('ip-sala'), pg_temp.h('folla-1'), 'Ospite Uno', true, :'day') ->> 'ok', 'true', 'who is known goes on');
select is(public.photo_identify(pg_temp.h('qr'), pg_temp.h('ip-sala'), pg_temp.h('uno-in-piu'), 'Ospite', true, timestamptz '2031-06-12 19:00:01+02') ->> 'ok', 'true', 'an hour later');

-- ===== delete own, sweep, confirmation =====
select pg_temp.send('tel-anna', 50, 1000) as d1 \gset
select public.photo_service_space(:'drive'::uuid, 15000000000, 0);
select public.photo_upload_previews(:'d1'::uuid, pg_temp.h('tel-anna'), 's', 'ant-50', null, 10);
:su
update public.photo_services set space_used = 5000, space_checked_at = '2031-06-13 00:00:00+02' where id = :'drive'::uuid;
delete from private.photo_trash;
select tests.login_service();
select public.photo_delete_own(:'d1'::uuid, pg_temp.h('tel-anna')) as r \gset d_
select is(:'d_r'::jsonb -> 'object' ->> 'ref', 'rif-50', 'what to remove');
select is(:'d_r'::jsonb -> 'object' -> 'previews', '[{"ref": "ant-50", "version": null}]'::jsonb, 'previews too');
select is(public.photo_delete_own(:'d1'::uuid, pg_temp.h('tel-anna')) ->> 'ok', 'true', 'twice is not an error');
select is(jsonb_array_length(public.photo_page(pg_temp.h('qr'), null, pg_temp.h('tel-anna'), :'day') -> 'me' -> 'files'), 0, 'gone for the guest at once');
select is(jsonb_array_length(public.photo_sweep(10, :'day') -> 'deleting'), 1, 'the job retries it');
select is(public.photo_deleted(array[:'d1'::uuid]), 1, 'the service confirmed');
select is(public.photo_delete_own(:'d1'::uuid, pg_temp.h('tel-anna')), '{"ok": false}'::jsonb, 'removed');
select is(public.photo_service_read(:'drive'::uuid) ->> 'space_used', '3990', 'the space comes back');

select (pg_temp.start('tel-anna', 51, 100) ->> 'photo_id') as ab \gset
select public.photo_upload_opened(:'ab'::uuid, pg_temp.h('tel-anna'), 'rif-51', 's-51', 'direct', :'day');
select is(jsonb_array_length(public.photo_sweep(10, timestamptz '2031-06-13 17:59:00+02') -> 'trash'), 0, 'silent for less than a day: kept');
select public.photo_sweep(10, timestamptz '2031-06-13 18:00:01+02') as r \gset w_
select is(:'w_r'::jsonb -> 'trash' -> 0 ->> 'upload_ref', 's-51', 'abandoned after a day: the session is to be removed');
select is(public.photo_upload_read(:'ab'::uuid, pg_temp.h('tel-anna'), :'day'), '{"ok": false}'::jsonb, 'row gone');
select is(public.photo_deleted('{}', array(select (e ->> 'id')::bigint from jsonb_array_elements(:'w_r'::jsonb -> 'trash') e)), 0, 'trash confirmed');
:su
select is((select count(*)::int from private.photo_trash), 0, 'and emptied');
select is((select count(*)::int from public.photo_uploaders where ip_key is not null and created_at < '2031-06-12 19:00+02'), 0, 'IP keys older than a day are emptied');

-- ===== service functions: actor, boxes only when asked =====
select tests.login_service();
select is(public.photo_service_read(:'drive'::uuid) ? 'secret_box', false, 'no box unless asked');
select is(public.photo_service_read(:'drive'::uuid, null, null, true) ? 'secret_box', true, 'asked');
select is(public.photo_service_read(null, :'w2_founder'::uuid, 'drive', true), null, 'another wedding has none');
select is(public.photo_service_read(:'drive'::uuid, :'w2_founder'::uuid, null, true), null, 'nor by id');
select throws_ok($$select public.photo_service_read()$$, 'P0001', 'invalid_field', 'id or actor');
select throws_ok($$select public.photo_service_save(gen_random_uuid(), 'drive', 'pending', '{}', decode(repeat('cd', 40), 'hex'))$$, '42501', null, 'unknown actor');
select public.photo_service_save(:'w2_founder'::uuid, 'b2', 'pending', '{}', decode(repeat('cd', 40), 'hex'));
select is(public.photo_service_read(null, :'w2_founder'::uuid, 'b2', true) ->> 'pending', 'true', 'waiting for the check');
select public.photo_service_save(:'w2_founder'::uuid, 'b2', 'check', '{"check_code": "B5-CORS"}');
select is(public.photo_service_read(null, :'w2_founder'::uuid, 'b2') ->> 'check_code', 'B5-CORS', 'the code of the failed step');
:su
update public.photo_services set pending_at = now() - interval '61 minutes' where wedding_id = :'w2_wedding'::uuid;
select tests.login_service();
select is(public.photo_service_read(null, :'w2_founder'::uuid, 'b2', true) -> 'pending_box', 'null'::jsonb, 'after an hour the waiting box is gone');
select public.photo_sweep(1);
select is(public.photo_service_read(null, :'w2_founder'::uuid, 'b2'), null, 'and emptied by the job');
:su
select is((select count(*)::int from public.audit_log where table_name like 'photo%'
  and coalesce(old_data::text, '') || coalesce(new_data::text, '') ~* 'secret_box|pending_box|account_key|qr_hash'), 0, 'no secret in the audit');

select * from finish();
rollback;
