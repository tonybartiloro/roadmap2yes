-- FEAT-2026-006 / T2: location costs. AC2, AC3, AC7, AC10, AC12, AC14, AC15; BR7; QA-3, QA-4, QA-6, QA-8,
-- QA-10, QA-12 (f2-qa.md). Covers: cost_items_ok cases (copy of cost-items.cases.ts), prices and grants,
-- costs only on location, history (field names only), deleted-option guard and restore, the BR7 conversion
-- on old-style rows inserted here (same triggers as the migration), counts RPC, location_estimates, the
-- Budget link (uniform error, immutability, one live item, no write from Scelte), and old-code patches.
-- Security matrix (7 roles) is T4's. All names are FAKE.
-- FEAT-2026-007 / T1 (section 11 and the per_unit cases): per_unit shape, BR2 guard G1-G10 (QA-1), the
-- cost_items_writer grant, the R-08 validator refusing a per_unit (23514).
begin;
select plan(364);

-- Helpers ---------------------------------------------------------------------------------------
create temp table ctx (k text primary key, v text);
-- "{key}" in a SQL string is replaced with the registered value
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
create function pg_temp.login_as(p_who text) returns void language plpgsql as $$
begin
  if p_who = 'anon' then perform tests.login_anon();
  else perform tests.login((select v::uuid from ctx where k = 'u_' || p_who)); end if;
end $$;
-- Runs a statement as a user (f, f2, fam, pl, st, anon); role and claims are reset, errors re-raised.
create function pg_temp.run(p_sql text, p_who text default 'f') returns void language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql);
begin
  perform pg_temp.login_as(p_who);
  begin
    execute v_sql;
  exception when others then
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    raise;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
-- Same, for a query returning one jsonb value.
create function pg_temp.c(p_sql text, p_who text default 'f') returns jsonb language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); v jsonb;
begin
  perform pg_temp.login_as(p_who);
  begin
    execute v_sql into v;
  exception when others then
    reset role;
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    raise;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
end $$;
-- One cost with overridable parts
create function pg_temp.it(
  p_id text default '11111111-1111-4111-8111-111111111111', p_name text default 'Catering',
  p_kind text default 'per_person', p_amount jsonb default '1000', p_child jsonb default 'null',
  p_included jsonb default 'true') returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'name', p_name, 'kind', p_kind, 'amountCents', p_amount,
    'childAmountCents', p_child, 'included', p_included) $$;
-- One per_unit cost (7 keys) with overrides, for the shared cases
create function pg_temp.u(p_over jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', '00000000-0000-4000-8000-000000000001', 'name', 'Open bar', 'kind', 'per_unit',
    'amountCents', 4000, 'childAmountCents', null, 'included', true, 'quantity', 30) || p_over $$;
-- n valid costs with distinct ids and 80-char names
create function pg_temp.many(n int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(pg_temp.it(gen_random_uuid()::text, repeat('x', 79) || (i % 10)::text, 'one_off', to_jsonb(100000000000::bigint))), '[]'::jsonb)
  from generate_series(1, n) i $$;

