-- FEAT-2026-015 / T1 (R-14): other_cost_operators, location_operator_count(), create_other_cost_with_operators().
-- AC2, AC4, AC13, AC14; BR2; D7-D15; QA-11, QA-12, QA-19, PO-2. Covers: RLS and roles (budget area, 42501 first),
-- the role checks and the FKs, the immutable supplier (D13), the deleted supplier (only the delete goes through),
-- a cost in a deleted category (D15), the limit of 99 (INSERT only, optional costs inside, restores and edits never
-- blocked, advisory lock), supplier delete/restore rewriting nothing, audit WITH the role and no decision event,
-- the counting function (decisions/read, integer, optional/deleted excluded), the atomic RPC (rollback cases).
-- The independent security matrix is QA's (qa_operators_security.test.sql). All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(124);

select * from tests.make_wedding('op1') \gset w1_
select * from tests.make_wedding('op2') \gset w2_
select * from tests.make_wedding('op3') \gset w3_
select * from tests.make_wedding('op4') \gset w4_
select tests.make_user('op1.family@example.test') as fam \gset
select tests.make_user('op1.planner@example.test') as pl \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');

-- One cost as a jsonb for the RPC
create function pg_temp.cj(p_w uuid, p_cat text, p_name text, p_amount bigint default 1000) returns jsonb language sql as $$
  select jsonb_build_object('wedding_id', p_w, 'category_id', p_cat, 'name', p_name, 'kind', 'one_off', 'amount_cents', p_amount) $$;

