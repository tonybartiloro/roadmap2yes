-- FEAT-2026-039 / T1: the wedding page (parts, photos, place, map limits, public reads) and the life of the link:
-- one year, with answers, gifts and uploads still ending on date + 30 (plan rules 5, 10, 13). All data is FAKE.
-- One transaction, rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select no_plan();
-- the local database may hold rows of other suites
delete from private.map_lookups;
delete from private.photo_trash;
delete from public.photos;
delete from private.photo_phones;
delete from public.photo_uploaders;
delete from public.photo_services;
delete from public.photo_events;
delete from public.photo_settings;
delete from private.photo_traffic;
delete from private.photo_hits;

create function pg_temp.h(t text) returns bytea language sql as $$ select extensions.digest('wp-' || t, 'sha256') $$;
create function pg_temp.keys(j jsonb) returns text[] language sql as
  $$ select array_agg(k order by k collate "C") from jsonb_object_keys(j) k $$;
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
-- the date of a wedding: taken (again) through the real RPCs
create function pg_temp.set_date(p_founder uuid, p_w uuid, p_date date) returns void language plpgsql as $$
declare v_dd uuid; v_o uuid; v_status text;
begin
  if not exists (select 1 from public.decisions where wedding_id = p_w and key = 'date') then
    perform pg_temp.fnd(p_founder, format($q$select public.complete_onboarding(%L::jsonb, %L::jsonb)$q$,
      jsonb_build_array(jsonb_build_object('kind', 'fixed', 'date_from', p_date::text, 'label', 'Giugno')),
      jsonb_build_array(jsonb_build_object('template_key', 'scegli-data-e-location', 'template_version', 1,
        'title', 'Scegliere data e location', 'offset', null))));
  end if;
  select d.id, d.status into v_dd, v_status from public.decisions d where d.wedding_id = p_w and d.key = 'date';
  select o.id into v_o from public.decision_options o where o.decision_id = v_dd order by o.created_at, o.id limit 1;
  if v_status = 'taken' then
    perform pg_temp.fnd(p_founder, format($q$select public.reopen_decision(%L, 'cambio')$q$, v_dd));
  end if;
  update public.date_scenarios set date_from = p_date where option_id = v_o;
  perform pg_temp.fnd(p_founder, format('select public.choose_option(%L, %L)', v_dd, v_o));
end $$;

select * from tests.make_wedding('wp1') \gset w_
select * from tests.make_wedding('wp2') \gset o_
select tests.make_user('wp1.family@example.test') as fam \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w_wedding'::uuid, :'fam'::uuid, 'family');

insert into public.guest_groups (id, wedding_id, name) values
  ('fc000000-0000-4000-8000-000000000001', :'w_wedding'::uuid, 'Famiglia Finta');
