-- FEAT-2026-013 / T1 (R-11): other_costs. AC3, AC14, BR1, BR5; P1, P7, P8. Covers: RLS and roles (budget area,
-- 42501 before anything else), checks and exact limits, the composite FK, the deleted-category rule (P8), the
-- limit of 100 live costs (insert and restore, advisory lock), audit WITH the name, soft delete and grants.
-- The security matrix of the whole schema is in qa_catalog_matrix / qa_cross_wedding. All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(84);

select * from tests.make_wedding('oc1') \gset w1_
select * from tests.make_wedding('oc2') \gset w2_
select * from tests.make_wedding('oc3') \gset w3_
select tests.make_user('oc1.family@example.test') as fam \gset
select tests.make_user('oc1.planner@example.test') as pl \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');

-- Fixtures as the owner. Categories: c1, c2 live, c3 deleted (with its cost), w2 has its own.
insert into public.budget_categories (id, wedding_id, name) values
  ('c1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Fiori'),
  ('c1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Musica'),
  ('c1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Vecchia'),
  ('c1000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Altrui'),
  ('c1000000-0000-4000-8000-00000000000a', :'w3_wedding'::uuid, 'Limite');
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents) values
  ('d1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Bouquet', 'one_off', 10000),
  ('d1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000003', 'Arco', 'one_off', 30000);
update public.budget_categories set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000003';

-- ===== Structure =======================================================================================
select ok((select relrowsecurity from pg_class where oid = 'public.other_costs'::regclass), 'RLS is enabled on other_costs');
select is((select count(*)::int from pg_policy where polrelid = 'public.other_costs'::regclass), 3,
  'three policies: select, insert, update (no delete policy)');
select is((select version::text || ':' || included::text || ':' || coalesce(deleted_at::text, '-') from public.other_costs
  where id = 'd1000000-0000-4000-8000-000000000001'), '1:true:-', 'a new cost starts at version 1, counted (included true), live');

-- ===== Roles and RLS (AC14: budget area, 42501 first) ==============================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Fotografo', 'one_off', 250000)$$, :'w1_wedding'::uuid),
  'AC14: the partner (budget write) can insert');
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid), 3, 'AC14: the partner reads the costs of the wedding (budget read)');
select throws_ok(format($$delete from public.other_costs where wedding_id = %L$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: no DELETE grant, not even for the partner');
select throws_ok(format($$update public.other_costs set version = 9 where wedding_id = %L$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: version is not writable');
select throws_ok(format($$update public.other_costs set wedding_id = %L where id = 'd1000000-0000-4000-8000-000000000001'$$, :'w2_wedding'::uuid), '42501', null,
  'AC14: a cost cannot be moved to another wedding (no grant on wedding_id)');
:su

select tests.login_anon();
select throws_ok($$select count(*) from public.other_costs$$, '42501', null, 'AC14: anon cannot read');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', 1)$$, :'w1_wedding'::uuid), '42501', null, 'AC14: anon cannot insert');
:su

-- another wedding: 42501 comes first, before the checks (amount -1 would be 23514) and before the FK
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', -1)$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: another wedding gets 42501 before the checks');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', 1)$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: another wedding cannot insert into this one');
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid), 0, 'AC14: another wedding reads none of the costs');
select is_empty(format($$update public.other_costs set name = 'Hack' where wedding_id = %L returning id$$, :'w1_wedding'::uuid),
  'AC14: another wedding updates none of the costs');
:su

-- family: a member with no permission rows at all
select tests.login(:'fam'::uuid);
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', -1)$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: family (no permissions) gets 42501 on insert');
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid), 0, 'AC14: family reads none');
select is_empty(format($$update public.other_costs set name = 'Hack' where wedding_id = %L returning id$$, :'w1_wedding'::uuid),
  'AC14: family updates none');
:su

-- planner: budget read only, then read + write (rows of private.role_permissions, rolled back at the end)
delete from private.role_permissions where role = 'planner' and area = 'budget';
insert into private.role_permissions (role, area, action) values ('planner', 'budget', 'read');
select tests.login(:'pl'::uuid);
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid), 3, 'AC14: planner with budget read reads the costs');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', 1)$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: planner with budget read only cannot insert');
select is_empty(format($$update public.other_costs set name = 'Hack' where wedding_id = %L returning id$$, :'w1_wedding'::uuid),
  'AC14: planner with budget read only updates none');
