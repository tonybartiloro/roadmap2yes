-- FEAT-2026-010 / T2: M1 (Sala e posti). Grid bounds and shapes (AC12, BR1), seat uniqueness and its
-- assignment on every write path (AC21, AC26, BR7, BR11), version per column (BR9), capacity (AC25),
-- swap and undo RPC (AC26), backfill of people already seated (BR14). All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(125);

select * from tests.make_wedding('sp1') \gset w1_
select * from tests.make_wedding('sp2') \gset w2_

-- sv(n, ...) = the seats of guests e1...n, in the order given ('-' = no seat). Owner only.
create function tests.sv(p int[]) returns text language sql as $$
  select string_agg(coalesce(g.seat::text, '-'), ',' order by u.o)
  from unnest(p) with ordinality u(n, o)
  join public.guests g on g.id = ('e1000000-0000-4000-8000-0000000000' || lpad(u.n::text, 2, '0'))::uuid
$$;
create function tests.ver(p int[]) returns text language sql as $$
  select string_agg(g.version::text, ',' order by u.o)
  from unnest(p) with ordinality u(n, o)
  join public.guests g on g.id = ('e1000000-0000-4000-8000-0000000000' || lpad(u.n::text, 2, '0'))::uuid
$$;

-- Tables of W1 (id b2...nn): 01 cap 3, 02 cap 3, 03 no cap, 04 coordinates, 05 cap 5, 06 cap 2,
-- 07 cap 5, 08 cap 4, 09 cap 2.
insert into public.guest_tables (id, wedding_id, name, capacity) values
  ('b2000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'T1', 3),
  ('b2000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'T2', 3),
  ('b2000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'T3', null),
  ('b2000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'T4', null),
  ('b2000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'T5', 5),
  ('b2000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'T6', 2),
  ('b2000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'T7', 5),
  ('b2000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'T8', 4),
  ('b2000000-0000-4000-8000-000000000009', :'w1_wedding'::uuid, 'T9', 2);

-- ===== Forms and coordinates: the 48 x 30 grid (AC12, BR1) ==========================================
select lives_ok(format($$insert into public.guest_tables (wedding_id, name, shape) values (%L, 'F', 'rect_v')$$, :'w1_wedding'::uuid), 'AC12: shape rect_v accepted');
select lives_ok(format($$insert into public.guest_tables (wedding_id, name, shape) values (%L, 'F', 'rect')$$, :'w1_wedding'::uuid), 'AC12: shape rect still accepted');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, shape) values (%L, 'F', 'oval')$$, :'w1_wedding'::uuid), '23514', null, 'AC12: shape outside round/rect/rect_v refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, shape) values (%L, 'F', 'RECT_V')$$, :'w1_wedding'::uuid), '23514', null, 'AC12: shape is case sensitive');
select lives_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 0, 0)$$, :'w1_wedding'::uuid), 'BR1: (0,0) accepted');
select lives_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 47, 29)$$, :'w1_wedding'::uuid), 'BR1: (47,29) accepted');
select lives_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 47.0, 29.0)$$, :'w1_wedding'::uuid), 'BR1: 47.0 / 29.0 (whole numbers) accepted');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', -1, 0)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: x = -1 refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 48, 0)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: x = 48 refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 0, -1)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: y = -1 refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 0, 30)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: y = 30 refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 1.5, 0)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: decimal x refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 0, 0.5)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: decimal y refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 'NaN'::numeric, 0)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: NaN x refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 0, 'NaN'::numeric)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: NaN y refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', 5, null)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: only x set refused');
select throws_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', null, 5)$$, :'w1_wedding'::uuid), '23514', null, 'AC12: only y set refused');
select lives_ok(format($$insert into public.guest_tables (wedding_id, name, pos_x, pos_y) values (%L, 'P', null, null)$$, :'w1_wedding'::uuid), 'BR1: both null (Da posizionare) accepted');
select lives_ok($$update public.guest_tables set pos_x = 10, pos_y = 20 where id = 'b2000000-0000-4000-8000-000000000004'$$, 'BR1: update to a valid pair');
select throws_ok($$update public.guest_tables set pos_x = null where id = 'b2000000-0000-4000-8000-000000000004'$$, '23514', null, 'AC12: update clearing only x refused');
select throws_ok($$update public.guest_tables set pos_y = 30 where id = 'b2000000-0000-4000-8000-000000000004'$$, '23514', null, 'AC12: update to y = 30 refused');
select lives_ok($$update public.guest_tables set pos_x = null, pos_y = null where id = 'b2000000-0000-4000-8000-000000000004'$$, 'BR1: update clearing both accepted');
select lives_ok($$update public.guest_tables set shape = 'rect_v' where id = 'b2000000-0000-4000-8000-000000000004'$$, 'AC12: update to rect_v');

