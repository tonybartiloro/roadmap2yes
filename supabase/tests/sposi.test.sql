-- FEAT-2026-010 / T5: M2 (sposi e testimoni). Existing weddings get only the wedding-party table (AC28),
-- new ones get table and spouses (AC17, BR12), the guards (AC26) with their codes, seats at the table
-- (BR16), the rebuilt RPCs with spouses in the selection (SEC-7, REV-3), set_seat_witnesses (AC18, AC19),
-- the admin functions (BR15, QA-6) and the audit (AC27). All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(175);

-- An "existing" wedding as the migration leaves it: the table, no spouse.
create function tests.mk_existing(p uuid) returns void language plpgsql as $$
begin
  alter table public.weddings disable trigger weddings_a_spouses;
  insert into public.weddings (id) values (p);
  alter table public.weddings enable trigger weddings_a_spouses;
  perform private.ensure_spouses_table(p);
end;
$$;
-- Everything the admin functions touch for one person, as text (guest, answer, links): for round trips.
create function tests.snap(p uuid) returns text language sql as $$
  select coalesce((select to_jsonb(g)::text from public.guests g where g.id = p), '') || '|'
      || coalesce((select to_jsonb(r)::text from public.rsvp_responses r where r.id = p), '') || '|'
      || coalesce((select string_agg(to_jsonb(l)::text, ',' order by l.id) from public.rsvp_links l where l.guest_id = p), '')
$$;
create function tests.seats(p uuid[]) returns text language sql as $$
  select string_agg(coalesce(g.seat::text, '-'), ',' order by u.o)
  from unnest(p) with ordinality u(id, o) join public.guests g on g.id = u.id
$$;

select * from tests.make_wedding('sp1') \gset w1_
select * from tests.make_wedding('sp2') \gset w2_
select tests.mk_existing('d0000000-0000-4000-8000-000000000001');
select tests.mk_existing('d0000000-0000-4000-8000-000000000003');
select id as t0 from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000001' \gset
select id as t1 from public.guest_tables where wedding_id = :'w1_wedding'::uuid and spouses \gset
select id as sa1 from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'A' \gset
select id as sb1 from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'B' \gset