:su
insert into private.role_permissions (role, area, action) values ('planner', 'budget', 'write');
select tests.login(:'pl'::uuid);
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000002', 'Dj', 'one_off', 1)$$, :'w1_wedding'::uuid),
  'AC14: planner with budget write can insert');
:su

-- the partner loses budget/write and decisions/read in the transaction
delete from private.role_permissions where role = 'partner' and area = 'budget' and action = 'write';
delete from private.role_permissions where role = 'partner' and area = 'decisions' and action = 'read';
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', 1)$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: without budget/write the insert is 42501');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'X', 'one_off', -1)$$, :'w1_wedding'::uuid), '42501', null,
  'AC14: without budget/write an invalid payload is still 42501 first');
select is_empty(format($$update public.other_costs set name = 'Hack' where wedding_id = %L returning id$$, :'w1_wedding'::uuid),
  'AC14: without budget/write the update touches nothing');
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid) > 0, true,
  'AC14: budget/read is independent: the costs are still readable');
select is(public.has_permission(:'w1_wedding'::uuid, 'decisions', 'read'), false, 'P4: has_permission(decisions, read) is false once removed');
:su
insert into private.role_permissions (role, area, action) values ('partner', 'budget', 'write'), ('partner', 'decisions', 'read');

-- ===== Checks and exact limits (BR1) ===============================================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', %L, 'one_off', 0)$$, :'w1_wedding'::uuid, repeat('n', 80)), 'BR1: name of 80 characters and amount 0 are fine');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', %L, 'one_off', 1)$$, :'w1_wedding'::uuid, repeat('n', 81)), '23514', null, 'BR1: name of 81 characters refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', '   ', 'one_off', 1)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: blank name refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', '', 'one_off', 1)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: empty name refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'K', 'bundle', 1)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: kind outside the three refused');
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Max', 'one_off', 100000000000)$$, :'w1_wedding'::uuid), 'BR1: amount of 1e11 accepted');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Over', 'one_off', 100000000001)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: amount of 1e11 + 1 refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Neg', 'one_off', -1)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: negative amount refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Nul', 'one_off', null)$$, :'w1_wedding'::uuid), '23502', null, 'BR1: amount is required');
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, child_amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Menu', 'per_person', 5000, 0)$$, :'w1_wedding'::uuid), 'BR1: per_person with a child price of 0 (not the same as empty)');
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, child_amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Menu2', 'per_person', 5000, 100000000000)$$, :'w1_wedding'::uuid), 'BR1: child price of 1e11 accepted');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, child_amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Menu3', 'per_person', 5000, 100000000001)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: child price of 1e11 + 1 refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, child_amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Once', 'one_off', 5000, 100)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: a child price only goes with per_person (one_off)');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, quantity, child_amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Qty', 'per_unit', 5000, 2, 100)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: a child price only goes with per_person (per_unit)');
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, quantity)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Q0', 'per_unit', 5000, 0)$$, :'w1_wedding'::uuid), 'BR1: quantity 0 accepted');
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, quantity)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Q9', 'per_unit', 100000000000, 9999)$$, :'w1_wedding'::uuid), 'BR1: quantity 9999 at 1e11 accepted');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, quantity)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Q10', 'per_unit', 1, 10000)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: quantity 10000 refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, quantity)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Qn', 'per_unit', 1, -1)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: negative quantity refused');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Qm', 'per_unit', 1)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: per_unit needs a quantity');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, quantity)
  values (%L, 'c1000000-0000-4000-8000-000000000001', 'Qx', 'one_off', 1, 3)$$, :'w1_wedding'::uuid), '23514', null, 'BR1: a quantity only goes with per_unit');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000009', 'Foreign', 'one_off', 1)$$, :'w1_wedding'::uuid), '23503', null,
  'BR5: a category of another wedding cannot be used (composite FK)');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-0000000000ff', 'Ghost', 'one_off', 1)$$, :'w1_wedding'::uuid), '23503', null,
  'BR5: a category that does not exist is refused (FK)');