-- ===== Seat column: range, needs a table, defaults ===================================================
select throws_ok(format($$insert into public.guests (wedding_id, first_name, table_id, seat) values (%L, 'X', 'b2000000-0000-4000-8000-000000000003', 0)$$, :'w1_wedding'::uuid), '23514', null, 'BR7: seat 0 refused');
select throws_ok(format($$insert into public.guests (wedding_id, first_name, table_id, seat) values (%L, 'X', 'b2000000-0000-4000-8000-000000000003', 1000)$$, :'w1_wedding'::uuid), 'P0001', 'seat_out_of_range', 'BR7: seat 1000 refused (no capacity: the limit is 999)');
alter table public.guests disable trigger guests_a_seat;
select throws_ok(format($$insert into public.guests (wedding_id, first_name, table_id, seat) values (%L, 'X', 'b2000000-0000-4000-8000-000000000003', 1000)$$, :'w1_wedding'::uuid), '23514', null, 'BR7: seat 1000 refused by the check too');
alter table public.guests enable trigger guests_a_seat;
select lives_ok(format($$insert into public.guests (wedding_id, first_name, table_id, seat) values (%L, 'X', 'b2000000-0000-4000-8000-000000000003', 999)$$, :'w1_wedding'::uuid), 'BR7: seat 999 accepted at a table without capacity');
insert into public.guests (id, wedding_id, first_name, seat) values ('e1000000-0000-4000-8000-000000000090', :'w1_wedding'::uuid, 'NoTable', 5);
select is((select seat from public.guests where id = 'e1000000-0000-4000-8000-000000000090'), null, 'BR7: a seat without a table is dropped by the trigger');
alter table public.guests disable trigger guests_a_seat;
select throws_ok($$update public.guests set seat = 5 where id = 'e1000000-0000-4000-8000-000000000090'$$, '23514', null, 'BR7: the check refuses a seat without a table even with the trigger off');
alter table public.guests enable trigger guests_a_seat;