-- Fixtures as the owner. Categories: c1 live, c3 deleted later (cost D inside), one per other wedding.
insert into public.budget_categories (id, wedding_id, name) values
  ('c1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Fiori'),
  ('c1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Vecchia'),
  ('c1000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Altrui'),
  ('c1000000-0000-4000-8000-00000000000a', :'w3_wedding'::uuid, 'Limite'),
  ('c1000000-0000-4000-8000-00000000000b', :'w4_wedding'::uuid, 'Atomica');
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents, included) values
  ('d1000000-0000-4000-8000-00000000000a', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Fotografo', 'one_off', 10000, true),
  ('d1000000-0000-4000-8000-00000000000b', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Video', 'one_off', 20000, false),
  ('d1000000-0000-4000-8000-00000000000c', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Catering', 'one_off', 30000, true),
  ('d1000000-0000-4000-8000-00000000000d', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000003', 'Arco', 'one_off', 40000, true),
  ('d1000000-0000-4000-8000-00000000000e', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Musica', 'one_off', 50000, true),
  ('d2000000-0000-4000-8000-00000000000a', :'w2_wedding'::uuid, 'c1000000-0000-4000-8000-000000000009', 'Altrui', 'one_off', 1, true);
insert into public.other_cost_operators (id, wedding_id, other_cost_id, role) values
  ('e1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000a', 'Fotografo'),
  ('e1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000a', 'Assistente'),
  ('e1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000b', 'Tecnico'),
  ('e1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000c', 'Cuoco'),
  ('e1000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000c', 'Cameriere'),
  ('e1000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000d', 'Barista'),
  ('e1000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000e', 'Dj'),
  ('e1000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000e', 'Fonico');
update public.other_cost_operators set deleted_at = now() where id in
  ('e1000000-0000-4000-8000-000000000005', 'e1000000-0000-4000-8000-000000000008');
-- Cost C (Catering) is a deleted supplier; the cost D (Arco) lives in a deleted category (D15)
update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-00000000000c';
update public.budget_categories set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000003';
-- Counted for w1: Fotografo, Assistente (A), Barista (D, deleted category: D15), Dj (E) = 4.
-- Not counted: Tecnico (optional cost), Cuoco (deleted cost), Cameriere and Fonico (deleted operators).

-- ===== Structure ===================================================================================
select ok((select relrowsecurity from pg_class where oid = 'public.other_cost_operators'::regclass), 'RLS is enabled');
select is((select count(*)::int from pg_policy where polrelid = 'public.other_cost_operators'::regclass), 3,
  'three policies: select, insert, update (no delete policy)');
select is((select version::text || ':' || coalesce(deleted_at::text, '-') from public.other_cost_operators
  where id = 'e1000000-0000-4000-8000-000000000001'), '1:-', 'a new operator starts at version 1, live');
select is((select attnotnull from pg_attribute where attrelid = 'public.other_cost_operators'::regclass and attname = 'other_cost_id'),
  true, 'D9: other_cost_id is NOT NULL (an operator always has a supplier)');

-- ===== location_operator_count (AC13, D7, D8, D15) ====================================================
select tests.login(:'w1_founder'::uuid);
select is(public.location_operator_count(), 4, 'AC13: the partner (decisions/read) gets the counted operators');
select is(pg_typeof(public.location_operator_count())::text, 'integer', 'AC13: it returns an integer, nothing else');
:su
select tests.login(:'w2_founder'::uuid);
select is(public.location_operator_count(), 0, 'AC13: another wedding gets its own number (0), never this one');
:su
select tests.login(:'fam'::uuid);
select is(public.location_operator_count(), null, 'AC13: family (no decisions/read) gets null');
:su
delete from private.role_permissions where role = 'planner';
insert into private.role_permissions (role, area, action) values ('planner', 'budget', 'read');
select tests.login(:'pl'::uuid);
select is(public.location_operator_count(), null, 'AC13: a planner with only budget/read gets null');
select is((select count(*)::int from public.other_cost_operators where wedding_id = :'w1_wedding'::uuid), 8, 'AC13: ... and reads the operators table (budget/read)');
:su
delete from private.role_permissions where role = 'planner';
insert into private.role_permissions (role, area, action) values ('planner', 'decisions', 'read');
select tests.login(:'pl'::uuid);
select is(public.location_operator_count(), 4, 'AC13: a planner with only decisions/read gets the number');
select is((select count(*)::int from public.other_cost_operators where wedding_id = :'w1_wedding'::uuid), 0,
  'AC13: ... but the direct SELECT gives 0 rows (no budget/read): the list is not leaked');
:su
select tests.login_anon();
select throws_ok($$select public.location_operator_count()$$, '42501', null, 'AC13: anon cannot call it');
:su
select is((select prosecdef from pg_proc where proname = 'location_operator_count'), true, 'AC13: DEFINER');
select ok((select 'search_path=pg_catalog, pg_temp' = any (proconfig) from pg_proc where proname = 'location_operator_count'),
  'AC13: fixed search_path');
select ok(has_function_privilege('authenticated', 'public.location_operator_count()', 'execute')
  and not has_function_privilege('anon', 'public.location_operator_count()', 'execute')
  and not has_function_privilege('public', 'public.location_operator_count()', 'execute'),
  'AC13: EXECUTE for authenticated only (revoked from public and anon)');
select is((select pronargs::int from pg_proc where proname = 'location_operator_count'), 0, 'AC13: no arguments');

-- Planner rows back as they were for the roles section
delete from private.role_permissions where role = 'planner' and area in ('budget', 'decisions');

-- ===== Roles and RLS (AC13: budget area, 42501 first) ==============================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'Fotografo secondo')$$, :'w1_wedding'::uuid), 'AC13: the partner (budget write) can insert');
select throws_ok(format($$delete from public.other_cost_operators where wedding_id = %L$$, :'w1_wedding'::uuid), '42501', null,
  'AC13: no DELETE grant, not even for the partner');
select throws_ok($$update public.other_cost_operators set version = 9 where id = 'e1000000-0000-4000-8000-000000000001'$$, '42501', null,
  'AC13: version is not writable');
select throws_ok($$update public.other_cost_operators set other_cost_id = 'd1000000-0000-4000-8000-00000000000b' where id = 'e1000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'D13: other_cost_id has no UPDATE grant');
select throws_ok(format($$update public.other_cost_operators set wedding_id = %L where id = 'e1000000-0000-4000-8000-000000000001'$$, :'w2_wedding'::uuid),
  '42501', null, 'AC13: an operator cannot be moved to another wedding');
:su
-- immutable also for the owner / service (guard_row)
select throws_ok($$update public.other_cost_operators set other_cost_id = 'd1000000-0000-4000-8000-00000000000b' where id = 'e1000000-0000-4000-8000-000000000001'$$,
  '23000', 'immutable_column', 'D13: other_cost_id is immutable even without the column grant (owner/service)');

select tests.login_anon();
select throws_ok($$select count(*) from public.other_cost_operators$$, '42501', null, 'AC13: anon cannot read');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'X')$$, :'w1_wedding'::uuid), '42501', null, 'AC13: anon cannot insert');
:su