select lives_ok(format($$update public.other_costs set kind = 'per_person', child_amount_cents = 50, amount_cents = 100 where id = 'd1000000-0000-4000-8000-000000000001'$$),
  'BR1: kind and prices can be changed together');
select throws_ok(format($$update public.other_costs set kind = 'one_off' where id = 'd1000000-0000-4000-8000-000000000001'$$), '23514', null,
  'BR1: back to one_off while a child price is still set is refused');
:su

-- ===== Deleted category (P8, BR5) ====================================================================
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-000000000003', 'Nuovo', 'one_off', 1)$$, :'w1_wedding'::uuid), 'P0001', 'category_deleted',
  'P8: a new cost in a deleted category is refused');
select throws_ok($$update public.other_costs set name = 'Arco 2' where id = 'd1000000-0000-4000-8000-000000000003'$$, 'P0001', 'category_deleted',
  'P8: the name of a cost in a deleted category cannot change');
select throws_ok($$update public.other_costs set amount_cents = 1 where id = 'd1000000-0000-4000-8000-000000000003'$$, 'P0001', 'category_deleted',
  'P8: the amount cannot change');
select throws_ok($$update public.other_costs set included = false where id = 'd1000000-0000-4000-8000-000000000003'$$, 'P0001', 'category_deleted',
  'P8: "Contalo nel totale" (included) is refused too');
select throws_ok($$update public.other_costs set included = false, deleted_at = now() where id = 'd1000000-0000-4000-8000-000000000003'$$, 'P0001', 'category_deleted',
  'P8: deleting AND changing a field at once is refused (only deleted_at goes through)');
select lives_ok($$update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-000000000003'$$,
  'P8: a cost in a deleted category can be deleted');
select lives_ok($$update public.other_costs set deleted_at = null where id = 'd1000000-0000-4000-8000-000000000003'$$,
  'P8: ... and restored (only deleted_at changes)');
select throws_ok($$update public.other_costs set category_id = 'c1000000-0000-4000-8000-000000000003' where id = 'd1000000-0000-4000-8000-000000000001'$$, 'P0001', 'category_deleted',
  'P8: a live cost cannot be moved INTO a deleted category');
select lives_ok($$update public.other_costs set category_id = 'c1000000-0000-4000-8000-000000000002', name = 'Arco nuovo' where id = 'd1000000-0000-4000-8000-000000000003'$$,
  'P8: a cost can be moved OUT of a deleted category, with other changes (BR5: "Scegli una nuova categoria")');
select is((select category_id::text from public.other_costs where id = 'd1000000-0000-4000-8000-000000000003'), 'c1000000-0000-4000-8000-000000000002',
  'P8: the cost now lives in the new category');
select lives_ok(format($$update public.budget_categories set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000001'$$),
  'BR5: a category with costs (and no live Budget items) can be deleted: its costs stay');
select is((select count(*)::int from public.other_costs where category_id = 'c1000000-0000-4000-8000-000000000001' and deleted_at is null) > 0, true,
  'BR5: the costs of the deleted category are still live (the app shows them in "Senza categoria")');
:su

-- ===== The limit of 100 live costs per wedding (AC3) =================================================
insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  select :'w3_wedding'::uuid, 'c1000000-0000-4000-8000-00000000000a', 'C' || g, 'one_off', g from generate_series(1, 99) g;
select tests.login(:'w3_founder'::uuid);
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-00000000000a', 'Cento', 'one_off', 1)$$, :'w3_wedding'::uuid),
  'AC3: the 100th live cost is accepted');
select is((select count(*)::int from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
  and ((classid::bigint << 32) | objid::bigint) = hashtextextended('other_costs:' || :'w3_wedding', 0)) > 0, true,
  'AC3: the insert took the advisory lock of the wedding (concurrent inserts are serialized)');
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-00000000000a', 'Centouno', 'one_off', 1)$$, :'w3_wedding'::uuid), 'P0001', 'too_many_costs',
  'AC3: the 101st is refused (too_many_costs)');
