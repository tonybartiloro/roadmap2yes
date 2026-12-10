-- FEAT-2026-012 / T1: guests.party_only (R-10, ADR-0006). Default, check + trigger on every path (insert,
-- update, guests_set_seat, guests_restore_seats), guests_bulk party_on / party_off / assign_table (skips)
-- and the other ops, guests_bulk_undo op `party`, set_seat_witnesses, delete / restore, family and import,
-- audit, read-only and other-wedding callers (AC2, AC3, AC6, AC8, AC10; BR2, BR4, BR5, BR7). All data is FAKE.
-- The public RPC keys are in rsvp_public.test.sql, the anon grants in rsvp_rls.test.sql.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(82);

select * from tests.make_wedding('po1') \gset w1_
select * from tests.make_wedding('po2') \gset w2_
select tests.make_user('po.family@example.test') as fam \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');
select id as sa1 from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'A' \gset
select id as t1 from public.guest_tables where wedding_id = :'w1_wedding'::uuid and spouses \gset

-- tests.pv(n...) = "table/seat/party" of the guests f7...nn in the order given (owner only).
create function tests.pv(p int[]) returns text language sql as $$
  select string_agg(coalesce(g.table_id::text, '-') || '/' || coalesce(g.seat::text, '-') || '/' || g.party_only::text, ' ' order by u.o)
  from unnest(p) with ordinality u(n, o)
  join public.guests g on g.id = ('f7000000-0000-4000-8000-0000000000' || lpad(u.n::text, 2, '0'))::uuid
$$;
create function tests.pid(n int) returns uuid language sql immutable as $$
  select ('f7000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;

-- the helpers are reachable by the logged-in role in this transaction only (rolled back)
grant usage on schema tests to authenticated;
grant execute on function tests.pid(int) to authenticated;

insert into public.guest_groups (id, wedding_id, name) values ('a7000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Gruppo Test');
-- TA: live table of the first people; TB: will be deleted (its people keep the pointer); TC: target of assign_table
insert into public.guest_tables (id, wedding_id, name, capacity) values
  ('b7000000-0000-4000-8000-00000000000a', :'w1_wedding'::uuid, 'TA', 5),
  ('b7000000-0000-4000-8000-00000000000b', :'w1_wedding'::uuid, 'TB', 5),
  ('b7000000-0000-4000-8000-00000000000c', :'w1_wedding'::uuid, 'TC', 5);
insert into public.guests (id, wedding_id, first_name, last_name, table_id) values
  (tests.pid(1), :'w1_wedding'::uuid, 'Marco', 'Rossi', 'b7000000-0000-4000-8000-00000000000a'),
  (tests.pid(2), :'w1_wedding'::uuid, 'Lia', 'Verdi', 'b7000000-0000-4000-8000-00000000000a'),
  (tests.pid(3), :'w1_wedding'::uuid, 'Gino', 'Neri', null),
  (tests.pid(4), :'w1_wedding'::uuid, 'Pia', 'Bianchi', 'b7000000-0000-4000-8000-00000000000b'),
  (tests.pid(5), :'w1_wedding'::uuid, 'Ugo', 'Gialli', null);
insert into public.guests (id, wedding_id, first_name, last_name) values (tests.pid(99), :'w2_wedding'::uuid, 'Altro', 'Matrimonio');

-- ===== Default, and the rule on direct writes (check + trigger) ======================================
select is((select count(*)::int from public.guests where party_only and wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid)), 0, 'AC10: every existing person of the test weddings is "Tutto" (default false)');
select is((select column_default || '/' || is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'guests' and column_name = 'party_only'),
  'false/NO', 'AC10: the column is NOT NULL with default false (existing rows get "Tutto")');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'guests_a_party'
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), 0, 'private.guests_a_party() is not executable by anon or authenticated');
select is(tests.pv(array[1,2]), 'b7000000-0000-4000-8000-00000000000a/1/false b7000000-0000-4000-8000-00000000000a/2/false', 'sanity: 1 and 2 are seated');
select throws_ok(format($$insert into public.guests (wedding_id, first_name, table_id, party_only) values (%L, 'X', 'b7000000-0000-4000-8000-00000000000a', true)$$, :'w1_wedding'::uuid),
  'P0001', 'party_only_table', 'insert path: a party-only person with a table is refused with a stable code');
