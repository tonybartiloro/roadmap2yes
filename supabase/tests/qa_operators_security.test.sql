-- QA (FEAT-2026-015 / T9, step S1): independent security matrix of the operators schema. AC13, QA-13, QA-19.
-- Roles against the table other_cost_operators, location_operator_count() (DEFINER, integer) and the INVOKER RPC
-- create_other_cost_with_operators; written from the plan, NOT from operators.test.sql:
--   anon, other (founder of W2), fam (family), pl0 (planner without rows), plD (decisions/read only), plB (budget/read
--   only), plBW (budget read+write), plBWD, plDW, plG, stranger (no membership), partner (founder of W1), p3 (W3).
-- Planner combinations are switched through private.role_permissions test rows (rolled back at the end).
-- Counted in W1 (live operators of live, included costs): a1, a2 (A), d2 (D, deleted category counts), e1 (E) = 4.
-- Not counted: b1 (optional cost B), c1 (deleted cost C), d1 (deleted operator). All names are FAKE.
begin;
select plan(167);

-- Helpers ---------------------------------------------------------------------------------------
create temp table ctx (k text primary key, v text);
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
create function pg_temp.pp(spec text) returns void language plpgsql as $$
declare s text;
begin
  delete from private.role_permissions where role = 'planner';
  if spec <> '' then
    foreach s in array string_to_array(spec, ',') loop
      insert into private.role_permissions (role, area, action) values ('planner', split_part(s, ':', 1), split_part(s, ':', 2));
    end loop;
  end if;
end $$;
create function pg_temp.act(who text) returns void language plpgsql as $$
begin
  if who = 'anon' then perform tests.login_anon(); return; end if;
  if who like 'pl%' then
    perform pg_temp.pp(case who
      when 'pl0' then '' when 'plD' then 'decisions:read' when 'plDW' then 'decisions:read,decisions:write'
      when 'plB' then 'budget:read' when 'plBW' then 'budget:read,budget:write'
      when 'plBWD' then 'budget:read,budget:write,decisions:read' when 'plBD' then 'budget:read,decisions:read'
      when 'plG' then 'guests:read' end);
    perform tests.login((select v::uuid from ctx where k = 'u_pl'));
  else
    perform tests.login((select v::uuid from ctx where k = 'u_' || who));
  end if;
end $$;
-- Runs a statement as `who`: 'ok:<rows>' or 'ERR <sqlstate>' (full: with message).
create function pg_temp.x(who text, p_sql text, p_full boolean default false) returns text language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); n bigint; r text;
begin
  perform pg_temp.act(who);
  begin
    execute v_sql;
    get diagnostics n = row_count;
    r := 'ok:' || n;
  exception when others then
    r := case when p_full then 'ERR ' || sqlstate || ' ' || sqlerrm else 'ERR ' || sqlstate end;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- Same, for one value ('NULL' for null, 'ERR <sqlstate>' on error).
create function pg_temp.q(who text, p_sql text) returns text language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); v text; r text;
begin
  perform pg_temp.act(who);
  begin
    execute v_sql into v;
    r := coalesce(v, 'NULL');
  exception when others then
    r := 'ERR ' || sqlstate;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
create function pg_temp.cnt(who text) returns text language sql as
  $$ select pg_temp.q(who, 'select public.location_operator_count()') $$;

