-- FEAT-2026-037 / T1: the programme of the day (AC2, AC3, AC5-AC7, BR1-BR3, BR7, BR10, BR11). All data is FAKE.
-- One transaction, rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(82);

select * from tests.make_wedding('prg1') \gset w_
select * from tests.make_wedding('prg2') \gset o_
select tests.make_user('prg1.family@example.test') as fam \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w_wedding'::uuid, :'fam'::uuid, 'family');

-- Three groups with one link each: both kinds (Marta, Mario), only who is invited to everything, only party.
insert into public.guest_groups (id, wedding_id, name) values
  ('fb000000-0000-4000-8000-000000000001', :'w_wedding'::uuid, 'Misto'),
  ('fb000000-0000-4000-8000-000000000002', :'w_wedding'::uuid, 'Tutto'),
  ('fb000000-0000-4000-8000-000000000003', :'w_wedding'::uuid, 'Party');
insert into public.guests (id, wedding_id, first_name, group_id, party_only) values
  ('fb000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'Marta', 'fb000000-0000-4000-8000-000000000001', false),
  ('fb000000-0000-4000-8000-0000000000a2', :'w_wedding'::uuid, 'Mario', 'fb000000-0000-4000-8000-000000000001', true),
  ('fb000000-0000-4000-8000-0000000000a3', :'w_wedding'::uuid, 'Anna', 'fb000000-0000-4000-8000-000000000002', false),
  ('fb000000-0000-4000-8000-0000000000a4', :'w_wedding'::uuid, 'Piero', 'fb000000-0000-4000-8000-000000000003', true);
insert into public.rsvp_links (id, wedding_id, group_id, token_hash)
  select gen_random_uuid(), :'w_wedding'::uuid, g.id,extensions.digest('prg-' || lower(g.name), 'sha256')
  from public.guest_groups g where g.wedding_id = :'w_wedding'::uuid;

create function pg_temp.page(p_link text, p_now timestamptz default null) returns jsonb language sql volatile as
  $$ select public.rsvp_programme(extensions.digest('prg-' || p_link, 'sha256'), p_now) $$;
create function pg_temp.titles(p_link text) returns text language sql volatile as
  $$ select string_agg(m ->> 'title', ',' order by n)
     from jsonb_array_elements(pg_temp.page(p_link) -> 'programme' -> 'moments') with ordinality as x(m, n) $$;
create function pg_temp.fors(p_link text) returns text language sql volatile as
  $$ select string_agg(coalesce(m ->> 'for', '-'), ',' order by n)
     from jsonb_array_elements(pg_temp.page(p_link) -> 'programme' -> 'moments') with ordinality as x(m, n) $$;
-- the answers, written as the public submit does (no auth.uid = guest)
create function pg_temp.answer(p_who text, p_status text) returns void language sql volatile as
  $$ insert into public.rsvp_responses (id, wedding_id, status)
     select id, wedding_id, p_status from public.guests where first_name = p_who and id::text like 'fb000000-%'
     on conflict (id) do update set status = excluded.status $$;

-- ===== Writing: the couple, area guests ==========================================================
select tests.login(:'w_founder'::uuid);
select lives_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title, audience, place, note)
  values (%L, '16:30', 'Cerimonia Finta', 'wedding', 'Chiesa Finta', E'Riga uno\nRiga due')$$, :'w_wedding'), 'a partner adds a moment');
select lives_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title) values (%L, '18:00', 'Aperitivo')$$,
  :'w_wedding'), 'place, note and audience are optional');
select is((select audience from public.programme_moments where title = 'Aperitivo'), 'wedding', 'AC3: a new one is for the wedding only');
select throws_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title) values (%L, '18:00', 'X')$$,
  :'o_wedding'), '42501', null, 'not into another wedding');
select throws_ok($$delete from public.programme_moments$$, '42501', null, 'no hard delete');
select throws_ok($$update public.programme_moments set version = 9$$, '42501', null, 'version is not writable');
select throws_ok(format($$insert into public.programme_settings (wedding_id, visible) values (%L, true)$$, :'w_wedding'),
  '42501', null, 'the switch is not written directly');

-- BR7: the limits of each column
select throws_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title, audience, place, note)
  values (%L, %L, %L, %L, %L, %L)$$, :'w_wedding', c.at, c.title, c.audience, c.place, c.note), '23514', null, 'refused: ' || c.why)