select throws_ok(format($$insert into public.guests (wedding_id, first_name, spouse, party_only) values (%L, 'X', 'B', true)$$, :'w1_wedding'::uuid),
  'P0001', 'party_only_spouse', 'insert path: a party-only spouse is refused with a stable code');
select lives_ok(format($$insert into public.guests (id, wedding_id, first_name, last_name, party_only) values (tests.pid(6), %L, 'Elsa', 'Blu', true)$$, :'w1_wedding'::uuid),
  'insert path: a party-only person without a table is accepted');
select is(tests.pv(array[6]), '-/-/true', 'and has no table and no seat');
select throws_ok($$update public.guests set party_only = true where id = tests.pid(1)$$, 'P0001', 'party_only_table', 'update: marking a seated person without freeing the table is refused');
select is(tests.pv(array[1]), 'b7000000-0000-4000-8000-00000000000a/1/false', 'and nothing changed');
select throws_ok($$update public.guests set table_id = 'b7000000-0000-4000-8000-00000000000a' where id = tests.pid(6)$$, 'P0001', 'party_only_table', 'update: seating a party-only person is refused');
select throws_ok(format($$update public.guests set party_only = true where id = %L$$, :'sa1'), 'P0001', 'party_only_spouse', 'update: a spouse can never be party-only');
select lives_ok($$update public.guests set party_only = true, table_id = null where id = tests.pid(3)$$, 'update: flag and "no table" in one statement are accepted');
-- triggers off for this transaction only (no lock on the table, unlike ALTER TABLE ... DISABLE TRIGGER)
set local session_replication_role = replica;
select throws_ok($$update public.guests set table_id = 'b7000000-0000-4000-8000-00000000000a' where id = tests.pid(6)$$, '23514', null, 'backstop: the check refuses a table for a party-only person even with the trigger off');
select throws_ok(format($$update public.guests set party_only = true where id = %L$$, :'sa1'), '23514', null, 'backstop: the check refuses a party-only spouse even with the trigger off');
set local session_replication_role = origin;
update public.guests set party_only = false where id = tests.pid(3);

-- ===== guests_set_seat and guests_restore_seats refuse them (not redefined: the trigger answers) ===========
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_set_seat(tests.pid(6), 'b7000000-0000-4000-8000-00000000000a', 3, null)$$, 'P0001', 'party_only_table', 'guests_set_seat: a party-only person is refused with party_only_table');
select throws_ok($$select public.guests_restore_seats(jsonb_build_array(jsonb_build_object('id', tests.pid(6), 'table_id', 'b7000000-0000-4000-8000-00000000000a', 'seat', 3)))$$,
  'P0001', 'party_only_table', 'guests_restore_seats: the Annulla of "Cambia posto" on a person marked meanwhile is refused with party_only_table');
:su
select is(tests.pv(array[6]), '-/-/true', 'and the person is still without table and seat');