-- Fixtures (as the owner) ----------------------------------------------------------------------------
select * from tests.make_wedding('qo1') \gset w1_
select * from tests.make_wedding('qo2') \gset w2_
select * from tests.make_wedding('qo3') \gset w3_
select tests.make_user('qo.family@example.test') as fam \gset
select tests.make_user('qo.planner@example.test') as pl \gset
select tests.make_user('qo.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role)
values (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
insert into ctx values ('u_partner', :'w1_founder'), ('u_other', :'w2_founder'), ('u_p3', :'w3_founder'), ('u_fam', :'fam'),
  ('u_pl', :'pl'), ('u_stranger', :'st'), ('w1', :'w1_wedding'), ('w2', :'w2_wedding'), ('w3', :'w3_wedding');
insert into public.budget_categories (id, wedding_id, name) values
  ('c1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Fiori'),
  ('c1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Vecchia'),
  ('c1000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Altrui'),
  ('c1000000-0000-4000-8000-00000000000a', :'w3_wedding'::uuid, 'Limite');
insert into ctx values ('cat1', 'c1000000-0000-4000-8000-000000000001'), ('cat2', 'c1000000-0000-4000-8000-000000000009'),
  ('cat3', 'c1000000-0000-4000-8000-00000000000a'), ('cA', 'd1000000-0000-4000-8000-00000000000a'),
  ('cB', 'd1000000-0000-4000-8000-00000000000b'), ('cC', 'd1000000-0000-4000-8000-00000000000c'),
  ('cX', 'd2000000-0000-4000-8000-00000000000a'), ('oB1', 'e1000000-0000-4000-8000-000000000003'),
  ('oA1', 'e1000000-0000-4000-8000-000000000001');
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents, included) values
  ('d1000000-0000-4000-8000-00000000000a', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Fotografo', 'one_off', 10000, true),
  ('d1000000-0000-4000-8000-00000000000b', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Video', 'one_off', 20000, false),
  ('d1000000-0000-4000-8000-00000000000c', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Catering', 'one_off', 30000, true),
  ('d1000000-0000-4000-8000-00000000000d', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000002', 'Arco', 'one_off', 40000, true),
  ('d1000000-0000-4000-8000-00000000000e', :'w1_wedding'::uuid, 'c1000000-0000-4000-8000-000000000001', 'Musica', 'one_off', 50000, true),
  ('d2000000-0000-4000-8000-00000000000a', :'w2_wedding'::uuid, 'c1000000-0000-4000-8000-000000000009', 'Altrui', 'one_off', 1, true),
  ('d3000000-0000-4000-8000-00000000000a', :'w3_wedding'::uuid, 'c1000000-0000-4000-8000-00000000000a', 'Limite', 'one_off', 1, true);
insert into public.other_cost_operators (id, wedding_id, other_cost_id, role) values
  ('e1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000a', 'Fotografo'),
  ('e1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000a', 'Assistente'),
  ('e1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000b', 'Tecnico'),
  ('e1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000c', 'Cuoco'),
  ('e1000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000d', 'Barista'),
  ('e1000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000d', 'Cameriere'),
  ('e1000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'd1000000-0000-4000-8000-00000000000e', 'Dj'),
  ('e2000000-0000-4000-8000-000000000001', :'w2_wedding'::uuid, 'd2000000-0000-4000-8000-00000000000a', 'Altro1'),
  ('e2000000-0000-4000-8000-000000000002', :'w2_wedding'::uuid, 'd2000000-0000-4000-8000-00000000000a', 'Altro2'),
  ('e2000000-0000-4000-8000-000000000003', :'w2_wedding'::uuid, 'd2000000-0000-4000-8000-00000000000a', 'Altro3');
update public.other_cost_operators set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000006';
update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-00000000000c';
update public.budget_categories set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000002';

-- A. Catalog: privileges, return type, search_path, security mode -------------------------------------------
select is((select proacl::text ~ '(^\{|,)=' from pg_proc where oid = 'public.location_operator_count()'::regprocedure), false,
  'location_operator_count has no PUBLIC execute entry in its ACL');
select is((select proacl::text ~ '(^\{|,)=' from pg_proc where oid = 'public.create_other_cost_with_operators(jsonb, text[])'::regprocedure), false,
  'create_other_cost_with_operators has no PUBLIC execute entry in its ACL');
select is(has_function_privilege('anon', 'public.location_operator_count()', 'execute'), false, 'anon cannot execute the count');
select is(has_function_privilege('anon', 'public.create_other_cost_with_operators(jsonb, text[])', 'execute'), false, 'anon cannot execute the RPC');
select is(has_function_privilege('authenticated', 'public.location_operator_count()', 'execute'), true, 'authenticated executes the count');
select is(has_function_privilege('authenticated', 'public.create_other_cost_with_operators(jsonb, text[])', 'execute'), true, 'authenticated executes the RPC');
select is(has_function_privilege('authenticated', 'private.other_cost_operators_guard()', 'execute'), false, 'the guard is not callable');
select is(has_function_privilege('anon', 'private.other_cost_operators_guard()', 'execute'), false, 'nor by anon');
select is((select prorettype::regtype::text from pg_proc where oid = 'public.location_operator_count()'::regprocedure), 'integer',
  'the count returns a plain integer');
select is((select pronargs::int from pg_proc where oid = 'public.location_operator_count()'::regprocedure), 0,
  'the count takes no argument (a caller cannot name another wedding)');
select ok((select prosecdef from pg_proc where oid = 'public.location_operator_count()'::regprocedure), 'the count is SECURITY DEFINER');
select ok(not (select prosecdef from pg_proc where oid = 'public.create_other_cost_with_operators(jsonb, text[])'::regprocedure),
  'the RPC is SECURITY INVOKER (RLS and guards apply)');
select is((select proconfig::text from pg_proc where oid = 'public.location_operator_count()'::regprocedure), '{"search_path=pg_catalog, pg_temp"}',
  'the count has a fixed search_path');
select is((select proconfig::text from pg_proc where oid = 'public.create_other_cost_with_operators(jsonb, text[])'::regprocedure),
  '{"search_path=pg_catalog, pg_temp"}', 'the RPC has a fixed search_path');
select is((select proconfig::text from pg_proc where oid = 'private.other_cost_operators_guard()'::regprocedure), '{"search_path=pg_catalog, pg_temp"}',
  'the guard has a fixed search_path');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname = 'location_operator_count'), 1,
  'a single overload of the count exists');
select ok((select relrowsecurity from pg_class where oid = 'public.other_cost_operators'::regclass), 'RLS is on');
select is(has_table_privilege('anon', 'public.other_cost_operators', 'select,insert,update,delete,truncate,references,trigger'), false, 'anon holds nothing on the table');
select is(has_table_privilege('authenticated', 'public.other_cost_operators', 'delete'), false, 'authenticated cannot delete');
select is(has_table_privilege('authenticated', 'public.other_cost_operators', 'truncate'), false, 'nor truncate');
select is(has_table_privilege('authenticated', 'public.other_cost_operators', 'select'), true, 'authenticated selects (RLS filters)');
select is((select array_agg(c order by c) from (values ('wedding_id'), ('version'), ('created_by'), ('deleted_at'), ('id'), ('updated_at')) v (c)
  where has_column_privilege('authenticated', 'public.other_cost_operators', c, 'insert')), array['wedding_id'],
  'of six sampled columns only wedding_id is insertable (the grant is wedding_id, other_cost_id, role)');
select is((select array_agg(c order by c) from (values ('role'), ('deleted_at'), ('version'), ('other_cost_id'), ('wedding_id'), ('updated_by')) v (c)
  where has_column_privilege('authenticated', 'public.other_cost_operators', c, 'update')), array['deleted_at', 'role'],
  'the only updatable columns are role and deleted_at');
select is(has_column_privilege('authenticated', 'public.decision_options', 'operator_price_cents', 'update'), true, 'the operator price is writable by authenticated');
select is(has_column_privilege('anon', 'public.decision_options', 'operator_price_cents', 'update'), false, 'but not by anon');

-- B. The count: who gets the number --------------------------------------------------------------------------
select is(pg_temp.cnt(w), e, w || ': location_operator_count')
from (values ('partner', '4'), ('plD', '4'), ('plBD', '4'), ('plDW', '4'), ('plBWD', '4'), ('plB', 'NULL'), ('plBW', 'NULL'), ('pl0', 'NULL'),
  ('plG', 'NULL'), ('fam', 'NULL'), ('stranger', 'NULL'), ('other', '3'), ('p3', '0'), ('anon', 'ERR 42501')) v (w, e);
select is(pg_temp.q(w, 'select pg_typeof(public.location_operator_count())::text'), 'integer', w || ': the type is integer')
from (values ('partner'), ('plD')) v (w);
select is(pg_temp.x('partner', 'select public.location_operator_count(''{w2}''::uuid)'), 'ERR 42883', 'an argument is refused: no wedding id can be passed');
select is(pg_temp.x('partner', 'select * from public.location_operator_count()'), 'ok:1', 'it is a scalar: one row');
-- the number does not need the table: decisions/read alone gets 4 but 0 rows of the table
select is(pg_temp.q('plD', $q$select count(*) from public.other_cost_operators where wedding_id = '{w1}'$q$), '0',
  'plD (decisions/read only): the number is 4 but a direct SELECT returns 0 rows');
select is(pg_temp.q('plD', $q$select count(*) from public.other_costs where wedding_id = '{w1}'$q$), '0', 'and the suppliers table is closed too');

-- C. Reading the table -----------------------------------------------------------------------------------------
select is(pg_temp.q(w, $q$select count(*) from public.other_cost_operators where wedding_id = '{w1}'$q$), e, w || ': reads the 7 W1 operator rows')
from (values ('partner', '7'), ('plB', '7'), ('plBW', '7'), ('plBD', '7'), ('plD', '0'), ('plG', '0'), ('pl0', '0'), ('fam', '0'), ('other', '0'),
  ('stranger', '0'), ('anon', 'ERR 42501')) v (w, e);
select is(pg_temp.q('other', 'select count(*) from public.other_cost_operators'), '3', 'W2 reads its own 3 rows only');
select is(pg_temp.q('partner', $q$select count(*) from public.other_cost_operators where role like 'Altro%'$q$), '0', 'no leak through a predicate on a W2 role');

-- D. Counting rules (the owner changes the data, the partner reads the number) --------------------------------------
select is(pg_temp.cnt('partner'), '4', 'baseline: deleted operator, optional cost, deleted cost excluded; deleted category counted');
update public.other_costs set included = true where id = 'd1000000-0000-4000-8000-00000000000b';
select is(pg_temp.cnt('partner'), '5', 'an optional cost that becomes included adds its operator');
update public.other_costs set included = false where id = 'd1000000-0000-4000-8000-00000000000b';
select is(pg_temp.cnt('partner'), '4', 'and leaves again');
update public.other_cost_operators set deleted_at = now() where id = 'e1000000-0000-4000-8000-000000000002';
select is(pg_temp.cnt('partner'), '3', 'a deleted operator leaves the count');
update public.other_cost_operators set deleted_at = null where id = 'e1000000-0000-4000-8000-000000000002';
select is(pg_temp.cnt('partner'), '4', 'and returns on restore');
update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-00000000000a';
select is(pg_temp.cnt('partner'), '2', 'a deleted supplier takes its operators out (no cascade write)');
select is((select count(*)::int from public.other_cost_operators where other_cost_id = 'd1000000-0000-4000-8000-00000000000a' and deleted_at is null), 2,
  'whose rows are untouched');
update public.other_costs set deleted_at = null where id = 'd1000000-0000-4000-8000-00000000000a';
select is(pg_temp.cnt('partner'), '4', 'the supplier restore brings them back');
update public.other_costs set deleted_at = null where id = 'd1000000-0000-4000-8000-00000000000c';
select is(pg_temp.cnt('partner'), '5', 'restoring the deleted cost C counts its operator');
update public.other_costs set deleted_at = now() where id = 'd1000000-0000-4000-8000-00000000000c';
select is(pg_temp.cnt('other'), '3', 'W2 never sees W1 changes');
select is(pg_temp.cnt('partner'), '4', 'back to the baseline');

-- E. Writing the table ------------------------------------------------------------------------------------------
select is(pg_temp.x(w, replace($q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w1}', '{cB}', 'Via @')$q$, '@', w)), e,
  w || ': inserts an operator')
from (values ('partner', 'ok:1'), ('plBW', 'ok:1'), ('plBWD', 'ok:1'), ('plB', 'ERR 42501'), ('plD', 'ERR 42501'), ('plDW', 'ERR 42501'),
  ('plBD', 'ERR 42501'), ('plG', 'ERR 42501'), ('pl0', 'ERR 42501'), ('fam', 'ERR 42501'), ('other', 'ERR 42501'), ('stranger', 'ERR 42501'),
  ('anon', 'ERR 42501')) v (w, e);
select is((select count(*)::int from public.other_cost_operators where other_cost_id = 'd1000000-0000-4000-8000-00000000000b'), 4,
  'exactly the three allowed inserts landed on the optional cost (1 + 3)');
select is(pg_temp.cnt('partner'), '4', 'and the optional cost keeps them out of the count');
select is(pg_temp.x('other', $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w1}', '{cB}', 'Intruso')$q$), 'ERR 42501',
  'W2 cannot insert into W1');
select is(pg_temp.x('partner', $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w2}', '{cX}', 'Intruso')$q$), 'ERR 42501',
  'a W1 partner cannot insert into W2');
select is(pg_temp.x('partner', $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w1}', '{cX}', 'Ibrido')$q$), 'ERR 23503',
  'nor hang a W1 operator from a W2 supplier (composite FK)');
select is(pg_temp.x('partner', $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w1}', gen_random_uuid(), 'Orfano')$q$), 'ERR 23503',
  'nor from a missing supplier');
select is(pg_temp.x('partner', format($q$insert into public.other_cost_operators (wedding_id, other_cost_id, role, %s) values ('{w1}', '{cB}', 'Extra', %s)$q$, c, v)), 'ERR 42501',
  'the partner cannot set ' || c || ' on insert')
from (values ('version', '9'), ('deleted_at', 'now()'), ('created_by', 'null')) t (c, v);
select is(pg_temp.x(w, replace($q$update public.other_cost_operators set role = 'Ruolo @' where id = '{oA1}'$q$, '@', w)), e, w || ': updates a role')
from (values ('partner', 'ok:1'), ('plBW', 'ok:1'), ('plB', 'ok:0'), ('plD', 'ok:0'), ('pl0', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'),
  ('stranger', 'ok:0'), ('anon', 'ERR 42501')) v (w, e);
select is((select role || '/' || version from public.other_cost_operators where id = 'e1000000-0000-4000-8000-000000000001'), 'Ruolo plBW/3',
  'only the two allowed updates went through (role of the last one, version 3)');
select is(pg_temp.x(w, $q$update public.other_cost_operators set deleted_at = now() where id = '{oB1}'$q$), e, w || ': soft-deletes an operator')
from (values ('plB', 'ok:0'), ('plD', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'), ('anon', 'ERR 42501'), ('plBW', 'ok:1')) v (w, e);
select is(pg_temp.x('partner', $q$update public.other_cost_operators set deleted_at = null where id = '{oB1}'$q$), 'ok:1', 'the partner restores it');
select is(pg_temp.x('partner', replace($q$update public.other_cost_operators set X where id = '{oA1}'$q$, 'X', s)), 'ERR 42501', 'the partner cannot write ' || c)
from (values ('version', 'version = 99'), ('wedding_id', 'wedding_id = ''{w2}'''), ('other_cost_id', 'other_cost_id = ''{cB}'''),
  ('created_by', 'created_by = null'), ('updated_at', 'updated_at = now()'), ('id', 'id = gen_random_uuid()')) v (c, s);
select is(pg_temp.x(w, 'delete from public.other_cost_operators where wedding_id = ''{w1}'''), 'ERR 42501', w || ': nobody hard-deletes')
from (values ('partner'), ('plBW'), ('other'), ('fam'), ('anon')) v (w);
select is(pg_temp.x('partner', 'truncate public.other_cost_operators'), 'ERR 42501', 'nobody truncates');
select is(pg_temp.x('other', $q$update public.other_cost_operators set role = 'X' where wedding_id = '{w1}'$q$), 'ok:0', 'W2 updating W1 by wedding_id touches nothing');

-- F. Audit and history: the role is logged for audit/read only, never in a decision event -----------------------
select cmp_ok(pg_temp.q('partner', $q$select count(*) from public.audit_log where wedding_id = '{w1}' and table_name = 'other_cost_operators'$q$)::int,
  '>', 0, 'the partner (audit/read) sees the operator rows in the audit log');
select is(pg_temp.q(w, $q$select count(*) from public.audit_log where wedding_id = '{w1}' and table_name = 'other_cost_operators'$q$), '0',
  w || ': reads no audit row of operators')
from (values ('plD'), ('plB'), ('plBWD'), ('pl0'), ('fam'), ('other')) v (w);
select is((select count(*)::int from public.decision_events where wedding_id = :'w1_wedding'::uuid and payload::text ~ '(Ruolo|Via |Dj|Barista)'), 0,
  'no decision event carries an operator role');

-- G. The atomic RPC (INVOKER): roles, then the rollback cases --------------------------------------------------------
select is(pg_temp.x(w, replace($q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat1}',
  'name', 'Rpc-@', 'kind', 'one_off', 'amount_cents', 100), array['Rpcrole-@-1', 'Rpcrole-@-2'])$q$, '@', w)), e, w || ': calls the RPC')
from (values ('partner', 'ok:1'), ('plBW', 'ok:1'), ('plBWD', 'ok:1'), ('plB', 'ERR 42501'), ('plD', 'ERR 42501'), ('plDW', 'ERR 42501'),
  ('plG', 'ERR 42501'), ('pl0', 'ERR 42501'), ('fam', 'ERR 42501'), ('other', 'ERR 42501'), ('stranger', 'ERR 42501'), ('anon', 'ERR 42501')) v (w, e);
select is((select count(*)::int from public.other_costs where wedding_id = :'w1_wedding'::uuid and name like 'Rpc-%'), 3,
  'exactly 3 costs were created, none by a refused role');
select is((select count(*)::int from public.other_cost_operators where wedding_id = :'w1_wedding'::uuid and role like 'Rpcrole-%'), 6,
  'with their 6 operators, together');
select is((select count(*)::int from public.other_costs c where c.name like 'Rpc-%' and
  (select count(*) from public.other_cost_operators o where o.other_cost_id = c.id) <> 2), 0, 'every created cost has both of its operators');
select is(pg_temp.cnt('partner'), '10', 'the count follows: 4 + 6');
select is(pg_temp.x('other', replace($q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat1}',
  'name', 'Rpc-cross', 'kind', 'one_off', 'amount_cents', 100), array['Rpcrole-cross'])$q$, '@', '')), 'ERR 42501', 'W2 cannot create into W1 with the RPC');
select is(pg_temp.x('partner', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w2}', 'category_id', '{cat2}',
  'name', 'Rpc-cross2', 'kind', 'one_off', 'amount_cents', 100), array['Rpcrole-cross2'])$q$), 'ERR 42501', 'a W1 partner cannot create into W2 with the RPC');