from (values
  ('24:00', '24:00', 'T', 'all', null, null),
  ('seconds', '16:00:30', 'T', 'all', null, null),
  ('blank title', '16:00', '   ', 'all', null, null),
  ('title of 81', '16:00', repeat('a', 81), 'all', null, null),
  ('title on two lines', '16:00', E'a\nb', 'all', null, null),
  ('title with a line separator', '16:00', U&'a\2028b', 'all', null, null),
  ('title with a direction override', '16:00', U&'a\202Eb', 'all', null, null),
  ('unknown audience', '16:00', 'T', 'family', null, null),
  ('blank place', '16:00', 'T', 'all', '  ', null),
  ('place of 121', '16:00', 'T', 'all', repeat('a', 121), null),
  ('place with a tab', '16:00', 'T', 'all', E'a\tb', null),
  ('blank note', '16:00', 'T', 'all', null, E' \n '),
  ('note of 301', '16:00', 'T', 'all', null, repeat('a', 301)),
  ('note with a control character', '16:00', 'T', 'all', null, E'a\u0007b'),
  ('note with a direction mark', '16:00', 'T', 'all', null, U&'a\200Fb')
) as c(why, at, title, audience, place, note);
select throws_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title, deleted_at)
  values (%L, '10:00', 'T', now())$$, :'w_wedding'), '42501', null, 'deleted_at is not insertable');
select lives_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title, place, note)
  values (%L, '10:00', repeat('a', 80), repeat('b', 120), repeat('c', 300))$$, :'w_wedding'), 'the longest texts are accepted');
select lives_ok($$update public.programme_moments set deleted_at = now() where starts_at = '10:00'$$, 'soft delete');
:su

-- ===== Outsiders, read only, anon ================================================================
select tests.login(:'o_founder'::uuid);
select is((select count(*)::int from public.programme_moments), 0, 'another wedding reads nothing');
select is_empty($$update public.programme_moments set title = 'Rubato' returning 1$$, 'and changes nothing');
select throws_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title) values (%L, '18:00', 'X')$$,
  :'w_wedding'), '42501', null, 'and adds nothing');
:su
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.programme_moments), 0, 'no permission: reads nothing');
select throws_ok($$select public.programme_set_visible(true)$$, '42501', null, 'and cannot show it');
:su
insert into private.role_permissions (role, area, action) values ('family', 'guests', 'read');
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.programme_moments where deleted_at is null), 2, 'read only: reads');
select throws_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title) values (%L, '18:00', 'X')$$,
  :'w_wedding'), '42501', null, 'read only: cannot add');
select is_empty($$update public.programme_moments set title = 'Rubato' returning 1$$, 'read only: cannot change');
select throws_ok($$select public.programme_set_visible(true)$$, '42501', null, 'read only: cannot show it');
:su
select tests.login_anon();
select throws_ok($$select count(*) from public.programme_moments$$, '42501', null, 'anon: no moments');
select throws_ok($$select count(*) from public.programme_settings$$, '42501', null, 'anon: no switch');
select throws_ok($$select public.programme_set_visible(true)$$, '42501', null, 'anon: cannot show it');
select throws_ok($$select public.rsvp_programme('\x00')$$, '42501', null, 'anon: no public read');
:su
select ok(not has_function_privilege('authenticated', 'public.rsvp_programme(bytea,timestamptz)', 'execute'),
  'a signed-in user cannot use the public read');
select ok(not has_table_privilege('service_role', 'public.programme_moments', 'select')
  and not has_table_privilege('service_role', 'public.programme_settings', 'select'), 'the secret key has no table grant');

-- ===== The guests: hidden until shown ============================================================
select pg_temp.answer('Anna', 'yes');
select is(pg_temp.page('tutto'), '{"ok": true, "programme": null}'::jsonb, 'AC5: no row of the switch = hidden');
select tests.login(:'w_founder'::uuid);
select is(public.programme_set_visible(false), '{"visible": false}'::jsonb, 'off');
:su
select is(pg_temp.page('tutto') -> 'programme', 'null'::jsonb, 'AC5: off = hidden');
select tests.login(:'w_founder'::uuid);
select is(public.programme_set_visible(true), '{"visible": true}'::jsonb, 'on');
select is(public.programme_set_visible(true), '{"visible": true}'::jsonb, 'on twice');
select throws_ok($$select public.programme_set_visible(null)$$, 'P0001', 'invalid_value', 'never an implicit value');
:su