-- 1. cost_items_ok: the shared cases (QA-10) --------------------------------------------------------
-- COPY of src/domain/location-costs/cost-items.cases.ts (T3): keep the two tables aligned. Rules in both:
-- exactly six keys; id = lowercase uuid text; name 1..80 code points, no leading/trailing whitespace of
-- JS trim (NBSP, tab, newline, ...); amounts integer JSON numbers 0..1e11 (100.0 and "100" refused);
-- childAmountCents null or (per_person and an amount); included boolean; at most 30, distinct ids.
create temp table cc (n serial, label text, j jsonb, expected boolean);
-- Items below are the exact `json` of each case (non-ASCII as \u escapes); the lists of 30/31 items and the
-- 80/81 emoji names are built in SQL with the same content as the TS helpers (many(n), repeat).
insert into cc (label, j, expected)
select 'ts: ' || label, j::jsonb, expected
from (values
  ('empty array', $j$[]$j$, true),
  ('per person with child amount', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar', 'per_person', '1000', '500'))::text, true),
  ('per person, child amount null', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar'))::text, true),
  ('one off', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar', 'one_off'))::text, true),
  ('optional extra', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar', 'per_person', '1000', '500', 'false'))::text, true),
  ('amount 0 is a price', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar', 'per_person', '0', '0'))::text, true),
  ('amount written 1e2', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"X","kind":"one_off","amountCents":1e2,"childAmountCents":null,"included":true}]$j$, true),
  ('amount at the cap 1e11', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar', 'per_person', '100000000000', '100000000000'))::text, true),
  ('id with lowercase hex letters', jsonb_build_array(pg_temp.it('abcdef01-0000-4000-8000-00000000000a', 'Open bar'))::text, true),
  ('two items, distinct ids', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"Open bar","kind":"per_person","amountCents":1000,"childAmountCents":500,"included":true},{"id":"00000000-0000-4000-8000-000000000002","name":"Fuochi","kind":"per_person","amountCents":1000,"childAmountCents":500,"included":true}]$j$, true),
  ('exactly 30 items', (select jsonb_agg(pg_temp.it('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'), 'Open bar', 'per_person', '1000', '500')) from generate_series(1, 30) i)::text, true),
  ('per unit, quantity 30', jsonb_build_array(pg_temp.u())::text, true),
  ('per unit, quantity 0', jsonb_build_array(pg_temp.u('{"quantity": 0}'))::text, true),
  ('per unit, quantity 9999', jsonb_build_array(pg_temp.u('{"quantity": 9999}'))::text, true),
  ('per unit, unit price 0', jsonb_build_array(pg_temp.u('{"amountCents": 0}'))::text, true),
  ('per unit, unit price at the cap 1e11', jsonb_build_array(pg_temp.u('{"amountCents": 100000000000}'))::text, true),
  ('per unit, optional extra', jsonb_build_array(pg_temp.u('{"included": false}'))::text, true),
  ('per unit mixed with the other kinds', jsonb_build_array(pg_temp.it('00000000-0000-4000-8000-000000000001', 'Open bar'), pg_temp.u('{"id": "00000000-0000-4000-8000-000000000002"}'))::text, true),
  ('per unit, quantity written 1e2', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"X","kind":"per_unit","amountCents":4000,"childAmountCents":null,"included":true,"quantity":1e2}]$j$, true),
  ('per unit, quantity with a leading space', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"X","kind":"per_unit","amountCents":4000,"childAmountCents":null,"included":true,"quantity": 30}]$j$, true),
  ('per person with quantity null', jsonb_build_array(pg_temp.it() || '{"quantity": null}')::text, true),
  ('one off with quantity null', jsonb_build_array(pg_temp.it(p_kind => 'one_off') || '{"quantity": null}')::text, true),
  ('name of 1 character', jsonb_build_array(pg_temp.it(p_name => 'a'))::text, true),
  ('name of 80 characters', jsonb_build_array(pg_temp.it(p_name => repeat('a', 80)))::text, true),
  ('name of 80 emoji (160 UTF-16 units)', jsonb_build_array(pg_temp.it(p_name => repeat('😀', 80)))::text, true),
  ('name of 16 ZWJ family emoji (80 code points)', jsonb_build_array(pg_temp.it(p_name => repeat('👨' || E'‍' || '👩' || E'‍' || '👧', 16)))::text, true),
  ('NBSP inside the name', jsonb_build_array(pg_temp.it(p_name => E'Open bar'))::text, true),
  ('newline and tab inside the name', jsonb_build_array(pg_temp.it(p_name => E'Open\nbar\tx'))::text, true),
  ('cost_items is an object', $j${"a":1}$j$, false),
  ('cost_items is null', $j$null$j$, false),
  ('cost_items is a string', $j$"[]"$j$, false),
  ('31 items', (select jsonb_agg(pg_temp.it('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'), 'Open bar', 'per_person', '1000', '500')) from generate_series(1, 31) i)::text, false),
  ('null element', $j$[null]$j$, false),
  ('element is an array', $j$[[]]$j$, false),
  ('element is a string', $j$["Open bar"]$j$, false),
  ('duplicate ids', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"Open bar","kind":"per_person","amountCents":1000,"childAmountCents":500,"included":true},{"id":"00000000-0000-4000-8000-000000000001","name":"Altro","kind":"per_person","amountCents":1000,"childAmountCents":500,"included":true}]$j$, false),
  ('id is not a uuid', jsonb_build_array(pg_temp.it('not-a-uuid'))::text, false),
  ('id in uppercase', jsonb_build_array(pg_temp.it('ABCDEF01-0000-4000-8000-00000000000A'))::text, false),
  ('id without hyphens', jsonb_build_array(pg_temp.it('00000000000040008000000000000001'))::text, false),
  ('id is a number', jsonb_build_array(pg_temp.it() || '{"id": 1}')::text, false),
  ('unknown extra key', jsonb_build_array(pg_temp.it() || '{"note": "x"}')::text, false),
  ('missing key childAmountCents', jsonb_build_array(pg_temp.it() - 'childAmountCents')::text, false),
  ('missing key included', jsonb_build_array(pg_temp.it() - 'included')::text, false),
  ('name of 81 characters', jsonb_build_array(pg_temp.it(p_name => repeat('a', 81)))::text, false),
  ('name of 81 emoji', jsonb_build_array(pg_temp.it(p_name => repeat('😀', 81)))::text, false),
  ('empty name', jsonb_build_array(pg_temp.it(p_name => ''))::text, false),
  ('name of only spaces', jsonb_build_array(pg_temp.it(p_name => '   '))::text, false),
  ('name of only NBSP', jsonb_build_array(pg_temp.it(p_name => E'  '))::text, false),
  ('name of only tab and newline', jsonb_build_array(pg_temp.it(p_name => E'\t\n'))::text, false),
  ('name with leading space (stored untrimmed)', jsonb_build_array(pg_temp.it(p_name => ' Open bar'))::text, false),
  ('name with trailing NBSP (stored untrimmed)', jsonb_build_array(pg_temp.it(p_name => E'Open bar '))::text, false),
  ('name with trailing newline (stored untrimmed)', jsonb_build_array(pg_temp.it(p_name => E'Open bar\n'))::text, false),
  ('name 80 characters plus a trailing space', jsonb_build_array(pg_temp.it(p_name => repeat('a', 80) || ' '))::text, false),
  ('name is a number', jsonb_build_array(pg_temp.it() || '{"name": 5}')::text, false),
  ('name is null', jsonb_build_array(pg_temp.it() || '{"name": null}')::text, false),
  ('kind unknown', jsonb_build_array(pg_temp.it(p_kind => 'per_head'))::text, false),
  ('kind in another case', jsonb_build_array(pg_temp.it(p_kind => 'One_Off'))::text, false),
  ('amount negative', jsonb_build_array(pg_temp.it(p_amount => '-1'))::text, false),
  ('amount over the cap (1e11 + 1)', jsonb_build_array(pg_temp.it(p_amount => '100000000001'))::text, false),
  ('amount is a float 100.5', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"X","kind":"one_off","amountCents":100.5,"childAmountCents":null,"included":true}]$j$, false),
  ('amount written 100.0', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"X","kind":"one_off","amountCents":100.0,"childAmountCents":null,"included":true}]$j$, false),
  -- ('amount written 1e2' is a valid case: jsonb normalises it to the number 100, same as JSON.parse)
  ('amount is a string', jsonb_build_array(pg_temp.it(p_amount => '"100"'))::text, false),
  ('amount is null', jsonb_build_array(pg_temp.it(p_amount => 'null'))::text, false),
  ('amount is a boolean', jsonb_build_array(pg_temp.it(p_amount => 'true'))::text, false),
  ('child amount negative', jsonb_build_array(pg_temp.it(p_child => '-1'))::text, false),
  ('child amount over the cap', jsonb_build_array(pg_temp.it(p_child => '100000000001'))::text, false),
  ('child amount is a float', jsonb_build_array(pg_temp.it(p_child => '0.5'))::text, false),
  ('child amount is a string', jsonb_build_array(pg_temp.it(p_child => '"5"'))::text, false),
  ('child amount on a one_off', jsonb_build_array(pg_temp.it(p_kind => 'one_off', p_child => '500'))::text, false),
  ('per unit, quantity 10000', jsonb_build_array(pg_temp.u('{"quantity": 10000}'))::text, false),
  ('per unit, quantity -1', jsonb_build_array(pg_temp.u('{"quantity": -1}'))::text, false),
  ('per unit, quantity 3.5', jsonb_build_array(pg_temp.u('{"quantity": 3.5}'))::text, false),
  ('per unit, quantity is a string', jsonb_build_array(pg_temp.u('{"quantity": "30"}'))::text, false),
  ('per unit, quantity is a boolean', jsonb_build_array(pg_temp.u('{"quantity": true}'))::text, false),
  ('per unit, quantity absent (6 keys)', jsonb_build_array(pg_temp.u() - 'quantity')::text, false),
  ('per unit, quantity null', jsonb_build_array(pg_temp.u('{"quantity": null}'))::text, false),
  ('per unit, quantity written 30.0', $j$[{"id":"00000000-0000-4000-8000-000000000001","name":"X","kind":"per_unit","amountCents":4000,"childAmountCents":null,"included":true,"quantity":30.0}]$j$, false),
  ('per unit, child amount 500', jsonb_build_array(pg_temp.u('{"childAmountCents": 500}'))::text, false),
  ('per unit, child amount 0', jsonb_build_array(pg_temp.u('{"childAmountCents": 0}'))::text, false),
  ('per unit, missing key childAmountCents', jsonb_build_array(pg_temp.u() - 'childAmountCents')::text, false),
  ('per unit, unit price over the cap', jsonb_build_array(pg_temp.u('{"amountCents": 100000000001}'))::text, false),
  ('per unit, unit price negative', jsonb_build_array(pg_temp.u('{"amountCents": -1}'))::text, false),
  ('per unit, kind in another case', jsonb_build_array(pg_temp.u('{"kind": "Per_Unit"}'))::text, false),
  ('per unit, unknown extra key besides quantity', jsonb_build_array(pg_temp.u('{"note": "x"}'))::text, false),
  ('per person with quantity 5', jsonb_build_array(pg_temp.it() || '{"quantity": 5}')::text, false),
  ('per person with quantity 0', jsonb_build_array(pg_temp.it() || '{"quantity": 0}')::text, false),
  ('one off with quantity 5', jsonb_build_array(pg_temp.it(p_kind => 'one_off') || '{"quantity": 5}')::text, false),
  ('31 items with per unit', (select jsonb_agg(e) from (select pg_temp.it('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'), 'Open bar', 'per_person', '1000', '500') as e from generate_series(1, 30) i
     union all select pg_temp.u('{"id": "00000000-0000-4000-8000-000000000099"}')) s)::text, false),
  ('per unit duplicate ids', jsonb_build_array(pg_temp.u(), pg_temp.u('{"name": "Altro"}'))::text, false),
  ('included is a string', jsonb_build_array(pg_temp.it(p_included => '"true"'))::text, false),
  ('included is a number', jsonb_build_array(pg_temp.it(p_included => '1'))::text, false),
  ('included is null', jsonb_build_array(pg_temp.it(p_included => 'null'))::text, false),
  -- R-17: the optional key alsoParty, only true and only on per_person (absent = off)
  ('also party on a per person', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": true}')::text, true),
  ('also party, child amount null', jsonb_build_array(pg_temp.it() || '{"alsoParty": true}')::text, true),
  ('also party, optional extra', jsonb_build_array(pg_temp.it(p_child => '500', p_included => 'false') || '{"alsoParty": true}')::text, true),
  ('also party with quantity null', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": true, "quantity": null}')::text, true),
  ('also party on a one off', jsonb_build_array(pg_temp.it(p_kind => 'one_off') || '{"alsoParty": true}')::text, false),
  ('also party on a per unit', jsonb_build_array(pg_temp.u('{"alsoParty": true}'))::text, false),
  ('also party false', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": false}')::text, false),
  ('also party null', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": null}')::text, false),
  ('also party is the string true', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": "true"}')::text, false),
  ('also party is a number', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": 1}')::text, false),
  ('also party with an unknown 8th key', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": true, "note": "x"}')::text, false),
  ('also party with quantity 5', jsonb_build_array(pg_temp.it(p_child => '500') || '{"alsoParty": true, "quantity": 5}')::text, false)
) as t (label, j, expected);
select is(private.cost_items_ok(j), expected, 'cost_items_ok: ' || label) from cc order by n;
select is(private.cost_items_ok(null), false, 'cost_items_ok: SQL null refused');
-- castError cases of the TS list: the text is refused already at ::jsonb (never reaches the CHECK)
select throws_ok($$select '[{"name":"a\u0000b"}]'::jsonb$$, '22P05', null, 'cost_items cast: name with U+0000');
select throws_ok($$select '[{"name":"a\ud800b"}]'::jsonb$$, '22P02', null, 'cost_items cast: name with an unpaired high surrogate');
select throws_ok($$select '[{"name":"a\udc00b"}]'::jsonb$$, '22P02', null, 'cost_items cast: name with an unpaired low surrogate');
select throws_ok($$select '[{"quantity":0030}]'::jsonb$$, '22P02', null, 'cost_items cast: per unit, quantity written 0030');
select throws_ok($$select '[{"quantity":+5}]'::jsonb$$, '22P02', null, 'cost_items cast: per unit, quantity written +5');

-- 2. Fixtures -----------------------------------------------------------------------------------
select * from tests.make_wedding('lc1') \gset w1_
select * from tests.make_wedding('lc2') \gset w2_
select tests.make_user('lc.family@example.test') as fam \gset
select tests.make_user('lc.planner@example.test') as pl \gset
select tests.make_user('lc.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role)
values (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
-- the planner gets Budget (read and write) but nothing on decisions or guests: the QA-4 probe
insert into private.role_permissions (role, area, action)
values ('planner', 'budget', 'read'), ('planner', 'budget', 'write');
insert into ctx values ('u_f', :'w1_founder'), ('u_f2', :'w2_founder'), ('u_fam', :'fam'), ('u_pl', :'pl'),
  ('u_st', :'st'), ('w1', :'w1_wedding'), ('w2', :'w2_wedding');
select private.ensure_decisions(:'w1_wedding'::uuid);
select private.ensure_decisions(:'w2_wedding'::uuid);
select id as ll from public.decisions where wedding_id = :'w1_wedding'::uuid and key = 'location' \gset
select id as dd from public.decisions where wedding_id = :'w1_wedding'::uuid and key = 'date' \gset
select id as ll2 from public.decisions where wedding_id = :'w2_wedding'::uuid and key = 'location' \gset
insert into ctx values ('ll', :'ll'), ('dd', :'dd'), ('ll2', :'ll2');

-- 3. Grants and columns (AC15, old code keeps working) ---------------------------------------------
select ok(has_column_privilege('authenticated', 'public.decision_options', 'cost_cents', 'UPDATE')
  and has_column_privilege('authenticated', 'public.decision_options', 'cost_cents', 'INSERT'),
  'cost_cents keeps its insert and update grants (old code)');
select ok(has_column_privilege('authenticated', 'public.decision_options', 'cost_items', 'UPDATE')
  and has_column_privilege('authenticated', 'public.decision_options', 'price_adult_cents', 'INSERT')
  and has_column_privilege('authenticated', 'public.decision_options', 'price_child_cents', 'UPDATE')
  and has_column_privilege('authenticated', 'public.decision_options', 'price_infant_cents', 'UPDATE'),
  'the four new columns are grantable by insert and update');
select ok(not has_column_privilege('anon', 'public.decision_options', 'cost_items', 'SELECT'),
  'anon reads nothing of decision_options');
select ok(has_column_privilege('authenticated', 'public.budget_items', 'location_option_id', 'INSERT')
  and not has_column_privilege('authenticated', 'public.budget_items', 'location_option_id', 'UPDATE'),
  'location_option_id: insert yes, update no');
select ok(not has_table_privilege('authenticated', 'public.location_estimates', 'DELETE')
  and not has_table_privilege('authenticated', 'public.location_estimates', 'TRUNCATE')
  and not has_table_privilege('anon', 'public.location_estimates', 'SELECT'),
  'location_estimates: no delete for anybody, nothing for anon');
select ok(has_function_privilege('authenticated', 'public.location_estimate_counts()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.location_estimate_counts()', 'EXECUTE'),
  'location_estimate_counts: authenticated only');
select ok(not has_function_privilege('authenticated', 'private.convert_cost_cents()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.convert_cost_cents()', 'EXECUTE'),
  'convert_cost_cents: no EXECUTE for the API');

-- 4. Prices and costs: writes, checks, costs only on location (AC2, AC15) ----------------------------
select lives_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents, price_child_cents, cost_items)
  values ('{ll}', '{w1}', 'Villa Finta', 10000, 5000,
    '[{"id":"11111111-1111-4111-8111-111111111111","name":"Catering","kind":"per_person","amountCents":1000,"childAmountCents":null,"included":true}]')
$q$)$t$, 'a partner inserts a location with prices and costs through the API');
select id as oa from public.decision_options where wedding_id = :'w1_wedding'::uuid and title = 'Villa Finta' \gset
insert into ctx values ('oa', :'oa');
select is((select price_adult_cents || '/' || price_child_cents || '/' || coalesce(price_infant_cents::text, 'null')
  from public.decision_options where id = :'oa'), '10000/5000/null', 'prices stored, infant price empty = null');
select throws_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents) values ('{dd}', '{w1}', 'Data con prezzo', 100)
$q$)$t$, 'P0001', 'costs_location_only', 'a price on a non-location decision is refused');
select throws_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, cost_items) values ('{dd}', '{w1}', 'Data con costi',
    '[{"id":"11111111-1111-4111-8111-111111111111","name":"Catering","kind":"one_off","amountCents":1,"childAmountCents":null,"included":true}]')
$q$)$t$, 'P0001', 'costs_location_only', 'costs on a non-location decision are refused');
select lives_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents, cost_items) values ('{dd}', '{w1}', 'Data pulita', null, '[]')
$q$)$t$, 'empty prices and empty costs are fine on any decision');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set price_infant_cents = 5 where title = 'Data pulita'
$q$)$t$, 'P0001', 'costs_location_only', 'an update that adds a price to a non-location option is refused');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set price_adult_cents = 100000000001 where id = '{oa}'
$q$)$t$, '23514', null, 'price above 1e11 refused by the database');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set price_child_cents = -1 where id = '{oa}'
$q$)$t$, '23514', null, 'negative price refused');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '[{"id":"11111111-1111-4111-8111-111111111111","name":"x","kind":"one_off","amountCents":1,"childAmountCents":null,"included":true,"extra":1}]'
  where id = '{oa}'