-- another wedding: 42501 comes first (a blank role would be 23514, a foreign supplier 23503)
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', '')$$, :'w1_wedding'::uuid), '42501', null, 'AC13: another wedding gets 42501 before the checks');
select is((select count(*)::int from public.other_cost_operators where wedding_id = :'w1_wedding'::uuid), 0, 'AC13: another wedding reads none');
select is_empty(format($$update public.other_cost_operators set role = 'Hack' where wedding_id = %L returning id$$, :'w1_wedding'::uuid),
  'AC13: another wedding updates none');
:su

select tests.login(:'fam'::uuid);
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'X')$$, :'w1_wedding'::uuid), '42501', null, 'AC13: family gets 42501 on insert');
select is((select count(*)::int from public.other_cost_operators where wedding_id = :'w1_wedding'::uuid), 0, 'AC13: family reads none');
:su

insert into private.role_permissions (role, area, action) values ('planner', 'budget', 'read');
select tests.login(:'pl'::uuid);
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'X')$$, :'w1_wedding'::uuid), '42501', null, 'AC13: budget/read only cannot insert');
select is_empty(format($$update public.other_cost_operators set role = 'Hack' where wedding_id = %L returning id$$, :'w1_wedding'::uuid),
  'AC13: budget/read only updates none');
:su
insert into private.role_permissions (role, area, action) values ('planner', 'budget', 'write');
select tests.login(:'pl'::uuid);
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'Pianista')$$, :'w1_wedding'::uuid), 'AC13: a planner with budget write can insert');
:su

delete from private.role_permissions where role = 'partner' and area = 'budget' and action = 'write';
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'X')$$, :'w1_wedding'::uuid), '42501', null, 'AC13: without budget/write the insert is 42501');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', '')$$, :'w1_wedding'::uuid), '42501', null,
  'AC13: without budget/write an invalid payload is still 42501 first');
select is_empty($$update public.other_cost_operators set role = 'Hack' returning id$$, 'AC13: without budget/write the update touches nothing');
select is((select count(*)::int from public.other_cost_operators) > 0, true, 'AC13: budget/read is independent: still readable');
:su
insert into private.role_permissions (role, area, action) values ('partner', 'budget', 'write');

-- ===== Role and supplier checks (AC2, BR2, D9) =======================================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', %L)$$, :'w1_wedding'::uuid, repeat('r', 60)), 'AC2: a role of 60 characters is fine');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', %L)$$, :'w1_wedding'::uuid, repeat('r', 61)), '23514', null, 'AC2: 61 characters refused');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', '')$$, :'w1_wedding'::uuid), '23514', null, 'AC2: empty role refused');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', '   ')$$, :'w1_wedding'::uuid), '23514', null, 'AC2: blank role refused');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', null)$$, :'w1_wedding'::uuid), '23502', null, 'AC2: the role is required');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, null, 'Senza fornitore')$$, :'w1_wedding'::uuid), '23502', null, 'D9: an operator without a supplier is refused');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-0000000000ff', 'Fantasma')$$, :'w1_wedding'::uuid), '23503', null, 'D9: a supplier that does not exist is refused (FK)');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd2000000-0000-4000-8000-00000000000a', 'Estraneo')$$, :'w1_wedding'::uuid), '23503', null,
  'AC13: a supplier of another wedding is refused (composite FK)');
