-- FEAT-2026-038: guests_accept_seats / guests_undo_accept_seats (AC3, AC6-AC8). Every condition of
-- `seats_changed` one at a time with no row changed, the seats given in order around who is already
-- there, "Annulla" skipping who was moved or deleted, permissions and wrong shapes. All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(43);

select * from tests.make_wedding('sg1') \gset w1_
select * from tests.make_wedding('sg2') \gset w2_
select tests.make_user('sg.planner@example.test') as ro \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'ro'::uuid, 'planner');
delete from private.role_permissions where role = 'planner';
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
select id as sa from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'A' \gset
select id as sposi from public.guest_tables where wedding_id = :'w1_wedding'::uuid and spouses \gset

-- pid(n) people, tid(n) tables of these tests.
create function tests.pid(n int) returns uuid language sql immutable as $$
  select ('f8000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.tid(n int) returns uuid language sql immutable as $$
  select ('b8000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
-- items(person, table, person, table, ...)
create function tests.items(variadic p int[]) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('id', tests.pid(p[i]), 'table_id', tests.tid(p[i + 1])) order by i)
  from generate_series(1, cardinality(p), 2) i $$;
-- "table number:seat" of each person, in the order given.
create function tests.at(variadic p int[]) returns text language sql as $$
  select string_agg(coalesce(right(g.table_id::text, 2)::int::text, '-') || ':' || coalesce(g.seat::text, '-'), ' ' order by u.o)
  from unnest(p) with ordinality u(n, o)
  join public.guests g on g.id = tests.pid(u.n) $$;
-- Everything the functions could touch: must be identical after a refusal.
create function tests.snap() returns text language sql as $$
  select string_agg(g.id::text || coalesce(g.table_id::text, '-') || coalesce(g.seat::text, '-') || g.version, ',' order by g.id)
  from public.guests g $$;
grant usage on schema tests to authenticated;
grant execute on function tests.pid(int), tests.tid(int), tests.items(int[]) to authenticated;

-- T1 cap 5 (two people, seats 2 and 4), T2 cap 2 empty, T3 no capacity, T4 deleted, T9 of the other wedding.
insert into public.guest_tables (id, wedding_id, name, capacity) values
  (tests.tid(1), :'w1_wedding'::uuid, 'T1', 5), (tests.tid(2), :'w1_wedding'::uuid, 'T2', 2),
  (tests.tid(3), :'w1_wedding'::uuid, 'T3', null), (tests.tid(4), :'w1_wedding'::uuid, 'T4', 5),
  (tests.tid(9), :'w2_wedding'::uuid, 'T9', 8);
insert into public.guests (id, wedding_id, first_name, table_id)
  select tests.pid(n), :'w1_wedding'::uuid, 'P' || n, case when n in (1, 2) then tests.tid(1) when n = 8 then tests.tid(4) end
  from generate_series(1, 9) n;
insert into public.guests (id, wedding_id, first_name) values (tests.pid(99), :'w2_wedding'::uuid, 'Altro');
update public.guests set seat = 4 where id = tests.pid(2);
update public.guests set seat = 2 where id = tests.pid(1);
update public.guest_tables set deleted_at = now() where id = tests.tid(4);
select tests.snap() as s0 \gset

-- ===== Accept: seats around who is already there, in the order of the array ==========================
select tests.login(:'w1_founder'::uuid);
select public.guests_accept_seats(tests.items(5, 1, 3, 1, 8, 1)) as r \gset acc_
:su
select is(tests.at(5, 3, 8), '1:1 1:3 1:5', 'AC3: lowest free seats in the given order, a pointer to a deleted table is "without a table"');
select is(tests.at(1, 2), '1:2 1:4', 'AC3: who was there keeps the same seat');
select is((:'acc_r'::jsonb -> 'seated' -> 0),
  jsonb_build_object('id', tests.pid(5), 'table_id', tests.tid(1), 'seat', 1), 'returns id, table and seat');
select is((select jsonb_agg(x ->> 'id') from jsonb_array_elements(:'acc_r'::jsonb -> 'seated') x),
  jsonb_build_array(tests.pid(5), tests.pid(3), tests.pid(8)), '... in seating order');

-- ===== Undo ==========================================================================================
update public.guests set table_id = tests.tid(2) where id = tests.pid(3);
update public.guests set seat = 3 where id = tests.pid(8) and seat = 5;
select tests.login(:'w1_founder'::uuid);
select is(public.guests_undo_accept_seats(tests.items(5, 1, 3, 1, 8, 1)), '{"removed": 2, "kept": 1}'::jsonb,
  'AC8: who was moved stays, the others (any seat) are without a table');
:su
select is(tests.at(5, 3, 8, 1, 2), '-:- 2:1 -:- 1:2 1:4', 'AC8: the others at the table are untouched');
select tests.login(:'w1_founder'::uuid);
select lives_ok($$select public.guests_accept_seats(tests.items(5, 1, 8, 1))$$, 'accept again');
:su
update public.guests set deleted_at = now() where id = tests.pid(8);
select tests.login(:'w1_founder'::uuid);
select is(public.guests_undo_accept_seats(tests.items(5, 1, 8, 1)), '{"removed": 1, "kept": 1}'::jsonb, 'AC8: a deleted person is skipped');
:su
select is((select table_id from public.guests where id = tests.pid(8)), tests.tid(1), '... and keeps the pointer for a later restore');
update public.guests set deleted_at = null, table_id = null where id = tests.pid(8);
update public.guests set table_id = null where id = tests.pid(3);

-- ===== seats_changed, one condition at a time; no row changed ========================================
select tests.snap() as s1 \gset
create temp table refused (label text primary key, ok boolean);
grant insert, select on refused to authenticated;

-- each: person 3 -> T1 is fine, person 5 makes the call fail
update public.guests set table_id = tests.tid(2) where id = tests.pid(5);
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(3, 1, 5, 1))$$, 'P0001', 'seats_changed', 'the person has a live table now');
:su
select is(tests.at(3), '-:-', '... and nobody else of the call was seated');
update public.guests set table_id = null where id = tests.pid(5);