$q$)$t$, '23514', null, 'an unknown key in a cost is refused by the database (direct PostgREST path)');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '[{"id":"11111111-1111-4111-8111-111111111111","name":"x","kind":"one_off","amountCents":100.0,"childAmountCents":null,"included":true}]'
  where id = '{oa}'
$q$)$t$, '23514', null, 'a float amount is refused by the database');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '{}' where id = '{oa}'
$q$)$t$, '23514', null, 'cost_items must be an array');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = null where id = '{oa}'
$q$)$t$, '23502', null, 'cost_items is not null');
select is((select jsonb_array_length(cost_items) from public.decision_options where id = :'oa'), 1,
  'refused writes left the costs as they were');
select pg_temp.many(31)::text as big31 \gset
insert into ctx values ('big31', :'big31');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '{big31}'::jsonb where id = '{oa}'
$q$)$t$, '23514', null, 'more than 30 costs refused');

-- 5. History (AC14, QA-8) ------------------------------------------------------------------------------
select count(*) as ev0 from public.decision_events where option_id = :'oa' and kind = 'option_updated' \gset
select lives_ok($t$select pg_temp.run($q$update public.decision_options set price_adult_cents = 12000 where id = '{oa}'$q$)$t$,
  'change the adult price');
select is((select payload -> 'fields' from public.decision_events where option_id = :'oa' and kind = 'option_updated'
  order by id desc limit 1), '["per_person_prices"]'::jsonb, 'the event names per_person_prices, no amounts');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set price_adult_cents = 12000, price_child_cents = 5000 where id = '{oa}'$q$)$t$,
  'save the same prices again');
select is((select count(*)::int from public.decision_events where option_id = :'oa' and kind = 'option_updated'), :ev0 + 1,
  'unchanged prices write no event');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set price_infant_cents = 0 where id = '{oa}'$q$)$t$,
  'infant price from empty to 0');
select is((select count(*)::int from public.decision_events where option_id = :'oa' and kind = 'option_updated'), :ev0 + 2,
  'null to 0 is a change');
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '[{"id":"11111111-1111-4111-8111-111111111111","name":"Catering","kind":"per_person","amountCents":1500,"childAmountCents":null,"included":true}]'
  where id = '{oa}'
$q$)$t$, 'change a cost amount');
select is((select payload from public.decision_events where option_id = :'oa' and kind = 'option_updated' order by id desc limit 1),
  '{"fields": ["cost_items"]}'::jsonb, 'the event names cost_items and carries no name or amount');
select pg_temp.many(30)::text as big \gset
insert into ctx values ('big', :'big');
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set title = 'Villa Finta 2', notes = 'una nota', price_child_cents = 1, cost_items = '{big}'::jsonb
  where id = '{oa}'
$q$)$t$, 'change many fields and 30 costs together');
select is((select payload -> 'fields' from public.decision_events where option_id = :'oa' and kind = 'option_updated'
  order by id desc limit 1), '["title", "notes", "per_person_prices", "cost_items"]'::jsonb, 'all the changed field names, in order');
select ok((select octet_length(payload::text) < 4000 and payload::text !~ 'xxxx'
  from public.decision_events where option_id = :'oa' and kind = 'option_updated' order by id desc limit 1),
  'the payload stays small and holds no cost name');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]', cost_cents = 777 where id = '{oa}'$q$)$t$,
  'old code patch: cost_cents (plus emptying the costs)');
select is((select payload -> 'fields' from public.decision_events where option_id = :'oa' and kind = 'option_updated'
  order by id desc limit 1), '["cost_cents", "cost_items"]'::jsonb, 'the old cost_cents field is still recorded');
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '{big}'::jsonb where id = '{oa}'$q$)$t$, 'costs back to 30');
-- old code on a location with costs: only cost_cents in the patch -> costs intact, version bumps
select version as v_old from public.decision_options where id = :'oa' \gset
select lives_ok($t$select pg_temp.run($q$update public.decision_options set title = title, cost_cents = 888 where id = '{oa}'$q$)$t$,
  'old-style patch (title and cost_cents only)');
select is((select jsonb_array_length(cost_items) from public.decision_options where id = :'oa'), 30, 'the costs are intact after the old patch');
select is((select version from public.decision_options where id = :'oa'), :v_old + 1, 'and the version went up');
select is((select cost_cents from public.decision_options where id = :'oa'), 888::bigint, 'cost_cents still written by old code');

-- 6. BR7 conversion on old-style rows (QA-6, option B) --------------------------------------------------
-- Old-style rows: only cost_cents, no cost_items (what the old code inserted); the function runs through
-- the same triggers as in the migration.
insert into public.decision_options (decision_id, wedding_id, title, cost_cents) values
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Leg zero', 0),
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Leg 123456', 123456),
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Leg deleted', 5000),
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Leg null', null),
  (:'dd'::uuid, :'w1_wedding'::uuid, 'Leg date', 999);
insert into public.decision_options (decision_id, wedding_id, title, cost_cents, cost_items)
values (:'ll'::uuid, :'w1_wedding'::uuid, 'Leg already', 777,
  '[{"id":"22222222-2222-4222-8222-222222222222","name":"Gia fatto","kind":"one_off","amountCents":1,"childAmountCents":null,"included":false}]');
update public.decision_options set deleted_at = now() where title = 'Leg deleted';
select count(*)::int as eligible from public.decision_options o join public.decisions d on d.id = o.decision_id
  where d.type = 'location' and o.cost_cents is not null and o.cost_items = '[]'::jsonb \gset
select count(*)::int as ev1 from public.decision_events \gset
select version as ver_l123 from public.decision_options where title = 'Leg 123456' \gset
select version as ver_ldel from public.decision_options where title = 'Leg deleted' \gset
select version as ver_lnull from public.decision_options where title = 'Leg null' \gset
select private.convert_cost_cents() as conv1 \gset
select is(:conv1, :eligible, 'convert_cost_cents returns the rows converted (location, cost_cents set, no costs)');
select ok(:eligible >= 3, 'at least the three old-style location rows of this test were eligible');
select is((select jsonb_array_length(cost_items) from public.decision_options where title = 'Leg 123456') = 1
  and (select cost_items -> 0 ->> 'name' from public.decision_options where title = 'Leg 123456') = 'Costo indicativo'
  and (select cost_items -> 0 ->> 'kind' from public.decision_options where title = 'Leg 123456') = 'one_off'
  and (select (cost_items -> 0 ->> 'amountCents')::bigint from public.decision_options where title = 'Leg 123456') = 123456
  and (select (cost_items -> 0 ->> 'included')::boolean from public.decision_options where title = 'Leg 123456')
  and (select jsonb_typeof(cost_items -> 0 -> 'childAmountCents') from public.decision_options where title = 'Leg 123456') = 'null',
  true, 'one counted one-off cost "Costo indicativo" with the same amount');
