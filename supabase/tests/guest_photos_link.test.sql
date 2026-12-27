-- FEAT-2026-035 / G4: the personal link as an address of the photos (20270101200000): who may use it, "Chi sei?",
-- files of a person on any phone, the card. All data invented. The wedding is on 2031-06-12.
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
create function pg_temp.page(p_token text, p_dev text default 'tel', p_now timestamptz default '2031-06-12 18:00:00+02')
returns jsonb language sql as $$
  select public.photo_page(pg_temp.h(p_token), pg_temp.h('ip'), pg_temp.h(p_dev), p_now) $$;
create function pg_temp.choose(p_dev text, p_guest uuid, p_notice boolean default true, p_token text default 'fam')
returns jsonb language sql as $$
  select public.photo_identify_guest(pg_temp.h(p_token), pg_temp.h('ip'), pg_temp.h(p_dev), p_guest, p_notice,
    '2031-06-12 18:00:00+02') $$;
create function pg_temp.start(p_dev text, p_print text, p_token text default 'fam') returns jsonb language sql as $$
  select public.photo_upload_start(pg_temp.h(p_token), pg_temp.h('ip'), pg_temp.h(p_dev), jsonb_build_object(
    'kind', 'photo', 'mime', 'image/jpeg', 'bytes', 1000, 'fingerprint', repeat(p_print, 64)), '2031-06-12 18:00:00+02') $$;
-- a whole upload
create function pg_temp.send(p_dev text, p_print text, p_token text default 'fam') returns uuid language plpgsql as $$
declare
  v_id uuid := (pg_temp.start(p_dev, p_print, p_token) ->> 'photo_id')::uuid;
begin
  perform public.photo_upload_opened(v_id, pg_temp.h(p_dev), 'rif-' || p_print, 's-' || p_print, 'direct', '2031-06-12 18:00:00+02');
  perform public.photo_upload_finished(v_id, pg_temp.h(p_dev), 1000, 'image/jpeg', null, '2031-06-12 18:00:00+02');
  return v_id;
end $$;
create function pg_temp.mine(p_dev text, p_token text default 'fam') returns integer language sql as
  $$ select jsonb_array_length(pg_temp.page(p_token, p_dev) -> 'me' -> 'files') $$;
create function pg_temp.read(p_id uuid, p_dev text, p_now timestamptz default '2031-06-12 18:00:00+02') returns jsonb
language sql as $$ select public.photo_upload_read(p_id, pg_temp.h(p_dev), p_now) $$;

select * from tests.make_wedding('gpl1') \gset w1_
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
:su
select tests.login(:'w1_founder'::uuid);
select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('qr', 'sha256'));
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}');
:su

-- a family (Marta and Luca yes, Nonna no, Pietro not answered), and two links of single people
insert into public.guest_groups (wedding_id, name) values (:'w1_wedding'::uuid, 'Famiglia Finta') returning id as fam \gset
insert into public.guests (wedding_id, group_id, first_name, last_name, created_at)
  values (:'w1_wedding'::uuid, :'fam'::uuid, 'Marta', 'Finta', '2030-01-01') returning id as marta \gset
insert into public.guests (wedding_id, group_id, first_name, last_name, created_at)
  values (:'w1_wedding'::uuid, :'fam'::uuid, 'Luca', 'Finto', '2030-01-02') returning id as luca \gset
insert into public.guests (wedding_id, group_id, first_name, last_name)
  values (:'w1_wedding'::uuid, :'fam'::uuid, 'Nonna', 'Finta') returning id as nonna \gset
insert into public.guests (wedding_id, group_id, first_name, last_name)
  values (:'w1_wedding'::uuid, :'fam'::uuid, 'Pietro', 'Finto') returning id as pietro \gset
insert into public.guests (wedding_id, first_name, last_name) values (:'w1_wedding'::uuid, 'Sara', 'Sola') returning id as sara \gset
insert into public.guests (wedding_id, first_name, last_name) values (:'w1_wedding'::uuid, 'Ugo', 'No') returning id as ugo \gset
insert into public.rsvp_responses (id, wedding_id, status) values
  (:'marta'::uuid, :'w1_wedding'::uuid, 'yes'), (:'luca'::uuid, :'w1_wedding'::uuid, 'yes'),
  (:'nonna'::uuid, :'w1_wedding'::uuid, 'no'), (:'sara'::uuid, :'w1_wedding'::uuid, 'yes'),
  (:'ugo'::uuid, :'w1_wedding'::uuid, 'no');