-- ===== Assignment on every write path (AC21, BR11) ===================================================
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('e1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'G1', 'b2000000-0000-4000-8000-000000000001'),
  ('e1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'G2', 'b2000000-0000-4000-8000-000000000001'),
  ('e1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'G3', 'b2000000-0000-4000-8000-000000000001');
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('e1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'G4', 'b2000000-0000-4000-8000-000000000001');
select is(tests.sv(array[1,2,3,4]), '1,2,3,-', 'AC21: seats 1,2,3 in order; the table is full, the 4th has no seat (AC25)');
update public.guests set table_id = null where id = 'e1000000-0000-4000-8000-000000000002';
select is(tests.sv(array[2]), '-', 'AC21: leaving the table frees and clears the seat');
insert into public.guests (id, wedding_id, first_name, table_id) values ('e1000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'G5', 'b2000000-0000-4000-8000-000000000001');
select is(tests.sv(array[1,2,3,4,5]), '1,-,3,-,2', 'AC21: a new person takes the lowest free seat; the others do not move (D20)');
update public.guests set table_id = 'b2000000-0000-4000-8000-000000000002' where id = 'e1000000-0000-4000-8000-000000000001';
select is(tests.sv(array[1]), '1', 'AC21: changing table gives the first free seat of the new table');
select is(tests.ver(array[1]), '2', 'BR9: changing table is still a versioned change');
update public.guests set seat = 1 where id = 'e1000000-0000-4000-8000-000000000005';
select is(tests.sv(array[5]) || '/' || tests.ver(array[5]), '1/1', 'BR9: a seat-only change does not bump the version');
select throws_ok($$update public.guests set seat = 1 where id = 'e1000000-0000-4000-8000-000000000003'$$, '23505', null, 'AC26: two people on the same seat refused (23505)');
select throws_ok($$update public.guests set seat = 4 where id = 'e1000000-0000-4000-8000-000000000003'$$, 'P0001', 'seat_out_of_range', 'AC26: a seat above the capacity refused');
select throws_ok($$update public.guests set seat = 0 where id = 'e1000000-0000-4000-8000-000000000003'$$, '23514', null, 'BR7: seat 0 refused on update');
select is(tests.sv(array[3]), '3', 'AC26: the refused changes left the seat as it was');

-- Soft delete keeps the seat, which the index ignores; restore: own seat if free, else first free, else none.
update public.guests set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000003';
select is(tests.sv(array[3]), '3', 'BR11: a deleted person keeps the seat');
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('e1000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'G6', 'b2000000-0000-4000-8000-000000000001'),
  ('e1000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'G7', 'b2000000-0000-4000-8000-000000000001');
select is(tests.sv(array[6,7]), '2,3', 'BR11: a deleted person''s seat is free for the others');
update public.guests set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000003';
select is(tests.sv(array[3]), '-', 'BR11: restoring with the seat taken and the table full leaves "Senza posto"');
update public.guests set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000005';
update public.guests set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000005';
select is(tests.sv(array[5]), '1', 'BR11: restoring with the seat still free gives it back');
update public.guests set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000006';
update public.guests set seat = null where id = 'e1000000-0000-4000-8000-000000000007';
update public.guests set seat = 2 where id = 'e1000000-0000-4000-8000-000000000007';
update public.guests set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000006';
select is(tests.sv(array[6]), '3', 'BR11: restoring onto a seat now taken gives the first free one');
update public.guests set table_id = null where id = 'e1000000-0000-4000-8000-000000000007';
update public.guests set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000006';
update public.guests set seat = 2 where id = 'e1000000-0000-4000-8000-000000000006';
update public.guests set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000006';
select is(tests.sv(array[6]), '2', 'BR11: a deleted person''s seat changed while deleted is honoured on restore');

-- The old code writes only table_id: a user insert without seat, and the seat column is not insertable.
select tests.login(:'w1_founder'::uuid);
insert into public.guests (wedding_id, first_name, table_id) values (:'w1_wedding'::uuid, 'Old', 'b2000000-0000-4000-8000-000000000003') returning id as old_id \gset
select lives_ok(format($$update public.guests set seat = 7 where id = %L$$, :'old_id'), 'AC26: seat is a granted column for update');
select throws_ok(format($$insert into public.guests (wedding_id, first_name, table_id, seat) values (%L, 'X', 'b2000000-0000-4000-8000-000000000003', 3)$$, :'w1_wedding'::uuid), '42501', null, 'seat is not insertable by users (the trigger assigns it)');
select lives_ok($$update public.guest_tables set pos_x = 5, pos_y = 6 where id = 'b2000000-0000-4000-8000-000000000004'$$, 'BR1: position is a granted column');
:su
select is((select seat from public.guests where id = :'old_id'), 7, 'AC26: the user''s seat was written');

-- FK hard delete of a table: the people lose table and seat, no error.
insert into public.guests (id, wedding_id, first_name, table_id) values ('e1000000-0000-4000-8000-000000000009', :'w1_wedding'::uuid, 'G9', 'b2000000-0000-4000-8000-000000000006');
select is(tests.sv(array[9]), '1', 'sanity: G9 seated');
update public.guest_tables set deleted_at = now() where id = 'b2000000-0000-4000-8000-000000000006';
select lives_ok($$delete from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000006'$$, 'BR11: hard delete of a table with seated people succeeds');
select is((select coalesce(table_id::text, 'null') || '/' || coalesce(seat::text, 'null') from public.guests where id = 'e1000000-0000-4000-8000-000000000009'), 'null/null', 'BR7: the FK cascade clears table and seat');

-- ===== Capacity (AC25) and version per column (BR9) ================================================
insert into public.guests (id, wedding_id, first_name, table_id)
  select ('e1000000-0000-4000-8000-0000000000' || n)::uuid, :'w1_wedding'::uuid, 'C' || n, 'b2000000-0000-4000-8000-000000000005'
  from unnest(array['10','11','12','13','14']) n order by n;
select is(tests.sv(array[10,11,12,13,14]), '1,2,3,4,5', 'sanity: five people on a table of 5');
update public.guest_tables set capacity = 3 where id = 'b2000000-0000-4000-8000-000000000005';
select is(tests.sv(array[10,11,12,13,14]), '1,2,3,-,-', 'AC25: seats above the new capacity become "Senza posto"');
select is(tests.ver(array[10,11,12,13,14]), '1,1,1,1,1', 'AC25: and nobody''s version moves');
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 2, 'AC25: the capacity change is a versioned change of the table');
update public.guest_tables set capacity = 5 where id = 'b2000000-0000-4000-8000-000000000005';
select is(tests.sv(array[10,11,12,13,14]), '1,2,3,-,-', 'AC25: raising the capacity moves nobody');
update public.guest_tables set capacity = null where id = 'b2000000-0000-4000-8000-000000000005';
select is(tests.sv(array[10,11,12,13,14]), '1,2,3,-,-', 'AC25: removing the capacity moves nobody');
update public.guest_tables set capacity = 5 where id = 'b2000000-0000-4000-8000-000000000005';
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 5, 'sanity: version 5 before the position tests');
update public.guest_tables set pos_x = 3, pos_y = 4 where id = 'b2000000-0000-4000-8000-000000000005';
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 5, 'BR9: moving a table does not bump its version');
update public.guest_tables set pos_x = 7 , pos_y = 8 where id = 'b2000000-0000-4000-8000-000000000005';
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 5, 'BR9: moving it again, same');
update public.guest_tables set name = 'T5b', pos_x = 1, pos_y = 1 where id = 'b2000000-0000-4000-8000-000000000005';
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 6, 'BR9: a name change together with the position is a versioned change');
update public.guest_tables set shape = 'rect' where id = 'b2000000-0000-4000-8000-000000000005';
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 7, 'BR9: the shape is a versioned change');
update public.guest_tables set name = name where id = 'b2000000-0000-4000-8000-000000000005';
select is((select version from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), 8, 'BR9: an update that changes nothing still bumps, as before');
-- updated_at / updated_by stay too: park them in the past, then move the table.
alter table public.guest_tables disable trigger guest_tables_bump_version;
update public.guest_tables set updated_at = '2000-01-01T00:00:00Z' where id = 'b2000000-0000-4000-8000-000000000005';
alter table public.guest_tables enable trigger guest_tables_bump_version;
update public.guest_tables set pos_x = 2, pos_y = 2 where id = 'b2000000-0000-4000-8000-000000000005';
select is((select updated_at from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), '2000-01-01T00:00:00Z'::timestamptz, 'BR9: a move leaves updated_at alone');
update public.guest_tables set pos_x = 2, pos_y = 2, capacity = 4 where id = 'b2000000-0000-4000-8000-000000000005';
select isnt((select updated_at from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000005'), '2000-01-01T00:00:00Z'::timestamptz, 'BR9: any other column moves updated_at');
select is(tests.ver(array[1]), '2', 'sanity: guest versions unchanged by the table updates (G1 was 2)');

-- Bulk assign (one UPDATE) seats each person in turn (AC21), as the user.
insert into public.guests (id, wedding_id, first_name) values
  ('e1000000-0000-4000-8000-000000000015', :'w1_wedding'::uuid, 'B15'),
  ('e1000000-0000-4000-8000-000000000016', :'w1_wedding'::uuid, 'B16'),
  ('e1000000-0000-4000-8000-000000000017', :'w1_wedding'::uuid, 'B17');
select tests.login(:'w1_founder'::uuid);
select lives_ok($$select public.guests_bulk(array['e1000000-0000-4000-8000-000000000015','e1000000-0000-4000-8000-000000000016','e1000000-0000-4000-8000-000000000017']::uuid[], 'assign_table', 'b2000000-0000-4000-8000-000000000007')$$, 'AC21: guests_bulk assign_table runs');
:su
select is((select array_agg(seat order by seat)::text from public.guests where id::text like 'e1000000-0000-4000-8000-00000000001_' and id::text >= 'e1000000-0000-4000-8000-000000000015' and id::text <= 'e1000000-0000-4000-8000-000000000017'), '{1,2,3}', 'AC21: a bulk assignment takes consecutive seats');
select tests.login(:'w1_founder'::uuid);
select lives_ok($$select public.guests_bulk(array['e1000000-0000-4000-8000-000000000015','e1000000-0000-4000-8000-000000000016','e1000000-0000-4000-8000-000000000017']::uuid[], 'assign_table', 'b2000000-0000-4000-8000-000000000008')$$, 'AC21: and again to another table (old code path)');
:su
select is((select array_agg(seat order by seat)::text from public.guests where table_id = 'b2000000-0000-4000-8000-000000000008'), '{1,2,3}', 'AC21: the seats are renumbered at the new table');

-- ===== RPC: swap, seat_taken, undo (AC26) ===========================================================
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('e1000000-0000-4000-8000-000000000020', :'w1_wedding'::uuid, 'R20', 'b2000000-0000-4000-8000-000000000001'),
  ('e1000000-0000-4000-8000-000000000021', :'w1_wedding'::uuid, 'R21', 'b2000000-0000-4000-8000-000000000001');
update public.guests set table_id = null where id in ('e1000000-0000-4000-8000-000000000015','e1000000-0000-4000-8000-000000000016','e1000000-0000-4000-8000-000000000017','e1000000-0000-4000-8000-000000000020','e1000000-0000-4000-8000-000000000021');
-- T8 (cap 4): 20..23 ; T9 (cap 2): 24, 25 ; 26 has no table.
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('e1000000-0000-4000-8000-000000000030', :'w1_wedding'::uuid, 'R30', 'b2000000-0000-4000-8000-000000000008'),
  ('e1000000-0000-4000-8000-000000000031', :'w1_wedding'::uuid, 'R31', 'b2000000-0000-4000-8000-000000000008'),
  ('e1000000-0000-4000-8000-000000000032', :'w1_wedding'::uuid, 'R32', 'b2000000-0000-4000-8000-000000000008'),
  ('e1000000-0000-4000-8000-000000000033', :'w1_wedding'::uuid, 'R33', 'b2000000-0000-4000-8000-000000000008'),
  ('e1000000-0000-4000-8000-000000000034', :'w1_wedding'::uuid, 'R34', 'b2000000-0000-4000-8000-000000000009'),
  ('e1000000-0000-4000-8000-000000000035', :'w1_wedding'::uuid, 'R35', 'b2000000-0000-4000-8000-000000000009'),
  ('e1000000-0000-4000-8000-000000000036', :'w1_wedding'::uuid, 'R36', null);
update public.guests set table_id = null where table_id = 'b2000000-0000-4000-8000-000000000008' and id::text < 'e1000000-0000-4000-8000-000000000030';
select is(tests.sv(array[30,31,32,33,34,35,36]), '1,2,3,4,1,2,-', 'sanity: T8 = 30..33 seats 1..4, T9 = 34, 35, 36 loose');

select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000036', 'b2000000-0000-4000-8000-000000000008', 5)$$, 'P0001', 'seat_out_of_range', 'AC26: guests_set_seat above the capacity refused');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000036', 'b2000000-0000-4000-8000-000000000008', 0)$$, 'P0001', 'seat_out_of_range', 'AC26: seat 0 refused');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000036', 'b2000000-0000-4000-8000-000000000008', 2)$$, 'P0001', 'seat_taken', 'AC26: a taken seat without expected = seat_taken');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000036', 'b2000000-0000-4000-8000-000000000008', 2, 'e1000000-0000-4000-8000-000000000032')$$, 'P0001', 'seat_taken', 'AC26: another person than expected = seat_taken');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000036', 'b2000000-0000-4000-8000-000000000008', 2, 'e1000000-0000-4000-8000-000000000031')$$, 'P0001', 'seat_taken', 'AC26: a person without a table cannot swap');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000030', 'b2000000-0000-4000-8000-000000000008', 3, 'e1000000-0000-4000-8000-000000000031')$$, 'P0001', 'seat_taken', 'AC26: expected person is not the occupant');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000030', 'b2000000-0000-4000-8000-000000000008', 3, null)$$, 'P0001', 'seat_taken', 'AC26: seat now occupied, expected nobody');
select throws_ok($$select public.guests_set_seat(gen_random_uuid(), 'b2000000-0000-4000-8000-000000000008', 3)$$, 'P0001', 'invalid_target', 'unknown person');
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000030', gen_random_uuid(), 3)$$, '42501', null, 'unknown table: forbidden');
select public.guests_set_seat('e1000000-0000-4000-8000-000000000030', 'b2000000-0000-4000-8000-000000000008', 2, 'e1000000-0000-4000-8000-000000000031') as r \gset swap1_
:su
select is(tests.sv(array[30,31,32,33]), '2,1,3,4', 'AC26: same-table swap exchanges the two seats');
select is(tests.ver(array[30,31]), '1,1', 'BR9: a same-table swap bumps nobody''s version');
select is(jsonb_array_length(:'swap1_r'::jsonb -> 'previous'), 2, 'the swap returns both rows in previous');
select tests.login(:'w1_founder'::uuid);
select is((select public.guests_restore_seats((:'swap1_r'::jsonb) -> 'previous') ->> 'restored'), '2', 'AC26: guests_restore_seats undoes the swap');
:su
select is(tests.sv(array[30,31,32,33]), '1,2,3,4', 'AC26: ... back to 1,2,3,4');
select tests.login(:'w1_founder'::uuid);
select public.guests_set_seat('e1000000-0000-4000-8000-000000000030', 'b2000000-0000-4000-8000-000000000009', 1, 'e1000000-0000-4000-8000-000000000034') as r \gset swap2_
:su
select is(tests.sv(array[30,34]) || '/' || (select t.name from public.guests g join public.guest_tables t on t.id = g.table_id where g.id = 'e1000000-0000-4000-8000-000000000030') || '/' || (select t.name from public.guests g join public.guest_tables t on t.id = g.table_id where g.id = 'e1000000-0000-4000-8000-000000000034'), '1,1/T9/T8', 'AC26: a cross-table swap exchanges tables and seats');
select is(tests.ver(array[30,34]), '2,2', 'BR9: changing table stays a versioned change');
select tests.login(:'w1_founder'::uuid);
select public.guests_restore_seats((:'swap2_r'::jsonb) -> 'previous');
update public.guests set table_id = null where id = 'e1000000-0000-4000-8000-000000000032';
select public.guests_set_seat('e1000000-0000-4000-8000-000000000036', 'b2000000-0000-4000-8000-000000000008', 3) as r \gset mv_
:su
select is(tests.sv(array[30,34,36]), '1,1,3', 'AC26: restore put the swap back; a free seat is simply taken');
select tests.login(:'w1_founder'::uuid);
update public.guests set table_id = null where id = 'e1000000-0000-4000-8000-000000000031';
select public.guests_restore_seats('[{"id":"e1000000-0000-4000-8000-000000000031","table_id":"b2000000-0000-4000-8000-000000000008","seat":3},{"id":"e1000000-0000-4000-8000-000000000032","table_id":null,"seat":null}]'::jsonb);
:su
select is(tests.sv(array[31,32,36]), '2,-,3', 'AC26: restoring onto a seat taken meanwhile gives the first free one');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_restore_seats('{}'::jsonb)$$, 'P0001', 'invalid_previous', 'restore: not an array refused');
select throws_ok($$select public.guests_restore_seats('[{"id":"x"}]'::jsonb)$$, 'P0001', 'invalid_previous', 'restore: a bad id refused');
select throws_ok($$select public.guests_restore_seats('[{"id":"e1000000-0000-4000-8000-000000000031","table_id":"b2000000-0000-4000-8000-000000000008","seat":"x"}]'::jsonb)$$, 'P0001', 'invalid_previous', 'restore: a bad seat refused');
:su
select ok(not has_function_privilege('anon', 'public.guests_set_seat(uuid, uuid, integer, uuid)', 'execute'), 'anon cannot execute guests_set_seat');
select ok(not has_function_privilege('anon', 'public.guests_restore_seats(jsonb)', 'execute'), 'anon cannot execute guests_restore_seats');
select ok(has_function_privilege('authenticated', 'public.guests_set_seat(uuid, uuid, integer, uuid)', 'execute'), 'authenticated can execute guests_set_seat');
select ok(has_function_privilege('authenticated', 'public.guests_restore_seats(jsonb)', 'execute'), 'authenticated can execute guests_restore_seats');
select ok(not has_function_privilege('authenticated', 'private.guests_a_seat()', 'execute'), 'the seat trigger function is not executable by the app');
select ok(not has_function_privilege('authenticated', 'private.bump_version_except()', 'execute'), 'bump_version_except is not executable by the app');
select ok(not has_function_privilege('authenticated', 'private.guests_first_free_seat(uuid, uuid, integer, integer)', 'execute'), 'the seat helper is not executable by the app');
select ok(not has_function_privilege('service_role', 'private.guests_a_seat()', 'execute'), 'the seat trigger function is not executable by service_role');