select is((select (cost_items -> 0 ->> 'amountCents')::bigint from public.decision_options where title = 'Leg zero'), 0::bigint,
  'cost_cents 0 is converted too (0 is not empty)');
select is((select jsonb_array_length(cost_items) from public.decision_options where title = 'Leg deleted'), 1,
  'a deleted option is converted too');
select isnt((select deleted_at from public.decision_options where title = 'Leg deleted'), null, 'and stays deleted');
select is((select cost_cents from public.decision_options where title = 'Leg 123456'), 123456::bigint, 'cost_cents is left intact');
select is((select version from public.decision_options where title = 'Leg 123456'), :ver_l123 + 1, 'the version goes up (an open sheet gets the conflict)');
select is((select version from public.decision_options where title = 'Leg deleted'), :ver_ldel + 1, 'also for the deleted option');
select is((select version from public.decision_options where title = 'Leg null'), :ver_lnull, 'a row without cost_cents is not touched');
select is((select cost_items -> 0 ->> 'name' from public.decision_options where title = 'Leg already'), 'Gia fatto',
  'an option that already has costs is not touched');
select is((select cost_items from public.decision_options where title = 'Leg date'), '[]'::jsonb,
  'a non-location option is not touched');
select is((select count(*)::int from public.decision_events), :ev1, 'no history event is written by the conversion');
select is(current_setting('r2y.cost_convert'), 'off', 'the transaction flag is lowered again');
select is(private.convert_cost_cents(), 0, 'a second run converts nothing (idempotent)');
select is((select version from public.decision_options where title = 'Leg 123456'), :ver_l123 + 1, 'and bumps nothing');
select is((select count(*)::int from public.decision_events), :ev1, 'and still writes no event');
select throws_ok($t$select pg_temp.run($q$select private.convert_cost_cents()$q$)$t$, '42501', null,
  'the API cannot call the conversion');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set title = 'x' where title = 'Leg deleted'$q$)$t$,
  'P0001', 'option_deleted', 'with the flag lowered a deleted option is protected again');

-- 7. Deleted options: no edits except restore (AC15, QA-12) --------------------------------------------
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = now() where id = '{oa}'$q$)$t$,
  'delete a location option');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set title = 'Cambiato' where id = '{oa}'$q$)$t$,
  'P0001', 'option_deleted', 'a deleted option title cannot change');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set price_adult_cents = 1 where id = '{oa}'$q$)$t$,
  'P0001', 'option_deleted', 'nor its prices');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]' where id = '{oa}'$q$)$t$,
  'P0001', 'option_deleted', 'nor its costs');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_cents = 5 where id = '{oa}'$q$)$t$,
  'P0001', 'option_deleted', 'nor cost_cents (old code)');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set notes = 'n', pros = '{a}' where id = '{oa}'$q$)$t$,
  'P0001', 'option_deleted', 'nor notes or pros');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set title = title where id = '{oa}'$q$)$t$,
  'a write that changes no business field is let through');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = null, title = 'Villa Ripristinata', price_adult_cents = 20000 where id = '{oa}'$q$)$t$,
  'restore together with a change is allowed (QA-12)');
select is((select title || '/' || price_adult_cents || '/' || (deleted_at is null)::text from public.decision_options where id = :'oa'),
  'Villa Ripristinata/20000/true', 'the option is restored with the change');
select is((select (payload ->> 'restored')::boolean from public.decision_events where option_id = :'oa' and kind = 'option_added'
  order by id desc limit 1), true, 'the restore is in the history as before');

-- 8. The chosen location and the Budget link (D12, AC10, AC12, QA-4) -----------------------------------
insert into public.decision_options (decision_id, wedding_id, title) values (:'ll2'::uuid, :'w2_wedding'::uuid, 'Villa Altrui');
select id as ow2 from public.decision_options where wedding_id = :'w2_wedding'::uuid and title = 'Villa Altrui' \gset
update public.decision_options set status = 'chosen' where id = :'ow2'::uuid;
select id as odate from public.decision_options where wedding_id = :'w1_wedding'::uuid and title = 'Data pulita' \gset
update public.decision_options set status = 'chosen' where id = :'odate'::uuid;
insert into public.budget_categories (wedding_id, name) values (:'w1_wedding'::uuid, 'Location') returning id as cat1 \gset
insert into ctx values ('ow2', :'ow2'), ('odate', :'odate'), ('cat1', :'cat1');
-- a candidate that will be discarded: 'Leg zero' (now live), deleted later for QA-12
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Location: Villa', 100, '{oa}')$q$)$t$, 'P0001', 'location_not_chosen',
  'a candidate location cannot be linked');
select lives_ok($t$select pg_temp.run($q$select public.choose_option('{ll}', '{oa}')$q$)$t$, 'choose the location');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'x', 100, gen_random_uuid())$q$)$t$, 'P0001', 'location_not_chosen',
  'a missing option gives location_not_chosen');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'x', 100, '{ow2}')$q$)$t$, 'P0001', 'location_not_chosen',
  'an option of another wedding gives the same error (no leak)');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'x', 100, '{odate}')$q$)$t$, 'P0001', 'location_not_chosen',
  'an option of a non-location decision gives the same error');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  select '{w1}', '{cat1}', 'x', 100, id from public.decision_options where title = 'Leg 123456'$q$)$t$, 'P0001', 'location_not_chosen',
  'a discarded option gives the same error');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'x', 100, '{oa}')$q$, 'pl')$t$, 'P0001', 'location_not_chosen',
  'budget/write without decisions/read gets the same error, not a probe of the option');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'x', 100, '{oa}')$q$, 'fam')$t$, 'P0001', 'location_not_chosen',
  'a family user linking gets the same uniform error (the trigger runs before RLS)');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents)
  values ('{w1}', '{cat1}', 'x', 100)$q$, 'fam')$t$, '42501', null,
  'a family user cannot insert a budget item at all');
select lives_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Location: Villa', 4200000, '{oa}')$q$)$t$, 'the partner links the chosen location');
select id as it1 from public.budget_items where wedding_id = :'w1_wedding'::uuid and description = 'Location: Villa' \gset
insert into ctx values ('it1', :'it1');
select is((select location_option_id from public.budget_items where id = :'it1'::uuid), :'oa'::uuid, 'the link is stored');
select throws_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Doppia', 100, '{oa}')$q$)$t$, '23505', null, 'a second live item for the same location is refused (23505)');
select lives_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents) values ('{w1}', '{cat1}', 'Senza link', 100)$q$)$t$,
  'old code: an item without the link is inserted as before');
select throws_ok($t$select pg_temp.run($q$update public.budget_items set location_option_id = null where id = '{it1}'$q$)$t$,
  '42501', null, 'the link cannot be updated through the API');
select throws_ok(format($$update public.budget_items set location_option_id = null where id = %L$$, :'it1'),
  '23000', 'immutable_column', 'the link is immutable even for the owner (guard)');
select lives_ok($t$select pg_temp.run($q$update public.budget_items set deleted_at = now() where id = '{it1}'$q$)$t$, 'delete the linked item');
select lives_ok($t$select pg_temp.run($q$
  insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Location: di nuovo', 4300000, '{oa}')$q$)$t$, 'after deleting the item the location can be brought again');
select throws_ok($t$select pg_temp.run($q$update public.budget_items set deleted_at = null where id = '{it1}'$q$)$t$,
  '23505', null, 'restoring the old item while another is live fails with 23505 (Annulla)');
select id as it2 from public.budget_items where wedding_id = :'w1_wedding'::uuid and description = 'Location: di nuovo' \gset
insert into ctx values ('it2', :'it2');
select lives_ok($t$select pg_temp.run($q$update public.budget_items set deleted_at = now() where id = '{it2}'$q$)$t$, 'delete the second item');
select lives_ok($t$select pg_temp.run($q$update public.budget_items set deleted_at = null where id = '{it1}'$q$)$t$,
  'Annulla restores the first item and its link');
select is((select location_option_id from public.budget_items where id = :'it1'::uuid), :'oa'::uuid, 'with the link');

-- Scelte never writes the Budget (BR6, PO-2): reopen, delete and restore leave items and categories alone
select string_agg(id::text || ':' || version || ':' || planned_cents || ':' || (deleted_at is null)::text, ',' order by id) as snap0
  from public.budget_items where wedding_id = :'w1_wedding'::uuid \gset
select count(*)::int as cats0 from public.budget_categories where wedding_id = :'w1_wedding'::uuid \gset
select count(*)::int as aud0 from public.audit_log where wedding_id = :'w1_wedding'::uuid and table_name in ('budget_items', 'budget_categories') \gset
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = now() where title = 'Leg zero'$q$)$t$,
  'delete a discarded option while the decision is taken');
select lives_ok($t$select pg_temp.run($q$select public.reopen_decision('{ll}', 'Ripensiamoci')$q$)$t$,
  'reopen the decision (a deleted discarded option gets status candidate, QA-12)');
select is((select status || ':' || (deleted_at is not null)::text from public.decision_options where title = 'Leg zero'),
  'candidate:true', 'the deleted option went back to candidate and stayed deleted');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = now() where id = '{oa}'$q$)$t$,
  'delete the formerly chosen location');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = null where id = '{oa}'$q$)$t$, 'restore it');
select is((select string_agg(id::text || ':' || version || ':' || planned_cents || ':' || (deleted_at is null)::text, ',' order by id)
  from public.budget_items where wedding_id = :'w1_wedding'::uuid), :'snap0', 'no budget item was touched by choose, reopen, delete or restore');
select is((select count(*)::int from public.budget_categories where wedding_id = :'w1_wedding'::uuid), :cats0,
  'no budget category was created or changed');
