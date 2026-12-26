-- QA (FEAT-2026-006 / T4): independent security matrix of the location-costs schema. AC15, BR6-BR8, QA-4.
-- Seven roles against the new columns, the new table, the counts RPC and the Budget link trigger:
--   anon, other (founder of another wedding), fam (family, no permission rows), pl0 (planner, no rows),
--   plD (planner with decisions/read only), plB (planner with budget/read only), partner (the founder).
-- Planner combinations are switched through private.role_permissions test rows (rolled back at the end).
-- Every refusal that is part of the contract is checked on the FULL error (sqlstate, message, detail, hint),
-- so "the same error for everything" is proven by equality, not assumed. All names are FAKE.
begin;
select plan(215);

-- Helpers ---------------------------------------------------------------------------------------
create temp table ctx (k text primary key, v text);
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
-- planner permission rows ('area:action,...'), set as the owner before every login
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
-- Runs a statement as `who`: 'ok:<rows>' or 'ERR <sqlstate>' (full: with message, detail and hint).
create function pg_temp.x(who text, p_sql text, p_full boolean default false) returns text language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); n bigint; d text; h text; r text;
begin
  perform pg_temp.act(who);
  begin
    execute v_sql;
    get diagnostics n = row_count;
    r := 'ok:' || n;
  exception when others then
    get stacked diagnostics d = pg_exception_detail, h = pg_exception_hint;
    r := case when p_full then 'ERR ' || sqlstate || ' ' || sqlerrm || ' [' || coalesce(d, '') || '|' || coalesce(h, '') || ']'
              else 'ERR ' || sqlstate end;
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

-- Fixtures (as the owner) ----------------------------------------------------------------------------
select * from tests.make_wedding('qs1') \gset w1_
select * from tests.make_wedding('qs2') \gset w2_
select * from tests.make_wedding('qs3') \gset w3_
select tests.make_user('qs.family@example.test') as fam \gset
select tests.make_user('qs.planner@example.test') as pl \gset
select tests.make_user('qs.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role)
values (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
insert into ctx values ('u_partner', :'w1_founder'), ('u_other', :'w2_founder'), ('u_p3', :'w3_founder'), ('u_fam', :'fam'),
  ('u_pl', :'pl'), ('u_stranger', :'st'), ('w1', :'w1_wedding'), ('w2', :'w2_wedding'), ('w3', :'w3_wedding');
select private.ensure_decisions(:'w1_wedding'::uuid);
select private.ensure_decisions(:'w2_wedding'::uuid);
select id as ll from public.decisions where wedding_id = :'w1_wedding'::uuid and key = 'location' \gset
select id as dd from public.decisions where wedding_id = :'w1_wedding'::uuid and key = 'date' \gset
select id as ll2 from public.decisions where wedding_id = :'w2_wedding'::uuid and key = 'location' \gset
insert into ctx values ('ll', :'ll'), ('dd', :'dd'), ('ll2', :'ll2');
-- W1 location options: oc chosen (live), oa2 candidate (write target), od deleted + chosen; a chosen date option
insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents, price_child_cents, cost_items) values
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Villa Scelta', 11100, 5500,
    '[{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","name":"SEGRETO-W1","kind":"one_off","amountCents":999,"childAmountCents":null,"included":true}]'),
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Villa Candidata', 100, null,
    '[{"id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","name":"ORIG","kind":"one_off","amountCents":1,"childAmountCents":null,"included":true}]'),
  (:'ll'::uuid, :'w1_wedding'::uuid, 'Villa Cancellata', null, null, '[]');
insert into public.decision_options (decision_id, wedding_id, title) values (:'dd'::uuid, :'w1_wedding'::uuid, 'Data Scelta');
insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents, cost_items) values
  (:'ll2'::uuid, :'w2_wedding'::uuid, 'Villa Altrui', 77777,
    '[{"id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","name":"SEGRETO-W2","kind":"one_off","amountCents":888,"childAmountCents":null,"included":true}]');