insert into public.guests (id, wedding_id, first_name, group_id) values
  ('fc000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'Anna', 'fc000000-0000-4000-8000-000000000001');
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values
  ('fc000000-0000-4000-8000-0000000000b1', :'w_wedding'::uuid, 'fc000000-0000-4000-8000-000000000001', pg_temp.h('fam'));
insert into public.rsvp_responses (id, wedding_id, status) values
  ('fc000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'yes');
insert into public.gift_items (id, wedding_id, kind, name) values
  ('fc000000-0000-4000-8000-0000000000c1', :'w_wedding'::uuid, 'item', 'Regalo Finto');

-- ===== The life of the link: one year; answers, gifts and uploads end on date + 30 ===============
create function pg_temp.page(p_now timestamptz) returns jsonb language sql as
  $$ select public.rsvp_page(pg_temp.h('fam'), null, p_now) $$;
create function pg_temp.submit(p_now timestamptz) returns jsonb language sql as
  $$ select public.rsvp_submit(pg_temp.h('fam'), null,
       '[{"id": "fc000000-0000-4000-8000-0000000000a1", "status": "yes"}]'::jsonb, p_now) $$;
create function pg_temp.gift(p_op text, p_now timestamptz) returns jsonb language sql as
  $$ select public.rsvp_gift_choose(pg_temp.h('fam'), null, 'fc000000-0000-4000-8000-0000000000c1', p_op, 'item', p_now) $$;

-- the photos, with the guests' personal link
select pg_temp.set_date(:'w_founder'::uuid, :'w_wedding'::uuid, date '2027-03-20');
select tests.login_service();
select public.photo_service_save(:'w_founder'::uuid, 'drive', 'activate', jsonb_build_object('account_key', repeat('d', 64),
  'config', '{"folderId": "finta"}'::jsonb, 'way', 'direct', 'space_limit', 15000000000, 'space_used', 0),
  decode(repeat('cd', 40), 'hex')) ->> 'id' as drive \gset
:su
select tests.login(:'w_founder'::uuid);
select public.photo_qr_set(null, gen_random_uuid(), extensions.digest('wp-qr', 'sha256'));
select public.photo_settings_save((select version from public.photo_settings), '{"enabled": true}');
:su
create function pg_temp.photos(p_now timestamptz) returns jsonb language sql as
  $$ select public.photo_page(pg_temp.h('fam'), pg_temp.h('ip'), pg_temp.h('tel'), p_now) $$;
create function pg_temp.upload(p_now timestamptz) returns jsonb language sql as
  $$ select public.photo_upload_start(pg_temp.h('fam'), pg_temp.h('ip'), pg_temp.h('tel'), jsonb_build_object(
       'kind', 'photo', 'mime', 'image/jpeg', 'bytes', 1000, 'fingerprint', repeat('a', 64)), p_now) $$;
select public.photo_identify_guest(pg_temp.h('fam'), pg_temp.h('ip'), pg_temp.h('tel'),
  'fc000000-0000-4000-8000-0000000000a1', true, '2027-03-20 12:00 Europe/Rome');

-- 2027-03-20: date + 30 = 04-19 (summer time starts on 03-28), date + 1 year = 2028-03-20
select is(private.rsvp_expires_on(:'w_wedding'::uuid), date '2028-03-20', 'the link: date + 1 year');
select is((select row(opens_on, closes_on)::text from private.photo_window(:'w_wedding'::uuid)), '(2027-03-19,2027-04-19)',
  'uploads: still date - 1 to date + 30');
select is(pg_temp.page('2027-04-19 23:59:59 Europe/Rome') -> 'deadline', 'null'::jsonb, 'day 30 without a deadline: nothing announced');
select is(pg_temp.submit('2027-04-19 23:59:59 Europe/Rome') ->> 'ok', 'true', 'day 30: answers accepted');
select is(pg_temp.page('2027-04-19 23:59:59 Europe/Rome') -> 'gifts' -> 'items' -> 0 ->> 'name', 'Regalo Finto', 'day 30: the list');
select is(pg_temp.gift('reserve', '2027-04-19 23:59:59 Europe/Rome') ->> 'outcome', 'reserved', 'day 30: a choice');
select is(pg_temp.photos('2027-04-19 23:59:59 Europe/Rome') ->> 'state', 'open', 'day 30: uploads open');
select is(pg_temp.page('2027-04-20 00:00:00 Europe/Rome') -> 'deadline', '{"on": "2027-04-19", "closed": true}'::jsonb,
  'day 31: closed, and the day is said even without a deadline');
select is(pg_temp.submit('2027-04-20 00:00:00 Europe/Rome') - 'people', '{"ok": false, "closed": true, "deadline": {"on": "2027-04-19", "closed": true}}'::jsonb,
  'day 31: the answer is refused as closed, deadline.on never null');
select is(pg_temp.page('2027-04-20 00:00:00 Europe/Rome') -> 'gifts', 'null'::jsonb, 'day 31: no list');
select is(pg_temp.gift('cancel', '2027-04-20 00:00:00 Europe/Rome'), '{"ok": true, "outcome": "list_off", "gifts": null}'::jsonb,
  'day 31: no choice, not even a cancel');
select is((select count(*)::int from public.gift_reservations where wedding_id = :'w_wedding'::uuid), 1, 'the choice made stays');
select is(pg_temp.photos('2027-04-20 00:00:00 Europe/Rome') ->> 'state', 'closed', 'day 31: uploads closed');
select is(pg_temp.upload('2027-04-20 00:00:00 Europe/Rome') ->> 'reason', 'closed', 'day 31: no new upload');
select is(pg_temp.page('2028-03-20 23:59:59 Europe/Rome') ->> 'ok', 'true', 'date + 1 year: the link works');
select is(pg_temp.submit('2028-03-20 23:59:59 Europe/Rome') ->> 'closed', 'true', 'a year later answers are still closed');
select is(pg_temp.gift('reserve', '2028-03-20 23:59:59 Europe/Rome') ->> 'outcome', 'list_off', 'and so are the gifts');
select is(pg_temp.photos('2028-03-20 23:59:59 Europe/Rome') ->> 'state', 'closed', 'and the uploads');
select is(pg_temp.page('2028-03-21 00:00:00 Europe/Rome'), '{"ok": false}'::jsonb, 'date + 1 year + 1: neutral');
select is(pg_temp.submit('2028-03-21 00:00:00 Europe/Rome'), '{"ok": false}'::jsonb, 'for the answers too');
select is(pg_temp.gift('reserve', '2028-03-21 00:00:00 Europe/Rome'), '{"ok": false}'::jsonb, 'for the gifts too');
select is(pg_temp.photos('2028-03-21 00:00:00 Europe/Rome'), '{"ok": false}'::jsonb, 'for the photos too');

-- with a deadline: the first of the two days
insert into public.rsvp_settings (wedding_id, responses_until) values (:'w_wedding'::uuid, date '2027-03-28');
select is(pg_temp.page('2027-03-28 21:59:59+00') -> 'deadline', '{"on": "2027-03-28", "closed": false}'::jsonb,
  'deadline on the day summer time starts: open at 23:59:59 Rome');
select is(pg_temp.page('2027-03-28 22:00:00+00') -> 'deadline', '{"on": "2027-03-28", "closed": true}'::jsonb, 'closed at midnight');
select is(pg_temp.submit('2027-03-28 22:00:00+00') -> 'deadline', '{"on": "2027-03-28", "closed": true}'::jsonb, 'the refusal says it');
update public.rsvp_settings set responses_until = date '2027-06-01' where wedding_id = :'w_wedding'::uuid;
select is(pg_temp.page('2027-04-01 12:00 Europe/Rome') -> 'deadline', '{"on": "2027-04-19", "closed": false}'::jsonb,
  'a deadline after date + 30: date + 30 is announced');
select is(pg_temp.page('2027-04-20 00:00 Europe/Rome') -> 'deadline', '{"on": "2027-04-19", "closed": true}'::jsonb, 'and it closes there');
select is(pg_temp.submit('2027-05-01 12:00 Europe/Rome') ->> 'closed', 'true', 'no answer after it');
delete from public.rsvp_settings where wedding_id = :'w_wedding'::uuid;

-- the gallery follows "Chi le vede", and is now reached from the link too
update public.photo_settings set gallery = true, guests_until = date '2027-07-01' where wedding_id = :'w_wedding'::uuid;
select is(pg_temp.photos('2027-07-01 23:59 Europe/Rome') -> 'gallery', '{"last_day": "2027-07-01"}'::jsonb, 'gallery until the chosen day');
select ok(not pg_temp.photos('2027-07-02 00:00 Europe/Rome') ? 'gallery', 'and not after, though the link lives');
update public.photo_settings set guests_until = null where wedding_id = :'w_wedding'::uuid;
select ok(not pg_temp.photos('2027-04-20 00:00 Europe/Rome') ? 'gallery', 'no chosen day: the gallery ends on day 30');

-- 2027-10-05: day 30 (11-04) is after the end of summer time
select pg_temp.set_date(:'w_founder'::uuid, :'w_wedding'::uuid, date '2027-10-05');
select is(pg_temp.page('2027-11-04 22:59:59+00') -> 'deadline', 'null'::jsonb, 'day 30 after DST: open at 23:59:59 Rome');
select is(pg_temp.page('2027-11-04 23:00:00+00') -> 'deadline', '{"on": "2027-11-04", "closed": true}'::jsonb, 'closed at midnight');
select is(pg_temp.page('2028-10-05 21:59:59+00') ->> 'ok', 'true', 'one year later, last second');
select is(pg_temp.page('2028-10-05 22:00:00+00'), '{"ok": false}'::jsonb, 'then neutral');

-- 29 February
select pg_temp.set_date(:'w_founder'::uuid, :'w_wedding'::uuid, date '2028-02-29');
select is(private.rsvp_expires_on(:'w_wedding'::uuid), date '2029-02-28', '29 February: the link ends on 28 February');
select is(private.rsvp_answers_end(:'w_wedding'::uuid), date '2028-03-30', '29 February: day 30');
select is((select row(opens_on, closes_on)::text from private.photo_window(:'w_wedding'::uuid)), '(2028-02-28,2028-03-30)', 'uploads');
select is(pg_temp.page('2029-02-28 23:59:59 Europe/Rome') ->> 'ok', 'true', '29 February: last second');
select is(pg_temp.page('2029-03-01 00:00:00 Europe/Rome'), '{"ok": false}'::jsonb, '29 February: then neutral');
select is(private.rsvp_answers_end(:'o_wedding'::uuid), null, 'no date: no stop');
select is(private.rsvp_deadline_closed(:'o_wedding'::uuid, '2040-01-01'), false, 'no date and no deadline: never closed');

-- ===== Writing a part ===========================================================================
select pg_temp.set_date(:'w_founder'::uuid, :'w_wedding'::uuid, private.rome_today() + 200);
create function pg_temp.save(p_part text, p_version int, p_fields jsonb) returns jsonb language sql as
  $$ select public.wedding_page_save(p_part, p_version, p_fields) $$;
create function pg_temp.info() returns jsonb language sql as $$ select public.rsvp_info(pg_temp.h('fam')) -> 'info' $$;
create function pg_temp.why(p_sql text) returns text language plpgsql as $$
declare v_code text; v_message text; v_detail text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_code = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  return v_code || ' ' || v_message || coalesce(' ' || nullif(v_detail, ''), '');
end $$;
create function pg_temp.refused(p_part text, p_fields text) returns text language sql as
  $$ select pg_temp.why(format('select public.wedding_page_save(%L, coalesce((select version from public.wedding_page_parts where part = %L), 0), %L::jsonb)',
       p_part, p_part, p_fields)) $$;

select tests.login_service();
select is(public.rsvp_info(pg_temp.h('fam')), '{"ok": true, "info": {"cover": null, "place": null, "story": null, "dress": null}}'::jsonb,
  'nothing written: every key null');
select is(public.rsvp_info(pg_temp.h('boh')), '{"ok": false}'::jsonb, 'unknown link');
:su

select tests.login(:'w_founder'::uuid);
select is(pg_temp.save('story', 0, '{"body": "  Ci siamo conosciuti a Fiesole.\r\nPoi il resto.  \n"}') - '{id,created_at,updated_at,created_by,updated_by,wedding_id}'::text[],
  '{"part": "story", "visible": false, "version": 1, "body": "Ci siamo conosciuti a Fiesole.\nPoi il resto.", "note": null, "lat": null, "lon": null, "place_option_id": null, "colours": null}'::jsonb,
  'the row without the map, trimmed, born off');
select is(pg_temp.why($$select public.wedding_page_save('story', 0, '{"body": "x"}')$$), 'P0001 changed_elsewhere', 'a stale version');
select is(pg_temp.why($$select public.wedding_page_save('dress', 3, '{}')$$), 'P0001 changed_elsewhere', 'a version of a row that is not there');
select is(pg_temp.why($$select public.wedding_page_save('dress', null, '{}')$$), 'P0001 changed_elsewhere', 'no version');
select is(pg_temp.save('dress', 0, '{"colours": [{"name": "Papavero", "hex": "#A62D02"}]}') ->> 'version', '1',
  'another part keeps its own version');
select is(pg_temp.save('story', 1, '{}') ->> 'body', E'Ci siamo conosciuti a Fiesole.\nPoi il resto.', 'a key absent is unchanged');

select is(pg_temp.refused(c.part, c.fields), 'P0001 invalid_field ' || c.key, 'refused: ' || c.why)
from (values
  ('unknown part', 'music', '{}', 'part'),
  ('not an object', 'story', '[]', 'fields'),
  ('unknown key', 'story', '{"title": "x"}', 'title'),
  ('a key of another part', 'story', '{"note": "x"}', 'note'),
  ('the cover has no text', 'cover', '{"body": "x"}', 'body'),
  ('a number as text', 'story', '{"body": 4}', 'body'),
  ('story of 2001', 'story', format('{"body": "%s"}', repeat('a', 2001)), 'body'),
  ('story with a tab', 'story', '{"body": "a\tb"}', 'body'),
  ('story with a direction override', 'story', '{"body": "a\u202eb"}', 'body'),
  ('dress of 501', 'dress', format('{"body": "%s"}', repeat('a', 501)), 'body'),
  ('address on two lines', 'place', '{"body": "a\nb"}', 'body'),
  ('address of 201', 'place', format('{"body": "%s"}', repeat('a', 201)), 'body'),
  ('note of 301', 'place', format('{"note": "%s"}', repeat('a', 301)), 'note'),
  ('latitude alone', 'place', '{"lat": 43.8}', 'lon'),
  ('longitude alone', 'place', '{"lon": 11.3}', 'lat'),
  ('latitude too big', 'place', '{"lat": 1e20, "lon": 11}', 'lat'),
  ('longitude too big', 'place', '{"lat": 43, "lon": -181}', 'lon'),
  ('latitude as text', 'place', '{"lat": "43", "lon": 11}', 'lat'),
  ('map without the point', 'place', '{"map": {"v": 1}}', 'map'),
  ('map not an object', 'place', '{"lat": 43, "lon": 11, "map": [1]}', 'map'),
  ('map too big', 'place', format('{"lat": 43, "lon": 11, "map": {"x": "%s"}}', repeat('a', 60000)), 'map'),
  ('seven colours', 'dress', '{"colours": [' || repeat('{"name":"a","hex":"#000000"},', 6) || '{"name":"a","hex":"#000000"}]}', 'colours'),
  ('colour without a name', 'dress', '{"colours": [{"hex": "#000000"}]}', 'colours'),
  ('colour name of 25', 'dress', format('{"colours": [{"name": "%s", "hex": "#000000"}]}', repeat('a', 25)), 'colours'),
  ('not a hex colour', 'dress', '{"colours": [{"name": "a", "hex": "red"}]}', 'colours'),
  ('a third key in a colour', 'dress', '{"colours": [{"name": "a", "hex": "#000000", "x": 1}]}', 'colours'),
  ('colours not an array', 'dress', '{"colours": {}}', 'colours')
) as c(why, part, fields, key);

-- the chosen location the form showed (review of follow-up 9)
select is(pg_temp.refused('place', '{"body": "Via di prova 1", "location": "00000000-0000-4000-8000-000000000000"}'),
  'P0001 changed_elsewhere', 'a location that is not the chosen one');
select is(pg_temp.refused('place', '{"location": 4}'), 'P0001 invalid_field location', 'a location that is not an id');
select is(pg_temp.refused('story', '{"location": null}'), 'P0001 invalid_field location', 'only the place takes it');
select is((select count(*)::int from public.wedding_page_parts where part = 'place'), 0, 'refused: nothing written');

-- show, hide, empty
select is(pg_temp.why($$select public.wedding_page_show('place', true)$$), 'P0001 nothing_to_show', 'an empty part cannot be shown');
select is(pg_temp.why($$select public.wedding_page_show('cover', true)$$), 'P0001 nothing_to_show', 'a cover without its photo');
select is(pg_temp.why($$select public.wedding_page_show('story', null)$$), 'P0001 invalid_field visible', 'an explicit value');
select is(public.wedding_page_show('story', true), '{"part": "story", "visible": true}'::jsonb, 'switched on');
select is(public.wedding_page_show('story', true), '{"part": "story", "visible": true}'::jsonb, 'again: idempotent');
select is((select row(visible, version)::text from public.wedding_page_parts where part = 'story'), '(t,2)',
  'showing does not bump the version of the texts');
select is(public.wedding_page_show('place', false), '{"part": "place", "visible": false}'::jsonb, 'hiding what is not there');
select is((select count(*)::int from public.wedding_page_parts where part = 'place'), 0, 'writes nothing');
select public.wedding_page_show('dress', true);
select is(pg_temp.save('dress', 1, '{"body": "Elegante"}') ->> 'visible', 'true', 'saving keeps it on');
select is(pg_temp.save('dress', 2, '{"body": " ", "colours": []}') - '{id,created_at,updated_at,created_by,updated_by,wedding_id}'::text[],
  '{"part": "dress", "visible": false, "version": 3, "body": null, "note": null, "lat": null, "lon": null, "place_option_id": null, "colours": null}'::jsonb,
  'saved empty: emptied and off');
select pg_temp.save('dress', 3, '{"colours": [{"name": "Papavero", "hex": "#A62D02"}]}');
select public.wedding_page_show('dress', true);
:su

select tests.login_service();
select is(pg_temp.info(), jsonb_build_object('cover', null, 'place', null,
  'story', jsonb_build_object('text', E'Ci siamo conosciuti a Fiesole.\nPoi il resto.', 'photo', null),
  'dress', '{"text": "", "colours": [{"name": "Papavero", "hex": "#A62D02"}]}'::jsonb), 'only the parts switched on');
:su

-- ===== The place and the chosen location (rule 10) ==============================================
select d.id as ld from public.decisions d where d.wedding_id = :'w_wedding'::uuid and d.key = 'location' \gset
insert into public.decision_options (decision_id, wedding_id, title) values (:'ld'::uuid, :'w_wedding'::uuid, 'Villa dei Cipressi') returning id as l1 \gset
insert into public.decision_options (decision_id, wedding_id, title) values (:'ld'::uuid, :'w_wedding'::uuid, 'Casale Finto') returning id as l2 \gset
select tests.login(:'w_founder'::uuid);
select is(pg_temp.save('place', 0, '{"body": "Via Finta 1, Fiesole", "note": "Parcheggio dietro", "lat": 43.80691234, "lon": 11.2928, "map": {"v": 1}}')
  - '{id,created_at,updated_at,created_by,updated_by,wedding_id}'::text[],
  '{"part": "place", "visible": false, "version": 1, "body": "Via Finta 1, Fiesole", "note": "Parcheggio dietro", "lat": 43.806912, "lon": 11.2928, "place_option_id": null, "colours": null}'::jsonb,
  'the point to six decimals, the map not returned');
select public.wedding_page_show('place', true);
select is((select public.place_confirmed(p) from public.wedding_page_parts p where p.part = 'place'), true, 'no location then, none now');
select is((select public.place_confirmed(p) from public.wedding_page_parts p where p.part = 'story'), null, 'only the place has it');
:su
select tests.login_service();
select is(pg_temp.info() -> 'place', '{"address": "Via Finta 1, Fiesole", "note": "Parcheggio dietro", "lat": 43.806912, "lon": 11.2928, "map": {"v": 1}}'::jsonb, 'shown');
:su
select pg_temp.fnd(:'w_founder'::uuid, format('select public.choose_option(%L, %L)', :'ld', :'l1'));
select tests.login_service();
select is(pg_temp.info() -> 'place', 'null'::jsonb, 'a location chosen after the save: the old address and map are gone');
:su
select tests.login(:'w_founder'::uuid);
select is((select row(public.place_confirmed(p), p.visible)::text from public.wedding_page_parts p where p.part = 'place'), '(f,t)',
  'the couple reads that it needs confirming; the switch is as they left it');
-- a form opened before the change still says "no location": it confirms nothing
select is(pg_temp.why($$select public.wedding_page_save('place', 1, '{"body": "Via Nuova 2", "location": null}')$$),
  'P0001 changed_elsewhere', 'the location of the form is no longer the chosen one');
select is((select row(body, public.place_confirmed(p))::text from public.wedding_page_parts p where p.part = 'place'),
  '("Via Finta 1, Fiesole",f)', 'nothing written');
select is(pg_temp.save('place', 1, jsonb_build_object('location', :'l1')) ->> 'place_option_id', :'l1',
  'saving again, for the location on screen, confirms it');
select is((select public.place_confirmed(p) from public.wedding_page_parts p where p.part = 'place'), true, 'confirmed');
:su
select tests.login_service();
select is(pg_temp.info() -> 'place' ->> 'address', 'Via Finta 1, Fiesole', 'shown again');
:su
select pg_temp.fnd(:'w_founder'::uuid, format($q$select public.reopen_decision(%L, 'cambio')$q$, :'ld'));
select tests.login_service();
select is(pg_temp.info() -> 'place', 'null'::jsonb, 'the location removed: gone');
:su
select pg_temp.fnd(:'w_founder'::uuid, format('select public.choose_option(%L, %L)', :'ld', :'l2'));
select tests.login_service();
select is(pg_temp.info() -> 'place', 'null'::jsonb, 'another one chosen: still gone');
:su
select tests.login(:'w_founder'::uuid);
select is(pg_temp.save('place', 2, '{"lat": null, "lon": null}') -> 'lat', 'null'::jsonb, 'the point removed');
:su
select is((select map from public.wedding_page_parts where wedding_id = :'w_wedding'::uuid and part = 'place'), null,
  'the drawing goes with its point');
select tests.login_service();
select is(pg_temp.info() -> 'place', '{"address": "Via Finta 1, Fiesole", "note": "Parcheggio dietro", "lat": null, "lon": null, "map": null}'::jsonb,
  'confirmed for the new one, address only');
:su

-- ===== Photos ===================================================================================
create function pg_temp.jpg(p_bytes int) returns text language sql as
  $$ select replace(encode('\xffd8ff'::bytea || decode(repeat('00', p_bytes - 3), 'hex'), 'base64'), E'\n', '') $$;
create function pg_temp.img(p_large text, p_small text, p_w int default 100, p_h int default 50, p_slot text default 'cover', p_v int default 0)
returns text language sql as
  $$ select pg_temp.why(format('select public.wedding_page_image_save(%L, %s, %L, %L, %s, %s)',
       p_slot, p_v, p_large, p_small, coalesce(p_w::text, 'null'), coalesce(p_h::text, 'null'))) $$;

select tests.login(:'w_founder'::uuid);
select is(pg_temp.img(c.large, c.small, c.w, c.h, c.slot), 'P0001 invalid_field ' || c.key, 'photo refused: ' || c.why)
from (values
  ('unknown slot', 'dress', pg_temp.jpg(10), pg_temp.jpg(10), 1, 1, 'slot'),
  ('not a JPEG', 'cover', encode('\x89504e470000'::bytea, 'base64'), pg_temp.jpg(10), 1, 1, 'large'),
  ('not base64', 'cover', '%%%', pg_temp.jpg(10), 1, 1, 'large'),
  ('large of 600001', 'cover', pg_temp.jpg(600001), pg_temp.jpg(10), 1, 1, 'large'),
  ('small of 250001', 'cover', pg_temp.jpg(10), pg_temp.jpg(250001), 1, 1, 'small'),
  ('small not a JPEG', 'cover', pg_temp.jpg(10), '', 1, 1, 'small'),
  ('too wide', 'cover', pg_temp.jpg(10), pg_temp.jpg(10), 2001, 1, 'width'),
  ('no height', 'cover', pg_temp.jpg(10), pg_temp.jpg(10), 1, 0, 'height')
) as c(why, slot, large, small, w, h, key);
select is(pg_temp.img(pg_temp.jpg(600000), pg_temp.jpg(250000), 2000, 2000, 'story'), 'ok', 'the largest photo');
select public.wedding_page_image_save('cover', 0, pg_temp.jpg(10), pg_temp.jpg(5), 2000, 1333) as saved \gset
select is(pg_temp.keys(:'saved'::jsonb), array['slot', 'stamp', 'version']::text[], 'returns slot, version, stamp');
select ok((:'saved'::jsonb ->> 'stamp') ~ '^[0-9a-f]{8}$', 'a stamp of 8 hex digits');
select (:'saved'::jsonb ->> 'stamp') as stamp \gset
select is(pg_temp.img(pg_temp.jpg(10), pg_temp.jpg(5)), 'P0001 changed_elsewhere', 'a photo is there: version 0 is stale');
select is(public.wedding_page_image_read('cover', 'large', :'stamp'), pg_temp.jpg(10), 'the couple reads the large one');
select is(public.wedding_page_image_read('cover', 'small', :'stamp'), pg_temp.jpg(5), 'and the small one');
select is(public.wedding_page_image_read('cover', 'large', '00000000'), null, 'another stamp: nothing');
select is(public.wedding_page_image_read('cover', 'huge', :'stamp'), null, 'another size: nothing');
select is(length(public.wedding_page_image_read('story', 'large', (select stamp from public.wedding_page_images where slot = 'story'))),
  800000, 'base64 without line breaks');
select throws_ok($$select large from public.wedding_page_images$$, '42501', null, 'the bytes are not selectable');
select public.wedding_page_show('cover', true);
:su

select tests.login_service();
select is(pg_temp.info() -> 'cover', jsonb_build_object('stamp', :'stamp', 'w', 2000, 'h', 1333), 'the cover');
select is(pg_temp.info() -> 'story' -> 'photo' ->> 'w', '2000', 'the photo of the story');
create function pg_temp.image(p_slot text, p_stamp text, p_link text default 'fam', p_size text default 'small') returns jsonb
language sql as $$ select public.rsvp_info_image(pg_temp.h(p_link), pg_temp.h('ip-img'), p_slot, p_size, p_stamp) $$;
select is(pg_temp.image('cover', :'stamp'), jsonb_build_object('ok', true, 'data', pg_temp.jpg(5)), 'a guest reads it');
select is(pg_temp.image('cover', '00000000'), '{"ok": true, "data": null}'::jsonb, 'an old stamp');
select is(pg_temp.image('cover', :'stamp', 'boh'), '{"ok": false}'::jsonb, 'a wrong link');
:su
select is((select failed_count from private.rsvp_attempts where key_hash = pg_temp.h('ip-img')), 1, 'counts as in rsvp_page');
select tests.login(:'w_founder'::uuid);
select public.wedding_page_show('cover', false);
select public.wedding_page_show('story', false);
:su
select stamp as story_stamp from public.wedding_page_images where wedding_id = :'w_wedding'::uuid and slot = 'story' \gset
select tests.login_service();
select is(pg_temp.image('cover', :'stamp'), '{"ok": true, "data": null}'::jsonb, 'cover off: not downloadable');
select is(pg_temp.image('story', :'story_stamp'), '{"ok": true, "data": null}'::jsonb, 'story off: nor its photo');
:su
select tests.login(:'w_founder'::uuid);
select public.wedding_page_show('story', true);
select public.wedding_page_show('cover', true);
select is(pg_temp.why($$select public.wedding_page_image_remove('cover', 0)$$), 'P0001 changed_elsewhere', 'remove: stale version');
select is(public.wedding_page_image_remove('cover', 1), '{"slot": "cover"}'::jsonb, 'removed');
select is((select visible from public.wedding_page_parts where part = 'cover'), false, 'without its photo the cover is off');
select is(pg_temp.why($$select public.wedding_page_image_remove('cover', 1)$$), 'P0001 changed_elsewhere', 'already removed');
select public.wedding_page_image_remove('story', 1);
select is((select visible from public.wedding_page_parts where part = 'story'), true, 'the story stays without its photo');
:su
select tests.login_service();
select is(pg_temp.image('cover', :'stamp'), '{"ok": true, "data": null}'::jsonb, 'removed: not downloadable');
:su

-- nothing about where and who in the audit
select is((select count(*)::int from public.audit_log where table_name like 'wedding\_page\_%'
  and (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~* 'fiesole|parcheggio|papavero|43\.8|11\.29|ffd8ff|"(body|note|lat|lon|map|colours|large|small)"'), 0,
  'texts, point, drawing, colours and photos never reach audit_log');
select cmp_ok((select count(*)::int from public.audit_log where table_name like 'wedding\_page\_%'), '>', 5, 'but the changes do');

-- ===== Who may ==================================================================================
create function pg_temp.writes() returns text language sql as $$
  select string_agg(distinct pg_temp.why(q), ' | ') from unnest(array[
    $q$select public.wedding_page_save('story', 0, '{}')$q$, $q$select public.wedding_page_show('story', false)$q$,
    $q$select public.wedding_page_image_save('cover', 0, '', '', 1, 1)$q$, $q$select public.wedding_page_image_remove('cover', 0)$q$,
    $q$select public.map_take('draw')$q$]) q $$;

select tests.login(:'o_founder'::uuid);
select is((select count(*)::int from public.wedding_page_parts), 0, 'another wedding reads nothing');
select is((select public.wedding_page_image_read('cover', 'large', :'stamp')), null, 'nor a photo with its stamp');
:su
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.wedding_page_parts), 0, 'no permission: reads nothing');
select is(pg_temp.writes(), '42501 forbidden', 'and writes nothing');
select throws_ok($$select public.wedding_page_image_read('cover', 'large', '00000000')$$, '42501', null, 'nor a photo');
select is((select public.place_confirmed(row(gen_random_uuid(), :'w_wedding'::uuid, 'place', false, null, null, null, null, null, null, null, 1, now(), null, now(), null)::public.wedding_page_parts)),
  null, 'a made-up row tells nothing');
:su
insert into private.role_permissions (role, area, action) values ('family', 'guests', 'read');
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.wedding_page_parts), 4, 'read only: reads');
select lives_ok($$select public.wedding_page_image_read('cover', 'large', '00000000')$$, 'read only: may ask a photo');
select is(pg_temp.writes(), '42501 forbidden', 'read only: cannot write');
select throws_ok($$update public.wedding_page_parts set visible = true$$, '42501', null, 'no direct write');
:su
select tests.login(:'w_founder'::uuid);
select throws_ok($$insert into public.wedding_page_parts (wedding_id, part) select id, 'cover' from public.weddings$$, '42501', null,
  'not even the couple writes directly');