select is((select count(*)::int from public.audit_log where wedding_id = :'w1_wedding'::uuid and table_name in ('budget_items', 'budget_categories')),
  :aud0, 'and the budget audit has no new row');

-- 9. location_estimate_counts (AC3, AC7, QA-3) ----------------------------------------------------------
-- W1: live 3 adults, 2 children, 1 infant; answers: adult yes/no/none, child yes/none, infant yes; two deleted
-- guests (an adult with a yes and a child) that count nowhere.
insert into public.guests (id, wedding_id, first_name, category, deleted_at) values
  ('a1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Ada', 'adult', null),
  ('a1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Bea', 'adult', null),
  ('a1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Cleo', 'adult', null),
  ('a1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'Dino', 'child', null),
  ('a1000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'Elia', 'child', null),
  ('a1000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'Fede', 'infant', null),
  ('a1000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'Gina', 'adult', now()),
  ('a1000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'Hugo', 'child', now());
insert into public.rsvp_responses (id, wedding_id, status) values
  ('a1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'yes'),
  ('a1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'no'),
  ('a1000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'yes'),
  ('a1000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'yes'),
  ('a1000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'yes'),
  ('a1000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'yes');
-- M2: a new wedding also has its spouses (adults, answer yes) and the key `spouses` says how many.
-- FEAT-2026-012 T10: nobody is "solo al party" yet, so the two new keys are all zeros; the old three are as before.
select is(pg_temp.c('select public.location_estimate_counts()', 'f'),
  jsonb_build_object('guestList', jsonb_build_object('adult', 3 + tests.spouses(), 'child', 2, 'infant', 1),
    'yes', jsonb_build_object('adult', 1 + tests.spouses(), 'child', 1, 'infant', 1), 'spouses', tests.spouses(),
    'guestListParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'yesParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'no', jsonb_build_object('adult', 1, 'child', 0, 'infant', 0), 'noParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0)),
  'counts: live people per category (spouses included), and only the live "yes" and "no" ones; party keys at zero');
select is(pg_temp.c('select public.location_estimate_counts()', 'fam'), null::jsonb, 'family (no guests/read) gets null');
select is(pg_temp.c('select public.location_estimate_counts()', 'pl'), null::jsonb, 'planner without guests/read gets null');
select is(pg_temp.c('select public.location_estimate_counts()', 'st'), null::jsonb, 'a user without any wedding gets null');
select throws_ok($t$select pg_temp.run($q$select public.location_estimate_counts()$q$, 'anon')$t$, '42501', null, 'anon cannot call it');
select is(jsonb_typeof(pg_temp.c('select public.location_estimate_counts()', 'f')), 'object', 'the result is aggregates only (one object)');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.c('select public.location_estimate_counts()', 'f')) k),
  array['guestList', 'guestListParty', 'no', 'noParty', 'spouses', 'yes', 'yesParty'], 'with exactly the three old keys, the two party keys and the two of who answered no');
-- W2: 1200 live people (700 adults, 300 children, 200 infants), 600 "yes" (350/150/100), some "no", 50 deleted
-- adults with a yes: more than 1000 rows, nothing truncated, no leak between weddings.
insert into public.guests (id, wedding_id, first_name, category)
  select ('b2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, :'w2_wedding'::uuid, 'Bulk' || n,
    case when n <= 700 then 'adult' when n <= 1000 then 'child' else 'infant' end
  from generate_series(1, 1200) n;
insert into public.guests (id, wedding_id, first_name, category, deleted_at)
  select ('b3000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, :'w2_wedding'::uuid, 'Gone' || n, 'adult', now()
  from generate_series(1, 50) n;
insert into public.rsvp_responses (id, wedding_id, status)
  select g.id, g.wedding_id, 'yes'
  from public.guests g where g.wedding_id = :'w2_wedding'::uuid and g.first_name like 'Gone%';
-- every Bulk person answers: even n = yes, odd n = no
insert into public.rsvp_responses (id, wedding_id, status)
  select g.id, g.wedding_id, case when substr(g.first_name, 5)::int % 2 = 0 then 'yes' else 'no' end
  from public.guests g where g.wedding_id = :'w2_wedding'::uuid and g.first_name like 'Bulk%';
select is(pg_temp.c('select public.location_estimate_counts()', 'f2') -> 'guestList',
  jsonb_build_object('adult', 700 + tests.spouses(), 'child', 300, 'infant', 200),
  'W2: 1200 live people (plus the spouses) counted, deleted ones excluded');
select is(pg_temp.c('select public.location_estimate_counts()', 'f2') -> 'yes',
  -- by hand: even n in 1..700 = 350 adults, in 701..1000 = 150 children, in 1001..1200 = 100 infants;
  -- the 50 deleted adults with a yes do not count; the spouses (adults, always yes) add SPOUSES adults
  jsonb_build_object('adult', 350 + tests.spouses(), 'child', 150, 'infant', 100),
  'W2: the yes counts match the hand-computed literal over more than 1000 rows');
select is(pg_temp.c('select public.location_estimate_counts()', 'f') -> 'guestList' ->> 'adult', (3 + tests.spouses())::text,
  'W1 is unaffected by W2 (isolation)');

-- 10. location_estimates (AC3, ARC-5) -------------------------------------------------------------------
select count(*)::int as ev2 from public.decision_events where wedding_id = :'w1_wedding'::uuid \gset
select lives_ok($t$select pg_temp.run($q$insert into public.location_estimates (wedding_id, source) values ('{w1}', 'guest_list')$q$)$t$,
  'a partner creates the estimate setting');
select lives_ok($t$select pg_temp.run($q$
  update public.location_estimates set source = 'manual', manual_adults = 80, manual_children = 10, manual_infants = 2 where wedding_id = '{w1}'$q$)$t$,
  'manual numbers');
select lives_ok($t$select pg_temp.run($q$update public.location_estimates set source = 'rsvp_yes' where wedding_id = '{w1}'$q$)$t$,
  'another source');
select is((select manual_adults || '/' || manual_children || '/' || manual_infants || '/' || source || '/' || version
  from public.location_estimates where wedding_id = :'w1_wedding'::uuid), '80/10/2/rsvp_yes/3',
  'the manual numbers are kept when the source changes (BR5); the version counts the saves');
select throws_ok($t$select pg_temp.run($q$update public.location_estimates set manual_adults = 10000 where wedding_id = '{w1}'$q$)$t$,
  '23514', null, 'more than 9999 people refused');
select throws_ok($t$select pg_temp.run($q$update public.location_estimates set manual_infants = -1 where wedding_id = '{w1}'$q$)$t$,
  '23514', null, 'negative people refused');
select throws_ok($t$select pg_temp.run($q$update public.location_estimates set source = 'whatever' where wedding_id = '{w1}'$q$)$t$,
  '23514', null, 'unknown source refused');
select throws_ok($t$select pg_temp.run($q$delete from public.location_estimates where wedding_id = '{w1}'$q$)$t$,
  '42501', null, 'nobody deletes the setting');
select throws_ok($t$select pg_temp.run($q$insert into public.location_estimates (wedding_id, source) values ('{w1}', 'manual')$q$, 'fam')$t$,
  '42501', null, 'family cannot write it');
select throws_ok($t$select pg_temp.run($q$insert into public.location_estimates (wedding_id, source) values ('{w2}', 'manual')$q$, 'st')$t$,
  '42501', null, 'a stranger cannot write it');
select is(pg_temp.c('select to_jsonb(count(*)) from public.location_estimates', 'fam'), '0'::jsonb, 'family reads nothing');
select is(pg_temp.c('select to_jsonb(count(*)) from public.location_estimates', 'f2'), '0'::jsonb, 'another wedding reads nothing');
select is(pg_temp.c('select to_jsonb(count(*)) from public.location_estimates', 'f'), '1'::jsonb, 'the partner reads the row');
select throws_ok($t$select pg_temp.run($q$select count(*) from public.location_estimates$q$, 'anon')$t$, '42501', null, 'anon cannot read it');
select is((select count(*)::int from public.decision_events where wedding_id = :'w1_wedding'::uuid), :ev2,
  'the setting writes nothing in the decision history (AC14)');
select is((select count(*)::int from public.audit_log where table_name = 'location_estimates' and wedding_id = :'w1_wedding'::uuid), 3,
  'but it is in the audit log (1 insert + 2 updates)');

-- 11. FEAT-2026-007: per_unit costs, BR2 guard (QA-1, G1-G10), grant, old validator -------------------
-- Fixture lists: P = per_unit "Pulizie" x30, Q = one_off "Fuochi". The names of the lists are keys of ctx.
create function pg_temp.pu(p_id text, p_kind text default 'per_unit', p_qty int default 30) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'name', 'Pulizie', 'kind', p_kind, 'amountCents', 4000,
    'childAmountCents', null, 'included', true)
    || case when p_kind = 'per_unit' then jsonb_build_object('quantity', p_qty) else '{}'::jsonb end $$;
create function pg_temp.cx(p_k text) returns jsonb language sql as $$ select v::jsonb from ctx where k = p_k $$;
insert into ctx values
  ('lpq', jsonb_build_array(pg_temp.pu('cccccccc-0000-4000-8000-000000000001'),
    pg_temp.it('cccccccc-0000-4000-8000-000000000002', 'Fuochi', 'one_off'))::text),
  ('lq', jsonb_build_array(pg_temp.it('cccccccc-0000-4000-8000-000000000002', 'Fuochi', 'one_off'))::text),
  ('lqp', jsonb_build_array(pg_temp.it('cccccccc-0000-4000-8000-000000000002', 'Fuochi', 'one_off', '2000'),
    pg_temp.pu('cccccccc-0000-4000-8000-000000000001'))::text),
  ('lpoo', jsonb_build_array(pg_temp.pu('cccccccc-0000-4000-8000-000000000001', 'one_off'),
    pg_temp.it('cccccccc-0000-4000-8000-000000000002', 'Fuochi', 'one_off'))::text);

-- Grants: update yes, insert no, same exposure as cost_items
select ok(has_column_privilege('authenticated', 'public.decision_options', 'cost_items_writer', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.decision_options', 'cost_items_writer', 'INSERT')
  and not has_column_privilege('anon', 'public.decision_options', 'cost_items_writer', 'UPDATE'),
  'cost_items_writer: update grant for authenticated, no insert grant, nothing for anon');

-- G8: an INSERT with a per_unit is fine, and the handshake column starts (and stays) at 1
select lives_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, cost_items) values ('{ll}', '{w1}', 'Villa Quantita', '{lpq}')
$q$)$t$, 'G8: a partner inserts a location with a per_unit cost');
select id as og from public.decision_options where wedding_id = :'w1_wedding'::uuid and title = 'Villa Quantita' \gset
insert into ctx values ('og', :'og');
select is((select cost_items_writer from public.decision_options where id = :'og'), 1::smallint, 'G8: stored with writer 1');
select throws_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, cost_items_writer) values ('{ll}', '{w1}', 'Con writer', 2)
$q$)$t$, '42501', null, 'cost_items_writer cannot be inserted through the API');

-- G1: old writer removes the per_unit: refused, and NOTHING of the statement is written
select version as g1v from public.decision_options where id = :'og' \gset
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set title = 'Perso', cost_items = '{lq}'::jsonb where id = '{og}'
$q$)$t$, 'P0001', 'cost_items_outdated', 'G1: a patch without the per_unit and without the handshake is refused');
select is((select title || '/' || version || '/' || (cost_items = pg_temp.cx('lpq'))::text || '/' || cost_items_writer
  from public.decision_options where id = :'og'), 'Villa Quantita/' || :g1v || '/true/1',
  'G1: title, version, costs and writer untouched (no partial write)');

-- G3: per_unit -> one_off with the same id counts as removal
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '{lpoo}'::jsonb where id = '{og}'
$q$)$t$, 'P0001', 'cost_items_outdated', 'G3: changing the per_unit into a one_off without the handshake is refused');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '[]'::jsonb where id = '{og}'
$q$)$t$, 'P0001', 'cost_items_outdated', 'G1b: emptying the list without the handshake is refused');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items_writer = null, cost_items = '{lq}'::jsonb where id = '{og}'
$q$)$t$, 'P0001', 'cost_items_outdated', 'G1c: a null writer is the same as no handshake');