update public.decision_options set deleted_at = now() where title = 'Villa Cancellata';
update public.decision_options set status = 'chosen' where title in ('Villa Scelta', 'Villa Cancellata', 'Data Scelta', 'Villa Altrui');
select id as oc from public.decision_options where title = 'Villa Scelta' \gset
select id as oa2 from public.decision_options where title = 'Villa Candidata' \gset
select id as od from public.decision_options where title = 'Villa Cancellata' \gset
select id as odate from public.decision_options where title = 'Data Scelta' \gset
select id as ow2 from public.decision_options where title = 'Villa Altrui' \gset
insert into public.budget_categories (wedding_id, name) values (:'w1_wedding'::uuid, 'Location') returning id as cat1 \gset
insert into public.budget_categories (wedding_id, name) values (:'w2_wedding'::uuid, 'Location') returning id as cat2 \gset
insert into ctx values ('oc', :'oc'), ('oa2', :'oa2'), ('od', :'od'), ('odate', :'odate'), ('ow2', :'ow2'), ('cat1', :'cat1'), ('cat2', :'cat2');
insert into public.guests (id, wedding_id, first_name, category) values
  ('c1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Ada', 'adult'),
  ('c1000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Bea', 'adult'),
  ('c1000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Cleo', 'child');
insert into public.rsvp_responses (id, wedding_id, status) values ('c1000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'yes');
insert into public.guests (id, wedding_id, first_name, category)
  select ('c2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, :'w2_wedding'::uuid, 'Altro' || n, 'adult' from generate_series(1, 5) n;
insert into public.location_estimates (wedding_id, source, manual_adults, manual_children, manual_infants) values
  (:'w1_wedding'::uuid, 'manual', 55, 5, 1), (:'w2_wedding'::uuid, 'manual', 99, 9, 2);

-- A. Catalog: the private helpers and the link trigger (independent of the generic matrix) ----------------
select is((select coalesce(array_agg(r || ':' || p.proname::text order by r, p.proname::text), '{}')
  from pg_proc p cross join unnest(array['anon', 'authenticated']) r
  where p.pronamespace = 'private'::regnamespace and has_function_privilege(r, p.oid, 'execute')
    and p.proname in ('cents_json_ok', 'cost_item_ok', 'cost_items_ok', 'convert_cost_cents', 'budget_item_guard_location')),
  array['authenticated:cost_items_ok'], 'of the five new private functions only cost_items_ok is executable, only by authenticated');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('set_config', 'convert_cost_cents', 'cost_items_ok')), 0,
  'no public function exposes the cost_convert flag, the conversion or the validator');
select is(pg_temp.x(w, s), 'ERR 42501', w || ' cannot call ' || s)
from (values
  ('partner', 'select private.cost_items_ok(''[]''::jsonb)'), ('partner', 'select private.cost_item_ok(''{}''::jsonb)'),
  ('partner', 'select private.cents_json_ok(''1''::jsonb)'), ('partner', 'select private.convert_cost_cents()'),
  ('partner', 'select private.budget_item_guard_location()'), ('anon', 'select private.cost_items_ok(''[]''::jsonb)'),
  ('other', 'select private.convert_cost_cents()')) v (w, s);
select is(pg_temp.x('partner', 'select public.location_estimate_counts(''{w2}''::uuid)'), 'ERR 42883',
  'the counts RPC takes no argument: a caller cannot name another wedding');
-- FEAT-2026-017: the probe location_cost_items_level() (constant 3, INVOKER) and the redefined validator
select is(pg_temp.q(w, 'select public.location_cost_items_level()'), e, w || ': the probe answer')
from (values ('partner', '3'), ('fam', '3'), ('other', '3'), ('pl0', '3'), ('anon', 'ERR 42501')) v (w, e);
select is(pg_temp.x('partner', 'select public.location_cost_items_level(''{w2}''::uuid)'), 'ERR 42883', 'the probe takes no argument');
select is((select (not prosecdef)::text || '/' || proconfig::text || '/' || provolatile::text
  from pg_proc where oid = 'public.location_cost_items_level()'::regprocedure),
  'true/{"search_path=pg_catalog, pg_temp"}/s', 'the probe is INVOKER, search_path fixed, stable');
select is((select proacl::text ~ '(^\{|,)=' from pg_proc where oid = 'public.location_cost_items_level()'::regprocedure), false,
  'the probe has no PUBLIC execute entry in its ACL');
select is((select array[has_function_privilege('anon', 'public.location_cost_items_level()', 'execute')::text,
  has_function_privilege('authenticated', 'public.location_cost_items_level()', 'execute')::text]),
  array['false', 'true'], 'the probe: execute for authenticated, not anon');