select lives_ok($$update public.other_cost_operators set role = 'Primo fotografo' where id = 'e1000000-0000-4000-8000-000000000001'$$,
  'D13: the role can be changed');
select is_empty($$update public.other_cost_operators set role = 'Vecchio' where id = 'e1000000-0000-4000-8000-000000000001' and version = 1 returning id$$,
  'AC14: an update with an old version matches no row (conflict)');
select is((select version from public.other_cost_operators where id = 'e1000000-0000-4000-8000-000000000001'), 2, 'AC14: the role change bumped the version');
:su

-- ===== Deleted supplier (D7): only the delete goes through =============================================
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000c', 'Nuovo')$$, :'w1_wedding'::uuid), 'P0001', 'supplier_deleted',
  'D7: a new operator on a deleted supplier is refused');
select throws_ok($$update public.other_cost_operators set role = 'Capo cuoco' where id = 'e1000000-0000-4000-8000-000000000004'$$, 'P0001', 'supplier_deleted',
  'D7: the role of an operator of a deleted supplier cannot change');
select throws_ok($$update public.other_cost_operators set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000005'$$, 'P0001', 'supplier_deleted',
  'D7: a deleted operator of a deleted supplier cannot be restored');
select throws_ok($$update public.other_cost_operators set role = 'Altro', deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000004'$$, 'P0001', 'supplier_deleted',
  'D7: deleting AND changing the role at once is refused');
select lives_ok($$update public.other_cost_operators set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000004'$$,
  'D7: the delete of an operator of a deleted supplier goes through');
select lives_ok($$update public.other_costs set deleted_at = null where id = 'd1000000-0000-4000-8000-00000000000c'$$, 'D7: the supplier is restored');
select is((select deleted_at is not null from public.other_cost_operators where id = 'e1000000-0000-4000-8000-000000000004'), true,
  'D7: the operator deleted meanwhile stays deleted');
select lives_ok($$update public.other_cost_operators set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000005'$$,
  'D7: with the supplier restored, an operator can be restored again');
:su
update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-00000000000c';

-- Delete and restore of the supplier rewrite nothing (version, updated_at, deleted_at) and log no audit row
select string_agg(id || ':' || version || ':' || updated_at::text || ':' || coalesce(deleted_at::text, '-'), '|' order by id) as snap0
  from public.other_cost_operators where other_cost_id = 'd1000000-0000-4000-8000-00000000000e' \gset