-- G2: with the handshake the removal is accepted, and it is stored as 1
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set title = 'G2', cost_items = '{lq}'::jsonb, cost_items_writer = 2 where id = '{og}'
$q$)$t$, 'G2: the same patch with cost_items_writer = 2 is saved');
select is((select title || '/' || cost_items_writer || '/' || (cost_items = pg_temp.cx('lq'))::text
  from public.decision_options where id = :'og'), 'G2/1/true', 'G2: costs saved, the writer goes back to 1');
-- G10: the history names the fields only, never the writer column
select is((select payload from public.decision_events where option_id = :'og' and kind = 'option_updated'
  order by id desc limit 1), '{"fields": ["title", "cost_items"]}'::jsonb, 'G10: history holds field names only (no writer, no quantity)');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{lpq}'::jsonb where id = '{og}'$q$)$t$,
  'adding a per_unit needs no handshake');

-- G4: order changed and another cost modified, per_unit intact: fine without the handshake
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{lqp}'::jsonb where id = '{og}'$q$)$t$,
  'G4: reordered list with another cost changed, per_unit intact, no handshake');
select is((select cost_items = pg_temp.cx('lqp') from public.decision_options where id = :'og'), true, 'G4: saved');
-- the per_unit changes its own quantity (same id and kind): not a removal
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = jsonb_set('{lpq}'::jsonb, '{0,quantity}', '40') where id = '{og}'
$q$)$t$, 'the per_unit keeps its id and kind with another quantity: not a removal');

-- G5: handshake with an unchanged list: no effect, stored as 1, no history event
select count(*)::int as g5ev from public.decision_events where option_id = :'og' \gset
select version as g5v from public.decision_options where id = :'og' \gset
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = cost_items, cost_items_writer = 2 where id = '{og}'
$q$)$t$, 'G5: writer 2 with the list unchanged is saved');
select is((select cost_items_writer from public.decision_options where id = :'og'), 1::smallint, 'G5: stored as 1, never 2');
select is((select count(*)::int from public.decision_events where option_id = :'og'), :g5ev, 'G5: no history event for the handshake column');

-- G6: title only, delete, restore, choose and reopen with the per_unit in place: no guard
select lives_ok($t$select pg_temp.run($q$update public.decision_options set title = 'Villa Quantita 2' where id = '{og}'$q$)$t$,
  'G6: a patch of the title only is fine');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = now() where id = '{og}'$q$)$t$,
  'G6: deleting the location is fine');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = null where id = '{og}'$q$)$t$,
  'G6: restoring it is fine');
select lives_ok($t$select pg_temp.run($q$select public.choose_option('{ll}', '{og}')$q$)$t$, 'G6: choose it');
select lives_ok($t$select pg_temp.run($q$select public.reopen_decision('{ll}', 'Ripensiamoci ancora')$q$)$t$, 'G6: reopen_decision is fine');
select is((select jsonb_path_exists(cost_items, '$[*] ? (@.kind == "per_unit" && @.quantity == 40)')
  from public.decision_options where id = :'og'), true, 'G6: the per_unit survived all of it');

-- G7: nothing to check when old has no per_unit
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]' where id = '{oa}'$q$)$t$,
  'G7: old without per_unit (30 other costs): emptied without the handshake');
select lives_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title) values ('{ll}', '{w1}', 'Villa Vuota')$q$)$t$,
  'G7: a location with the empty list');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{lq}'::jsonb where title = 'Villa Vuota'$q$)$t$,
  'G7: old [] to a list: no check');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{lpq}'::jsonb where title = 'Villa Vuota'$q$)$t$,
  'G7: and a per_unit can be added');

-- G9: a member without decisions/write cannot touch the row, handshake or not (RLS, as today)
-- family gets decisions/read only here (REV-1): it can SEE the row but not write it. Removed right after, so
-- the earlier "family has no decisions/read" assertions stay as they are.
insert into private.role_permissions (role, area, action) values ('family', 'decisions', 'read');
select version as g9v from public.decision_options where id = :'og' \gset
select is(pg_temp.c($$select to_jsonb(count(*)) from public.decision_options where id = '{og}'$$, 'fam'), '1'::jsonb,
  'G9: the read-only member sees the row');
select lives_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items = '{lq}'::jsonb, cost_items_writer = 2 where id = '{og}'$q$, 'fam')$t$,
  'G9: the family update matches no row');
select is((select version || '/' || (cost_items = pg_temp.cx('lpq') or jsonb_path_exists(cost_items, '$[*] ? (@.kind == "per_unit")'))::text
  from public.decision_options where id = :'og'), :g9v || '/true', 'G9: nothing changed');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set cost_items_writer = 2 where id = '{og}'$q$, 'anon')$t$, '42501', null,
  'G9: anon is refused');
delete from private.role_permissions where role = 'family' and area = 'decisions' and action = 'read';

-- Old validator (R-08): the same update on a per_unit list is a 23514, in a subtransaction that is rolled back
create function pg_temp.old_validator_probe() returns text language plpgsql as $$
declare r text := 'none';
begin
  begin
    create or replace function private.cost_item_ok(e jsonb) returns boolean language sql immutable
    security definer set search_path = pg_catalog, pg_temp as $f$
      select coalesce(jsonb_typeof(e) = 'object' and (select count(*) from jsonb_object_keys(e) k) = 6
        and e ?& array['id', 'name', 'kind', 'amountCents', 'childAmountCents', 'included']
        and (e ->> 'kind') in ('per_person', 'one_off'), false) $f$;
    begin
      update public.decision_options set cost_items = cost_items where id = (select v::uuid from ctx where k = 'og');
    exception when others then
      r := sqlstate;
    end;
    raise exception 'undo' using errcode = 'P9999';
  exception when sqlstate 'P9999' then null;
  end;
  return r;
end $$;
select is(pg_temp.old_validator_probe(), '23514', 'the R-08 validator refuses a list with a per_unit (23514): the old code cannot save it');
select is(private.cost_items_ok(pg_temp.cx('lpq')), true, 'the probe was rolled back: the new validator is back');

-- 12. FEAT-2026-012 T10: party prices, party numbers, party keys of the counts ---------------------------
select ok(has_column_privilege('authenticated', 'public.decision_options', 'party_price_adult_cents', 'INSERT')
  and has_column_privilege('authenticated', 'public.decision_options', 'party_price_child_cents', 'UPDATE')
  and has_column_privilege('authenticated', 'public.decision_options', 'party_price_infant_cents', 'UPDATE')
  and has_column_privilege('authenticated', 'public.location_estimates', 'manual_party_adults', 'INSERT')
  and has_column_privilege('authenticated', 'public.location_estimates', 'manual_party_children', 'UPDATE')
  and has_column_privilege('authenticated', 'public.location_estimates', 'manual_party_infants', 'UPDATE')
  and not has_column_privilege('anon', 'public.decision_options', 'party_price_adult_cents', 'SELECT')
  and not has_column_privilege('anon', 'public.location_estimates', 'manual_party_adults', 'SELECT'),
  'party columns: authenticated insert/update, nothing for anon');
select lives_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents, party_price_adult_cents, party_price_child_cents)
  values ('{ll}', '{w1}', 'Villa Serale', 10000, 3000, 1500)