insert into public.rsvp_links (id, wedding_id, group_id, token_hash)
  values (gen_random_uuid(), :'w1_wedding'::uuid, :'fam'::uuid, pg_temp.h('fam')) returning id as lfam \gset
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values
  (gen_random_uuid(), :'w1_wedding'::uuid, :'sara'::uuid, pg_temp.h('sara')),
  (gen_random_uuid(), :'w1_wedding'::uuid, :'ugo'::uuid, pg_temp.h('ugo'));

-- ===== who may use a link =====
select tests.login_service();
select is(pg_temp.page('fam') ->> 'via', 'link', 'a link with a yes opens the page');
-- The names: "Chi viene per primo", as on the invitations
:su
insert into public.wedding_partners (wedding_id, slot, email, first_name) values
  (:'w1_wedding'::uuid, 'A', 'tito.nomi@example.test', 'Tito'),
  (:'w1_wedding'::uuid, 'B', 'jolanda.nomi@example.test', 'Jolanda')
  on conflict (wedding_id, slot) do update set first_name = excluded.first_name;
delete from public.invite_settings where wedding_id = :'w1_wedding'::uuid;
select tests.login_service();
select is(pg_temp.page('fam') -> 'couple', '["Tito", "Jolanda"]'::jsonb, 'no invitations yet: the first partner first');
:su
insert into public.invite_settings (wedding_id, wedding_style, wedding_palette, party_style, party_palette, first_partner)
  values (:'w1_wedding'::uuid, 'fedi', 2, 'luci', 3, 2);
select tests.login_service();
select is(pg_temp.page('fam') -> 'couple', '["Jolanda", "Tito"]'::jsonb, 'the second partner first, when chosen');
:su
update public.wedding_partners set first_name = null where wedding_id = :'w1_wedding'::uuid and slot = 'B';
select tests.login_service();
select is(pg_temp.page('fam') -> 'couple', '[null, "Tito"]'::jsonb, 'a missing name stays missing');
select is(pg_temp.page('fam') -> 'people', jsonb_build_array(
  jsonb_build_object('id', :'marta', 'name', 'Marta'), jsonb_build_object('id', :'luca', 'name', 'Luca')),
  '"Chi sei?": only who said yes, first names');
select is(pg_temp.page('fam') -> 'me', 'null'::jsonb, 'nobody chosen yet');
select is(pg_temp.page('fam') ->> 'trial', 'false', 'never a trial');
select ok(not pg_temp.page('fam') ? 'gallery', 'gallery off: no key');
select ok(not pg_temp.page('qr') ? 'via' and not pg_temp.page('qr') ? 'people' and not pg_temp.page('qr') ? 'gallery',
  'the QR page is that of release 1');
select is(public.photo_gate(pg_temp.h('fam')) -> 'theme_id', public.photo_gate(pg_temp.h('qr')) -> 'theme_id', 'the gate knows it');
select is(pg_temp.page('ugo'), '{"ok": false}'::jsonb, 'said no: neutral');
select is(public.photo_card(pg_temp.h('ugo'), :'day'), '{"ok": false}'::jsonb, 'and no card');
select is(public.photo_card(pg_temp.h('qr'), :'day'), '{"ok": false}'::jsonb, 'no card for the QR');
select is(public.photo_card(pg_temp.h('boh'), :'day'), '{"ok": false}'::jsonb, 'nor for an unknown address');
select is(public.photo_card(pg_temp.h('fam'), :'day'), jsonb_build_object('ok', true, 'state', 'open',
  'opens_on', '2031-06-11', 'closes_on', '2031-07-12', 'gallery', null, 'files', 0), 'the card');
select is(public.photo_card(pg_temp.h('fam'), '2031-06-01 12:00+02') ->> 'state', 'not_open', 'before: from when');
-- FEAT-2026-039: the link lives one year, the uploads still end on day 30
select is(pg_temp.page('fam', 'tel', '2031-07-13 00:00+02') ->> 'state', 'closed', 'after day 30 the link opens, closed for uploads');
select is(public.photo_card(pg_temp.h('fam'), '2031-07-13 00:00+02') ->> 'state', 'closed', 'and so says the card');
select is(pg_temp.page('fam', 'tel', '2032-06-13 00:00+02'), '{"ok": false}'::jsonb, 'after a year only the QR (BR2)');
select is(public.photo_card(pg_temp.h('fam'), '2032-06-13 00:00+02'), '{"ok": false}'::jsonb, 'no card either');