select throws_ok($$delete from public.wedding_page_images$$, '42501', null, 'nor deletes');
select throws_ok($$select public.rsvp_info('\x00')$$, '42501', null, 'a signed-in user has no public read');
select throws_ok($$select public.rsvp_info_image('\x00', null, 'cover', 'small', 'x')$$, '42501', null, 'nor public photo');
:su
select tests.login_anon();
select throws_ok(q, '42501', null, 'anon: ' || q) from unnest(array[
  'select count(*) from public.wedding_page_parts', 'select count(*) from public.wedding_page_images',
  $q$select public.wedding_page_save('story', 0, '{}')$q$, $q$select public.map_take('draw')$q$,
  $q$select public.wedding_page_image_read('cover', 'small', 'x')$q$, $q$select public.rsvp_info('\x00')$q$]) q;
:su
select tests.login_service();
select throws_ok(q, '42501', null, 'the secret key: ' || q) from unnest(array[
  'select count(*) from public.wedding_page_parts', 'select count(*) from public.wedding_page_images',
  $q$select public.wedding_page_save('story', 0, '{}')$q$, $q$select public.wedding_page_image_read('cover', 'small', 'x')$q$]) q;
:su

-- ===== Limits of the map services ===============================================================
create function pg_temp.take(p_kind text) returns jsonb language sql as $$ select public.map_take(p_kind) $$;
create function pg_temp.fill(p_n int, p_w uuid, p_kind text) returns void language sql as
  $$ insert into private.map_lookups (at, wedding_id, kind)
     select now() - interval '1 hour', coalesce(p_w, gen_random_uuid()), p_kind from generate_series(1, p_n) $$;