$q$)$t$, 'a partner inserts a location with party prices');
select id as op from public.decision_options where wedding_id = :'w1_wedding'::uuid and title = 'Villa Serale' \gset
insert into ctx values ('op', :'op');
select is((select party_price_adult_cents || '/' || party_price_child_cents || '/' || coalesce(party_price_infant_cents::text, 'null')
  from public.decision_options where id = :'op'), '3000/1500/null', 'party prices stored, infant empty = null');
select throws_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, party_price_adult_cents) values ('{dd}', '{w1}', 'Data con party', 100)
$q$)$t$, 'P0001', 'costs_location_only', 'a party price on a non-location decision is refused');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set party_price_infant_cents = 5 where title = 'Data pulita'
$q$)$t$, 'P0001', 'costs_location_only', 'an update that adds a party price to a non-location option is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set party_price_adult_cents = 100000000001 where id = '{op}'$q$)$t$,
  '23514', null, 'party price above 1e11 refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set party_price_child_cents = -1 where id = '{op}'$q$)$t$,
  '23514', null, 'negative party price refused');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set party_price_infant_cents = 100000000000 where id = '{op}'$q$)$t$,
  'a party price at the cap 1e11 is fine');
select is((select payload -> 'fields' from public.decision_events where option_id = :'op' and kind = 'option_updated'
  order by id desc limit 1), '["party_prices"]'::jsonb, 'the event names party_prices');
select is((select count(*)::int from public.decision_events where option_id = :'op' and kind = 'option_updated'
  and payload::text ~ '(3000|1500|100000000000)'), 0, 'and carries no amount');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set price_adult_cents = 1, party_price_adult_cents = 2 where id = '{op}'$q$)$t$,
  'prices and party prices change together');
select is((select payload -> 'fields' from public.decision_events where option_id = :'op' and kind = 'option_updated'
  order by id desc limit 1), '["per_person_prices", "party_prices"]'::jsonb, 'both field names, in order');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set party_price_adult_cents = 2 where id = '{op}'$q$)$t$,
  'an update that changes nothing');
select is((select payload -> 'fields' from public.decision_events where option_id = :'op' and kind = 'option_updated'
  order by id desc limit 1), '["per_person_prices", "party_prices"]'::jsonb, 'writes no new event');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = now() where id = '{op}'$q$)$t$,
  'delete the option');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set party_price_adult_cents = 9 where id = '{op}'$q$)$t$,
  'P0001', 'option_deleted', 'a deleted option cannot change its party prices');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = null, party_price_adult_cents = 9 where id = '{op}'$q$)$t$,
  'restore together with a party price change is allowed');

select lives_ok($t$select pg_temp.run($q$
  update public.location_estimates set manual_party_adults = 30, manual_party_children = 4, manual_party_infants = 0 where wedding_id = '{w1}'$q$)$t$,
  'manual party numbers');
select is((select manual_party_adults || '/' || manual_party_children || '/' || manual_party_infants || '/' || manual_adults
  from public.location_estimates where wedding_id = :'w1_wedding'::uuid), '30/4/0/80', 'stored, the other manual numbers untouched');
select throws_ok($t$select pg_temp.run($q$update public.location_estimates set manual_party_adults = 10000 where wedding_id = '{w1}'$q$)$t$,
  '23514', null, 'more than 9999 party people refused');
select throws_ok($t$select pg_temp.run($q$update public.location_estimates set manual_party_infants = -1 where wedding_id = '{w1}'$q$)$t$,
  '23514', null, 'negative party people refused');
select lives_ok($t$select pg_temp.run($q$update public.location_estimates set manual_party_children = 1 where wedding_id = '{w1}'$q$, 'fam')$t$,
  'the family update matches no row (RLS)');
select is((select manual_party_children from public.location_estimates where wedding_id = :'w1_wedding'::uuid), 4,
  'and the party number is unchanged: family cannot write it');

-- Counts: party people stay inside the old keys (BR6) and are also counted in the party keys.
select pg_temp.c('select public.location_estimate_counts()', 'f') -> 'guestList' as gl0 \gset
select pg_temp.c('select public.location_estimate_counts()', 'f') -> 'yes' as y0 \gset
-- Cleo (adult, no answer), Dino (child, yes), Fede (infant, yes) come only to the party; Gina and Hugo are deleted
update public.guests set party_only = true
where id in ('a1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000004',
             'a1000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000007',
             'a1000000-0000-4000-8000-000000000008');
select is(pg_temp.c('select public.location_estimate_counts()', 'f') -> 'guestListParty',
  jsonb_build_object('adult', 1, 'child', 1, 'infant', 1), 'party list: the live people marked, deleted ones excluded');
select is(pg_temp.c('select public.location_estimate_counts()', 'f') -> 'yesParty',
  jsonb_build_object('adult', 0, 'child', 1, 'infant', 1), 'party yes: only the live ones that said yes');
select is(pg_temp.c('select public.location_estimate_counts()', 'f') -> 'guestList', :'gl0'::jsonb,
  'guestList is unchanged by the marks (old code sees the same values)');
select is(pg_temp.c('select public.location_estimate_counts()', 'f') -> 'yes', :'y0'::jsonb,
  'yes is unchanged by the marks');
select is(pg_temp.c('select public.location_estimate_counts()', 'f') -> 'spouses', to_jsonb(tests.spouses()),
  'spouses is unchanged');
select is(pg_temp.c('select public.location_estimate_counts()', 'f2') -> 'guestListParty',
  jsonb_build_object('adult', 0, 'child', 0, 'infant', 0), 'another wedding: no party people, no leak');
select is(pg_temp.c('select public.location_estimate_counts()', 'fam'), null::jsonb, 'family still gets null');
select throws_ok($t$update public.guests set party_only = true
  where wedding_id = '$t$ || :'w1_wedding' || $t$' and spouse is not null$t$, 'P0001', 'party_only_spouse',
  'a spouse is never party, so the party keys never count one');

-- 13. FEAT-2026-015 T1 (R-14, QA-2): the operator price of a location --------------------------------------
select ok(has_column_privilege('authenticated', 'public.decision_options', 'operator_price_cents', 'INSERT')
  and has_column_privilege('authenticated', 'public.decision_options', 'operator_price_cents', 'UPDATE')
  and not has_column_privilege('anon', 'public.decision_options', 'operator_price_cents', 'SELECT')
  and not has_column_privilege('anon', 'public.decision_options', 'operator_price_cents', 'UPDATE'),
  'operator_price_cents: authenticated insert/update, nothing for anon');
select pg_temp.c('select public.location_estimate_counts()', 'f') as cnt0 \gset
select version as v0 from public.decision_options where id = :'op' \gset
select is((select operator_price_cents from public.decision_options where id = :'op'), null,
  'an existing option has no operator price (null: not set)');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = 0 where id = '{op}'$q$)$t$,
  'a price of 0 (free) is accepted');
select is((select operator_price_cents from public.decision_options where id = :'op'), 0::bigint, '0 is stored as 0, not as null');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = 12345 where id = '{op}'$q$)$t$,
  'a price is accepted');
select is((select payload -> 'fields' from public.decision_events where option_id = :'op' and kind = 'option_updated'
  order by id desc limit 1), '["operator_price"]'::jsonb, 'the history names operator_price');
select is((select count(*)::int from public.decision_events where option_id = :'op' and payload::text ~ '(12345|operator_price_cents)'),
  0, 'and no event carries the amount');
select is((select version from public.decision_options where id = :'op') - :'v0'::int, 2, 'each price change bumps the version');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = 12345 where id = '{op}'$q$)$t$,
  'an update that changes nothing');
select is((select count(*)::int from public.decision_events where option_id = :'op' and kind = 'option_updated'
  and payload -> 'fields' = '["operator_price"]'::jsonb), 2, 'writes no new event');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = 100000000000 where id = '{op}'$q$)$t$,
  'a price at the cap 1e11 is fine');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = 100000000001 where id = '{op}'$q$)$t$,
  '23514', null, 'a price above 1e11 is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = -1 where id = '{op}'$q$)$t$,
  '23514', null, 'a negative price is refused');
select throws_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, operator_price_cents) values ('{dd}', '{w1}', 'Data con operatori', 100)
$q$)$t$, 'P0001', 'costs_location_only', 'an operator price on a non-location decision is refused');
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set operator_price_cents = 5 where title = 'Data pulita'
$q$)$t$, 'P0001', 'costs_location_only', 'an update that adds it to a non-location option is refused');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = null where id = '{op}'$q$)$t$,
  'the price can be cleared (null)');
select is((select operator_price_cents from public.decision_options where id = :'op'), null, 'and it is null again');
select is(pg_temp.c('select public.location_estimate_counts()', 'f'), :'cnt0'::jsonb,
  'the guest counts are identical before and after the price changes (AC11)');
-- BR2 is intact: a writer that did not see a per_unit cost cannot remove it, even with a price in the same update
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = jsonb_build_array(pg_temp.u()), cost_items_writer = 2 where id = '{op}'$q$)$t$,
  'a per_unit cost is saved by a writer that knows it');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb, operator_price_cents = 5 where id = '{op}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'BR2: an old writer removing the per_unit cost is refused, price or not');
select is((select operator_price_cents from public.decision_options where id = :'op'), null, 'and the price was not written either');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb, cost_items_writer = 2 where id = '{op}'$q$)$t$,
  'the per_unit cost is removed by a writer that knows it');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = now() where id = '{op}'$q$)$t$,
  'delete the option');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set operator_price_cents = 9 where id = '{op}'$q$)$t$,
  'P0001', 'option_deleted', 'a deleted option cannot change its operator price');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set deleted_at = null, operator_price_cents = 9 where id = '{op}'$q$)$t$,
  'restore together with a price change is allowed');

-- 14. FEAT-2026-017 T2 (R-17): alsoParty guard (P2, level 3) and the probe location_cost_items_level() ---------
-- A = per_person "Open bar" with alsoParty true, F = one_off "Fuochi", B = a second lit cost, U = a per_unit.
create function pg_temp.lit(p_id text, p_name text default 'Open bar') returns jsonb language sql as $$
  select pg_temp.it(p_id, p_name, 'per_person', '1000', '500') || '{"alsoParty": true}'::jsonb $$;