select count(*)::int as aud0 from public.audit_log where table_name = 'other_cost_operators' and wedding_id = :'w1_wedding'::uuid \gset
select tests.login(:'w1_founder'::uuid);
select public.location_operator_count() as n0 \gset
select lives_ok($$update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-00000000000e'$$, 'D7: delete the supplier');
select is(public.location_operator_count(), :'n0'::int - 1, 'D7: its operators leave the count (Dj)');
select lives_ok($$update public.other_costs set deleted_at = null where id = 'd1000000-0000-4000-8000-00000000000e'$$, 'D7: restore the supplier');
select is(public.location_operator_count(), :'n0'::int, 'D7: and they come back');
:su
select is((select string_agg(id || ':' || version || ':' || updated_at::text || ':' || coalesce(deleted_at::text, '-'), '|' order by id)
  from public.other_cost_operators where other_cost_id = 'd1000000-0000-4000-8000-00000000000e'), :'snap0',
  'D7: delete and restore of the supplier left its operators untouched (version, updated_at, deleted_at)');
select is((select count(*)::int from public.audit_log where table_name = 'other_cost_operators' and wedding_id = :'w1_wedding'::uuid), :'aud0'::int,
  'D7: ... and wrote no audit row for them');

-- ===== Cost in a deleted category (D15) ================================================================
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000d', 'Barista due')$$, :'w1_wedding'::uuid), 'D15: an operator can be added to a cost of a deleted category');
select lives_ok($$update public.other_cost_operators set role = 'Barman' where id = 'e1000000-0000-4000-8000-000000000006'$$, 'D15: ... edited');
select lives_ok($$update public.other_cost_operators set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000006'$$, 'D15: ... deleted');
select lives_ok($$update public.other_cost_operators set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000006'$$, 'D15: ... and restored');
select is(public.location_operator_count(), (select count(*)::int from public.other_cost_operators o join public.other_costs c on c.id = o.other_cost_id
  where o.wedding_id = :'w1_wedding'::uuid and o.deleted_at is null and c.deleted_at is null and c.included), 'D15: they are counted (the cost is live)');
:su

-- ===== The limit of 99 per wedding (D11, D12, QA-11) =====================================================
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents, included) values
  ('d3000000-0000-4000-8000-000000000001', :'w3_wedding'::uuid, 'c1000000-0000-4000-8000-00000000000a', 'Contati', 'one_off', 1, true),
  ('d3000000-0000-4000-8000-000000000002', :'w3_wedding'::uuid, 'c1000000-0000-4000-8000-00000000000a', 'Facoltativo', 'one_off', 1, false),
  ('d3000000-0000-4000-8000-000000000003', :'w3_wedding'::uuid, 'c1000000-0000-4000-8000-00000000000a', 'Eliminato', 'one_off', 1, true);
insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  select :'w3_wedding'::uuid, 'd3000000-0000-4000-8000-000000000003', 'S' || g from generate_series(1, 5) g;
update public.other_costs set deleted_at = now() where id = 'd3000000-0000-4000-8000-000000000003';
insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  select :'w3_wedding'::uuid, 'd3000000-0000-4000-8000-000000000001', 'A' || g from generate_series(1, 50) g;
insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  select :'w3_wedding'::uuid, 'd3000000-0000-4000-8000-000000000002', 'B' || g from generate_series(1, 49) g;
update public.other_cost_operators set deleted_at = now() where role = 'B49' and wedding_id = :'w3_wedding'::uuid;
-- 98 live operators of live costs (49 of them in an optional cost); 5 more under a deleted supplier; 1 deleted.
select is((select count(*)::int from public.other_cost_operators o join public.other_costs c on c.id = o.other_cost_id
  where o.wedding_id = :'w3_wedding'::uuid and o.deleted_at is null and c.deleted_at is null), 98, 'D11: set up: 98 count toward the limit');

select tests.login(:'w3_founder'::uuid);
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd3000000-0000-4000-8000-000000000001', 'Novantanovesimo')$$, :'w3_wedding'::uuid),
  'D11: the 99th operator is accepted (the optional ones count toward the limit)');
select is((select count(*)::int from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
  and ((classid::bigint << 32) | objid::bigint) = hashtextextended('other_cost_operators:' || :'w3_wedding', 0)) > 0, true,
  'D11: the insert took the advisory lock of the wedding (concurrent inserts are serialized)');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd3000000-0000-4000-8000-000000000001', 'Cento')$$, :'w3_wedding'::uuid), 'P0001', 'too_many_operators',
  'D11: the 100th is refused (too_many_operators)');
select lives_ok($$update public.other_cost_operators set role = 'Rinominato' where role = 'A1'$$, 'D12: an edit at 99 is never blocked');
select lives_ok($$update public.other_cost_operators set deleted_at = now() where role = 'A2'$$, 'D12: a delete at 99 goes through');
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd3000000-0000-4000-8000-000000000001', 'Al posto')$$, :'w3_wedding'::uuid), 'D11: a delete frees a place: back to 99');
select lives_ok($$update public.other_cost_operators set deleted_at = null where role = 'A2'$$,
  'D12: restoring ("Annulla") at 99 is accepted, up to 100');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd3000000-0000-4000-8000-000000000001', 'Ancora')$$, :'w3_wedding'::uuid), 'P0001', 'too_many_operators',
  'D11: beyond 99 a new operator is refused');