-- A person of another wedding and a reader are not served (RLS applies: INVOKER).
select tests.login(tests.make_user('sp.other@example.test', true, 'sposo'));
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000031', 'b2000000-0000-4000-8000-000000000008', 4)$$, 'P0001', 'invalid_target', 'RLS: a person of another wedding is not found');
:su

-- ===== More cases: table restore, deleted/foreign tables, old undo path, skipped people ===========
-- (No role has guests/read without write - only partner has the area - so a read-only member cannot exist.)
insert into public.guest_tables (id, wedding_id, name, capacity) values
  ('b2000000-0000-4000-8000-000000000010', :'w1_wedding'::uuid, 'T10', 3),
  ('b2000000-0000-4000-8000-000000000012', :'w1_wedding'::uuid, 'T12', 3),
  ('b2000000-0000-4000-8000-000000000013', :'w1_wedding'::uuid, 'T13', 4),
  ('b2000000-0000-4000-8000-000000000014', :'w1_wedding'::uuid, 'T14', 2),
  ('b2000000-0000-4000-8000-000000000015', :'w1_wedding'::uuid, 'T15', 2),
  ('b3000000-0000-4000-8000-000000000040', :'w2_wedding'::uuid, 'TW2', 3);
insert into public.guests (id, wedding_id, first_name, table_id) values
  ('e1000000-0000-4000-8000-000000000060', :'w1_wedding'::uuid, 'D60', 'b2000000-0000-4000-8000-000000000010'),
  ('e1000000-0000-4000-8000-000000000061', :'w1_wedding'::uuid, 'D61', 'b2000000-0000-4000-8000-000000000010'),
  ('e1000000-0000-4000-8000-000000000062', :'w1_wedding'::uuid, 'D62', null),
  ('e1000000-0000-4000-8000-000000000063', :'w1_wedding'::uuid, 'D63', null),
  ('e1000000-0000-4000-8000-000000000064', :'w1_wedding'::uuid, 'D64', null),
  ('e1000000-0000-4000-8000-000000000065', :'w1_wedding'::uuid, 'D65', 'b2000000-0000-4000-8000-000000000012'),
  ('e1000000-0000-4000-8000-000000000066', :'w1_wedding'::uuid, 'D66', 'b2000000-0000-4000-8000-000000000013'),
  ('e1000000-0000-4000-8000-000000000067', :'w1_wedding'::uuid, 'D67', 'b2000000-0000-4000-8000-000000000013'),
  ('e1000000-0000-4000-8000-000000000068', :'w1_wedding'::uuid, 'D68', 'b2000000-0000-4000-8000-000000000013'),
  ('e1000000-0000-4000-8000-000000000069', :'w1_wedding'::uuid, 'D69', 'b2000000-0000-4000-8000-000000000014');