-- ===== Existing wedding: the table and no spouse (AC28, AC16, BR15) ================================
select is((select count(*)::int from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000001'), 1, 'AC28: an existing wedding gets exactly one table');
select is((select count(*)::int from public.guests where wedding_id = 'd0000000-0000-4000-8000-000000000001'), 0, 'AC28: and no spouse, no guest at all');
select is((select name || '/' || shape || '/' || spouses || '/' || coalesce(capacity::text, 'null') || '/' || coalesce(pos_x::text, 'null') || '/' || seat_witnesses from public.guest_tables where id = :'t0'),
  'Tavolo degli sposi/rect/true/null/null/false', 'AC16: horizontal rectangle, no capacity, not placed, witnesses off');
select is(private.ensure_spouses_table('d0000000-0000-4000-8000-000000000001'), :'t0'::uuid, 'ensure_spouses_table is idempotent (same id)');
select is((select count(*)::int from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000001'), 1, 'and it creates no second table');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, spouses) values (%L, 'Altro', true)$$, 'd0000000-0000-4000-8000-000000000001'::uuid), '23505', null, 'AC26: a second wedding-party table is refused');
select throws_ok(format($$update public.guest_tables set capacity = 5 where id = %L$$, :'t0'), '23514', null, 'AC16: the wedding-party table has no capacity');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, seat_witnesses) values (%L, 'Altro', true)$$, 'd0000000-0000-4000-8000-000000000001'::uuid), '23514', null, 'AC19: only the wedding-party table can seat witnesses');
select lives_ok(format($$update public.guest_tables set name = 'Sposi', shape = 'rect_v', pos_x = 3, pos_y = 4 where id = %L$$, :'t0'), 'AC16: name, shape and position can change');
select lives_ok(format($$update public.guest_tables set name = 'Tavolo degli sposi', shape = 'rect', pos_x = null, pos_y = null where id = %L$$, :'t0'), 'AC16: ... and back');
insert into public.wedding_partners (wedding_id, slot, first_name, last_name, email) values ('d0000000-0000-4000-8000-000000000001', 'A', 'Nomefinto', 'Cognomefinto', 'sp.old@example.test');
select is((select count(*)::int from public.guests where wedding_id = 'd0000000-0000-4000-8000-000000000001'), 0, 'AC28/BR15: naming a partner never creates a spouse in an existing wedding');

-- ===== New wedding: table and both spouses (AC17, BR12) ===========================================
select is((select count(*)::int from public.guest_tables where wedding_id = :'w1_wedding'::uuid), 1, 'AC17: create_wedding leaves one table');
select is((select count(*)::int from public.guests where wedding_id = :'w1_wedding'::uuid), 2, 'AC17: and exactly two guests, the spouses');
select is((select first_name || '/' || coalesce(last_name, '-') || '/' || category || '/' || side || '/' || spouse || '/' || (table_id = :'t1')::text || '/' || seat from public.guests where id = :'sa1'),
  'Partner 1/-/adult/A/A/true/1', 'AC17: spouse A: provisional name, adult, side A, seat 1 at the table');
select is((select first_name || '/' || coalesce(last_name, '-') || '/' || category || '/' || side || '/' || spouse || '/' || (table_id = :'t1')::text || '/' || seat from public.guests where id = :'sb1'),
  'Partner 2/-/adult/B/B/true/2', 'AC17: spouse B: provisional name, adult, side B, seat 2 at the table');
select is((select string_agg(status || ':' || source, ',' order by id) from public.rsvp_responses where wedding_id = :'w1_wedding'::uuid), 'yes:couple,yes:couple', 'AC17: both answers are a saved "yes" given by the couple');
select is((select count(*)::int from public.rsvp_links where wedding_id = :'w1_wedding'::uuid), 0, 'AC17: no link for the spouses');
select is((select count(*)::int from public.guests where wedding_id = :'w2_wedding'::uuid and spouse is not null), 2, 'sanity: the other new wedding has its own two spouses');

-- Names follow Opzioni (BR12): A, B created later, a null part, a blank part.
select tests.login(:'w1_founder'::uuid);
update public.wedding_partners set first_name = 'Nomefinto', last_name = 'Cognomefinto' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
:su
select is((select first_name || '/' || last_name || '/' || version from public.guests where id = :'sa1'), 'Nomefinto/Cognomefinto/1', 'BR12: the name of A is copied to its spouse, without a version bump (no user conflict)');
select tests.login(:'w1_founder'::uuid);
select public.upsert_partner_b('sp.b@example.test', 'Beafinta', 'Provab');
:su
select is((select first_name || '/' || last_name from public.guests where id = :'sb1'), 'Beafinta/Provab', 'BR12: partner B created later fills the existing spouse B');
select tests.login(:'w1_founder'::uuid);
update public.wedding_partners set first_name = null, last_name = '   ' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
:su
select is((select first_name || '/' || coalesce(last_name, '-') from public.guests where id = :'sa1'), 'Partner 1/-', 'REV-15: clearing the parts in Opzioni sends the spouse back to the provisional name (no stale name)');
select tests.login(:'w1_founder'::uuid);
update public.wedding_partners set first_name = 'Adafinta', last_name = 'Rossifinto' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
:su
select is((select first_name || '/' || last_name from public.guests where id = :'sa1'), 'Adafinta/Rossifinto', 'BR12: a new name replaces both parts');
select tests.login(:'w1_founder'::uuid);
update public.wedding_partners set last_name = null where wedding_id = :'w1_wedding'::uuid and slot = 'A';
:su
select is((select first_name || '/' || coalesce(last_name, '-') || '/' || version from public.guests where id = :'sa1'), 'Adafinta/-/1', 'REV-15: clearing only the last name clears only that part (no version bump)');
select tests.login(:'w1_founder'::uuid);
update public.wedding_partners set first_name = 'Adafinta' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
:su
select is((select first_name || '/' || coalesce(last_name, '-') from public.guests where id = :'sa1'), 'Adafinta/-', 'BR12: a new first name with the last name still empty: only the first name is set');
select is((select first_name from public.guests where wedding_id = :'w2_wedding'::uuid and spouse = 'A'), 'Partner 1', 'BR12: another wedding is untouched');
select is((select seat from public.guests where id = :'sa1'), 1, 'sanity: the seat did not move with the name');

-- ===== Guards (AC26): each refusal with its stable code ==========================================
insert into public.guest_groups (id, wedding_id, name) values ('a4000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Gruppo finto');
insert into public.guest_tables (id, wedding_id, name, capacity) values
  ('b4000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'T', 5),
  ('b4000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'U', 5);
insert into public.guests (id, wedding_id, first_name, notes) values
  ('f1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'E1', null),
  ('f1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'E2', null),
  ('f1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'E3', null),
  ('f1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'E4', null),
  ('f1000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'E5', null);
select throws_ok(format($$update public.guests set deleted_at = now() where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC26: a spouse cannot be deleted');
select throws_ok(format($$delete from public.guests where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC26: nor deleted for good');
select throws_ok(format($$update public.guests set table_id = 'b4000000-0000-4000-8000-000000000001' where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC26: a spouse cannot change table');
select throws_ok(format($$update public.guests set table_id = null where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC26: nor leave the table');
select throws_ok(format($$update public.guests set group_id = 'a4000000-0000-4000-8000-000000000001' where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC26: nor enter a group');
select throws_ok(format($$update public.guests set category = 'child' where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC17: nor stop being an adult');
select throws_ok(format($$update public.guests set witness = true where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC18: nor be marked witness');
select throws_ok(format($$update public.guests set first_name = 'Altro' where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'BR12: the name changes only from Opzioni');
select throws_ok(format($$update public.guests set spouse = null where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'AC26: `spouse` itself is immutable');
select throws_ok($$update public.guests set spouse = 'A' where id = 'f1000000-0000-4000-8000-000000000001'$$, 'P0001', 'spouse_locked', 'BR15: nobody becomes a spouse by an update');
select set_config('r2y.spouse_admin', 'on', true);
select throws_ok(format($$update public.guests set witness = true where id = %L$$, :'sa1'), '23514', null, 'AC26 backstop: the check refuses witness on a spouse even for the admin');
select throws_ok(format($$update public.guests set group_id = 'a4000000-0000-4000-8000-000000000001' where id = %L$$, :'sa1'), '23514', null, 'AC26 backstop: ... a group');
select throws_ok(format($$update public.guests set category = 'infant' where id = %L$$, :'sa1'), '23514', null, 'AC26 backstop: ... a category other than adult');
select set_config('r2y.spouse_admin', 'off', true);
select throws_ok(format($$update public.rsvp_responses set status = 'no' where id = %L$$, :'sa1'), 'P0001', 'spouse_presence_locked', 'AC26: the answer of a spouse cannot become "no"');
select throws_ok(format($$delete from public.rsvp_responses where id = %L$$, :'sa1'), 'P0001', 'spouse_presence_locked', 'AC26: nor be deleted');
select lives_ok(format($$update public.rsvp_responses set diet = '{vegan}', diet_note = 'Nota sentinella' where id = %L$$, :'sa1'), 'AC17: the preferences of a spouse can be written');
select throws_ok(format($$update public.guest_tables set deleted_at = now() where id = %L$$, :'t1'), 'P0001', 'spouses_table_locked', 'AC26: the wedding-party table cannot be deleted');
select throws_ok(format($$delete from public.guest_tables where id = %L$$, :'t1'), 'P0001', 'spouses_table_locked', 'AC26: nor deleted for good');
select throws_ok(format($$update public.guest_tables set spouses = false where id = %L$$, :'t1'), 'P0001', 'spouses_table_locked', 'AC26: and it stays the wedding-party table');
-- as the partner: the new columns are not grantable, codes reach the app
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$update public.guests set spouse = null where id = %L$$, :'sa1'), '42501', null, 'the user cannot write guests.spouse');
select throws_ok(format($$update public.guest_tables set spouses = false where id = %L$$, :'t1'), '42501', null, 'the user cannot write guest_tables.spouses');
select throws_ok(format($$insert into public.guests (wedding_id, first_name, spouse) values (%L, 'X', 'A')$$, :'w1_wedding'::uuid), '42501', null, 'the user cannot insert a spouse');
select throws_ok(format($$select public.rsvp_set_response(%L, 'no', null, null, %L)$$, :'sa1', (select updated_at from public.rsvp_responses where id = :'sa1')), 'P0001', 'spouse_presence_locked', 'AC26: rsvp_set_response "no" on a spouse: stable code');
select throws_ok(format($$select public.rsvp_set_response(%L, null, null, null, %L)$$, :'sa1', (select updated_at from public.rsvp_responses where id = :'sa1')), 'P0001', 'spouse_presence_locked', 'AC26: ... and "In attesa"');
select lives_ok(format($$update public.guests set notes = 'Nota sentinella' where id = %L$$, :'sa1'), 'AC17: the note of a spouse is writable by the partner');
select lives_ok(format($$select public.guests_set_seat(%L, %L, 5)$$, :'sa1', :'t1'), 'AC17: a spouse changes seat at its own table');
select throws_ok(format($$select public.guests_set_seat(%L, 'b4000000-0000-4000-8000-000000000001', 1)$$, :'sa1'), 'P0001', 'spouse_locked', 'AC17: ... but not to another table');
select lives_ok(format($$select public.guests_set_seat(%L, %L, 1)$$, :'sa1', :'t1'), 'AC17: and back to seat 1');
:su
select is(tests.seats(array[:'sa1', :'sb1']::uuid[]), '1,2', 'sanity: the spouses are at seats 1 and 2');
select is(coalesce(current_setting('r2y.spouse_admin', true), 'off'), 'off', 'the admin flag is off outside the admin functions');

-- ===== Seats at the wedding-party table (BR16) =====================================================
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('f3000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003', 'N1', (select id from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000003')),
  ('f3000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000003', 'N2', (select id from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000003')),
  ('f3000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000003', 'N3', (select id from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000003'));
select is(tests.seats(array['f3000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002', 'f3000000-0000-4000-8000-000000000003']::uuid[]), '3,4,5', 'BR16: without spouses, the automatic seats start from 3');
update public.guests set seat = 1 where id = 'f3000000-0000-4000-8000-000000000003';
select is((select seat from public.guests where id = 'f3000000-0000-4000-8000-000000000003'), 1, 'BR16: by hand anybody can take seat 1');
insert into public.guests (id, wedding_id, first_name, table_id) values ('f3000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000003', 'N4', (select id from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000003'));
select is((select seat from public.guests where id = 'f3000000-0000-4000-8000-000000000004'), 5, 'BR16: automatic seating fills from 3 (3, 4 and 1 are taken: next is 5)');
update public.guests set seat = null where id = 'f3000000-0000-4000-8000-000000000003';
insert into public.guests (id, wedding_id, first_name, table_id) values ('f3000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000003', 'N5', (select id from public.guest_tables where wedding_id = 'd0000000-0000-4000-8000-000000000003'));
select is((select seat from public.guests where id = 'f3000000-0000-4000-8000-000000000005'), 6, 'BR16: a freed seat 1 is not handed out automatically (seats 1-2 are the spouses'' own)');
insert into public.guests (id, wedding_id, first_name, table_id) values ('f1000000-0000-4000-8000-000000000010', :'w1_wedding'::uuid, 'N10', :'t1');
select is((select seat from public.guests where id = 'f1000000-0000-4000-8000-000000000010'), 3, 'BR16: with both spouses seated, the next person gets 3 (old code: only table_id is sent)');
-- spouses marked by the admin: own seat if free, else the first free
insert into public.guests (id, wedding_id, first_name) values
  ('f3000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000003', 'S1'),
  ('f3000000-0000-4000-8000-000000000012', 'd0000000-0000-4000-8000-000000000003', 'S2');
update public.guests set seat = 1 where id = 'f3000000-0000-4000-8000-000000000003';
select private.admin_mark_spouse('f3000000-0000-4000-8000-000000000011', 'A', 'd0000000-0000-4000-8000-000000000003');
select private.admin_mark_spouse('f3000000-0000-4000-8000-000000000012', 'B', 'd0000000-0000-4000-8000-000000000003');
select is(tests.seats(array['f3000000-0000-4000-8000-000000000011', 'f3000000-0000-4000-8000-000000000012']::uuid[]), '2,7', 'BR16: A finds seat 1 taken and gets the first free seat (2); B finds its own 2 taken and gets the next (7)');
select is((select seat from public.guests where id = 'f3000000-0000-4000-8000-000000000003'), 1, 'BR16: the one who held seat 1 did not move');

-- ===== RPCs with spouses in the selection (SEC-7, REV-3, AC17) ====================================
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk(array[:'sa1', 'f1000000-0000-4000-8000-000000000001']::uuid[], 'delete') as r \gset del_
select public.guests_bulk(array[:'sa1', 'f1000000-0000-4000-8000-000000000002']::uuid[], 'assign_group', 'a4000000-0000-4000-8000-000000000001') as r \gset grp_
select public.guests_bulk(array['f1000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001', :'sa1']::uuid[], 'restore') as r \gset res_
select public.guests_bulk(array['f1000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001']::uuid[], 'assign_table', 'b4000000-0000-4000-8000-000000000001') as r \gset tab_
select public.guests_bulk(array[:'sa1', 'f1000000-0000-4000-8000-000000000004']::uuid[], 'assign_table', 'b4000000-0000-4000-8000-000000000002') as r \gset tab2_
:su
select is((:'del_r'::jsonb ->> 'changed') || '/' || (:'del_r'::jsonb ->> 'skipped'), '1/1', 'AC17: guests_bulk delete skips the spouse and says so');
select is((select deleted_at is null from public.guests where id = :'sa1'), true, 'AC17: the spouse is still alive');
select is((:'grp_r'::jsonb ->> 'changed') || '/' || (:'grp_r'::jsonb ->> 'skipped') || '/' || (select coalesce(group_id::text, 'none') from public.guests where id = :'sa1'), '1/1/none', 'AC17: assign_group skips the spouse');
select is((:'res_r'::jsonb ->> 'changed') || '/' || (:'res_r'::jsonb ->> 'skipped'), '1/1', 'AC17: restore: the deleted person is restored, the spouse counted as skipped');
select is(tests.seats(array['f1000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001']::uuid[]), '1,2,3', 'AC21: assign_table seats the people in the order of the selection');
select is((:'tab_r'::jsonb -> 'previous' -> 0) ? 'seat', true, 'previous carries `seat`');
select is((:'tab_r'::jsonb ->> 'skipped'), '0', 'skipped is 0 without spouses');
select is((:'tab2_r'::jsonb ->> 'changed') || '/' || (:'tab2_r'::jsonb ->> 'skipped') || '/' || (select (table_id = :'t1')::text from public.guests where id = :'sa1'), '1/1/true', 'AC17: assign_table skips the spouse, who stays at the wedding-party table');
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', :'sa1', 'op', 'delete', 'deleted', false))) as r \gset undo1_
select public.guests_bulk(array['f1000000-0000-4000-8000-000000000001']::uuid[], 'assign_table', 'b4000000-0000-4000-8000-000000000002') as r \gset mv_
select public.guests_bulk_undo(:'mv_r'::jsonb -> 'previous') as r \gset undo2_
:su
select is((:'undo1_r'::jsonb ->> 'restored') || '/' || (:'undo1_r'::jsonb ->> 'skipped'), '0/1', 'AC17: guests_bulk_undo skips the spouse and says so');
select is((select (table_id = 'b4000000-0000-4000-8000-000000000001')::text || '/' || seat from public.guests where id = 'f1000000-0000-4000-8000-000000000001'), 'true/3', 'AC21: the undo of assign_table gives back the table and the saved seat');
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$select public.guests_bulk_undo(%L::jsonb)$$, '[{"id":"f1000000-0000-4000-8000-000000000001","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000002"},{"id":"f1000000-0000-4000-8000-000000000002","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000001"}]'), 'REV-3: undo across two tables');
select lives_ok(format($$select public.guests_bulk_undo(%L::jsonb)$$, '[{"id":"f1000000-0000-4000-8000-000000000002","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000001"},{"id":"f1000000-0000-4000-8000-000000000001","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000002"}]'), 'REV-3: ... and the same two in the opposite order');
select public.rsvp_create_links(jsonb_build_array(
  jsonb_build_object('link_id', gen_random_uuid(), 'token_hash', '\x' || repeat('ab', 32), 'guest_id', :'sa1'),
  jsonb_build_object('link_id', gen_random_uuid(), 'token_hash', '\x' || repeat('cd', 32), 'guest_id', 'f1000000-0000-4000-8000-000000000004'))) as r \gset lnk_
select public.rsvp_mark_presence(array[:'sa1', 'f1000000-0000-4000-8000-000000000004']::uuid[], 'no') as r \gset mark_
select public.rsvp_mark_presence(array[:'sa1']::uuid[], 'no') as r \gset mark2_
select public.rsvp_restore_responses(jsonb_build_array(
  jsonb_build_object('id', :'sa1', 'token', (select updated_at from public.rsvp_responses where id = :'sa1'),
    'previous', jsonb_build_object('status', 'no', 'diet', '[]'::jsonb, 'diet_note', null, 'source', 'couple', 'answered_at', '2020-01-01T00:00:00Z')),
  jsonb_build_object('id', 'f1000000-0000-4000-8000-000000000004', 'token', (:'mark_r'::jsonb -> 'changed' -> 0 ->> 'token'), 'previous', null))) as r \gset rest_
select public.location_estimate_counts() as r \gset est_
:su
select is(jsonb_array_length(:'lnk_r'::jsonb -> 'created'), 1, 'AC17: rsvp_create_links creates a link for the guest and none for the spouse');
select is((select count(*)::int from public.rsvp_links where guest_id = :'sa1'), 0, 'AC17: the spouse has no link');
select is((:'mark_r'::jsonb ->> 'skipped') || '/' || jsonb_array_length(:'mark_r'::jsonb -> 'changed'), '1/1', 'AC17: rsvp_mark_presence skips the spouse and counts it in `skipped`');
select is((:'mark2_r'::jsonb ->> 'skipped') || '/' || jsonb_array_length(:'mark2_r'::jsonb -> 'changed'), '1/0', 'AC17: a selection of only spouses changes nothing');
select is((select status from public.rsvp_responses where id = :'sa1'), 'yes', 'AC17: the spouse is still "yes"');
select is((:'rest_r'::jsonb ->> 'restored') || '/' || (:'rest_r'::jsonb ->> 'left'), '1/1', 'AC17: rsvp_restore_responses leaves the spouse (counted in `left`) and restores the guest');
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values ('c4000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, :'sa1', decode(repeat('ef', 32), 'hex'));
select is((select count(*)::int from private.rsvp_cover(:'w1_wedding'::uuid) where guest_id = :'sa1'), 0, 'AC17: rsvp_cover excludes a spouse even with an active personal link');
select is((select count(*)::int from private.rsvp_cover(:'w1_wedding'::uuid) where guest_id = 'f1000000-0000-4000-8000-000000000004'), 1, 'sanity: rsvp_cover still covers a normal guest');
select is((:'est_r'::jsonb ->> 'spouses'), '2', 'AC17: location_estimate_counts reports the 2 spouses');
select is((:'est_r'::jsonb -> 'guestList' ->> 'adult')::int >= 2, true, 'AC17: and they are counted as adults in the list');
delete from public.rsvp_links where id = 'c4000000-0000-4000-8000-000000000001';

-- ===== set_seat_witnesses (AC18, AC19, QA-13) =====================================================
select id as t2 from public.guest_tables where wedding_id = :'w2_wedding'::uuid and spouses \gset
insert into public.guest_tables (id, wedding_id, name, capacity) values ('b5000000-0000-4000-8000-000000000001', :'w2_wedding'::uuid, 'T', 6);
insert into public.guests (id, wedding_id, first_name, witness, table_id) values
  ('f2000000-0000-4000-8000-000000000001', :'w2_wedding'::uuid, 'WA', true, null),
  ('f2000000-0000-4000-8000-000000000002', :'w2_wedding'::uuid, 'WB', true, 'b5000000-0000-4000-8000-000000000001'),
  ('f2000000-0000-4000-8000-000000000003', :'w2_wedding'::uuid, 'WC', false, null),
  ('f2000000-0000-4000-8000-000000000004', :'w2_wedding'::uuid, 'WD', true, null);
update public.guests set deleted_at = now() where id = 'f2000000-0000-4000-8000-000000000004';
select version as tver from public.guest_tables where id = :'t2' \gset
select tests.login(:'w2_founder'::uuid);
select throws_ok($$select public.set_seat_witnesses('b5000000-0000-4000-8000-000000000001', true)$$, 'P0001', 'not_spouses_table', 'AC19: only the wedding-party table seats witnesses');
select public.set_seat_witnesses(:'t2'::uuid, true, array['f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000004', (select id from public.guests where wedding_id = :'w2_wedding'::uuid and spouse = 'A')]::uuid[]) as r \gset on_
:su
select is((:'on_r'::jsonb ->> 'changed') || '/' || (:'on_r'::jsonb ->> 'previousOn'), '2/false', 'AC19: ON seats the two live witnesses (not the non-witness, the deleted one or the spouse)');
select is((select array_agg(seat order by seat)::text from public.guests where table_id = :'t2' and witness), '{3,4}', 'BR16: the witnesses are seated from 3');
select is((select seat_witnesses from public.guest_tables where id = :'t2'), true, 'AC19: the choice is on');
select is((select version from public.guest_tables where id = :'t2'), :tver, 'BR9: the choice does not bump the table version');
select is((select table_id is null from public.guests where id = 'f2000000-0000-4000-8000-000000000003'), true, 'AC19: a person who is not a witness is not moved');
select is((select table_id is null from public.guests where id = 'f2000000-0000-4000-8000-000000000004'), true, 'QA-13: a deleted witness is not moved');
select is(jsonb_array_length(:'on_r'::jsonb -> 'previous'), 2, 'AC19: previous lists who moved, with table and seat');
select tests.login(:'w2_founder'::uuid);
select public.set_seat_witnesses(:'t2'::uuid, false) as r \gset off_
:su
select is((:'off_r'::jsonb ->> 'changed') || '/' || (:'off_r'::jsonb ->> 'previousOn'), '2/true', 'AC19: OFF sends the witnesses seated here to "Senza tavolo"');
select is((select count(*)::int from public.guests where wedding_id = :'w2_wedding'::uuid and witness and table_id is not null and deleted_at is null), 0, 'AC19: nobody is seated');
select is((select seat_witnesses from public.guest_tables where id = :'t2'), false, 'AC19: the choice is off');
select tests.login(:'w2_founder'::uuid);
select public.guests_bulk_undo(:'off_r'::jsonb -> 'previous') as r \gset undo_
select lives_ok(format($$update public.guest_tables set seat_witnesses = true where id = %L$$, :'t2'), 'AC19: Annulla puts the choice back with a plain write of the granted column');
:su
select is((:'undo_r'::jsonb ->> 'restored'), '2', 'AC19: Annulla (guests_bulk_undo) restores both witnesses');
select is((select array_agg(seat order by seat)::text from public.guests where table_id = :'t2' and witness), '{3,4}', 'AC19: ... to their seats');
select is((select version from public.guest_tables where id = :'t2'), :tver, 'BR9: the version of the table never moved');
select tests.login(:'w2_founder'::uuid);
select public.set_seat_witnesses(:'t2'::uuid, false) as r \gset off2_
select public.set_seat_witnesses(:'t2'::uuid, true, '{}') as r \gset zero_
:su
select is((:'zero_r'::jsonb ->> 'changed'), '0', 'QA-13: with no one to move, the choice just turns on');
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.set_seat_witnesses(%L, true)$$, :'t2'), 'P0001', 'invalid_target', 'another wedding''s table is not found');
select lives_ok(format($$insert into public.guests (wedding_id, first_name, witness) values (%L, 'WX', true)$$, :'w1_wedding'::uuid), 'AC18: a user inserts a witness');
update public.guests set witness = true where id = 'f1000000-0000-4000-8000-000000000005';
:su
select is((select version from public.guests where id = 'f1000000-0000-4000-8000-000000000005'), 2, 'AC18: marking a witness is a versioned change of the person');
select ok(not has_function_privilege('anon', 'public.set_seat_witnesses(uuid, boolean, uuid[])', 'execute'), 'anon cannot execute set_seat_witnesses');
select ok(has_function_privilege('authenticated', 'public.set_seat_witnesses(uuid, boolean, uuid[])', 'execute'), 'authenticated can execute set_seat_witnesses');

-- ===== Admin functions (BR15, QA-6) ===============================================================
insert into public.guest_groups (id, wedding_id, name) values ('a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Gruppo admin');
insert into public.guest_tables (id, wedding_id, name, capacity) values ('b0000000-0000-4000-8000-000000000008', 'd0000000-0000-4000-8000-000000000001', 'T8', 4);
insert into public.guests (id, wedding_id, first_name, last_name, notes, category, group_id, witness, side, table_id) values
  ('f0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Pnomeuno', 'Pcognomeuno', 'Nota sentinella', 'adult', null, false, null, null),
  ('f0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Pnomedue', null, null, 'adult', 'a0000000-0000-4000-8000-000000000001', false, 'both', null),
  ('f0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000001', 'Pnometre', null, null, 'child', null, false, null, null),
  ('f0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001', 'Pnomequattro', null, null, 'adult', null, true, 'B', null),
  ('f0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000001', 'Pnomecinque', null, null, 'adult', null, false, null, null),
  ('f0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000001', 'Pnomesei', null, null, 'adult', null, false, null, null),
  ('f0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000001', 'Pnomesette', null, null, 'adult', null, false, null, null),
  ('f0000000-0000-4000-8000-000000000008', 'd0000000-0000-4000-8000-000000000001', 'Pnomeotto', null, null, 'adult', null, false, null, 'b0000000-0000-4000-8000-000000000008'),
  ('f0000000-0000-4000-8000-000000000009', 'd0000000-0000-4000-8000-000000000001', 'Pnomenove', null, null, 'adult', null, false, null, null),
  ('f3000000-0000-4000-8000-000000000020', 'd0000000-0000-4000-8000-000000000003', 'Pnomealtro', null, null, 'adult', null, false, null, null);
update public.guests set deleted_at = now() where id = 'f0000000-0000-4000-8000-000000000009';
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values ('c0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000005', decode(repeat('11', 32), 'hex'));
insert into public.rsvp_responses (id, wedding_id, status) values ('f0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000001', 'no');
insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note) values ('f0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000001', 'yes', '{vegan}', 'Dietasentinella');

-- privileges: nobody of the app can run them (1)
select is((select count(*)::int from (values
    ('private.admin_mark_spouse(uuid, text, uuid)'), ('private.admin_unmark_spouse(jsonb, uuid)'),
    ('private.guests_guard_spouse()'), ('private.guest_tables_guard_spouses()'), ('private.rsvp_responses_guard_spouse()'),
    ('private.ensure_spouses_table(uuid)'), ('private.create_spouses(uuid)'), ('private.weddings_after_insert()'),
    ('private.wedding_partners_sync_spouse()'), ('private.guests_first_free_seat(uuid, uuid, integer, integer)')) f(sig)
  where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
     or has_function_privilege('service_role', f.sig, 'execute')
     or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where p.oid = f.sig::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE')), 0, 'QA-6/1: the admin functions and the guards are executable by anon, authenticated, service_role and public: nobody');
select ok(not has_schema_privilege('authenticated', 'private', 'usage') and not has_schema_privilege('anon', 'private', 'usage'), 'QA-6/1: the private schema is not usable by the app roles');

-- mark: effects and previous (2, 3)
select tests.snap('f0000000-0000-4000-8000-000000000001') as s1 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000001', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p1_
select is((select spouse || '/' || category || '/' || side || '/' || (table_id = :'t0')::text || '/' || seat from public.guests where id = 'f0000000-0000-4000-8000-000000000001'), 'A/adult/A/true/1', 'QA-6/2: a plain person becomes spouse A: adult, side A, at the table, seat 1');
select is((select status || ':' || source from public.rsvp_responses where id = 'f0000000-0000-4000-8000-000000000001'), 'yes:couple', 'QA-6/2: with a saved "yes" by the couple');
select is(:'p1_pv'::jsonb::text !~* '(pnome|pcognome|sentinella)', true, 'QA-6/3: `previous` holds no name, note or preference');
select is(coalesce(current_setting('r2y.spouse_admin', true), 'off') || coalesce(current_setting('r2y.spouse_sync', true), 'off') || coalesce(current_setting('r2y.rsvp_restore', true), 'off') || coalesce(current_setting('r2y.seat_mode', true), 'off'), 'offoffoffoff', 'QA-6/6: every flag is off again after the call');
select is(private.admin_mark_spouse('f0000000-0000-4000-8000-000000000001', 'A', 'd0000000-0000-4000-8000-000000000001'), '{"unchanged": true}'::jsonb, 'QA-6/2: marking the same person again changes nothing');
select throws_ok($$select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000001', 'B', 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'already_spouse', 'QA-6/2: a spouse cannot be marked as the other slot');
select throws_ok($$select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000002', 'A', 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'spouse_slot_taken', 'QA-6/2: a slot with another person: spouse_slot_taken');
select is(private.admin_unmark_spouse(:'p1_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001'), '{"unmarked": true}'::jsonb, 'QA-6/5: unmark');
select is(tests.snap('f0000000-0000-4000-8000-000000000001'), :'s1', 'QA-6/5: round trip: the person, the answer and the links are exactly as before, version included');
select is(private.admin_unmark_spouse(:'p1_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001'), '{"unchanged": true}'::jsonb, 'QA-6/2: unmark is idempotent');
-- the other starting points, each a round trip
select tests.snap('f0000000-0000-4000-8000-000000000002') as s2 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000002', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p2_
select is((select group_id is null and side = 'both' from public.guests where id = 'f0000000-0000-4000-8000-000000000002'), true, 'QA-6/2: a person in a group leaves it (a side already set is kept)');
select private.admin_unmark_spouse(:'p2_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000002'), :'s2', 'QA-6/5: ... and the group comes back');
select tests.snap('f0000000-0000-4000-8000-000000000003') as s3 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000003', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p3_
select is((select category from public.guests where id = 'f0000000-0000-4000-8000-000000000003'), 'adult', 'QA-6/2: a child becomes an adult');
select private.admin_unmark_spouse(:'p3_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000003'), :'s3', 'QA-6/5: ... and goes back to child');
select tests.snap('f0000000-0000-4000-8000-000000000004') as s4 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000004', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p4_
select is((select witness from public.guests where id = 'f0000000-0000-4000-8000-000000000004'), false, 'QA-6/2: a witness stops being one (the side B already set is kept)');
select private.admin_unmark_spouse(:'p4_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000004'), :'s4', 'QA-6/5: ... and is a witness again');
select tests.snap('f0000000-0000-4000-8000-000000000005') as s5 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000005', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p5_
select is((select count(*)::int from public.rsvp_links where guest_id = 'f0000000-0000-4000-8000-000000000005' and revoked_at is null), 0, 'QA-6/2: the active personal link is revoked');
select private.admin_unmark_spouse(:'p5_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000005'), :'s5', 'QA-6/5: ... and active again after the unmark');
select tests.snap('f0000000-0000-4000-8000-000000000006') as s6 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000006', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p6_
select is((select status || ':' || source from public.rsvp_responses where id = 'f0000000-0000-4000-8000-000000000006'), 'yes:couple', 'QA-6/2: a "no" becomes "yes"');
select private.admin_unmark_spouse(:'p6_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000006'), :'s6', 'QA-6/5: ... and "no" again, with its own origin and date');
select tests.snap('f0000000-0000-4000-8000-000000000007') as s7 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000007', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p7_
select is((select diet::text || '/' || diet_note from public.rsvp_responses where id = 'f0000000-0000-4000-8000-000000000007'), '{vegan}/Dietasentinella', 'QA-6/2: the preferences of a "yes" stay');
select private.admin_unmark_spouse(:'p7_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000007'), :'s7', 'QA-6/5: ... and the answer is untouched');
select tests.snap('f0000000-0000-4000-8000-000000000008') as s8 \gset
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000008', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p8_
select is((select (table_id = :'t0')::text || '/' || seat from public.guests where id = 'f0000000-0000-4000-8000-000000000008'), 'true/1', 'QA-6/2: a person at another table moves to the wedding-party table, seat 1');
select private.admin_unmark_spouse(:'p8_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is(tests.snap('f0000000-0000-4000-8000-000000000008'), :'s8', 'QA-6/5: ... and back to the old table and seat');
select throws_ok($$select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000009', 'A', 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'guest_deleted', 'QA-6/2: a deleted person is refused');
select throws_ok($$select private.admin_mark_spouse('f3000000-0000-4000-8000-000000000020', 'A', 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'guest_not_found', 'QA-6/2: a person of another wedding is refused');
select throws_ok($$select private.admin_mark_spouse(gen_random_uuid(), 'A', 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'guest_not_found', 'QA-6/2: an unknown person is refused');
select throws_ok($$select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000001', 'C', 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'invalid_slot', 'QA-6/2: an invalid slot is refused');
-- seat 1 already taken at the table: the first free one
insert into public.guests (id, wedding_id, first_name, table_id) values ('f0000000-0000-4000-8000-000000000010', 'd0000000-0000-4000-8000-000000000001', 'Q', :'t0');
update public.guests set seat = 1 where id = 'f0000000-0000-4000-8000-000000000010';
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000001', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p1b_
select is((select seat from public.guests where id = 'f0000000-0000-4000-8000-000000000001'), 2, 'QA-6/2: seat 1 taken: the spouse gets the first free seat, nobody moves');
select private.admin_unmark_spouse(:'p1b_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
-- unmark after later changes: it restores only what is still possible (4)
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000001', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p1c_
update public.rsvp_responses set diet = '{vegan}' where id = 'f0000000-0000-4000-8000-000000000001';
select private.admin_unmark_spouse(:'p1c_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.rsvp_responses where id = 'f0000000-0000-4000-8000-000000000001' and diet = '{vegan}'), 1, 'QA-6/4: an answer with preferences written later is kept');
select is((select spouse is null from public.guests where id = 'f0000000-0000-4000-8000-000000000001'), true, 'QA-6/4: ... and the person is no longer a spouse');
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000008', 'B', 'd0000000-0000-4000-8000-000000000001') as pv \gset p8b_
insert into public.guests (id, wedding_id, first_name, table_id) values ('f0000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000001', 'Z', 'b0000000-0000-4000-8000-000000000008');
select private.admin_unmark_spouse(:'p8b_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is((select (table_id = 'b0000000-0000-4000-8000-000000000008')::text || '/' || (seat <> 1)::text from public.guests where id = 'f0000000-0000-4000-8000-000000000008'), 'true/true', 'QA-6/4: the old seat was taken meanwhile: back at the old table, first free seat');
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000008', 'B', 'd0000000-0000-4000-8000-000000000001') as pv \gset p8c_
update public.guest_tables set deleted_at = now() where id = 'b0000000-0000-4000-8000-000000000008';
select private.admin_unmark_spouse(:'p8c_pv'::jsonb, 'd0000000-0000-4000-8000-000000000001');
select is((select (table_id = :'t0')::text from public.guests where id = 'f0000000-0000-4000-8000-000000000008'), 'true', 'QA-6/4: the old table was deleted meanwhile: the person stays at the wedding-party table, no error');
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000005', 'A', 'd0000000-0000-4000-8000-000000000001') as pv \gset p5b_
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values ('c0000000-0000-4000-8000-000000000015', 'd0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000005', decode(repeat('22', 32), 'hex'));
select lives_ok(format($$select private.admin_unmark_spouse(%L::jsonb, 'd0000000-0000-4000-8000-000000000001')$$, :'p5b_pv'), 'QA-6/4: a link regenerated meanwhile: the unmark still works');
select is((select count(*)::int from public.rsvp_links where guest_id = 'f0000000-0000-4000-8000-000000000005' and revoked_at is null), 1, 'QA-6/4: ... and does not bring back the old link (one active link only)');
-- the flags do not outlive the call (6)
select is(coalesce(current_setting('r2y.spouse_admin', true), 'off'), 'off', 'QA-6/6: r2y.spouse_admin is off after the admin calls');
select throws_ok($$update public.guests set deleted_at = now() where id = (select id from public.guests where wedding_id = 'd0000000-0000-4000-8000-000000000003' and spouse = 'A')$$, 'P0001', 'spouse_locked', 'QA-6/6: a spouse is protected again right after (same session)');

-- ===== SEC-8: an app role cannot unlock the guards with the flags =================================
select tests.login(:'w1_founder'::uuid);
select set_config('r2y.spouse_admin', 'on', true);
select set_config('r2y.spouse_sync', 'on', true);
select throws_ok(format($$update public.guests set first_name = 'Hack' where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'SEC-8: as authenticated, setting the flags does not allow a name change');
select throws_ok(format($$update public.guests set category = 'child' where id = %L$$, :'sa1'), 'P0001', 'spouse_locked', 'SEC-8: ... nor any other change of a spouse');
select throws_ok(format($$update public.rsvp_responses set status = 'no' where id = %L$$, :'sa1'), '42501', null, 'SEC-8: ... and the answer of a spouse stays out of reach');
:su
select set_config('r2y.spouse_admin', 'off', true);
select set_config('r2y.spouse_sync', 'off', true);

-- ===== SEC-10: a spouse is never "Da rimandare" ====================================================
select tests.make_user('sp.w0@example.test', true, 'sposo') as u0 \gset
insert into public.memberships (wedding_id, user_id, role, partner_slot) values ('d0000000-0000-4000-8000-000000000001', :'u0'::uuid, 'partner', 'A');
insert into public.rsvp_link_people (link_id, guest_id, wedding_id) values ('c0000000-0000-4000-8000-000000000015', 'f0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000001');
update public.rsvp_links set revoked_at = now() where id = 'c0000000-0000-4000-8000-000000000015';
select tests.login(:'u0'::uuid);
select public.rsvp_status() -> 'resend_guest_ids' as r \gset resend0_
:su
select is((:'resend0_r'::jsonb) ? 'f0000000-0000-4000-8000-000000000005' or (:'resend0_r'::jsonb) @> '["f0000000-0000-4000-8000-000000000005"]'::jsonb, true, 'SEC-10 control: before the mark, the person with a dead link in a snapshot is "Da rimandare"');
select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000005', 'A', 'd0000000-0000-4000-8000-000000000001');
select tests.login(:'u0'::uuid);
select public.rsvp_status() -> 'resend_guest_ids' as r \gset resend1_
:su
select is((:'resend1_r'::jsonb) @> '["f0000000-0000-4000-8000-000000000005"]'::jsonb, false, 'SEC-10: after admin_mark_spouse the spouse is not in resend_guest_ids (old snapshot row kept)');
select is((select count(*)::int from public.rsvp_link_people where guest_id = 'f0000000-0000-4000-8000-000000000005'), 1, 'SEC-10: the snapshot itself is untouched (round trip stays exact)');

-- ===== SEC-9: a bad seat in `previous` is invalid_previous =========================================
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_restore_seats('[{"id":"f1000000-0000-4000-8000-000000000001","table_id":"b4000000-0000-4000-8000-000000000001","seat":0}]'::jsonb)$$, 'P0001', 'invalid_previous', 'SEC-9: guests_restore_seats refuses seat 0');
select throws_ok($$select public.guests_restore_seats('[{"id":"f1000000-0000-4000-8000-000000000001","table_id":"b4000000-0000-4000-8000-000000000001","seat":-3}]'::jsonb)$$, 'P0001', 'invalid_previous', 'SEC-9: ... a negative seat');
select throws_ok($$select public.guests_restore_seats('[{"id":"f1000000-0000-4000-8000-000000000001","table_id":"b4000000-0000-4000-8000-000000000001","seat":99999999999}]'::jsonb)$$, 'P0001', 'invalid_previous', 'SEC-9: ... an out-of-range number');
select throws_ok($$select public.guests_bulk_undo('[{"id":"f1000000-0000-4000-8000-000000000001","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000001","seat":0}]'::jsonb)$$, 'P0001', 'invalid_previous', 'SEC-9: guests_bulk_undo refuses seat 0');
select throws_ok($$select public.guests_bulk_undo('[{"id":"f1000000-0000-4000-8000-000000000001","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000001","seat":1000}]'::jsonb)$$, 'P0001', 'invalid_previous', 'SEC-9: ... seat 1000');
select throws_ok($$select public.guests_bulk_undo('[{"id":"f1000000-0000-4000-8000-000000000001","op":"assign_table","table_id":"b4000000-0000-4000-8000-000000000001","seat":99999999999}]'::jsonb)$$, 'P0001', 'invalid_previous', 'SEC-9: ... an out-of-range number');
:su

-- ===== S2 review round (REV-12..REV-15) =============================================================
-- REV-14: the spouses are counted apart (the old keys keep their meaning).
select is((:'del_r'::jsonb ->> 'skipped_spouses') || '/' || (:'undo1_r'::jsonb ->> 'skipped_spouses'), '1/1', 'REV-14: guests_bulk and guests_bulk_undo count the spouses in `skipped_spouses`');
select is((:'mark_r'::jsonb ->> 'skipped_spouses') || '/' || (:'mark2_r'::jsonb ->> 'skipped_spouses'), '1/1', 'REV-14: rsvp_mark_presence counts the spouses in `skipped_spouses`');
select is((:'rest_r'::jsonb ->> 'left_spouses') || '/' || (:'rest_r'::jsonb ->> 'left'), '1/1', 'REV-14: rsvp_restore_responses counts the spouses in `left_spouses` (and in `left`)');
select tests.login(:'w1_founder'::uuid);
select public.rsvp_mark_presence(array[gen_random_uuid(), :'sa1']::uuid[], 'no') as r \gset mark3_
:su
select is((:'mark3_r'::jsonb ->> 'skipped') || '/' || (:'mark3_r'::jsonb ->> 'skipped_spouses'), '2/1', 'REV-14: an unknown id is in `skipped` but not in `skipped_spouses`');
select is((:'del_r'::jsonb ->> 'skipped') = (:'del_r'::jsonb ->> 'skipped_spouses'), true, 'REV-14: the old key `skipped` is still there');

-- REV-12: undoing deletions of people who sit at two different tables, in both orders (the seat trigger
-- locks the table of each person: the undo takes them all in id order up front)
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('f1000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'E6', 'b4000000-0000-4000-8000-000000000001'),
  ('f1000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'E7', 'b4000000-0000-4000-8000-000000000002');
select tests.login(:'w1_founder'::uuid);
select lives_ok($$select public.guests_bulk_undo('[{"id":"f1000000-0000-4000-8000-000000000006","op":"delete","deleted":true},{"id":"f1000000-0000-4000-8000-000000000007","op":"delete","deleted":true}]'::jsonb)$$, 'REV-12: redo of two deletions at two tables');
select lives_ok($$select public.guests_bulk_undo('[{"id":"f1000000-0000-4000-8000-000000000007","op":"restore","deleted":false},{"id":"f1000000-0000-4000-8000-000000000006","op":"restore","deleted":false}]'::jsonb)$$, 'REV-12: undo of the two, in the opposite order');
:su
select is((select count(*)::int from public.guests where id in ('f1000000-0000-4000-8000-000000000006', 'f1000000-0000-4000-8000-000000000007') and deleted_at is null and seat is not null), 2, 'REV-12: both are back, seated');

-- REV-13: a cross-table swap that would move a spouse has its own code; a swap in one table is a plain one
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('f1000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'E8', 'b4000000-0000-4000-8000-000000000002');
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.guests_set_seat(%L, %L, 1, %L)$$, 'f1000000-0000-4000-8000-000000000008', :'t1', :'sa1'), 'P0001', 'seat_spouse', 'REV-13: a person cannot swap with a spouse across tables');
select throws_ok(format($$select public.guests_set_seat(%L, 'b4000000-0000-4000-8000-000000000002', (select seat from public.guests where id = 'f1000000-0000-4000-8000-000000000008'), %L)$$, :'sa1', 'f1000000-0000-4000-8000-000000000008'), 'P0001', 'seat_spouse', 'REV-13: ... nor a spouse with a person, from the spouse side');
select lives_ok(format($$select public.guests_set_seat(%L, %L, 2, %L)$$, :'sa1', :'t1', :'sb1'), 'REV-13: the two spouses can swap their seats inside the table');
:su
select is(tests.seats(array[:'sa1', :'sb1']::uuid[]), '2,1', 'REV-13: ... and they did');

-- REV-15: the wedding is mandatory in both admin functions
select throws_ok($$select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000002', 'B')$$, '42883', null, 'REV-15: admin_mark_spouse has no form without the wedding');
select throws_ok($$select private.admin_mark_spouse('f0000000-0000-4000-8000-000000000002', 'B', null)$$, 'P0001', 'guest_not_found', 'REV-15: a null wedding finds nothing');
select throws_ok($$select private.admin_unmark_spouse('{"guest":"f3000000-0000-4000-8000-000000000011","slot":"A"}'::jsonb, 'd0000000-0000-4000-8000-000000000001')$$, 'P0001', 'guest_not_found', 'REV-15: admin_unmark_spouse refuses a person of another wedding');

-- ===== Audit (AC27): structural columns in, no names, notes or preferences ========================
select is((select count(*)::int from public.audit_log where table_name in ('guests', 'guest_tables', 'rsvp_responses')
  and (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~* '(nomefinto|cognomefinto|beafinta|adafinta|pnome|pcognome|sentinella|provab)'), 0, 'AC27: no sentinel name, note or preference in the audit of guests, tables and answers');
select ok(exists (select 1 from public.audit_log where table_name = 'guests' and new_data ? 'spouse' and new_data ? 'witness' and new_data ? 'seat'), 'AC27: spouse, witness and seat are audited as structural data');
select ok(exists (select 1 from public.audit_log where table_name = 'guest_tables' and new_data ? 'spouses' and new_data ? 'seat_witnesses' and new_data ? 'pos_x' and new_data ? 'shape'), 'AC27: spouses, seat_witnesses, position and shape too');

select * from finish();
rollback;
