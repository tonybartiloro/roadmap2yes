-- FEAT-2026-039: the test page of "Manda una prova" reads what a guest sees, by wedding id, secret key only.
-- Each part is compared with what the public reads of a real link give. All data is FAKE. Rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select no_plan();
delete from private.photo_trash;
delete from public.photos;
delete from private.photo_phones;
delete from public.photo_uploaders;
delete from public.photo_services;
delete from public.photo_events;
delete from public.photo_settings;
delete from private.photo_traffic;
delete from private.photo_hits;

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest('tp-' || t, 'sha256') $$;
create function pg_temp.fnd(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.login(p_user);
  execute p_sql into v;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
end $$;

select * from tests.make_wedding('tp1') \gset w_
select * from tests.make_wedding('tp2') \gset o_

-- the date, through the real RPCs
select pg_temp.fnd(:'w_founder'::uuid, format($q$select public.complete_onboarding(%L::jsonb, %L::jsonb)$q$,
  jsonb_build_array(jsonb_build_object('kind', 'fixed', 'date_from', '2027-06-12', 'label', 'Giugno')),
  jsonb_build_array(jsonb_build_object('template_key', 'scegli-data-e-location', 'template_version', 1,
    'title', 'Scegliere data e location', 'offset', null))));
select pg_temp.fnd(:'w_founder'::uuid, format('select public.choose_option(%L, %L)', d.id,
  (select o.id from public.decision_options o where o.decision_id = d.id order by o.created_at, o.id limit 1)))
  from public.decisions d where d.wedding_id = :'w_wedding'::uuid and d.key = 'date';

-- one family invited to everything, one person invited to the party only, both with a yes
insert into public.guest_groups (id, wedding_id, name) values
  ('fd000000-0000-4000-8000-000000000001', :'w_wedding'::uuid, 'Famiglia Finta'),
  ('fd000000-0000-4000-8000-000000000002', :'w_wedding'::uuid, 'Amici Finti');
insert into public.guests (id, wedding_id, first_name, group_id, party_only) values
  ('fd000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'Anna', 'fd000000-0000-4000-8000-000000000001', false),
  ('fd000000-0000-4000-8000-0000000000a2', :'w_wedding'::uuid, 'Piero', 'fd000000-0000-4000-8000-000000000002', true);
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values
  ('fd000000-0000-4000-8000-0000000000b1', :'w_wedding'::uuid, 'fd000000-0000-4000-8000-000000000001', pg_temp.h('all')),
  ('fd000000-0000-4000-8000-0000000000b2', :'w_wedding'::uuid, 'fd000000-0000-4000-8000-000000000002', pg_temp.h('party'));
insert into public.rsvp_responses (id, wedding_id, status) values
  ('fd000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'yes'),
  ('fd000000-0000-4000-8000-0000000000a2', :'w_wedding'::uuid, 'yes');

insert into public.programme_settings (wedding_id, visible) values (:'w_wedding'::uuid, true);
insert into public.programme_moments (wedding_id, starts_at, title, audience) values
  (:'w_wedding'::uuid, '16:00', 'Cerimonia Finta', 'wedding'),
  (:'w_wedding'::uuid, '22:00', 'Balli Finti', 'party'),
  (:'w_wedding'::uuid, '23:00', 'Torta Finta', 'all');
insert into public.gift_items (id, wedding_id, kind, name) values
  ('fd000000-0000-4000-8000-0000000000c1', :'w_wedding'::uuid, 'item', 'Regalo Finto'),
  ('fd000000-0000-4000-8000-0000000000c2', :'w_wedding'::uuid, 'fund', 'Quota Finta');
insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values
  (:'w_wedding'::uuid, 'fd000000-0000-4000-8000-0000000000c1', 'item', 'fd000000-0000-4000-8000-000000000001');
insert into public.wedding_page_parts (wedding_id, part, visible, body) values
  (:'w_wedding'::uuid, 'story', true, 'Una storia finta.'),
  (:'w_wedding'::uuid, 'dress', false, 'Vestiti finti.');
-- the location, chosen, and the place saved for it; a deadline for the answers
select d.id as ld from public.decisions d where d.wedding_id = :'w_wedding'::uuid and d.key = 'location' \gset
insert into public.decision_options (decision_id, wedding_id, title) values (:'ld'::uuid, :'w_wedding'::uuid, 'Villa dei Cipressi') returning id as l1 \gset
insert into public.decision_options (decision_id, wedding_id, title) values (:'ld'::uuid, :'w_wedding'::uuid, 'Casale Finto') returning id as l2 \gset
select pg_temp.fnd(:'w_founder'::uuid, format('select public.choose_option(%L, %L)', :'ld', :'l1'));
select pg_temp.fnd(:'w_founder'::uuid, $$select public.rsvp_set_deadline('2027-05-20', 0, '2027-05-01 10:00:00+02')$$);
insert into public.wedding_page_parts (wedding_id, part, visible, body, place_option_id) values
  (:'w_wedding'::uuid, 'place', true, 'Via Finta 1, Fiesole', :'l1'),
  (:'w_wedding'::uuid, 'cover', true, null, null);
insert into public.wedding_page_images (wedding_id, slot, large, small, width, height, stamp) values
  (:'w_wedding'::uuid, 'cover', '\xffd8ff01'::bytea, '\xffd8ff02'::bytea, 10, 10, '0000000a'),
  (:'w_wedding'::uuid, 'story', '\xffd8ff03'::bytea, '\xffd8ff04'::bytea, 10, 10, '0000000b');

create function pg_temp.test(p_party boolean, p_now timestamptz) returns jsonb language sql as
  $$ select public.test_page((select wedding_id from public.rsvp_links where id = 'fd000000-0000-4000-8000-0000000000b1'), p_party, p_now) $$;
\set now 'timestamptz ''2027-05-01 10:00:00+02'''

-- ===== The same as a real link =====
select is(pg_temp.test(false, :now) -> 'info', public.rsvp_info(pg_temp.h('all'), :now) -> 'info', 'the parts are those of a link');
select is(pg_temp.test(false, :now) #>> '{info,dress}', null, 'a part switched off is not there');
select is(pg_temp.test(false, :now) -> 'programme', public.rsvp_programme(pg_temp.h('all'), :now) -> 'programme',
  'invited to everything: the programme of a link with a yes');
select is(pg_temp.test(true, :now) -> 'programme', public.rsvp_programme(pg_temp.h('party'), :now) -> 'programme',
  'party only: the programme of a party link with a yes');
select unalike(pg_temp.test(true, :now)::text, '%Cerimonia Finta%', 'nothing of the ceremony in a party test');
select is(
  pg_temp.test(false, :now) - 'ok' - 'info' - 'programme' - 'photos' - 'gifts',
  (select jsonb_build_object('date', p -> 'date', 'location', p -> 'location', 'deadline', p -> 'deadline')
     from public.rsvp_page(pg_temp.h('all'), null, :now) p),
  'day, place and deadline are those of the page');
select is(pg_temp.test(false, :now) #>> '{date}', '2027-06-12', 'the day');
select is(pg_temp.test(false, :now) #>> '{location,name}', 'Villa dei Cipressi', 'the chosen location');
select is(pg_temp.test(false, :now) #>> '{deadline,on}', '2027-05-20', 'the deadline set by the couple');
select is(pg_temp.test(false, :now) #>> '{info,place,address}', 'Via Finta 1, Fiesole', 'the confirmed place is there');
select is((pg_temp.test(false, :now) #>> '{gifts,items,0,state}'), 'taken', 'a chosen gift is taken, never mine');
select is((pg_temp.test(false, :now) #>> '{gifts,items,1,state}'), 'open', 'a fund is open');
select unalike(pg_temp.test(false, :now)::text, '%Anna%', 'no guest in it');
select unalike(pg_temp.test(false, :now)::text, '%Famiglia%', 'no group in it');
select is(pg_temp.test(false, :now) ->> 'photos', null, 'photos not switched on: no card');

-- ===== What keeps content off a test link =====
update public.wedding_page_parts set place_option_id = :'l2'::uuid where wedding_id = :'w_wedding'::uuid and part = 'place';
select is(pg_temp.test(false, :now) #>> '{info,place}', null, 'place saved for another location: not shown');
update public.wedding_page_parts set place_option_id = :'l1'::uuid where wedding_id = :'w_wedding'::uuid and part = 'place';
update public.programme_settings set visible = false where wedding_id = :'w_wedding'::uuid;
select is(pg_temp.test(false, :now) ->> 'programme', null, 'programme off: not there');
select unalike(pg_temp.test(true, :now)::text, '%Balli Finti%', 'programme off: no moment for the party either');
update public.programme_settings set visible = true where wedding_id = :'w_wedding'::uuid;
insert into public.gift_settings (wedding_id, visible) values (:'w_wedding'::uuid, false);
select is(pg_temp.test(false, :now) ->> 'gifts', null, 'gift list hidden: not there');
select unalike(pg_temp.test(false, :now)::text, '%Regalo Finto%', 'gift list hidden: no item');
update public.gift_settings set visible = true where wedding_id = :'w_wedding'::uuid;

-- ===== Photos on =====
select tests.login_service();
select public.photo_service_save(:'w_founder'::uuid, 'drive', 'activate', jsonb_build_object('account_key', repeat('e', 64),
  'config', '{"folderId": "finta"}'::jsonb, 'way', 'direct', 'space_limit', 15000000000, 'space_used', 0),
  decode(repeat('cd', 40), 'hex')) ->> 'id' as drive \gset
:su
select tests.login(:'w_founder'::uuid);
select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('tp-qr', 'sha256'));
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}');
:su
select is(pg_temp.test(false, :now) -> 'photos',
  public.photo_card(pg_temp.h('all'), :now) - 'ok' - 'files', 'the card of the photos is that of a link');
select is(pg_temp.test(false, :now) #>> '{photos,state}', 'not_open', 'before the day: not open');

-- ===== After the wedding, as for the guests =====
select is(pg_temp.test(false, '2027-07-13 10:00:00+02') ->> 'gifts', null, 'date + 31: no gift list');
select is(pg_temp.test(false, '2027-07-13 10:00:00+02') #>> '{deadline,closed}', 'true', 'date + 31: answers closed');
select is(pg_temp.test(false, '2027-07-13 10:00:00+02') #>> '{photos,state}', 'closed', 'date + 31: collection closed');

-- ===== Photos of the page =====
select is(public.test_page_image(:'w_wedding'::uuid, 'cover', 'small', '0000000a') ->> 'data',
  public.rsvp_info_image(pg_temp.h('all'), null, 'cover', 'small', '0000000a', :now) ->> 'data',
  'the cover is the one of a link');
select is(public.test_page_image(:'w_wedding'::uuid, 'story', 'large', '0000000b') ->> 'data', '/9j/Aw==', 'the story photo');
select is(public.test_page_image(:'w_wedding'::uuid, 'cover', 'small', '00000000') ->> 'data', null, 'another stamp: nothing');
update public.wedding_page_parts set visible = false where wedding_id = :'w_wedding'::uuid and part = 'cover';
select is(public.test_page_image(:'w_wedding'::uuid, 'cover', 'small', '0000000a') ->> 'data', null, 'part off: nothing');

-- ===== Another wedding, no wedding, who may call =====
select is(public.test_page(:'o_wedding'::uuid, false, :now) #>> '{info,story}', null, 'another wedding reads its own only');
select is(public.test_page(:'o_wedding'::uuid, false, :now) ->> 'programme', null, 'another wedding: no programme');
select is(public.test_page_image(:'o_wedding'::uuid, 'story', 'large', '0000000b') ->> 'data', null, 'another wedding: no photo');
select is(public.test_page(gen_random_uuid(), false, :now), '{"ok": false}'::jsonb, 'unknown wedding');
select is(public.test_page(:'w_wedding'::uuid, null, :now), '{"ok": false}'::jsonb, 'which kind of guest is needed');

select tests.login(:'w_founder'::uuid);
select throws_ok($$ select public.test_page(gen_random_uuid(), false, null) $$, '42501', null, 'the couple cannot call it');
select throws_ok($$ select public.test_page_image(gen_random_uuid(), 'cover', 'large', '0000000a') $$, '42501', null,
  'nor the photo');
:su
select tests.login_anon();
select throws_ok($$ select public.test_page(gen_random_uuid(), false, null) $$, '42501', null, 'anon cannot call it');
:su

select is(
  (select array_agg(p.proname::text || ':' || p.provolatile::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'test_page%'),
  array['test_page:s', 'test_page_image:s'], 'both are read-only');

select * from finish();
rollback;