-- ===== "Chi sei?" =====
select is(public.photo_identify(pg_temp.h('fam'), null, pg_temp.h('tel'), 'Finto Nome', true, :'day'),
  '{"ok": false, "reason": "no_name"}'::jsonb, 'no typed name on a link');
select is(pg_temp.choose('tel', :'marta'::uuid, true, 'qr'), '{"ok": false, "reason": "no_name"}'::jsonb, 'no person on the QR');
select is(pg_temp.choose('tel', :'marta'::uuid, true, 'boh'), '{"ok": false}'::jsonb, 'unknown address');
select is(pg_temp.choose('tel', :'nonna'::uuid) ->> 'reason', 'no_name', 'not who said no');
select is(pg_temp.choose('tel', :'sara'::uuid) ->> 'reason', 'no_name', 'not a person of another link');
select is(pg_temp.choose('tel', :'marta'::uuid, false) ->> 'reason', 'notice_needed', '"Ho capito" first (BR9)');
select is(pg_temp.start('tel', 'a') ->> 'reason', 'no_name', 'no upload before');
select is(pg_temp.choose('tel', :'marta'::uuid), '{"ok": true, "name": "Marta", "blocked": false}'::jsonb, 'Marta');
select is(pg_temp.page('fam') -> 'me' ->> 'name', 'Marta', 'the page knows');
select is(pg_temp.page('fam') -> 'me' ->> 'notice', 'true', 'and that the notice was seen');
:su
select is((select row(name, device_hash, trial)::text from public.photo_uploaders where guest_id = :'marta'::uuid), '(,,f)',
  'the row of a person has no name and no phone');

-- ===== files belong to the person =====
select tests.login_service();
select pg_temp.send('tel', 'a') as f1 \gset
:su
select is((select row(u.guest_id = :'marta'::uuid, p.address_id = :'lfam'::uuid, p.state)::text from public.photos p
  join public.photo_uploaders u on u.id = p.uploader_id where p.id = :'f1'::uuid), '(t,t,ready)', 'Marta''s, by this link');
select tests.login_service();
select is(pg_temp.read(:'f1'::uuid, 'tel') ->> 'linked', 'true', 'linked');
select is(pg_temp.read(:'f1'::uuid, 'altro'), '{"ok": false}'::jsonb, 'another phone: nothing');
select is(public.photo_delete_own(:'f1'::uuid, pg_temp.h('altro')), '{"ok": false}'::jsonb, 'nor delete');
select is(pg_temp.choose('secondo', :'marta'::uuid) ->> 'ok', 'true', 'Marta on a second phone');
select is(pg_temp.mine('secondo'), 1, 'sees her files');
select is(pg_temp.start('secondo', 'a') ->> 'action', 'duplicate', 'and the same file is already sent');
select is(public.photo_card(pg_temp.h('fam'), :'day') ->> 'files', '1', 'the card counts them');
select is(public.photo_card(pg_temp.h('sara'), :'day') ->> 'files', '0', 'only those of the link');
select is(pg_temp.choose('secondo', :'luca'::uuid, false) ->> 'name', 'Luca', '"Cambia persona": the notice once per phone');
select is(pg_temp.mine('secondo'), 0, 'Marta''s files are not Luca''s');
select is(pg_temp.read(:'f1'::uuid, 'secondo'), '{"ok": false}'::jsonb, 'nor reachable');
select is(pg_temp.choose('secondo', :'sara'::uuid, false, 'sara') ->> 'ok', 'true', 'one phone, two links');