select lives_ok($$update public.other_cost_operators set role = 'Rinominato due' where role = 'A3'$$, 'D12: an edit at 100 is accepted');
-- restoring the supplier brings 5 more: 105 live, no refusal on the cost
select lives_ok($$update public.other_costs set deleted_at = null where id = 'd3000000-0000-4000-8000-000000000003'$$,
  'D12: a supplier can be restored beyond 99');
select is((select count(*)::int from public.other_cost_operators o join public.other_costs c on c.id = o.other_cost_id
  where o.wedding_id = :'w3_wedding'::uuid and o.deleted_at is null and c.deleted_at is null), 105, 'D12: 105 operators now count');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd3000000-0000-4000-8000-000000000003', 'Sopra')$$, :'w3_wedding'::uuid), 'P0001', 'too_many_operators',
  'D11: at 105 a new operator is still refused');
select lives_ok($$update public.other_cost_operators set role = 'Ripristinato' where role = 'S1'$$, 'D12: an edit beyond 99 is accepted');
select lives_ok($$update public.other_cost_operators set deleted_at = now() where role = 'S2'$$, 'D12: a delete beyond 99 is accepted');
select lives_ok($$update public.other_cost_operators set deleted_at = null where role = 'S2'$$, 'D12: a restore beyond 99 is accepted');
:su
-- another wedding is not affected by w3 at the limit; the service role (no user) is bound by the limit too
select lives_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'Altro matrimonio')$$, :'w1_wedding'::uuid), 'D11: the limit is per wedding');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  values (%L, 'd3000000-0000-4000-8000-000000000001', 'Servizio')$$, :'w3_wedding'::uuid), 'P0001', 'too_many_operators',
  'D11: the limit also binds writes without a user (owner/service)');

-- ===== Audit WITH the role, never in the decision history (AC14) ===================================
insert into public.other_cost_operators (id, wedding_id, other_cost_id, role)
  values ('e2000000-0000-4000-8000-000000000001', :'w2_wedding'::uuid, 'd2000000-0000-4000-8000-00000000000a', 'Provvisorio');
delete from public.other_cost_operators where id = 'e2000000-0000-4000-8000-000000000001';
select is((select new_data ->> 'role' from public.audit_log where table_name = 'other_cost_operators' and op = 'INSERT'
  and row_id = 'e1000000-0000-4000-8000-000000000001'), 'Fotografo', 'AC14: the audit of the insert carries the role');
select is((select count(*)::int from public.audit_log where table_name = 'other_cost_operators' and op = 'UPDATE'
  and row_id = 'e1000000-0000-4000-8000-000000000001' and old_data ->> 'role' = 'Fotografo' and new_data ->> 'role' = 'Primo fotografo'), 1,
  'AC14: the audit of an update carries the old and the new role');
select is((select wedding_id from public.audit_log where table_name = 'other_cost_operators' and op = 'INSERT'
  and row_id = 'e1000000-0000-4000-8000-000000000001'), :'w1_wedding'::uuid, 'AC14: the audit row belongs to the wedding of the operator');
select is((select count(*)::int from public.audit_log where table_name = 'other_cost_operators' and op = 'UPDATE'
  and row_id = 'e1000000-0000-4000-8000-000000000004' and new_data ->> 'deleted_at' is not null), 1, 'AC14: a soft delete is audited');
select is((select old_data ->> 'role' from public.audit_log where table_name = 'other_cost_operators' and op = 'DELETE'
  and row_id = 'e2000000-0000-4000-8000-000000000001'), 'Provvisorio', 'AC14: a hard delete (owner) is audited too');
select is((select created_by from public.other_cost_operators where role = 'Pianista' and wedding_id = :'w1_wedding'::uuid), :'pl'::uuid,
  'AC14: created_by is stamped with the caller');
select is((select count(*)::int from public.decision_events where wedding_id in (:'w1_wedding'::uuid, :'w3_wedding'::uuid)), 0,
  'AC14: no operator change ever wrote a decision event');