-- ===== guests_bulk party_on: clears table and seat, also of a deleted table ================================
update public.guest_tables set deleted_at = now() where id = 'b7000000-0000-4000-8000-00000000000b';
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk(array[tests.pid(2), tests.pid(4), tests.pid(3), tests.pid(6), :'sa1'::uuid], 'party_on') as r \gset on1_
:su
select is((:'on1_r'::jsonb ->> 'changed') || '/' || (:'on1_r'::jsonb ->> 'skipped_spouses'), '3/1', 'party_on: 3 change (2 seated, 4 at a DELETED table, 3 free); 6 already has it; the spouse is skipped');
select is(tests.pv(array[2,4,3]), '-/-/true -/-/true -/-/true', 'party_on: no table and no seat, also for the person pointing to the deleted table');
select is((select party_only from public.guests where id = :'sa1'), false, 'party_on: the spouse is untouched');
select is(jsonb_array_length(:'on1_r'::jsonb -> 'previous'), 3, 'previous lists only the 3 changed people');
select is((select jsonb_agg(distinct x ->> 'op') from jsonb_array_elements(:'on1_r'::jsonb -> 'previous') x), '["party"]'::jsonb, 'previous has op party (the shape of the undo)');
select is((select x ->> 'table_id' || '/' || (x ->> 'seat') || '/' || (x ->> 'party_only') from jsonb_array_elements(:'on1_r'::jsonb -> 'previous') x where x ->> 'id' = tests.pid(2)::text),
  'b7000000-0000-4000-8000-00000000000a/2/false', 'previous carries table, seat and the old value');
select is((select x ->> 'table_id' from jsonb_array_elements(:'on1_r'::jsonb -> 'previous') x where x ->> 'id' = tests.pid(4)::text), 'b7000000-0000-4000-8000-00000000000b', 'previous keeps the (deleted) table of person 4');
select is((:'on1_r'::jsonb ->> 'skipped_party'), '0', 'party_on: skipped_party is present and 0');

-- ===== assign_table skips party people; the other ops do not fail on them =================================
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk(array[tests.pid(2), tests.pid(5), tests.pid(6)], 'assign_table', 'b7000000-0000-4000-8000-00000000000c') as r \gset as1_
:su
select is((:'as1_r'::jsonb ->> 'changed') || '/' || (:'as1_r'::jsonb ->> 'skipped_party') || '/' || (:'as1_r'::jsonb ->> 'skipped_spouses') || '/' || (:'as1_r'::jsonb ->> 'skipped'), '1/2/0/0', 'assign_table: one seated, 2 party people skipped and reported as skipped_party');
select is(tests.pv(array[2,6]), '-/-/true -/-/true', 'assign_table: the party people have no table');
select is((select table_id from public.guests where id = tests.pid(5)), 'b7000000-0000-4000-8000-00000000000c'::uuid, 'assign_table: the other person is seated');
select tests.login(:'w1_founder'::uuid);
select is((public.guests_bulk(array[tests.pid(1), tests.pid(2)], 'assign_table', 'b7000000-0000-4000-8000-00000000000a') ->> 'skipped_party'), '1', 'assign_table with a party person among them counts it');
select is((public.guests_bulk(array[tests.pid(1)], 'assign_table', 'b7000000-0000-4000-8000-00000000000a') ->> 'skipped_party'), '0', 'assign_table without party people: skipped_party 0');
select is((public.guests_bulk(array[tests.pid(2), tests.pid(6)], 'assign_group', 'a7000000-0000-4000-8000-000000000001') ->> 'changed'), '2', 'assign_group works on party people');
select is((public.guests_bulk(array[tests.pid(2), tests.pid(6)], 'delete') ->> 'changed'), '2', 'delete works on party people');
select is((public.guests_bulk(array[tests.pid(2), tests.pid(6)], 'restore') ->> 'changed'), '2', 'restore works on party people');
:su
select is(tests.pv(array[2,6]), '-/-/true -/-/true', 'BR5: after delete and restore the sign is kept and there is no table');
update public.guests set deleted_at = now() where id = tests.pid(6);
update public.guests set deleted_at = null where id = tests.pid(6);
select is(tests.pv(array[6]), '-/-/true', 'BR5: a plain soft delete and restore of a party person keeps the sign, no table');
select throws_ok($$update public.guests set table_id = 'b7000000-0000-4000-8000-00000000000a', deleted_at = null where id = tests.pid(6)$$, 'P0001', 'party_only_table', 'and a restore cannot bring them to a table');
-- restoring the deleted table later does not seat the people who pointed to it (they were cleared)
update public.guest_tables set deleted_at = null where id = 'b7000000-0000-4000-8000-00000000000b';
select is(tests.pv(array[4]), '-/-/true', 'BR4: restoring the table does not bring the party person back');
update public.guest_tables set deleted_at = now() where id = 'b7000000-0000-4000-8000-00000000000b';