select is(pg_temp.x('partner', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat2}',
  'name', 'Rpc-fk', 'kind', 'one_off', 'amount_cents', 100), array['Rpcrole-fk'])$q$), 'ERR 23503', 'nor with a category of W2 (FK)');
select is(pg_temp.x('partner', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat1}',
  'name', 'Rpc-bad', 'kind', 'one_off', 'amount_cents', 100), array['Rpcrole-ok', ''])$q$), 'ERR 23514', 'an empty role fails');
select is(pg_temp.x('partner', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat1}',
  'name', 'Rpc-long', 'kind', 'one_off', 'amount_cents', 100), array['Rpcrole-ok', repeat('x', 61)])$q$), 'ERR 23514', 'a 61-character role fails');
select is(pg_temp.x('partner', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat1}',
  'name', 'Rpc-kind', 'kind', 'nope', 'amount_cents', 100), array['Rpcrole-kind'])$q$), 'ERR 23514', 'an invalid cost fails');
select is((select count(*)::int from public.other_costs where name in ('Rpc-bad', 'Rpc-long', 'Rpc-kind', 'Rpc-fk', 'Rpc-cross', 'Rpc-cross2')), 0,
  'every failed call left no cost behind');
select is((select count(*)::int from public.other_cost_operators where role in ('Rpcrole-ok', 'Rpcrole-kind', 'Rpcrole-fk', 'Rpcrole-cross', 'Rpcrole-cross2')), 0,
  'nor any operator (the first valid role was rolled back with the rest)');