select lives_ok($$update public.other_costs set name = 'Cento bis', amount_cents = 2 where name = 'Cento'$$,
  'AC3: a live cost can still be edited at 100');
select lives_ok($$update public.other_costs set deleted_at = now() where name = 'Cento bis'$$,
  'AC3: deleting one at 100 is fine');
select lives_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-00000000000a', 'Altro', 'one_off', 1)$$, :'w3_wedding'::uuid),
  'AC3: a deleted cost frees its place: back to 100');
select throws_ok($$update public.other_costs set deleted_at = null where name = 'Cento bis'$$, 'P0001', 'too_many_costs',
  'AC3: restoring at 100 is refused (the limit holds on restore too)');
select lives_ok($$update public.other_costs set deleted_at = now() where name = 'Altro'$$, 'AC3: delete one more');
select lives_ok($$update public.other_costs set deleted_at = null where name = 'Cento bis'$$,
  'AC3: restoring with 99 live is accepted');
select is((select count(*)::int from public.other_costs where wedding_id = :'w3_wedding'::uuid and deleted_at is null), 100, 'AC3: exactly 100 live costs');
:su
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid and deleted_at is null) < 100, true,
  'AC3: the limit is per wedding: another wedding at 100 does not affect this one');
-- the service role (no auth.uid) is bound by the limit too
select throws_ok(format($$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
  values (%L, 'c1000000-0000-4000-8000-00000000000a', 'Servizio', 'one_off', 1)$$, :'w3_wedding'::uuid), 'P0001', 'too_many_costs',
  'AC3: the limit also binds writes without a user (owner/service)');

-- ===== Audit WITH the name (P7, AC14) =======================================================================
select is((select new_data ->> 'name' from public.audit_log where table_name = 'other_costs' and op = 'INSERT'
  and row_id = 'd1000000-0000-4000-8000-000000000001'), 'Bouquet', 'P7: the audit of the insert carries the cost name');
select is((select count(*)::int from public.audit_log where table_name = 'other_costs' and op = 'UPDATE'
  and row_id = 'd1000000-0000-4000-8000-000000000003' and new_data ->> 'name' = 'Arco nuovo' and old_data ->> 'name' = 'Arco'), 1,
  'P7: the audit of an update carries old and new name');
select is((select wedding_id from public.audit_log where table_name = 'other_costs' and op = 'INSERT'
  and row_id = 'd1000000-0000-4000-8000-000000000001'), :'w1_wedding'::uuid, 'AC14: the audit row belongs to the wedding of the cost');
select is((select count(*)::int from public.audit_log where table_name = 'other_costs' and op = 'UPDATE'
  and row_id = (select id::text from public.other_costs where name = 'Cento bis' and wedding_id = :'w3_wedding'::uuid) and new_data ->> 'name' = 'Cento bis' and new_data ->> 'deleted_at' is not null), 1, 'AC14: a soft delete is audited');
select is((select created_by from public.other_costs where name = 'Fotografo' and wedding_id = :'w1_wedding'::uuid), :'w1_founder'::uuid, 'AC14: created_by is stamped with the caller');
select is((select version::int from public.other_costs where id = 'd1000000-0000-4000-8000-000000000003'), 4,'AC13: every update bumps the version (delete, restore, move: 1 + 3)');
select is((select updated_by from public.other_costs where id = 'd1000000-0000-4000-8000-000000000003'), :'w1_founder'::uuid, 'AC14: updated_by is stamped with the editor');

-- ===== Functions: nothing callable by API roles =====================================================
select is((select count(*)::int from pg_proc where proname = 'other_costs_guard' and pronamespace = 'private'::regnamespace
  and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))), 0,
  'AC14: the guard function is not executable by API roles');
select is((select prosecdef from pg_proc where proname = 'other_costs_guard' and pronamespace = 'private'::regnamespace), true,
  'P1: the guard is SECURITY DEFINER');
select ok((select 'search_path=pg_catalog, pg_temp' = any (proconfig) from pg_proc where proname = 'other_costs_guard' and pronamespace = 'private'::regnamespace),
  'P1: the guard pins its search_path');

select * from finish();
rollback;
