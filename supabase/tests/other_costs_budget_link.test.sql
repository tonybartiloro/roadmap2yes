-- FEAT-2026-013 / T8 (R-11): budget_items.other_cost_id. AC11, AC12, AC14; P2, P8. Covers: insert-only grant,
-- the guard (live and counted cost, one uniform error, no probe for a member without budget/read), the
-- unique index (one live item per cost, restore), the check (location XOR cost), immutability, a cost in a
-- deleted category (P8), and old code (an item without the column). All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(22);

select * from tests.make_wedding('ob1') \gset w1_
select * from tests.make_wedding('ob2') \gset w2_
select tests.make_user('ob1.family@example.test') as fam \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');

-- Fixtures as the owner. Categories: c1 live, c3 deleted (with its cost), w2 has its own cost.
insert into public.budget_categories (id, wedding_id, name) values
  ('c2000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Fiori'),
  ('c2000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Vecchia'),
  ('c2000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Altrui');
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents, included) values
  ('d2000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'c2000000-0000-4000-8000-000000000001', 'Bouquet', 'one_off', 10000, true),
  ('d2000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'c2000000-0000-4000-8000-000000000001', 'Facoltativo', 'one_off', 20000, false),
  ('d2000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'c2000000-0000-4000-8000-000000000003', 'Arco', 'one_off', 30000, true),
  ('d2000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'c2000000-0000-4000-8000-000000000001', 'Tolto', 'one_off', 40000, true),
  ('d2000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'c2000000-0000-4000-8000-000000000009', 'Altrui', 'one_off', 50000, true);
update public.other_costs set deleted_at = now() where id = 'd2000000-0000-4000-8000-000000000004';
update public.budget_categories set deleted_at = now() where id = 'c2000000-0000-4000-8000-000000000003';
-- a chosen location, for the "location and cost together" check
select private.ensure_decisions(:'w1_wedding'::uuid);
select id as loc from public.decisions where wedding_id = :'w1_wedding'::uuid and key = 'location' \gset
insert into public.decision_options (id, decision_id, wedding_id, title)
  values ('e2000000-0000-4000-8000-000000000001', :'loc'::uuid, :'w1_wedding'::uuid, 'Villa Finta');
update public.decision_options set status = 'chosen' where id = 'e2000000-0000-4000-8000-000000000001';

-- ===== Structure =======================================================================================
select ok(has_column_privilege('authenticated', 'public.budget_items', 'other_cost_id', 'INSERT')
  and not has_column_privilege('authenticated', 'public.budget_items', 'other_cost_id', 'UPDATE'),
  'other_cost_id: insert grant, no update grant');
select ok(not has_column_privilege('anon', 'public.budget_items', 'other_cost_id', 'INSERT'), 'anon cannot insert the column');

-- ===== Linking (AC11) ==================================================================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'Bouquet', 10000, 'd2000000-0000-4000-8000-000000000001')$$,
  :'w1_wedding'::uuid), 'AC11: the partner links a live, counted cost');
select is((select other_cost_id from public.budget_items where description = 'Bouquet'),
  'd2000000-0000-4000-8000-000000000001'::uuid, 'AC11: the link is stored');
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'Doppia', 1, 'd2000000-0000-4000-8000-000000000001')$$, :'w1_wedding'::uuid),
  '23505', null, 'AC12: a second live item for the same cost is refused (23505)');
select lives_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'Senza link', 1)$$, :'w1_wedding'::uuid),
  'old code: an item without the column is inserted as before');
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'x', 1, 'd2000000-0000-4000-8000-000000000002')$$, :'w1_wedding'::uuid),
  'P0001', 'cost_not_countable', 'AC11: a cost "Solo se lo vuoi" (not counted) cannot be linked');
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'x', 1, 'd2000000-0000-4000-8000-000000000004')$$, :'w1_wedding'::uuid),
  'P0001', 'cost_not_countable', 'AC11: a deleted cost cannot be linked');
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'x', 1, 'd2000000-0000-4000-8000-000000000009')$$, :'w1_wedding'::uuid),
  'P0001', 'cost_not_countable', 'AC14: a cost of another wedding gives the same error');
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'x', 1, gen_random_uuid())$$, :'w1_wedding'::uuid),
  'P0001', 'cost_not_countable', 'AC11: a missing cost gives the same error');
-- P8: the cost sits in a deleted category, the item goes in a live one
select lives_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'Arco', 30000, 'd2000000-0000-4000-8000-000000000003')$$, :'w1_wedding'::uuid),
  'P8: a cost in a deleted category can be linked to an item in a live category');
-- location and cost together
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'x', 1, 'e2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001')$$,
  :'w1_wedding'::uuid), '23514', null, 'an item links to a location or a cost, never both (check)');
select throws_ok($$update public.budget_items set other_cost_id = null where description = 'Bouquet'$$,
  '42501', null, 'the link cannot be updated through the API');
:su

-- no budget/read: the same uniform error, not a probe of the cost (the trigger runs before RLS)
select tests.login(:'fam'::uuid);
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'x', 1, 'd2000000-0000-4000-8000-000000000001')$$, :'w1_wedding'::uuid),
  'P0001', 'cost_not_countable', 'AC14: a member without budget/read gets the uniform error');
:su

-- the other wedding cannot link this wedding's cost
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000009', 'x', 1, 'd2000000-0000-4000-8000-000000000001')$$, :'w2_wedding'::uuid),
  'P0001', 'cost_not_countable', 'AC14: another wedding cannot link this cost');
:su

-- ===== Immutable, delete and restore (AC12) ============================================================
select throws_ok($$update public.budget_items set other_cost_id = null where description = 'Bouquet'$$,
  '23000', 'immutable_column', 'the link is immutable even for the owner (guard)');
select throws_ok($$update public.budget_items set other_cost_id = 'd2000000-0000-4000-8000-000000000003' where description = 'Bouquet'$$,
  '23000', 'immutable_column', 'the link cannot be moved to another cost');
select tests.login(:'w1_founder'::uuid);
select lives_ok($$update public.budget_items set deleted_at = now() where description = 'Bouquet'$$,
  'AC12: the linked item can be deleted');
select lives_ok(format($$insert into public.budget_items (wedding_id, category_id, description, planned_cents, other_cost_id)
  values (%L, 'c2000000-0000-4000-8000-000000000001', 'Di nuovo', 10000, 'd2000000-0000-4000-8000-000000000001')$$,
  :'w1_wedding'::uuid), 'AC12: a deleted item frees the cost, it can be brought again');
select throws_ok($$update public.budget_items set deleted_at = null where description = 'Bouquet'$$,
  '23505', null, 'AC12: restoring the old item while another is live fails with 23505');
:su

-- BR6: deleting the cost does not touch the item
update public.other_costs set deleted_at = now() where id = 'd2000000-0000-4000-8000-000000000001';
select is((select deleted_at is null from public.budget_items where description = 'Di nuovo'), true,
  'BR6: deleting the cost leaves the linked item as it is');
select ok(has_function_privilege('authenticated', 'private.budget_item_guard_cost()', 'execute') is false,
  'the guard function is not executable by the API roles');

select * from finish();
rollback;