update public.guests set deleted_at = now() where id = tests.pid(5);
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(3, 1, 5, 1))$$, 'P0001', 'seats_changed', 'the person was deleted');
:su
update public.guests set deleted_at = null, party_only = true where id = tests.pid(5);
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(3, 1, 5, 1))$$, 'P0001', 'seats_changed', 'the person comes only to the party now');
:su
update public.guests set party_only = false where id = tests.pid(5);
insert into public.rsvp_responses (id, wedding_id, status) values (tests.pid(5), :'w1_wedding'::uuid, 'no');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(3, 1, 5, 1))$$, 'P0001', 'seats_changed', 'the person answered no');
:su
update public.rsvp_responses set status = 'yes' where id = tests.pid(5);
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.guests_accept_seats(%L::jsonb)$$, jsonb_build_array(jsonb_build_object('id', :'sa', 'table_id', tests.tid(1)))),
  'P0001', 'seats_changed', 'a spouse');
select throws_ok(format($$select public.guests_accept_seats(%L::jsonb)$$, jsonb_build_array(jsonb_build_object('id', tests.pid(5), 'table_id', :'sposi'))),
  'P0001', 'seats_changed', 'the table of the couple');
select throws_ok($$select public.guests_accept_seats(tests.items(5, 3))$$, 'P0001', 'seats_changed', 'a table without capacity');
select throws_ok($$select public.guests_accept_seats(tests.items(5, 4))$$, 'P0001', 'seats_changed', 'a deleted table');
select throws_ok($$select public.guests_accept_seats(tests.items(5, 9))$$, 'P0001', 'seats_changed', 'the table of another wedding');
select throws_ok($$select public.guests_accept_seats(tests.items(99, 1))$$, 'P0001', 'seats_changed', 'the person of another wedding');
select throws_ok($$select public.guests_accept_seats(tests.items(3, 2, 5, 2, 6, 2))$$, 'P0001', 'seats_changed', 'one more than the capacity');
:su
-- "Senza posto" and who said no still take a seat (BR2): T2 with a seatless person has 1 seat left
update public.guests set table_id = tests.tid(2) where id = tests.pid(9);
update public.guests set seat = null where id = tests.pid(9);
insert into public.rsvp_responses (id, wedding_id, status) values (tests.pid(9), :'w1_wedding'::uuid, 'no');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(3, 2, 5, 2))$$, 'P0001', 'seats_changed', 'BR2: seatless people and who said no count');
:su
update public.guests set table_id = null where id = tests.pid(9);

-- ===== Witnesses and children (BR6, BR7) =============================================================
insert into public.guest_groups (id, wedding_id, name)
  values ('a8000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Famiglia Prova');