insert into ctx values
  ('pl_lit', jsonb_build_array(pg_temp.lit('dddddddd-0000-4000-8000-000000000001'),
    pg_temp.it('dddddddd-0000-4000-8000-000000000002', 'Fuochi', 'one_off'))::text),
  ('pl_off', jsonb_build_array(pg_temp.it('dddddddd-0000-4000-8000-000000000001', 'Open bar', 'per_person', '1000', '500'),
    pg_temp.it('dddddddd-0000-4000-8000-000000000002', 'Fuochi', 'one_off'))::text),
  ('pl_del', jsonb_build_array(pg_temp.it('dddddddd-0000-4000-8000-000000000001', 'Open bar', 'per_person', '1000', '500'))::text),
  ('pl_rm', jsonb_build_array(pg_temp.it('dddddddd-0000-4000-8000-000000000002', 'Fuochi', 'one_off'))::text),
  ('pl_re', jsonb_build_array(pg_temp.it('dddddddd-0000-4000-8000-000000000002', 'Fuochi', 'one_off'),
    pg_temp.lit('dddddddd-0000-4000-8000-000000000001'))::text),
  ('pl_chg', jsonb_build_array(pg_temp.lit('dddddddd-0000-4000-8000-000000000001', 'Open bar piu'),
    pg_temp.it('dddddddd-0000-4000-8000-000000000002', 'Fuochi', 'one_off', '2000'))::text),
  ('pl_two', jsonb_build_array(pg_temp.lit('dddddddd-0000-4000-8000-000000000001'),
    pg_temp.it('dddddddd-0000-4000-8000-000000000002', 'Fuochi', 'one_off'),
    pg_temp.lit('dddddddd-0000-4000-8000-000000000003', 'Torta'))::text),
  ('pl_a', jsonb_build_array(pg_temp.lit('dddddddd-0000-4000-8000-000000000001'))::text),
  ('pl_pu', jsonb_build_array(pg_temp.lit('dddddddd-0000-4000-8000-000000000001'),
    pg_temp.pu('dddddddd-0000-4000-8000-000000000004'))::text),
  ('pl_u', jsonb_build_array(pg_temp.pu('dddddddd-0000-4000-8000-000000000004'))::text);

-- A lit cost can be created by any writer (INSERT): an old client cannot create one, so it is harmless
select lives_ok($t$select pg_temp.run($q$
  insert into public.decision_options (decision_id, wedding_id, title, cost_items) values ('{ll}', '{w1}', 'Villa Party', '{pl_lit}')
$q$)$t$, 'P2: a location is inserted with a lit cost (writer 1)');
select id as ap from public.decision_options where wedding_id = :'w1_wedding'::uuid and title = 'Villa Party' \gset
insert into ctx values ('ap', :'ap');
select version as apv from public.decision_options where id = :'ap' \gset

-- Writers 1, 2 and null cannot switch off, remove or lose a lit cost: nothing is written (title included)
select throws_ok($t$select pg_temp.run($q$
  update public.decision_options set title = 'Perso', cost_items = '{pl_off}'::jsonb where id = '{ap}'
$q$)$t$, 'P0001', 'cost_items_outdated', 'P2: writer 1 switching the lit cost off is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: writer 1 emptying the list is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_rm}'::jsonb where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: writer 1 removing the lit cost is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_del}'::jsonb where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: switching it off while another cost is deleted is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_off}'::jsonb, cost_items_writer = 2 where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: writer 2 switching it off is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb, cost_items_writer = 2 where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: writer 2 emptying the list is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_off}'::jsonb, cost_items_writer = null where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: a null writer is the same as writer 1');
select is((select title || '/' || version || '/' || (cost_items = pg_temp.cx('pl_lit'))::text || '/' || cost_items_writer
  from public.decision_options where id = :'ap'), 'Villa Party/' || :apv || '/true/1', 'P2: row and version untouched, no partial write');

-- Allowed for writer 1: reorder (same ids), another cost changed, the lit cost kept with new values, title only
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_re}'::jsonb where id = '{ap}'$q$)$t$,
  'P2: only a reorder (same ids) is saved by writer 1');
select is((select cost_items = pg_temp.cx('pl_re') from public.decision_options where id = :'ap'), true, 'P2: the reorder is stored');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_chg}'::jsonb where id = '{ap}'$q$)$t$,
  'P2: another cost and the lit cost renamed, lit kept: saved by writer 1');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set title = 'Villa Party 2' where id = '{ap}'$q$)$t$,
  'P2: a title-only patch is fine');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_two}'::jsonb where id = '{ap}'$q$)$t$,
  'P2: writer 1 adds a second lit cost (an old client cannot create one): allowed');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_chg}'::jsonb where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: losing one of two lit costs is refused');

-- Writer 3 may do it; the trigger stores 1 again
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_off}'::jsonb, cost_items_writer = 3 where id = '{ap}'$q$)$t$,
  'P2: writer 3 switches all lit costs off');
select is((select (cost_items = pg_temp.cx('pl_off'))::text || '/' || cost_items_writer from public.decision_options where id = :'ap'),
  'true/1', 'P2: saved, and the writer goes back to 1');
-- with no lit cost left nothing is guarded (no regression for old clients)
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb where id = '{ap}'$q$)$t$,
  'P2: a list with no lit cost is emptied by writer 1');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_lit}'::jsonb where id = '{ap}'$q$)$t$,
  'P2: a new lit cost from writer 1 is allowed');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb, cost_items_writer = 3 where id = '{ap}'$q$)$t$,
  'P2: writer 3 removes the lit cost');

-- The per_unit guard is unchanged and independent of the lit one
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_pu}'::jsonb where id = '{ap}'$q$)$t$,
  'P2: a list with a lit cost and a per_unit is saved');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_a}'::jsonb where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'BR2 unchanged: writer 1 removing the per_unit is refused');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_u}'::jsonb, cost_items_writer = 2 where id = '{ap}'$q$)$t$,
  'P0001', 'cost_items_outdated', 'P2: writer 2 keeps the per_unit but loses the lit cost: refused');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_a}'::jsonb, cost_items_writer = 2 where id = '{ap}'$q$)$t$,
  'writer 2 removing the per_unit and keeping the lit cost is saved (BR2 handshake as today)');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '{pl_u}'::jsonb, cost_items_writer = 3 where id = '{ap}'$q$)$t$,
  'writer 3 passes both guards');

-- Who cannot write still cannot, handshake or not
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb, cost_items_writer = 3 where id = '{ap}'$q$, 'fam')$t$,
  'family: the update matches no row');
select lives_ok($t$select pg_temp.run($q$update public.decision_options set cost_items = '[]'::jsonb, cost_items_writer = 3 where id = '{ap}'$q$, 'f2')$t$,
  'another wedding: the update matches no row');
select throws_ok($t$select pg_temp.run($q$update public.decision_options set cost_items_writer = 3 where id = '{ap}'$q$, 'anon')$t$,
  '42501', null, 'anon is refused');
select is((select (cost_items = pg_temp.cx('pl_u'))::text from public.decision_options where id = :'ap'), 'true', 'nothing changed for them');

-- The probe
select is(pg_temp.c('select to_jsonb(public.location_cost_items_level())', 'f'), '3'::jsonb, 'probe: a partner gets 3');
select is(pg_temp.c('select to_jsonb(public.location_cost_items_level())', 'fam'), '3'::jsonb, 'probe: a member without decisions/write gets 3 too (no data read)');
select throws_ok($t$select pg_temp.run('select public.location_cost_items_level()', 'anon')$t$, '42501', null, 'probe: anon cannot call it');
select is((select prosecdef from pg_proc where oid = 'public.location_cost_items_level()'::regprocedure), false, 'probe: SECURITY INVOKER');
select is((select proconfig::text from pg_proc where oid = 'public.location_cost_items_level()'::regprocedure),
  '{"search_path=pg_catalog, pg_temp"}', 'probe: search_path fixed');
select is((select provolatile::text || '/' || prorettype::regtype::text || '/' || pronargs::int
  from pg_proc where oid = 'public.location_cost_items_level()'::regprocedure), 's/integer/0', 'probe: stable (never folded, so the EXECUTE check always runs), integer, no arguments');
select is((select l.lanname::text from pg_proc p join pg_language l on l.oid = p.prolang
  where p.oid = 'public.location_cost_items_level()'::regprocedure), 'plpgsql', 'probe: plpgsql (never inlined)');
select ok(has_function_privilege('authenticated', 'public.location_cost_items_level()', 'execute')
  and not has_function_privilege('anon', 'public.location_cost_items_level()', 'execute')
  and not has_function_privilege('public', 'public.location_cost_items_level()', 'execute'),
  'probe: execute for authenticated only (not anon, not PUBLIC)');

-- CI regression (REV-20): a prepared statement warmed as `authenticated` (past the generic-plan switch after 5 custom plans)
-- must still be refused to `anon`: an IMMUTABLE SQL probe was folded and skipped the EXECUTE check.
create function pg_temp.warm_probe() returns void language plpgsql as $$
begin
  perform pg_temp.login_as('f');
  prepare probe_warm as select public.location_cost_items_level();
  for i in 1..8 loop execute 'execute probe_warm'; end loop;
end $$;
select lives_ok($t$select pg_temp.warm_probe()$t$, 'probe: prepared and executed 8 times as authenticated');
select pg_temp.login_as('anon');
select throws_ok($t$execute probe_warm$t$, '42501', null, 'probe: the warmed prepared statement is refused to anon');
select throws_ok($t$select public.location_cost_items_level()$t$, '42501', null, 'probe: a direct call is refused to anon after the warm-up');
reset role;

select * from finish();
rollback;