insert into private.map_lookups (at, wedding_id, kind) values (now() - interval '3 days', :'w_wedding'::uuid, 'search');
select tests.login(:'w_founder'::uuid);
select is(pg_temp.why($$select public.map_take('tiles')$$), 'P0001 invalid_field kind', 'two kinds only');
select is(pg_temp.take('search'), '{"ok": true, "wait_ms": 0}'::jsonb, 'the first search goes at once');
select cmp_ok((pg_temp.take('search') ->> 'wait_ms')::int, '>', 800, 'the second waits for its slot');
:su
select tests.login(:'o_founder'::uuid);
select cmp_ok((pg_temp.take('search') ->> 'wait_ms')::int, '>', 1800, 'one queue for the whole app');
select pg_temp.take('search'), pg_temp.take('search');
select pg_temp.take('search');
select is(pg_temp.take('search'), '{"ok": false, "reason": "limit"}'::jsonb, 'too long a queue is refused');
:su
select is((select count(*)::int from private.map_lookups where at < now() - interval '2 days'), 0, 'old rows go');
delete from private.map_lookups;
select pg_temp.fill(29, :'w_wedding'::uuid, 'search');
select tests.login(:'w_founder'::uuid);
select is(pg_temp.take('search') ->> 'ok', 'true', 'the 30th search of the day');
select is(pg_temp.take('search'), '{"ok": false, "reason": "limit"}'::jsonb, 'not the 31st');
select is(pg_temp.take('draw'), '{"ok": true, "wait_ms": 0}'::jsonb, 'drawing is counted apart, and never waits');
:su
select pg_temp.fill(19, :'w_wedding'::uuid, 'draw');
select tests.login(:'w_founder'::uuid);
select is(pg_temp.take('draw'), '{"ok": false, "reason": "limit"}'::jsonb, '20 drawings a day');
:su
select tests.login(:'o_founder'::uuid);
select is(pg_temp.take('draw') ->> 'ok', 'true', 'per wedding');
:su
select pg_temp.fill(70, null, 'search');
select tests.login(:'o_founder'::uuid);
select is(pg_temp.take('search'), '{"ok": false, "reason": "limit"}'::jsonb, '100 searches a day in all');
:su

select * from finish();
rollback;