-- AC10, BR11: deleting and restoring a table keeps the seats of its people.
update public.guest_tables set deleted_at = now() where id = 'b2000000-0000-4000-8000-000000000010';
select is(tests.sv(array[60,61]), '1,2', 'AC10: a deleted table''s people keep their seats');
select throws_ok($$insert into public.guests (wedding_id, first_name, table_id) values ((select wedding_id from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000010'), 'X', 'b2000000-0000-4000-8000-000000000010')$$, 'P0001', 'table_deleted', 'inserting into a deleted table: table_deleted');
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.guests_set_seat('e1000000-0000-4000-8000-000000000062', 'b2000000-0000-4000-8000-000000000010', 3)$$, 'P0001', 'table_deleted', 'guests_set_seat onto a deleted table: table_deleted');
:su
update public.guest_tables set deleted_at = null where id = 'b2000000-0000-4000-8000-000000000010';
select is(tests.sv(array[60,61]), '1,2', 'AC10: restoring the table: the seats are still theirs');
select throws_ok($$insert into public.guests (wedding_id, first_name, table_id) values ((select wedding_id from public.guest_tables where id = 'b2000000-0000-4000-8000-000000000010'), 'X', 'b3000000-0000-4000-8000-000000000040')$$, '23503', null, 'inserting at another wedding''s table is refused by the FK');
-- Old code path: guests_bulk_undo (assign_table) seats the people it puts back.
select tests.login(:'w1_founder'::uuid);
select is((select public.guests_bulk_undo('[{"id":"e1000000-0000-4000-8000-000000000063","op":"assign_table","table_id":"b2000000-0000-4000-8000-000000000012"},{"id":"e1000000-0000-4000-8000-000000000064","op":"assign_table","table_id":"b2000000-0000-4000-8000-000000000012"}]'::jsonb) ->> 'restored'), '2', 'old guests_bulk_undo assign_table runs');
:su
select is((select array_agg(seat order by seat)::text from public.guests where table_id = 'b2000000-0000-4000-8000-000000000012'), '{1,2,3}', 'AC21: the old undo path gets consecutive seats');
-- AC25: shrinking the capacity also clears the seat of a deleted person above it.
update public.guests set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000068';
update public.guest_tables set capacity = 2 where id = 'b2000000-0000-4000-8000-000000000013';
select is(tests.sv(array[66,67,68]), '1,2,-', 'AC25: a deleted person above the new capacity loses the seat too');
-- REV-4: undo skips a person whose target table was deleted meanwhile, and leaves their seat alone.
update public.guest_tables set deleted_at = now() where id = 'b2000000-0000-4000-8000-000000000015';
select tests.login(:'w1_founder'::uuid);
select is((select public.guests_restore_seats('[{"id":"e1000000-0000-4000-8000-000000000069","table_id":"b2000000-0000-4000-8000-000000000015","seat":1}]'::jsonb) ->> 'restored'), '0', 'undo towards a deleted table skips the person');
:su
select is(tests.sv(array[69]), '1', 'REV-4: the skipped person keeps their seat');
-- Another wedding's user sees nothing and changes nothing.
select tests.login(tests.make_user('sp.other2@example.test', true, 'sposo'));
select is((select public.guests_restore_seats('[{"id":"e1000000-0000-4000-8000-000000000069","table_id":null,"seat":null}]'::jsonb) ->> 'restored'), '0', 'another wedding: guests_restore_seats changes nothing');
:su
select is(tests.sv(array[69]), '1', 'another wedding: the person is untouched');

-- ===== BR14: people already seated get seats, in last-name order, up to the capacity ================
-- State before M1: seats null, table_id set. We recreate it with the seat trigger off, then run the
-- backfill function the migration itself calls (private.guests_backfill_seats) and count the audit rows.
insert into public.guest_tables (id, wedding_id, name, capacity, deleted_at) values
  ('b3000000-0000-4000-8000-000000000030', :'w2_wedding'::uuid, 'BT', 2, null),
  ('b3000000-0000-4000-8000-000000000031', :'w2_wedding'::uuid, 'BU', null, null),
  ('b3000000-0000-4000-8000-000000000032', :'w2_wedding'::uuid, 'BD', 3, null);
alter table public.guests disable trigger guests_a_seat;
insert into public.guests (id, wedding_id, first_name, last_name, table_id, deleted_at) values
  ('e1000000-0000-4000-8000-000000000050', :'w2_wedding'::uuid, 'Zed', 'Zulu', 'b3000000-0000-4000-8000-000000000030', null),
  ('e1000000-0000-4000-8000-000000000051', :'w2_wedding'::uuid, 'Bob', 'alfa', 'b3000000-0000-4000-8000-000000000030', null),
  ('e1000000-0000-4000-8000-000000000052', :'w2_wedding'::uuid, 'Ann', 'Alfa', 'b3000000-0000-4000-8000-000000000030', null),
  ('e1000000-0000-4000-8000-000000000053', :'w2_wedding'::uuid, 'Carl', null, 'b3000000-0000-4000-8000-000000000030', null),
  ('e1000000-0000-4000-8000-000000000054', :'w2_wedding'::uuid, 'Dan', 'Alfa', 'b3000000-0000-4000-8000-000000000030', now()),
  ('e1000000-0000-4000-8000-000000000055', :'w2_wedding'::uuid, 'Eve', 'Beta', 'b3000000-0000-4000-8000-000000000031', null),
  ('e1000000-0000-4000-8000-000000000056', :'w2_wedding'::uuid, 'Fay', 'Alfa', 'b3000000-0000-4000-8000-000000000031', null),
  ('e1000000-0000-4000-8000-000000000057', :'w2_wedding'::uuid, 'Gus', 'Gamma', 'b3000000-0000-4000-8000-000000000032', null),
  ('e1000000-0000-4000-8000-000000000058', :'w2_wedding'::uuid, 'Hal', 'Alfa', null, null);
update public.guest_tables set deleted_at = now() where id = 'b3000000-0000-4000-8000-000000000032';
select is(tests.sv(array[50,51,52,53,54,55,56,57,58]), '-,-,-,-,-,-,-,-,-', 'BR14 sanity: nobody has a seat before the backfill');
select count(*)::int as audit_before from public.audit_log where table_name = 'guests' and wedding_id = :'w2_wedding'::uuid and op = 'UPDATE' \gset
-- The migration's own function (the one it calls for every wedding), limited to this wedding.
select private.guests_backfill_seats(:'w2_wedding'::uuid) as backfilled \gset
alter table public.guests enable trigger guests_a_seat;
select is(:backfilled, 5, 'BR14: the function reports the 5 people it numbered');
select is(tests.sv(array[52,51,50,53]), '1,2,-,-', 'BR14: table of 2 - Alfa Ann, alfa Bob (case-insensitive), then the rest without a seat');
select is(tests.sv(array[56,55]), '1,2', 'BR14: a table without capacity seats everybody, by last name');
select is(tests.sv(array[57]), '1', 'BR14: a deleted table''s people are numbered too');
select is(tests.sv(array[54,58]), '-,-', 'BR14: deleted and unseated people get nothing');
select is(tests.ver(array[50,51,52,53,54,55,56,57,58]), '1,1,1,1,1,1,1,1,1', 'BR14: the backfill does not bump versions');
select is((select count(*)::int from public.audit_log where table_name = 'guests' and wedding_id = :'w2_wedding'::uuid and op = 'UPDATE') - :audit_before, 5, 'BR14: one audit row per person numbered (5), none for the others');
select is((select count(*)::int from public.audit_log where table_name = 'guests' and wedding_id = :'w2_wedding'::uuid and op = 'UPDATE' and (new_data ? 'first_name' or new_data ? 'last_name')), 0, 'BR14: those audit rows carry no names');
select throws_ok($$update public.guests set seat = 1 where id = 'e1000000-0000-4000-8000-000000000051'$$, '23505', null, 'BR14: the unique index is in place after the backfill');
select ok(exists (select 1 from pg_indexes where indexname = 'guests_table_seat_key'), 'the partial unique index exists');

select * from finish();
rollback;