select tests.login_service();
select is(public.rsvp_programme(extensions.digest('prg-tutto', 'sha256')) ->> 'ok', 'true', 'the secret key reads it');
:su
select is(pg_temp.page('tutto') -> 'programme', jsonb_build_object('moments', jsonb_build_array(
    jsonb_build_object('starts', '16:30', 'title', 'Cerimonia Finta', 'place', 'Chiesa Finta', 'note', E'Riga uno\nRiga due', 'for', null),
    jsonb_build_object('starts', '18:00', 'title', 'Aperitivo', 'place', null, 'note', null, 'for', null))),
  'exactly these keys, nothing else; deleted moments are gone');

-- ===== AC6, AC7, BR1-BR3: who sees what ==========================================================
select tests.login(:'w_founder'::uuid);
insert into public.programme_moments (wedding_id, starts_at, title, audience) values
  (:'w_wedding'::uuid, '21:00', 'Party', 'all'),
  (:'w_wedding'::uuid, '21:30', 'Ingresso', 'party');
:su
select is(pg_temp.titles('tutto'), 'Cerimonia Finta,Aperitivo,Party', 'invited to everything');
select is(pg_temp.fors('tutto'), '-,-,-', 'one kind of guest: never "for"');
select is(pg_temp.page('party') -> 'programme', 'null'::jsonb, 'AC6: no answer, nothing');
select pg_temp.answer('Piero', 'no');
select is(pg_temp.page('party') -> 'programme', 'null'::jsonb, 'AC6: only no, nothing');
select pg_temp.answer('Piero', 'yes');
select is(pg_temp.titles('party'), 'Party,Ingresso', 'AC7: party only gets party and all');
select is(pg_temp.fors('party'), '-,-', 'AC7: and no sign of the rest');

select is(pg_temp.page('misto') -> 'programme', 'null'::jsonb, 'mixed link, no answers');
select pg_temp.answer('Marta', 'no');
select is(pg_temp.page('misto') -> 'programme', 'null'::jsonb, 'mixed link, one no and no answer');
select pg_temp.answer('Mario', 'yes');
select is(pg_temp.titles('misto'), 'Party,Ingresso', 'BR1: only the party guest said yes');
select is(pg_temp.fors('misto'), '-,party', 'BR2: a link with both kinds says for whom, whoever said yes');
select pg_temp.answer('Marta', 'yes');
select is(pg_temp.titles('misto'), 'Cerimonia Finta,Aperitivo,Party,Ingresso', 'BR2: the union');
select is(pg_temp.fors('misto'), 'wedding,wedding,-,party', 'BR2: for whom, only what is not for all');
select pg_temp.answer('Mario', 'no');
select is(pg_temp.titles('misto'), 'Cerimonia Finta,Aperitivo,Party', 'BR1: a no counts for nothing');
select is(pg_temp.fors('misto'), 'wedding,wedding,-', 'BR2: still for whom, though the party guest said no');
delete from public.rsvp_responses where id = 'fb000000-0000-4000-8000-0000000000a2';
select is(pg_temp.fors('misto'), 'wedding,wedding,-', 'BR2: the same when the party guest has not answered');
select pg_temp.answer('Marta', 'no');
select pg_temp.answer('Mario', 'no');
select is(pg_temp.page('misto') -> 'programme', 'null'::jsonb, 'BR3: a yes changed to no takes it away');

-- BR3: a yes written by the couple counts
select tests.login(:'w_founder'::uuid);
select public.rsvp_set_response('fb000000-0000-4000-8000-0000000000a2', 'yes', '{}', null, (
  select answered_at from public.rsvp_responses where id = 'fb000000-0000-4000-8000-0000000000a2'));
:su
select is((select source from public.rsvp_responses where id = 'fb000000-0000-4000-8000-0000000000a2'), 'couple', 'written by the couple');
select is(pg_temp.titles('misto'), 'Party,Ingresso', 'BR3: and it shows the programme');