update public.guests set group_id = 'a8000000-0000-4000-8000-000000000001' where id in (tests.pid(3), tests.pid(5));
update public.guests set category = 'child' where id = tests.pid(5);
update public.guests set witness = true where id = tests.pid(6);
update public.guest_tables set seat_witnesses = true where id = :'sposi';
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(6, 1))$$, 'P0001', 'seats_changed', 'BR7: a witness, the switch is on');
select throws_ok($$select public.guests_accept_seats(tests.items(5, 1))$$, 'P0001', 'seats_changed', 'BR6: a child alone');
select throws_ok($$select public.guests_accept_seats(tests.items(5, 1, 3, 2))$$, 'P0001', 'seats_changed', 'BR6: the adult goes to another table');
:su
update public.guest_tables set seat_witnesses = false where id = :'sposi';
update public.guests set table_id = tests.tid(1) where id = tests.pid(3);
insert into public.rsvp_responses (id, wedding_id, status) values (tests.pid(3), :'w1_wedding'::uuid, 'no');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(5, 1))$$, 'P0001', 'seats_changed', 'BR6: the adult there said no');
:su
update public.rsvp_responses set status = 'yes' where id = tests.pid(3);
select tests.login(:'w1_founder'::uuid);
select lives_ok($$select public.guests_accept_seats(tests.items(5, 1, 6, 1))$$, 'BR6: with an adult already there; BR7: switch off');
select public.guests_undo_accept_seats(tests.items(5, 1, 6, 1)) \gset undo_
:su
update public.guests set table_id = null where id = tests.pid(3);
select tests.login(:'w1_founder'::uuid);
select lives_ok($$select public.guests_accept_seats(tests.items(5, 1, 3, 1))$$, 'BR6: child and adult arriving together');
select public.guests_undo_accept_seats(tests.items(5, 1, 3, 1)) \gset undo2_
:su

-- ===== Wrong shapes ==================================================================================
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_accept_seats('{}'::jsonb)$$, 'P0001', 'invalid_items', 'not an array');
select throws_ok($$select public.guests_accept_seats('[]'::jsonb)$$, 'P0001', 'invalid_items', 'no items');
select throws_ok($$select public.guests_accept_seats(null)$$, 'P0001', 'invalid_items', 'null');
select throws_ok($$select public.guests_accept_seats('[1]'::jsonb)$$, 'P0001', 'invalid_items', 'not an object');
select throws_ok($$select public.guests_accept_seats('[{"id":"f8000000-0000-4000-8000-000000000003"}]'::jsonb)$$, 'P0001', 'invalid_items', 'no table_id');
select throws_ok($$select public.guests_accept_seats('[{"id":"x","table_id":"y"}]'::jsonb)$$, 'P0001', 'invalid_items', 'bad ids');
select throws_ok($$select public.guests_accept_seats(tests.items(3, 1, 3, 1))$$, 'P0001', 'invalid_items', 'a repeated person');
select throws_ok($$select public.guests_accept_seats((select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'table_id', tests.tid(1))) from generate_series(1, 1001)))$$,
  'P0001', 'invalid_items', 'more than 1000 items');
select throws_ok($$select public.guests_undo_accept_seats('[]'::jsonb)$$, 'P0001', 'invalid_items', 'undo: the same shapes');

-- ===== Permissions ===================================================================================
:su
select tests.login(:'ro'::uuid);
select throws_ok($$select public.guests_accept_seats(tests.items(3, 1))$$, '42501', null, 'a read-only member cannot accept');
select throws_ok($$select public.guests_undo_accept_seats(tests.items(1, 1))$$, '42501', null, 'a read-only member cannot undo');
:su
select tests.login(:'w2_founder'::uuid);
select is(public.guests_undo_accept_seats(tests.items(1, 1, 2, 1)), '{"removed": 0, "kept": 2}'::jsonb, 'another wedding: nothing is removed');
:su
select tests.login_anon();
select throws_ok($$select public.guests_accept_seats('[]'::jsonb)$$, '42501', null, 'anon cannot execute');
:su
select ok(not has_function_privilege('service_role', 'public.guests_accept_seats(jsonb)', 'execute')
  and not has_function_privilege('service_role', 'public.guests_undo_accept_seats(jsonb)', 'execute'),
  'the secret key gets nothing');
select is(tests.at(1, 2, 3, 5), '1:2 1:4 -:- -:-', 'after every refusal the tables are as before');

select * from finish();
rollback;