-- ===== create_other_cost_with_operators (P5, AC14) =======================================================
select is((select prosecdef from pg_proc where proname = 'create_other_cost_with_operators'), false, 'P5: the RPC is SECURITY INVOKER');
select ok(has_function_privilege('authenticated', 'public.create_other_cost_with_operators(jsonb,text[])', 'execute')
  and not has_function_privilege('anon', 'public.create_other_cost_with_operators(jsonb,text[])', 'execute')
  and not has_function_privilege('public', 'public.create_other_cost_with_operators(jsonb,text[])', 'execute'),
  'P5: EXECUTE for authenticated only');
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Banqueting'),
  array['Cuoco', 'Aiuto', 'Sala'])$$, :'w1_wedding'::uuid), 'P5: a cost and 3 roles are created together');
select is((select count(*)::int from public.other_cost_operators o join public.other_costs c on c.id = o.other_cost_id
  where c.name = 'Banqueting' and c.wedding_id = :'w1_wedding'::uuid and o.wedding_id = c.wedding_id and o.deleted_at is null), 3,
  'P5: the cost has its 3 operators');
select lives_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Senza ruoli'), '{}')$$,
  :'w1_wedding'::uuid), 'P5: no roles: just the cost');
select is((select count(*)::int from public.other_costs where name = 'Senza ruoli' and wedding_id = :'w1_wedding'::uuid), 1, 'P5: ... it exists');
-- failures: nothing at all is created
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Fallito ruolo'),
  array['Buono', %L])$$, :'w1_wedding'::uuid, repeat('r', 61)), '23514', null, 'P5: an invalid role fails the whole call');
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Fallito costo', -1),
  array['Buono'])$$, :'w1_wedding'::uuid), '23514', null, 'P5: an invalid cost fails the whole call');
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000003', 'Fallito categoria'),
  array['Buono'])$$, :'w1_wedding'::uuid), 'P0001', 'category_deleted', 'P5: a deleted category fails the whole call');
select is((select count(*)::int from public.other_costs where name like 'Fallito%' and wedding_id = :'w1_wedding'::uuid), 0, 'P5: no cost was left behind');
select is((select count(*)::int from public.other_cost_operators where role = 'Buono' and wedding_id = :'w1_wedding'::uuid), 0, 'P5: no operator was left behind');
:su
-- REV-1: the typed order is kept (same created_at, ordered by seq); seq is not writable
select tests.login(:'w1_founder'::uuid);
select is((select array_agg(o.role order by o.seq) from public.other_cost_operators o join public.other_costs c on c.id = o.other_cost_id
  where c.name = 'Banqueting' and c.wedding_id = :'w1_wedding'::uuid), array['Cuoco', 'Aiuto', 'Sala']::text[],
  'REV-1: the roles come back in the order they were typed');
select throws_ok($$update public.other_cost_operators set seq = 1 where id = 'e1000000-0000-4000-8000-000000000001'$$, '428C9', null,
  'REV-1: seq cannot be updated (generated always)');
select throws_ok(format($$insert into public.other_cost_operators (wedding_id, other_cost_id, role, seq)
  values (%L, 'd1000000-0000-4000-8000-00000000000a', 'X', 1)$$, :'w1_wedding'::uuid), '428C9', null, 'REV-1: seq cannot be inserted (generated always)');
-- SEC-2: hostile jsonb. Extra keys are ignored, a null role is refused, a non-boolean "included" is refused
select lives_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Ostile')
  || jsonb_build_object('id', 'ffffffff-0000-4000-8000-000000000001', 'version', 9, 'deleted_at', now(), 'created_by', %L), array['Uno'])$$,
  :'w1_wedding'::uuid, :'w2_founder'::uuid), 'SEC-2: extra keys id, version, deleted_at, created_by do not break the call');
select is((select id::text || ':' || version || ':' || (deleted_at is null) || ':' || (created_by = :'w1_founder'::uuid)
  from public.other_costs where name = 'Ostile' and wedding_id = :'w1_wedding'::uuid),
  (select id::text from public.other_costs where name = 'Ostile' and wedding_id = :'w1_wedding'::uuid) || ':1:true:true',
  'SEC-2: ... and are ignored (own id, version 1, live, created_by the caller)');