select is((select array[prosecdef::text, proconfig::text] from pg_proc where oid = 'private.cost_item_ok(jsonb)'::regprocedure),
  array['true', '{"search_path=pg_catalog, pg_temp"}'], 'the redefined cost_item_ok keeps DEFINER and its fixed search_path');
select is((select array[prosecdef::text, proconfig::text] from pg_proc where oid = 'private.options_before_write()'::regprocedure),
  array['true', '{"search_path=pg_catalog, pg_temp"}'], 'the redefined options_before_write keeps DEFINER and its fixed search_path');

-- B. decision_options: reading prices and costs ----------------------------------------------------------
select is(pg_temp.q(w, $q$select count(*) from public.decision_options where id = '{oc}' and price_adult_cents = 11100
  and price_child_cents = 5500 and cost_items::text like '%SEGRETO-W1%'$q$), e, w || ': reads prices and costs of the W1 location')
from (values ('partner', '1'), ('plD', '1'), ('plBD', '1'), ('plB', '0'), ('pl0', '0'), ('fam', '0'), ('other', '0'),
  ('stranger', '0'), ('anon', 'ERR 42501')) v (w, e);
select is(pg_temp.q('partner', $q$select count(*) from public.decision_options where id = '{ow2}'$q$), '0', 'a W1 partner reads nothing of a W2 option');
select is(pg_temp.q('other', $q$select count(*) from public.decision_options where id = '{ow2}' and price_adult_cents = 77777$q$), '1', 'W2 reads its own price');
select is(pg_temp.q('partner', $q$select count(*) from public.decision_options where cost_items::text like '%SEGRETO-W2%'$q$), '0',
  'filtering on W2 cost names finds nothing (no leak through predicates)');

-- C. decision_options: writing prices and costs ----------------------------------------------------------
select is(pg_temp.x(w, $q$update public.decision_options set price_adult_cents = 4242, price_child_cents = 4243,
  cost_items = '[{"id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","name":"SEGRETO-NUOVO","kind":"one_off","amountCents":4244,"childAmountCents":null,"included":true}]'
  where id = '{oa2}'$q$), e, w || ': updates prices and costs of a W1 candidate')