-- ===== the QR and the link on one phone =====
select public.photo_identify(pg_temp.h('qr'), null, pg_temp.h('misto'), 'Marta', true, :'day');
select pg_temp.send('misto', 'b', 'qr') as fqr \gset
select is(pg_temp.choose('misto', :'marta'::uuid, false) ->> 'reason', 'notice_needed', 'the QR''s notice is not the link''s');
select is(pg_temp.choose('misto', :'marta'::uuid) ->> 'ok', 'true', 'then Marta');
select is(pg_temp.mine('misto'), 2, '"Le mie" on the link: both');
select is(pg_temp.mine('misto', 'qr'), 2, 'on the QR too');
select is(pg_temp.page('qr', 'misto') -> 'me' ->> 'name', 'Marta', 'the typed name stays on the QR');
select is(pg_temp.page('qr', 'tel') -> 'me', 'null'::jsonb, 'a link''s phone has no typed name');
select is(public.photo_delete_own(:'fqr'::uuid, pg_temp.h('misto')) ->> 'ok', 'true', 'and both can go');
:su
update public.photo_settings set gallery = true;
select tests.login_service();
select is(pg_temp.page('fam') -> 'gallery', '{"last_day": "2031-07-12"}'::jsonb, 'gallery on');
select is(public.photo_card(pg_temp.h('fam'), :'day') -> 'gallery', '{"last_day": "2031-07-12"}'::jsonb, 'the card too');
select is((select jsonb_agg(f -> 'mine') from jsonb_array_elements(
  public.photo_gallery(pg_temp.h('fam'), null, pg_temp.h('tel'), false, null, null, 120, :'day') -> 'files') f), '[true]'::jsonb,
  'the gallery of the link marks the person''s files');
select is(public.photo_report(pg_temp.h('fam'), pg_temp.h('ip'), pg_temp.h('tel'), :'f1'::uuid, :'day') ->> 'reason', 'own',
  'one''s own is deleted, not reported');

-- ===== counters: a phone of a link is known, also with a file waiting (review on) =====
select is(public.photo_hit('next', pg_temp.h('tel'), null, :'day'), true, 'counted');
:su
select is((select sum(n)::int from private.photo_hits where key = pg_temp.h('tel') and what = 'next'), 1, 'a row for it');
update public.photos set state = 'hidden', hidden_why = 'review' where id = :'f1'::uuid;
select is(private.photo_has_sent(pg_temp.h('tel')), true, 'waiting for the couple: sent');
update public.photos set state = 'reported', hidden_why = null where id = :'f1'::uuid;
select is(private.photo_has_sent(pg_temp.h('tel')), true, 'reported: sent');
select is(private.photo_has_sent(pg_temp.h('altro')), false, 'a phone with nothing');
update public.photos set state = 'ready' where id = :'f1'::uuid;

-- ===== every step asks again: this phone, the link, the yes =====
select tests.login_service();
select (pg_temp.start('tel', 'c') ->> 'photo_id') as half \gset
select is(pg_temp.read(:'half'::uuid, 'tel', '2032-06-13 00:00+02') ->> 'linked', 'false', 'expired: no more pieces');
:su
update public.photo_settings set enabled = false;
select tests.login_service();
select is(pg_temp.page('fam'), '{"ok": false}'::jsonb, 'feature off: neutral');
select is(pg_temp.read(:'half'::uuid, 'tel') ->> 'linked', 'false', 'and no more pieces');
:su
update public.photo_settings set enabled = true;
select tests.login(:'w1_founder'::uuid);
select public.photo_qr_set((select qr_id from public.photo_settings), gen_random_uuid(), extensions.digest('qr2', 'sha256'));
:su
select tests.login_service();
select is(pg_temp.read(:'half'::uuid, 'tel') ->> 'linked', 'true', '"Cambia il codice" does not touch a personal link');

:su
update public.rsvp_responses set status = 'no' where id = :'marta'::uuid;
select tests.login_service();
select is(pg_temp.page('fam') -> 'me', 'null'::jsonb, 'yes changed to no: not Marta any more');
select is(pg_temp.read(:'f1'::uuid, 'tel'), '{"ok": false}'::jsonb, 'nor her files');
select is(pg_temp.start('tel', 'd') ->> 'reason', 'no_name', 'nor uploads');
:su
select is((select count(*)::int from public.photos where id = :'f1'::uuid and state = 'ready'), 1, 'the files stay (BR7)');
update public.rsvp_responses set status = 'yes' where id = :'marta'::uuid;

-- a new link for the same family
update public.rsvp_links set revoked_at = now() where id = :'lfam'::uuid;
insert into public.rsvp_links (id, wedding_id, group_id, token_hash)
  values (gen_random_uuid(), :'w1_wedding'::uuid, :'fam'::uuid, pg_temp.h('fam2')) returning id as lfam2 \gset