select is((select count(*)::int from public.other_costs where id = 'ffffffff-0000-4000-8000-000000000001'), 0, 'SEC-2: the id of the payload was not used');
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Ruolo nullo'),
  array['Buono', null])$$, :'w1_wedding'::uuid), '23502', null, 'SEC-2: a null role element is refused');
select is((select count(*)::int from public.other_costs where name = 'Ruolo nullo' and wedding_id = :'w1_wedding'::uuid), 0, 'SEC-2: ... and everything rolled back');
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Incluso strano')
  || '{"included": "forse"}'::jsonb, array['Buono'])$$, :'w1_wedding'::uuid), '22P02', null, 'SEC-2: a non-boolean "included" is refused');
select is((select count(*)::int from public.other_costs where name = 'Incluso strano' and wedding_id = :'w1_wedding'::uuid), 0, 'SEC-2: ... and nothing was created');
:su
-- without budget/write
delete from private.role_permissions where role = 'partner' and area = 'budget' and action = 'write';
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Senza permesso'),
  array['Buono'])$$, :'w1_wedding'::uuid), '42501', null, 'P5: without budget/write the call is 42501');
:su
insert into private.role_permissions (role, area, action) values ('partner', 'budget', 'write');
select is((select count(*)::int from public.other_costs where name = 'Senza permesso'), 0, 'P5: ... and creates nothing');
select tests.login_anon();
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-000000000001', 'Anon'), '{}')$$,
  :'w1_wedding'::uuid), '42501', null, 'P5: anon cannot call it');
:su
-- the limit hits halfway: 96 count, 4 roles: the 4th is refused and nothing is kept
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents) values
  ('d4000000-0000-4000-8000-000000000001', :'w4_wedding'::uuid, 'c1000000-0000-4000-8000-00000000000b', 'Base', 'one_off', 1);
insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  select :'w4_wedding'::uuid, 'd4000000-0000-4000-8000-000000000001', 'R' || g from generate_series(1, 96) g;
select tests.login(:'w4_founder'::uuid);
select throws_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-00000000000b', 'Troppi'),
  array['Uno', 'Due', 'Tre', 'Quattro'])$$, :'w4_wedding'::uuid), 'P0001', 'too_many_operators', 'P5, D11: the limit hit halfway fails the whole call');
select is((select count(*)::int from public.other_costs where name = 'Troppi'), 0, 'P5: no cost was left behind');
select is((select count(*)::int from public.other_cost_operators where role in ('Uno', 'Due', 'Tre', 'Quattro')), 0,
  'P5: and none of the first 3 operators either');
select lives_ok(format($$select public.create_other_cost_with_operators(pg_temp.cj(%L, 'c1000000-0000-4000-8000-00000000000b', 'Giusti'),
  array['Uno', 'Due', 'Tre'])$$, :'w4_wedding'::uuid), 'P5, D11: 3 roles fit exactly (99)');
select is((select count(*)::int from public.other_cost_operators o join public.other_costs c on c.id = o.other_cost_id
  where o.wedding_id = :'w4_wedding'::uuid and o.deleted_at is null and c.deleted_at is null), 99, 'D11: exactly 99 operators');
:su

-- ===== The functions ================================================================================
select is((select count(*)::int from pg_proc where proname = 'other_cost_operators_guard' and pronamespace = 'private'::regnamespace
  and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))), 0,
  'AC13: the guard function is not executable by API roles');
select is((select prosecdef from pg_proc where proname = 'other_cost_operators_guard' and pronamespace = 'private'::regnamespace), true,
  'the guard is SECURITY DEFINER');
select ok((select 'search_path=pg_catalog, pg_temp' = any (proconfig) from pg_proc where proname = 'other_cost_operators_guard' and pronamespace = 'private'::regnamespace),
  'the guard pins its search_path');

select * from finish();
rollback;