-- ===== AC2, BR7: order ===========================================================================
insert into public.programme_moments (id, wedding_id, starts_at, title, audience, created_at) values
  ('fb000000-0000-4000-8000-0000000000c1', :'w_wedding'::uuid, '05:59', 'Alba', 'party', now()),
  ('fb000000-0000-4000-8000-0000000000c2', :'w_wedding'::uuid, '06:00', 'Sveglia', 'party', now()),
  ('fb000000-0000-4000-8000-0000000000c3', :'w_wedding'::uuid, '00:00', 'Mezzanotte', 'party', now()),
  ('fb000000-0000-4000-8000-0000000000c4', :'w_wedding'::uuid, '21:00', 'Scritto dopo', 'party', now() + interval '2 minutes'),
  ('fb000000-0000-4000-8000-0000000000c5', :'w_wedding'::uuid, '21:00', 'Scritto prima', 'party', now() + interval '1 minute');
select is(pg_temp.titles('party'), 'Sveglia,Party,Scritto prima,Scritto dopo,Ingresso,Mezzanotte,Alba',
  'by time, the small hours last, equal times in the order written');
select is(pg_temp.page('party') -> 'programme' -> 'moments' -> 5 ->> 'starts', '00:00', 'starts is HH:MM');

-- ===== BR10: the programme follows the link ======================================================
insert into public.rsvp_settings (wedding_id, responses_until) values (:'w_wedding'::uuid, current_date - 2);
select isnt(pg_temp.page('tutto') -> 'programme', 'null'::jsonb, 'closed answers: still there');
select is(pg_temp.page('nessuno'), '{"ok": false}'::jsonb, 'unknown link');
select is(public.rsvp_programme(null), '{"ok": false}'::jsonb, 'no token');
update public.rsvp_links set revoked_at = now() where token_hash = extensions.digest('prg-party', 'sha256');
select is(pg_temp.page('party'), '{"ok": false}'::jsonb, 'revoked link');

select tests.login(:'w_founder'::uuid);
select public.complete_onboarding(
  jsonb_build_array(jsonb_build_object('kind', 'fixed', 'date_from', (current_date + 200)::text, 'label', 'Settembre')),
  jsonb_build_array(jsonb_build_object('template_key', 'scegli-data-e-location', 'template_version', 1, 'title', 'Scegliere data e location', 'offset', null)));
select public.choose_option(d.id, (select o.id from public.decision_options o where o.decision_id = d.id))
  from public.decisions d where d.key = 'date';
:su
select is(pg_temp.page('tutto') ->> 'ok', 'true', 'a date 200 days ahead: the link works');
select is(pg_temp.page('tutto', now() + interval '568 days'), '{"ok": false}'::jsonb, 'expired link: more than a year after the date');

-- ===== Nothing left ==============================================================================
update public.programme_moments set deleted_at = now() where wedding_id = :'w_wedding'::uuid and audience in ('wedding', 'all');
select is(pg_temp.page('tutto') -> 'programme', 'null'::jsonb, 'BR8: no moment left for them = null, not an empty list');

-- ===== BR11: no text in the log ==================================================================
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'programme_moments'), '>', 0, 'moments are audited');
select is((select count(*)::int from public.audit_log where table_name = 'programme_moments'
    and (coalesce(old_data, '{}') ?| array['title', 'place', 'note'] or coalesce(new_data, '{}') ?| array['title', 'place', 'note'])),
  0, 'without title, place and note');

-- ===== BR7: at most 40 live moments, also on restore =============================================
update public.programme_moments set deleted_at = now() where wedding_id = :'w_wedding'::uuid and deleted_at is null;
select tests.login(:'w_founder'::uuid);
select lives_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title)
  select %L, '12:00', 'Momento ' || n from generate_series(1, 40) n$$, :'w_wedding'), '40 are accepted');
select throws_ok(format($$insert into public.programme_moments (wedding_id, starts_at, title) values (%L, '13:00', 'Di troppo')$$,
  :'w_wedding'), 'P0001', 'too_many_moments', 'the 41st is refused');
select throws_ok($$update public.programme_moments set deleted_at = null where title = 'Aperitivo'$$,
  'P0001', 'too_many_moments', 'also on restore');
select lives_ok($$update public.programme_moments set title = 'Cambiato' where title = 'Momento 1'$$, 'a change at 40 is fine');
update public.programme_moments set deleted_at = now() where title = 'Momento 2';
select lives_ok($$update public.programme_moments set deleted_at = null where title = 'Aperitivo'$$, 'room again: restore works');
:su

select * from finish();
rollback;