select tests.login_service();
select is(pg_temp.page('fam'), '{"ok": false}'::jsonb, '"Nuovo link": the old one is dead');
select is(pg_temp.read(:'f1'::uuid, 'tel'), '{"ok": false}'::jsonb, 'and a forwarded phone is cut off');
select is(pg_temp.choose('tel', :'marta'::uuid, true, 'fam2') ->> 'ok', 'true', 'on the new one');
select is(pg_temp.mine('tel', 'fam2'), 2, 'the files are still hers');
select is(pg_temp.start('tel', 'c', 'fam2') ->> 'photo_id', :'half', 'a half sent one goes on');
select is(pg_temp.read(:'half'::uuid, 'tel') ->> 'linked', 'true', 'by the new link');

:su
update public.guests set group_id = null where id = :'marta'::uuid;
select tests.login_service();
select is(pg_temp.page('fam2', 'tel') -> 'me', 'null'::jsonb, 'moved out of the group: the link no longer covers her');
select is(pg_temp.read(:'f1'::uuid, 'tel'), '{"ok": false}'::jsonb, 'nor her files from it');
:su
update public.guests set group_id = :'fam'::uuid, deleted_at = now() where id = :'marta'::uuid;
select tests.login_service();
select is(pg_temp.read(:'f1'::uuid, 'tel'), '{"ok": false}'::jsonb, 'in the bin: no');
select is((select jsonb_agg(x -> 'name') from jsonb_array_elements(
  public.photo_gallery(pg_temp.h('qr2'), null, null, false, null, null, 120, :'day') -> 'files') x), '["Marta"]'::jsonb,
  'but the name stays');
:su
update public.guests set deleted_at = null where id = :'marta'::uuid;

-- ===== at most 50 phones a link =====
insert into private.photo_phones (device_hash, link_id, uploader_id, seen_at)
  select pg_temp.h('x' || n), :'lfam2'::uuid, (select id from public.photo_uploaders where guest_id = :'luca'::uuid), :'day'
  from generate_series(1, 50 - (select count(*)::int from private.photo_phones where link_id = :'lfam2'::uuid)) n;
select tests.login_service();
select is(pg_temp.choose('nuovo', :'luca'::uuid, true, 'fam2') ->> 'reason', 'busy', 'the 51st phone');
select is(pg_temp.choose('tel', :'luca'::uuid, true, 'fam2') ->> 'ok', 'true', 'who is known goes on');
-- SEC2-7: phones not seen for 30 days free their place, also when their person has a file
:su
update private.photo_phones set seen_at = timestamptz '2031-05-01 12:00+02' where link_id = :'lfam2'::uuid;
update private.photo_phones set uploader_id = (select id from public.photo_uploaders where guest_id = :'marta'::uuid)
  where link_id = :'lfam2'::uuid;
select tests.login_service();
select is(pg_temp.choose('nuovo', :'luca'::uuid, true, 'fam2') ->> 'ok', 'true', 'old: not counted');
-- SEC2-4: the server is told a file is a person's, whatever the couple reads in `name`
select is(public.photo_file_read(:'f1'::uuid) - array['ok', 'id','wedding_id', 'state', 'trial', 'kind', 'mime', 'bytes',
  'seq', 'created_at', 'service', 'ref', 'version', 's_ref', 's_version', 's_bytes', 'm_ref', 'm_version', 'm_bytes'],
  '{"name": "Marta Finta", "person": true}'::jsonb, 'a person''s file');

-- ===== deleted for good =====
:su
delete from public.guests where id = :'marta'::uuid;
select tests.login_service();
select is((select jsonb_agg(x -> 'name') from jsonb_array_elements(
  public.photo_gallery(pg_temp.h('qr2'), null, null, false, null, null, 120, :'day') -> 'files') x), '[null]'::jsonb,
  'no name (BR8)');
select is(pg_temp.read(:'f1'::uuid, 'misto'), '{"ok": false}'::jsonb, 'no phone has it any more');
select ok((public.photo_tidy(:'day') ->> 'phones')::int > 0, 'the job forgets those phones');

-- ===== who may call =====
:su
select tests.login(:'w1_founder'::uuid);
select throws_ok($$ select public.photo_card(extensions.digest('fam2', 'sha256')) $$, '42501', null, 'a signed-in user: no card');
select throws_ok($$ select public.photo_identify_guest(extensions.digest('fam2', 'sha256'), null, null, null, true) $$,
  '42501', null, 'nor "Chi sei?"');
:su
set local role anon;
select throws_ok($$ select public.photo_card(extensions.digest('fam2', 'sha256')) $$, '42501', null, 'anon: no card');
reset role;

select * from finish();
rollback;