select is(pg_temp.x('partner', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w1}', 'category_id', '{cat1}',
  'name', 'Rpc-none', 'kind', 'one_off', 'amount_cents', 100), null)$q$), 'ok:1', 'null roles: the cost alone (control)');
select is((select count(*)::int from public.other_costs where name = 'Rpc-none'), 1, 'and it exists');

-- H. The limit of 99 through RLS and the RPC (W3) -----------------------------------------------------------------------
insert into public.other_cost_operators (wedding_id, other_cost_id, role)
  select :'w3_wedding'::uuid, 'd3000000-0000-4000-8000-00000000000a', 'Op ' || n from generate_series(1, 98) n;
select is(pg_temp.cnt('p3'), '98', 'W3 holds 98 counted operators');
select is(pg_temp.x('p3', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w3}', 'category_id', '{cat3}',
  'name', 'Rpc-mid', 'kind', 'one_off', 'amount_cents', 100), array['Mid1', 'Mid2', 'Mid3'])$q$, true), 'ERR P0001 too_many_operators',
  'a call that crosses 99 halfway is refused with the stable code');
select is((select count(*)::int from public.other_costs where name = 'Rpc-mid'), 0, 'no cost is left behind');
select is((select count(*)::int from public.other_cost_operators where wedding_id = :'w3_wedding'::uuid), 98, 'and no operator: still 98');
select is(pg_temp.x('p3', $q$select public.create_other_cost_with_operators(jsonb_build_object('wedding_id', '{w3}', 'category_id', '{cat3}',
  'name', 'Rpc-99', 'kind', 'one_off', 'amount_cents', 100), array['Ninetynine'])$q$), 'ok:1', 'one more fits: the 99th');
select is(pg_temp.x('p3', $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w3}', 'd3000000-0000-4000-8000-00000000000a', 'Cento')$q$, true),
  'ERR P0001 too_many_operators', 'the 100th is refused by the guard, through RLS');
select is(pg_temp.x('p3', $q$update public.other_cost_operators set role = 'Rinominato' where wedding_id = '{w3}' and role = 'Op 1'$q$), 'ok:1',
  'at 99 an edit still passes');
select is(pg_temp.x('p3', $q$update public.other_cost_operators set deleted_at = now() where wedding_id = '{w3}' and role = 'Op 2'$q$), 'ok:1', 'and a delete');
select is(pg_temp.x('p3', $q$update public.other_cost_operators set deleted_at = null where wedding_id = '{w3}' and role = 'Op 2'$q$), 'ok:1', 'and the restore');
select is(pg_temp.cnt('p3'), '99', 'W3 counts 99');
select is(pg_temp.cnt('partner'), '10', 'W1 is not affected by the W3 limit');
select is(pg_temp.x('partner', $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values ('{w1}', '{cB}', 'Dopo il limite altrui')$q$), 'ok:1',
  'a W1 insert still passes (the limit is per wedding)');

select * from finish();
rollback;