from (values ('plD', 'ok:0'), ('plB', 'ok:0'), ('pl0', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'), ('stranger', 'ok:0'), ('anon', 'ERR 42501')) v (w, e);
select is((select price_adult_cents || '/' || coalesce(price_child_cents::text, 'null') || '/' || (cost_items -> 0 ->> 'name')
  from public.decision_options where id = :'oa2'::uuid), '100/null/ORIG', 'every refused write left prices and costs untouched');
select is(pg_temp.x('plDW', $q$update public.decision_options set price_adult_cents = 4242, price_child_cents = 4243,
  cost_items = '[{"id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","name":"SEGRETO-NUOVO","kind":"one_off","amountCents":4244,"childAmountCents":null,"included":true}]'
  where id = '{oa2}'$q$), 'ok:1', 'a planner with decisions/write updates them (control)');
select is(pg_temp.x('partner', $q$update public.decision_options set price_infant_cents = 0 where id = '{oa2}'$q$), 'ok:1', 'the partner updates them (control)');
select is(pg_temp.x(w, $q$insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents) values ('{ll}', '{w1}', 'Insert QA', 1)$q$), e,
  w || ': inserts a W1 location option with a price')
from (values ('plD', 'ERR 42501'), ('plB', 'ERR 42501'), ('pl0', 'ERR 42501'), ('fam', 'ERR 42501'), ('other', 'ERR 42501'),
  ('stranger', 'ERR 42501'), ('anon', 'ERR 42501'), ('plDW', 'ok:1'), ('partner', 'ok:1')) v (w, e);
select is(pg_temp.x('partner', $q$insert into public.decision_options (decision_id, wedding_id, title, price_adult_cents) values ('{ll2}', '{w2}', 'Cross', 1)$q$),
  'ERR 42501', 'a W1 partner cannot insert a priced option into W2');
select is(pg_temp.x('partner', $q$insert into public.decision_options (decision_id, wedding_id, title) values ('{ll2}', '{w1}', 'Cross FK')$q$),
  'ERR 23503', 'nor hang a W1 option from a W2 decision (composite FK)');
select is(pg_temp.x('other', $q$update public.decision_options set price_adult_cents = 1 where wedding_id = '{w1}'$q$), 'ok:0',
  'W2 updating W1 options by wedding_id touches nothing');
select is(pg_temp.x('partner', $q$update public.decision_options set wedding_id = '{w2}' where id = '{oa2}'$q$), 'ERR 42501', 'an option never moves to another wedding');

-- D. History and audit never carry amounts or cost names, and stay inside the right roles -----------------
select is((select count(*)::int from public.decision_events where wedding_id = :'w1_wedding'::uuid
  and (payload::text ~ '(4242|4243|4244|11100|SEGRETO|ORIG)' or coalesce(reason, '') ~ 'SEGRETO')), 0,
  'no decision event of W1 carries an amount or a cost name');
select is(pg_temp.q(w, $q$select count(*) from public.decision_events where option_id = '{oa2}' and kind = 'option_updated'$q$), e,
  w || ': sees the option history')
from (values ('plD', '2'), ('partner', '2'), ('plB', '0'), ('pl0', '0'), ('fam', '0'), ('other', '0'), ('anon', 'ERR 42501')) v (w, e);
select is(pg_temp.q(w, $q$select count(*) from public.audit_log where wedding_id = '{w1}'
  and table_name in ('decision_options', 'location_estimates', 'budget_items')$q$), '0', w || ': reads no audit row of the new data')
from (values ('plD'), ('plB'), ('plBWD'), ('pl0'), ('fam'), ('other')) v (w);
select cmp_ok(pg_temp.q('partner', $q$select count(*) from public.audit_log where wedding_id = '{w1}' and table_name = 'location_estimates'$q$)::int,
  '>', 0, 'the partner (audit/read) sees the estimate in the audit log');

-- E. location_estimates ------------------------------------------------------------------------------------
select is(pg_temp.q(w, $q$select count(*) from public.location_estimates where wedding_id = '{w1}'$q$), e, w || ': reads the W1 estimate')
from (values ('partner', '1'), ('plD', '1'), ('plBD', '1'), ('plB', '0'), ('pl0', '0'), ('fam', '0'), ('other', '0'), ('stranger', '0'),
  ('anon', 'ERR 42501')) v (w, e);
select is(pg_temp.q('partner', 'select manual_adults from public.location_estimates'), '55', 'the partner reads only the W1 row');
select is(pg_temp.q('other', 'select manual_adults from public.location_estimates'), '99', 'the other wedding reads only its own row');
select is(pg_temp.x(w, $q$insert into public.location_estimates (wedding_id, source) values ('{w1}', 'manual')$q$), e, w || ': inserts a W1 estimate')
from (values ('plD', 'ERR 42501'), ('plB', 'ERR 42501'), ('plBD', 'ERR 42501'), ('pl0', 'ERR 42501'), ('fam', 'ERR 42501'), ('other', 'ERR 42501'),
  ('stranger', 'ERR 42501'), ('anon', 'ERR 42501'), ('partner', 'ERR 23505'), ('plDW', 'ERR 23505')) v (w, e);
select is(pg_temp.x('partner', $q$insert into public.location_estimates (wedding_id, source) values ('{w2}', 'manual')$q$), 'ERR 42501',
  'a W1 partner cannot write the W2 estimate');
select is(pg_temp.x('p3', $q$insert into public.location_estimates (wedding_id, source, manual_adults) values ('{w3}', 'rsvp_yes', 10)$q$), 'ok:1',
  'a founder creates the estimate of their own wedding (control)');
select is(pg_temp.x(w, $q$update public.location_estimates set source = 'rsvp_yes', manual_adults = 1 where wedding_id = '{w1}'$q$), e,
  w || ': updates the W1 estimate')
from (values ('plD', 'ok:0'), ('plB', 'ok:0'), ('pl0', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'), ('stranger', 'ok:0'), ('anon', 'ERR 42501')) v (w, e);
select is((select source || '/' || manual_adults || '/' || version from public.location_estimates where wedding_id = :'w1_wedding'::uuid),
  'manual/55/1', 'every refused update left the estimate and its version untouched');
select is(pg_temp.x('plDW', $q$update public.location_estimates set source = 'guest_list' where wedding_id = '{w1}'$q$), 'ok:1',
  'a planner with decisions/write updates it (control)');
select is(pg_temp.x('partner', $q$update public.location_estimates set source = 'rsvp_yes' where wedding_id = '{w1}'$q$), 'ok:1', 'the partner updates it (control)');
select is(pg_temp.x('partner', format($q$update public.location_estimates set %s where wedding_id = '{w1}'$q$, c)), 'ERR 42501',
  'the partner cannot write ' || c)
from (values ('wedding_id = ''' || :'w2_wedding' || '''::uuid'), ('version = 99'), ('created_by = null'), ('updated_by = null'),
  ('created_at = now()'), ('updated_at = now()')) v (c);
select is(pg_temp.x(w, 'delete from public.location_estimates where wedding_id = ''{w1}'''), 'ERR 42501', w || ': nobody deletes the estimate')
from (values ('partner'), ('plDW'), ('plBWD'), ('other'), ('fam'), ('anon')) v (w);
select is(pg_temp.x('partner', 'truncate public.location_estimates'), 'ERR 42501', 'nobody truncates it either');
select is((select count(*)::int from public.location_estimates where wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid)), 2, 'both estimates are still there');

-- E2. FEAT-2026-012 T10: party prices and party numbers follow the same rules as the old columns ----------
select is(pg_temp.x(w, $q$update public.decision_options set party_price_adult_cents = 4242 where id = '{oa2}'$q$), e,
  w || ': updates the party price of a W1 candidate')
from (values ('plD', 'ok:0'), ('plB', 'ok:0'), ('pl0', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'), ('stranger', 'ok:0'), ('anon', 'ERR 42501')) v (w, e);
select is((select party_price_adult_cents from public.decision_options where id = :'oa2'::uuid), null,
  'every refused write left the party price empty');
select is(pg_temp.x('plDW', $q$update public.decision_options set party_price_adult_cents = 4242 where id = '{oa2}'$q$), 'ok:1',
  'a planner with decisions/write updates it (control)');
select is(pg_temp.x(w, $q$insert into public.decision_options (decision_id, wedding_id, title, party_price_child_cents) values ('{ll}', '{w1}', 'Party QA', 1)$q$), e,
  w || ': inserts a W1 location option with a party price')
from (values ('plD', 'ERR 42501'), ('fam', 'ERR 42501'), ('other', 'ERR 42501'), ('anon', 'ERR 42501'), ('partner', 'ok:1')) v (w, e);
select is(pg_temp.x('partner', $q$insert into public.decision_options (decision_id, wedding_id, title, party_price_infant_cents) values ('{dd}', '{w1}', 'Party Data', 1)$q$),
  'ERR P0001', 'a party price on a non-location decision is refused even for the partner');
select is(pg_temp.x(w, $q$update public.location_estimates set manual_party_adults = 12 where wedding_id = '{w1}'$q$), e,
  w || ': updates the party numbers of the W1 estimate')
from (values ('plD', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'), ('stranger', 'ok:0'), ('anon', 'ERR 42501'), ('partner', 'ok:1')) v (w, e);
select is((select manual_party_adults from public.location_estimates where wedding_id = :'w1_wedding'::uuid), 12,
  'only the partner wrote the party numbers');

-- E3. FEAT-2026-015 T1: the operator price follows the same rules (decisions/write, location only) ---------
select is(pg_temp.x(w, $q$update public.decision_options set operator_price_cents = 4242 where id = '{oa2}'$q$), e,
  w || ': updates the operator price of a W1 candidate')
from (values ('plD', 'ok:0'), ('plB', 'ok:0'), ('pl0', 'ok:0'), ('fam', 'ok:0'), ('other', 'ok:0'), ('stranger', 'ok:0'), ('anon', 'ERR 42501')) v (w, e);
select is((select operator_price_cents from public.decision_options where id = :'oa2'::uuid), null,
  'every refused write left the operator price empty');
select is(pg_temp.x('plDW', $q$update public.decision_options set operator_price_cents = 4242 where id = '{oa2}'$q$), 'ok:1',
  'a planner with decisions/write updates it (control)');
select is(pg_temp.x(w, $q$insert into public.decision_options (decision_id, wedding_id, title, operator_price_cents) values ('{ll}', '{w1}', 'Operatori QA', 1)$q$), e,
  w || ': inserts a W1 location option with an operator price')
from (values ('plD', 'ERR 42501'), ('fam', 'ERR 42501'), ('other', 'ERR 42501'), ('anon', 'ERR 42501'), ('partner', 'ok:1')) v (w, e);
select is(pg_temp.x('partner', $q$insert into public.decision_options (decision_id, wedding_id, title, operator_price_cents) values ('{dd}', '{w1}', 'Operatori Data', 1)$q$),
  'ERR P0001', 'an operator price on a non-location decision is refused even for the partner');

-- F. location_estimate_counts() ----------------------------------------------------------------------------
select is(pg_temp.q(w, 'select public.location_estimate_counts()')::jsonb, e::jsonb, w || ': gets the counts of their own wedding only')
from (values
  -- M2: every new wedding adds its spouses (adults, answer yes) to both lists, and `spouses` says how many
  ('partner', jsonb_build_object('guestList', jsonb_build_object('adult', 2 + tests.spouses(), 'child', 1, 'infant', 0),
    'yes', jsonb_build_object('adult', 1 + tests.spouses(), 'child', 0, 'infant', 0), 'spouses', tests.spouses(),
    'guestListParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'yesParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'no', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0), 'noParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0))::text),
  ('plG', jsonb_build_object('guestList', jsonb_build_object('adult', 2 + tests.spouses(), 'child', 1, 'infant', 0),
    'yes', jsonb_build_object('adult', 1 + tests.spouses(), 'child', 0, 'infant', 0), 'spouses', tests.spouses(),
    'guestListParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'yesParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'no', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0), 'noParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0))::text),
  ('other', jsonb_build_object('guestList', jsonb_build_object('adult', 5 + tests.spouses(), 'child', 0, 'infant', 0),
    'yes', jsonb_build_object('adult', 0 + tests.spouses(), 'child', 0, 'infant', 0), 'spouses', tests.spouses(),
    'guestListParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'yesParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0),
    'no', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0), 'noParty', jsonb_build_object('adult', 0, 'child', 0, 'infant', 0))::text)) v (w, e);
select is(pg_temp.q(w, 'select public.location_estimate_counts()'), 'NULL', w || ': gets null (no guests/read)')
from (values ('pl0'), ('plD'), ('plB'), ('plBWD'), ('fam'), ('stranger')) v (w);
select is(pg_temp.q('anon', 'select public.location_estimate_counts()'), 'ERR 42501', 'anon cannot call it');
select ok(pg_temp.q('partner', 'select public.location_estimate_counts()') !~* '(ada|bea|cleo|altro|name|diet|email|phone)',
  'the result holds numbers only: no name, diet or contact');
select is(pg_temp.q('partner', $q$select string_agg(k, ',' order by k) from jsonb_object_keys(public.location_estimate_counts()) k$q$), 'guestList,guestListParty,no,noParty,spouses,yes,yesParty',
  'exactly seven keys (the three old ones, the two party ones and the two of who answered no), numbers only, nothing else');

-- G. The Budget link (QA-4): one uniform error, no probe of the option, no leak through 23503 or 23505 -------
-- everything that must be "location_not_chosen", compared in full
select is(pg_temp.x(w, format($q$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('%s', '%s', 'Probe', 1, %s)$q$, wd, cat, opt), true), 'ERR P0001 location_not_chosen [|]', w || ' / ' || label || ': the same error')
from (values
  ('partner', '{w1}', '{cat1}', '''{oa2}''', 'candidate option'), ('partner', '{w1}', '{cat1}', '''{od}''', 'deleted option'),
  ('partner', '{w1}', '{cat1}', '''{odate}''', 'date option'), ('partner', '{w1}', '{cat1}', '''{ow2}''', 'option of another wedding'),
  ('partner', '{w1}', '{cat1}', 'gen_random_uuid()', 'missing option'),
  ('plBW', '{w1}', '{cat1}', '''{oc}''', 'valid chosen option, no decisions/read'), ('plBW', '{w1}', '{cat1}', 'gen_random_uuid()', 'missing option'),
  ('plB', '{w1}', '{cat1}', '''{oc}''', 'valid chosen option, budget read-only'), ('plB', '{w1}', '{cat1}', 'gen_random_uuid()', 'missing option'),
  ('pl0', '{w1}', '{cat1}', '''{oc}''', 'valid chosen option'), ('pl0', '{w1}', '{cat1}', 'gen_random_uuid()', 'missing option'),
  ('fam', '{w1}', '{cat1}', '''{oc}''', 'valid chosen option'), ('fam', '{w1}', '{cat1}', 'gen_random_uuid()', 'missing option'),
  ('other', '{w1}', '{cat1}', '''{oc}''', 'W1 chosen option, W1 row'), ('other', '{w2}', '{cat2}', '''{oc}''', 'W1 chosen option, W2 row'),
  ('other', '{w2}', '{cat2}', 'gen_random_uuid()', 'missing option'), ('plD', '{w1}', '{cat1}', '''{oa2}''', 'candidate option')) v (w, wd, cat, opt, label);
-- who reads decisions but has no budget/write: the trigger lets a valid option through and RLS answers
select is(pg_temp.x(w, $q$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Probe', 1, '{oc}')$q$), 'ERR 42501', w || ': decisions/read but no budget/write is refused by RLS')
from (values ('plD'), ('plBD')) v (w);
select is(pg_temp.x('anon', $q$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Probe', 1, '{oc}')$q$), 'ERR 42501', 'anon cannot insert at all');
select is((select count(*)::int from public.budget_items where wedding_id = :'w1_wedding'::uuid), 0, 'no probe left a budget item behind');
-- the two roles that may link do
select is(pg_temp.x('plBWD', $q$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Location: planner', 100, '{oc}') returning id$q$), 'ok:1', 'a planner with budget/write and decisions/read links the chosen location (control)');
update public.budget_items set deleted_at = now() where description = 'Location: planner';
select is(pg_temp.x('partner', $q$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Location: partner', 100, '{oc}')$q$), 'ok:1', 'the partner links it once the first item is deleted (control)');
select id as it1 from public.budget_items where description = 'Location: partner' \gset
insert into ctx values ('it1', :'it1');
-- a live item now exists: asking again must not turn into a 23505 for who may not know
select is(pg_temp.x(w, $q$insert into public.budget_items (wedding_id, category_id, description, planned_cents, location_option_id)
  values ('{w1}', '{cat1}', 'Again', 1, '{oc}')$q$, true), e, w || ': second link to the same location')
-- (the 23505 detail "Key (...)=(uuid) already exists" is not exposed to these roles: detail is empty)
from (values ('partner', 'ERR 23505 duplicate key value violates unique constraint "budget_items_one_per_location" [|]'),
  ('plBWD', 'ERR 23505 duplicate key value violates unique constraint "budget_items_one_per_location" [|]'),
  ('plBW', 'ERR P0001 location_not_chosen [|]'), ('plB', 'ERR P0001 location_not_chosen [|]'), ('fam', 'ERR P0001 location_not_chosen [|]'),
  ('pl0', 'ERR P0001 location_not_chosen [|]'), ('other', 'ERR P0001 location_not_chosen [|]')) v (w, e);
-- the link is insert-only for every role; reading it follows the Budget read permission
select is(pg_temp.x(w, $q$update public.budget_items set location_option_id = null where id = '{it1}'$q$), 'ERR 42501', w || ': cannot unlink or relink')
from (values ('partner'), ('plBWD'), ('plBW'), ('other'), ('fam'), ('anon')) v (w);
select is(pg_temp.x('partner', $q$update public.budget_items set description = 'Rinominata' where id = '{it1}'$q$), 'ok:1', 'the other columns of a linked item stay editable (control)');
select is(pg_temp.q(w, $q$select count(*) from public.budget_items where location_option_id = '{oc}' and deleted_at is null$q$), e, w || ': reads the link')
from (values ('partner', '1'), ('plB', '1'), ('plBW', '1'), ('plD', '0'), ('pl0', '0'), ('fam', '0'), ('other', '0'), ('stranger', '0'),
  ('anon', 'ERR 42501')) v (w, e);
select is((select location_option_id from public.budget_items where id = :'it1'::uuid), :'oc'::uuid, 'the stored link is unchanged after all of this');
select is((select count(*)::int from public.decision_options where id = :'oc'::uuid and status = 'chosen' and deleted_at is null), 1,
  'and the option is still the chosen one: no probe changed Scelte (BR6)');

select * from finish();
rollback;