-- ===== guests_bulk_undo, op party =========================================================================
-- (a) the undo of E1: table 2 live, seat free; person 4's table is deleted; person 3 never had one
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk_undo(:'on1_r'::jsonb -> 'previous') as r \gset un1_
:su
select is((:'un1_r'::jsonb ->> 'restored') || '/' || (:'un1_r'::jsonb ->> 'seat_moved'), '3/0', 'undo party: 3 flags restored, no seat moved');
select is(tests.pv(array[2]), 'b7000000-0000-4000-8000-00000000000a/2/false', 'undo party: back at the live table, at the same seat (free)');
select is(tests.pv(array[4,3]), '-/-/false -/-/false', 'undo party: the person of the deleted table stays without table (flag restored); the free person too');
-- (b) seat taken: mark 2 again, then others take seats 1 and 2
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk(array[tests.pid(2)], 'party_on') as r \gset on2_
:su
update public.guests set table_id = 'b7000000-0000-4000-8000-00000000000a' where id = tests.pid(3);
update public.guests set table_id = 'b7000000-0000-4000-8000-00000000000a' where id = tests.pid(4);
select is(tests.pv(array[1,3,4]), 'b7000000-0000-4000-8000-00000000000a/1/false b7000000-0000-4000-8000-00000000000a/2/false b7000000-0000-4000-8000-00000000000a/3/false', 'sanity: seats 1 to 3 taken by others (1, 3, 4)');
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk_undo(:'on2_r'::jsonb -> 'previous') as r \gset un2_
:su
select is((:'un2_r'::jsonb ->> 'restored') || '/' || (:'un2_r'::jsonb ->> 'seat_moved'), '1/1', 'undo party with the seat taken: restored, and seat_moved counts it');
select is(tests.pv(array[2]), 'b7000000-0000-4000-8000-00000000000a/4/false', 'undo party: the first free seat is given');
-- (c) a deleted person is skipped
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk(array[tests.pid(3)], 'party_on') as r \gset on3_
:su
update public.guests set deleted_at = now() where id = tests.pid(3);
select tests.login(:'w1_founder'::uuid);
select is((public.guests_bulk_undo(:'on3_r'::jsonb -> 'previous') ->> 'restored'), '0', 'undo party on a deleted person: skipped');
:su
select is(tests.pv(array[3]), '-/-/true', 'and they keep the sign, without a table');
update public.guests set deleted_at = null where id = tests.pid(3);
-- (d) undo of party_off: flag back only if not seated
select tests.login(:'w1_founder'::uuid);
select public.guests_bulk(array[tests.pid(3), tests.pid(6)], 'party_off') as r \gset off_
:su
select is((:'off_r'::jsonb ->> 'changed'), '2', 'party_off: both change');
select is((select jsonb_agg(x ->> 'party_only' order by x ->> 'id') from jsonb_array_elements(:'off_r'::jsonb -> 'previous') x), '["true", "true"]'::jsonb, 'party_off: previous carries the old value (true)');
update public.guests set table_id = 'b7000000-0000-4000-8000-00000000000c' where id = tests.pid(3);
select tests.login(:'w1_founder'::uuid);
select is((public.guests_bulk_undo(:'off_r'::jsonb -> 'previous') ->> 'restored'), '1', 'undo of party_off: one flag back; the person seated meanwhile is skipped');
:su
select is(tests.pv(array[3,6]), 'b7000000-0000-4000-8000-00000000000c/2/false -/-/true', 'the seated person stays "Tutto" and seated; the other is at the party again');
-- (e) an assign_table item for a person now at the party is skipped; spouses and bad items
select tests.login(:'w1_founder'::uuid);
select is((public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', tests.pid(6), 'op', 'assign_table', 'table_id', 'b7000000-0000-4000-8000-00000000000a', 'seat', 1))) ->> 'restored'),
  '0', 'undo assign_table on a person now at the party: skipped, no error');
select is((public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', :'sa1'::uuid, 'op', 'party', 'party_only', true, 'table_id', null, 'seat', null))) ->> 'skipped_spouses'), '1', 'undo party on a spouse: skipped and counted');
select throws_ok($$select public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', tests.pid(6), 'op', 'party', 'party_only', 'true')))$$, 'P0001', 'invalid_previous', 'undo party: the string "true" is not a boolean (strict, like family and import)');
select throws_ok($$select public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', tests.pid(6), 'op', 'party')))$$, 'P0001', 'invalid_previous', 'undo party without party_only: invalid_previous');
select throws_ok($$select public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', tests.pid(6), 'op', 'party', 'party_only', 'maybe')))$$, 'P0001', 'invalid_previous', 'undo party with a non-boolean value: invalid_previous');
select is((public.guests_bulk_undo('[]') ->> 'seat_moved'), '0', 'the return always has seat_moved');
:su
select is(tests.pv(array[6]), '-/-/true', 'sanity: person 6 at the party, no table');

-- ===== set_seat_witnesses skips party people ===============================================================
update public.guests set witness = true where id in (tests.pid(1), tests.pid(6));
update public.guests set table_id = null where id = tests.pid(1);
select tests.login(:'w1_founder'::uuid);
select public.set_seat_witnesses(:'t1'::uuid, true, array[tests.pid(1), tests.pid(6)]) as r \gset wi_
:su
select is((:'wi_r'::jsonb ->> 'changed'), '1', 'witnesses ON: only the person who can sit is moved (the party witness is skipped, no error)');
select is((select table_id = :'t1'::uuid from public.guests where id = tests.pid(1)), true, 'the normal witness is at the wedding-party table');
select is(tests.pv(array[6]), '-/-/true', 'the party witness has no table and no seat');
select is(jsonb_array_length(:'wi_r'::jsonb -> 'previous'), 1, 'previous lists only the person moved');
select tests.login(:'w1_founder'::uuid);
select is((public.set_seat_witnesses(:'t1'::uuid, false) ->> 'changed'), '1', 'witnesses OFF works with a party witness around');
:su

-- ===== create_guest_family and import_guests ==========================================================
select tests.login(:'w1_founder'::uuid);
select public.create_guest_family('Famiglia Test', 'A', '[{"first_name":"Anna","last_name":"Rossi","party_only":true},{"first_name":"Luca","party_only":false},{"first_name":"Gigi"},{"first_name":"Neo","party_only":null}]') as f \gset fam_
:su
select is((select string_agg(first_name || ':' || party_only::text, ',' order by first_name) from public.guests where group_id = (:'fam_f'::jsonb ->> 'group_id')::uuid),
  'Anna:true,Gigi:false,Luca:false,Neo:false', 'family: party_only true / false / absent / null');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.create_guest_family('Famiglia Rotta', 'A', '[{"first_name":"Ok"},{"first_name":"Bad","party_only":"yes"}]')$$, 'P0001', 'invalid_row', 'family: a string is not a boolean: invalid_row');
select throws_ok($$select public.create_guest_family('Famiglia Rotta', 'A', '[{"first_name":"Bad","party_only":1}]')$$, 'P0001', 'invalid_row', 'family: a number is not a boolean: invalid_row');
:su
select is((select count(*)::int from public.guest_groups where name = 'Famiglia Rotta') + (select count(*)::int from public.guests where first_name in ('Ok', 'Bad')), 0, 'family: a bad row rolls back the whole family');
select tests.login(:'w1_founder'::uuid);
select public.import_guests('[{"first_name":"Sara","last_name":"Gialli","party_only":true,"group":"Importati"},{"first_name":"Tino","last_name":"Gialli","group":"Importati"},{"first_name":"Ugo","last_name":"Verdi","party_only":false}]') as i \gset imp_
:su
select is((select string_agg(first_name || ':' || party_only::text, ',' order by first_name) from public.guests where import_batch_id = (:'imp_i'::jsonb ->> 'batch_id')::uuid),
  'Sara:true,Tino:false,Ugo:false', 'import: party_only true / absent / false');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.import_guests('[{"first_name":"Bad","party_only":"maybe"}]')$$, 'P0001', 'invalid_row', 'import: a value that is not a boolean is invalid_row');
select throws_ok($$select public.import_guests('[{"first_name":"Bad","party_only":"true"}]')$$, 'P0001', 'invalid_row', 'import: the string "true" is not a boolean either');
:su
select is((select count(*)::int from public.guests where first_name = 'Bad'), 0, 'import: nothing saved for a bad row');

-- ===== Read-only and other-wedding callers change nothing =================================================
select tests.login(:'fam'::uuid);
select is((public.guests_bulk(array[tests.pid(5)], 'party_on') ->> 'changed'), '0', 'a member without guests/write: party_on changes nothing');
:su
select is(tests.pv(array[5]), 'b7000000-0000-4000-8000-00000000000c/1/false', 'and the person is untouched');
select tests.login(:'w1_founder'::uuid);
select is((public.guests_bulk(array[tests.pid(99)], 'party_on') ->> 'changed'), '0', 'another wedding: party_on changes nothing');
select is((public.guests_bulk_undo(jsonb_build_array(jsonb_build_object('id', tests.pid(99), 'op', 'party', 'party_only', true, 'table_id', null, 'seat', null))) ->> 'restored'), '0', 'another wedding: undo party changes nothing');
:su
select is((select party_only from public.guests where id = tests.pid(99)), false, 'the other wedding person is still "Tutto"');

-- ===== admin_mark_spouse on a party-only person fails (not redefined: the trigger answers) =================
-- a wedding as the migration of FEAT-2026-010 left the old ones: no spouse (triggers off only to build it)
set local session_replication_role = replica;
insert into public.weddings (id) values ('d7000000-0000-4000-8000-000000000001');
set local session_replication_role = origin;
insert into public.guests (id, wedding_id, first_name, last_name, party_only) values
  (tests.pid(80), 'd7000000-0000-4000-8000-000000000001', 'Rita', 'Verdi', true);
select throws_ok($$select private.admin_mark_spouse(tests.pid(80), 'A', 'd7000000-0000-4000-8000-000000000001')$$, 'P0001', 'party_only_spouse', 'admin_mark_spouse on a party-only person fails with party_only_spouse (clear the flag first)');
select is(tests.pv(array[80]), '-/-/true', 'and the person is unchanged');

-- ===== Audit and grants ====================================================================================
select ok(exists (select 1 from public.audit_log a where a.table_name = 'guests' and a.new_data ->> 'party_only' = 'true'), 'BR7: party_only enters audit_log (structural, like category)');
select is((select count(*)::int from public.audit_log a where a.table_name = 'guests' and (a.new_data ? 'first_name' or a.new_data ? 'last_name')), 0, 'the audit still carries no personal key');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.guests'::regclass and conname = 'guests_party_only_check'), 'the check exists');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.guests'::regclass and tgname = 'guests_a_party' and not tgisinternal), 'the trigger exists');
select ok('guests_a_party' < 'guests_a_seat', 'the party trigger sorts before the seat trigger (the code is the one the client sees)');

select * from finish();
rollback;
