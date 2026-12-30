-- FEAT-2026-034 / T1 (R-20): suppliers, budget_items.supplier_id, save_supplier, delete_supplier, restore_supplier.
-- AC3, AC5, AC7, AC11, AC12; BR5, BR7. Covers: RLS and the three RPCs as anon, other wedding, no permission, read
-- only and write (error code, and no row changed in either wedding); the limits of each column; every mode of the
-- save with a new and an existing supplier; the limit of 100; delete and "Annulla"; the log; the job's secret key.
-- All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(147);

select * from tests.make_wedding('su1') \gset w1_
select * from tests.make_wedding('su2') \gset w2_
select tests.make_user('su1.family@example.test') as fam \gset
select tests.make_user('su1.planner@example.test') as pl \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
-- "read only" has no role of its own yet: the planner gets it for this transaction.
delete from private.role_permissions where role = 'planner' and area = 'budget';
insert into private.role_permissions (role, area, action) values ('planner', 'budget', 'read');

insert into public.budget_categories (id, wedding_id, name) values
  ('c5000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Fiori'),
  ('c5000000-0000-4000-8000-000000000002', :'w2_wedding'::uuid, 'Altrui');
insert into public.other_costs (id, wedding_id, category_id, name, kind, amount_cents, included) values
  ('d5000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Arco', 'one_off', 40000, true),
  ('d5000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Petali', 'one_off', 5000, true),
  ('d5000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Forse', 'one_off', 1, false);
-- the decisions of the wedding are made by the onboarding
select tests.login(:'w1_founder'::uuid);
select public.complete_onboarding('[{"kind":"fixed","date_from":"2031-06-12","label":"Giugno"}]', '[]') \g /dev/null
:su
insert into public.decision_options (id, wedding_id, decision_id, title)
  select 'e5000000-0000-4000-8000-000000000001', d.wedding_id, d.id, 'Villa Prova' from public.decisions d
  where d.wedding_id = :'w1_wedding'::uuid and d.key = 'location';
select tests.login(:'w1_founder'::uuid);
select public.choose_option(o.decision_id, o.id, d.version, null)
  from public.decision_options o join public.decisions d on d.id = o.decision_id
  where o.id = 'e5000000-0000-4000-8000-000000000001' \g /dev/null
:su

-- A new supplier, an item and a payment as the page sends them.
create function pg_temp.sj(p_w uuid, p_name text, p_key uuid default gen_random_uuid()) returns jsonb language sql as
  $$ select jsonb_build_object('wedding_id', p_w, 'request_key', p_key, 'name', p_name) $$;
create function pg_temp.old(p_w uuid, p_id uuid, p_version int) returns jsonb language sql as
  $$ select jsonb_build_object('wedding_id', p_w, 'id', p_id, 'version', p_version) $$;
create function pg_temp.new_item(p_desc text, p_agreed bigint, p_planned bigint default null,
  p_loc uuid default null, p_cost uuid default null, p_cat uuid default 'c5000000-0000-4000-8000-000000000001')
  returns jsonb language sql as
  $$ select jsonb_build_object('mode', 'new', 'category_id', p_cat, 'description', p_desc, 'agreed_cents', p_agreed,
       'planned_cents', p_planned, 'location_option_id', p_loc, 'other_cost_id', p_cost) $$;
create function pg_temp.pay(p_kind text, p_cents bigint, p_due date default null, p_paid_on date default null)
  returns jsonb language sql as
  $$ select jsonb_build_object('kind', p_kind, 'amount_cents', p_cents, 'due_date', p_due,
       'paid', p_paid_on is not null, 'paid_on', p_paid_on) $$;
create function pg_temp.save(p_s jsonb, p_i jsonb default null, p_p jsonb default null) returns text language sql as
  $$ select format('select public.save_supplier(%L::jsonb, %L::jsonb, %L::jsonb)', p_s, p_i, p_p) $$;
-- ids read past RLS, by name: this transaction's rows only, a local database may hold other tests' ones
create function pg_temp.sid(p_name text) returns uuid language sql security definer as
  $$ select id from public.suppliers where name = p_name and created_at = now() $$;
create function pg_temp.sver(p_name text) returns int language sql security definer as
  $$ select version from public.suppliers where name = p_name and created_at = now() $$;
create function pg_temp.iid(p_desc text) returns uuid language sql security definer as
  $$ select id from public.budget_items where description = p_desc and created_at = now() $$;
create function pg_temp.act(p_mode text, p_desc text, p_agreed bigint default null) returns jsonb
  language sql security definer as
  $$ select jsonb_build_object('mode', p_mode, 'id', id, 'version', version, 'agreed_cents', p_agreed)
     from public.budget_items where description = p_desc and created_at = now() $$;
create function pg_temp.item(p_desc text) returns text language sql security definer as
  $$ select concat_ws('|', i.status, i.planned_cents, coalesce(i.agreed_cents::text, '-'), coalesce(s.name, '-'))
     from public.budget_items i left join public.suppliers s on s.id = i.supplier_id where i.description = p_desc
     and i.created_at = now() $$;
create function pg_temp.pays(p_desc text) returns text language sql security definer as
  $$ select coalesce(string_agg(concat_ws(':', p.kind, p.amount_cents, coalesce(p.due_date::text, '-'), p.paid,
       coalesce(p.paid_on::text, '-')), ',' order by p.kind, p.amount_cents), '')
     from public.payments p join public.budget_items i on i.id = p.item_id where i.description = p_desc $$;
-- every row of the two weddings, to prove that a refusal changes nothing
create function pg_temp.fp() returns text language sql security definer as
  $$ select md5(
       coalesce((select string_agg(to_jsonb(s)::text, ',' order by s.id) from public.suppliers s), '') ||
       coalesce((select string_agg(to_jsonb(i)::text, ',' order by i.id) from public.budget_items i), '') ||
       coalesce((select string_agg(to_jsonb(p)::text, ',' order by p.id) from public.payments p), '')) $$;
create function pg_temp.n(p_w uuid) returns int language sql security definer as
  $$ select count(*)::int from public.suppliers where wedding_id = p_w $$;
create function pg_temp.rows(p_sql text) returns int language plpgsql as
  $$ declare n int; begin execute p_sql; get diagnostics n = row_count; return n; end $$;

-- ===== 1. Contacts only, and the repeated save ===================================================
select tests.login(:'w1_founder'::uuid);
select is(public.save_supplier(pg_temp.sj(:'w1_wedding'::uuid, 'Fiorista Prova', '55000000-0000-4000-8000-000000000001')
    || '{"contact_name":"Referente Finto","phone":"333 1234567","email":"fiori@example.test","site":"https://fiori.example.test","notes":"Nota segreta finta"}'::jsonb,
    null, null) - 'supplier_id', '{"item_id":null,"repeated":false}'::jsonb, 'contacts only: supplier, no item');
select is((select concat_ws('|', contact_name, phone, email, site, notes, version) from public.suppliers where name = 'Fiorista Prova'),
  'Referente Finto|333 1234567|fiori@example.test|https://fiori.example.test|Nota segreta finta|1', 'every contact saved');
select is(public.save_supplier(pg_temp.sj(:'w1_wedding'::uuid, 'Fiorista Bis', '55000000-0000-4000-8000-000000000001'), null, '[]'),
  jsonb_build_object('supplier_id', pg_temp.sid('Fiorista Prova'), 'item_id', null, 'repeated', true),
  'the same key again: repeated, the first supplier');
select is(pg_temp.n(:'w1_wedding'::uuid), 1, 'and nothing was written');

-- ===== 2. Column limits ==========================================================================
select throws_ok(format('insert into public.suppliers (wedding_id, %I) values (%L, %L)', c.col, :'w1_wedding', c.val), '23514', null, c.label)
from (values ('name', '   ', 'blank name'), ('name', repeat('a', 121), 'name of 121')) c(col, val, label);
select lives_ok(format('insert into public.suppliers (wedding_id, name) values (%L, %L)', :'w1_wedding', repeat('a', 120)), 'name of 120');
select throws_ok(format('insert into public.suppliers (wedding_id, name, %I) values (%L, %L, %L)', c.col, :'w1_wedding', 'Limiti', c.val), '23514', null, c.label)
from (values ('contact_name', '  ', 'blank contact'), ('contact_name', repeat('a', 81), 'contact of 81'),
  ('phone', '12345', 'short phone'), ('phone', repeat('1', 21), 'long phone'), ('phone', '333 abc 4567', 'letters in the phone'),
  ('phone', '      ', 'blank phone'), ('email', 'senza-chiocciola', 'bad email'), ('email', repeat('a', 242) || '@example.test', 'email of 255'),
  ('site', 'javascript:alert(1)', 'no other scheme'), ('site', 'esempio.example.test', 'no scheme'),
  ('site', 'https://a b.example.test', 'space in the site'), ('site', 'https://' || repeat('a', 1993), 'site of 2001'),
  ('notes', ' ', 'blank notes'), ('notes', repeat('a', 1001), 'notes of 1001')) c(col, val, label);
select lives_ok(format('insert into public.suppliers (wedding_id, name, contact_name, phone, email, site, notes) values (%L, %L, %L, %L, %L, %L, %L)',
  :'w1_wedding', 'Al limite', repeat('a', 80), '+39 (333) 123-45/67.', repeat('a', 241) || '@example.test', 'HTTP://' || repeat('a', 1993), repeat('a', 1000)),
  'every column at its limit');

-- ===== 3. Mode new, with 0, 1 and 2 payments =====================================================
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Zero Prova'), pg_temp.new_item('Voce zero', 100000, 120000)), 'new, no payment');
select is(pg_temp.item('Voce zero'), 'agreed|120000|100000|Zero Prova', 'agreed, previsto as sent, linked');
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Uno Prova'), pg_temp.new_item('Voce una', 90000),
  jsonb_build_array(pg_temp.pay('balance', 90000))), 'new, one payment');
select is(pg_temp.item('Voce una') || ' ' || pg_temp.pays('Voce una'), 'agreed|90000|90000|Uno Prova balance:90000:-:f:-',
  'previsto = agreed when not sent; a balance with no date');
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Due Prova'), pg_temp.new_item('Voce due', 190000),
  jsonb_build_array(pg_temp.pay('deposit', 60000, null, '2030-01-10'), pg_temp.pay('balance', 130000, '2030-05-01'))), 'new, two payments');
select is(pg_temp.pays('Voce due'), 'balance:130000:2030-05-01:f:-,deposit:60000:-:t:2030-01-10', 'paid deposit and dated balance');

select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Tre Prova'), pg_temp.new_item('Voce tre', 200000),
  jsonb_build_array(pg_temp.pay('deposit', 50000, null, '2030-01-10'), pg_temp.pay('deposit', 60000, '2030-03-01'),
    pg_temp.pay('balance', 90000, '2030-05-01'))), 'new, two deposits and a balance');
select is(pg_temp.pays('Voce tre'), 'balance:90000:2030-05-01:f:-,deposit:50000:-:t:2030-01-10,deposit:60000:2030-03-01:f:-',
  'each deposit with its own date');

-- ===== 4. From a location and from a cost ========================================================
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Villa Fornitrice'),
  pg_temp.new_item('Villa Prova', 500000, 450000, 'e5000000-0000-4000-8000-000000000001')), 'from the location, with a price');
select is(pg_temp.item('Villa Prova'), 'agreed|450000|500000|Villa Fornitrice', 'linked and agreed');
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Arco Fornitore'),
  pg_temp.new_item('Arco', null, 40000, null, 'd5000000-0000-4000-8000-000000000001')), 'from a cost, without a price');
select is(pg_temp.item('Arco'), 'planned|40000|-|Arco Fornitore', 'stays Previsto, with the supplier');
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Doppia'),
  pg_temp.new_item('Arco bis', 1, null, null, 'd5000000-0000-4000-8000-000000000001')), '23505', null, 'the cost is already in Soldi');
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Doppia'),
  pg_temp.new_item('Villa bis', null, 1, 'e5000000-0000-4000-8000-000000000001')), '23505', null, 'the location is already in Soldi');
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Doppia'),
  pg_temp.new_item('Forse', 1, null, null, 'd5000000-0000-4000-8000-000000000003')), 'P0001', 'cost_not_countable', 'a cost not counted');
select is(pg_temp.sid('Doppia'), null, 'no supplier is left by those three refusals');

-- ===== 5. Refusals of item and payments: no row is written =======================================
select pg_temp.fp() as before \gset
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'No'), c.item, c.pays), 'P0001', c.code, c.label)
from (values
  (pg_temp.new_item('No', null, 1000), null::jsonb, 'invalid_item', 'no price and no source'),
  (pg_temp.new_item('No', null, null, null, 'd5000000-0000-4000-8000-000000000002'), null, 'invalid_item', 'no price and no estimate'),
  (pg_temp.new_item('No', null, 1000, null, 'd5000000-0000-4000-8000-000000000002'), jsonb_build_array(pg_temp.pay('deposit', 1)), 'invalid_item', 'no price with a payment'),
  ('{"mode":"other"}'::jsonb, null, 'invalid_item', 'unknown mode'),
  ('{}'::jsonb, null, 'invalid_item', 'no mode'),
  (pg_temp.new_item('No', 100), jsonb_build_array(pg_temp.pay('other', 1)), 'invalid_payments', 'kind other'),
  (pg_temp.new_item('No', 100), jsonb_build_array(pg_temp.pay('balance', 1), pg_temp.pay('balance', 2)), 'invalid_payments', 'two balances'),
  (pg_temp.new_item('No', 100), jsonb_build_array(pg_temp.pay('deposit', 1), pg_temp.pay('other', 1)), 'invalid_payments', 'kind other beside a deposit'),
  (pg_temp.new_item('No', 100), '[{"amount_cents":1}]'::jsonb, 'invalid_payments', 'no kind'),
  (null, jsonb_build_array(pg_temp.pay('deposit', 1)), 'invalid_payments', 'payments without an item'),
  (pg_temp.act('link', 'Voce zero'), jsonb_build_array(pg_temp.pay('deposit', 1)), 'invalid_payments', 'payments with link'),
  (pg_temp.act('agree', 'Arco'), null, 'invalid_item', 'agree without a price')
) c(item, pays, code, label);
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'No'), pg_temp.new_item('No', 100),
  jsonb_build_array(pg_temp.pay('deposit', -1))), '23514', null, 'a negative payment');
select is(pg_temp.fp(), :'before', 'none of them wrote anything');

-- ===== 6. Mode agree and link, new and existing supplier; the second call writes nothing =========
:su
insert into public.budget_items (wedding_id, category_id, description, status, planned_cents, agreed_cents) values
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Prevista A', 'planned', 7000, null),
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Prevista B', 'planned', 8000, null),
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Annullata', 'cancelled', 9000, 9500),
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Annullata pagata', 'cancelled', 9000, 9500),
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Concordata', 'agreed', 1000, 1000),
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Concordata B', 'agreed', 1000, 1000),
  (:'w1_wedding'::uuid, 'c5000000-0000-4000-8000-000000000001', 'Cancellata', 'planned', 1, null),
  (:'w2_wedding'::uuid, 'c5000000-0000-4000-8000-000000000002', 'Voce altrui', 'planned', 1, null);
update public.budget_items set deleted_at = now() where description = 'Cancellata';
insert into public.payments (wedding_id, item_id, kind, amount_cents, paid, paid_on)
  select wedding_id, id, 'deposit', 2000, true, '2030-01-01' from public.budget_items
  where description in ('Annullata pagata', 'Concordata');
select tests.login(:'w1_founder'::uuid);

-- new supplier
select pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Agree Nuovo'), pg_temp.act('agree', 'Prevista A', 6000),
  jsonb_build_array(pg_temp.pay('deposit', 1000))) as q \gset
select lives_ok(:'q', 'agree, new supplier: written');
select is(pg_temp.item('Prevista A') || ' ' || pg_temp.pays('Prevista A'), 'agreed|7000|6000|Agree Nuovo deposit:1000:-:f:-',
  'agreed, previsto unchanged');
select pg_temp.fp() as before \gset
select is((public.save_supplier(pg_temp.sj(:'w1_wedding'::uuid, 'Agree Nuovo', (select request_key from public.suppliers where name = 'Agree Nuovo')),
  pg_temp.act('agree', 'Prevista A', 6000), null) ->> 'repeated'), 'true', 'agree, new supplier: the second call is a repeat');
select is(pg_temp.fp(), :'before', 'and writes nothing');
-- existing supplier
select pg_temp.save(pg_temp.old(:'w1_wedding'::uuid, pg_temp.sid('Fiorista Prova'), 1), pg_temp.act('agree', 'Prevista B', 8500)) as q \gset
select lives_ok(:'q', 'agree, existing supplier: written');
select is(pg_temp.item('Prevista B'), 'agreed|8000|8500|Fiorista Prova', 'agreed and linked');
select is(pg_temp.sver('Fiorista Prova'), 2, 'the save raises the supplier''s version');
select pg_temp.fp() as before \gset
select throws_ok(:'q', 'P0001', 'supplier_changed', 'agree, existing supplier: the second call is refused');
select throws_ok(pg_temp.save(pg_temp.old(:'w1_wedding'::uuid, gen_random_uuid(), 1)), 'P0001', 'supplier_gone', 'a supplier that is not there');
select is(pg_temp.fp(), :'before', 'and nothing is written');
select lives_ok(pg_temp.save(pg_temp.old(:'w1_wedding'::uuid, pg_temp.sid('Fiorista Prova'), 2),
  pg_temp.new_item('Voce nuova di esistente', 300), jsonb_build_array(pg_temp.pay('balance', 300))), 'new item, existing supplier');
select throws_ok(pg_temp.save(pg_temp.old(:'w1_wedding'::uuid, pg_temp.sid('Fiorista Prova'), 2),
  pg_temp.new_item('Voce doppia', 300)), 'P0001', 'supplier_changed', 'the second call writes no second item');

-- a cancelled item agreed again
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Riconcordo'), pg_temp.act('agree', 'Annullata', 9900),
  jsonb_build_array(pg_temp.pay('balance', 9900))), 'cancelled without payments: agreed again with a balance');
select is(pg_temp.item('Annullata'), 'agreed|9000|9900|Riconcordo', 'agreed');
select pg_temp.fp() as before \gset
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Riconcordo due'), pg_temp.act('agree', 'Annullata pagata', 9900),
  jsonb_build_array(pg_temp.pay('balance', 7900))), 'P0001', 'item_has_payments', 'with old payments: no new ones');
select is(pg_temp.fp(), :'before', 'and nothing is written');
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Riconcordo due'), pg_temp.act('agree', 'Annullata pagata', 9900), '[]'),
  'with old payments and no new ones: agreed again');

-- link, new and existing supplier
select pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Link Nuovo', '55000000-0000-4000-8000-000000000002'), pg_temp.act('link', 'Concordata')) as q \gset
select lives_ok(:'q', 'link, new supplier: written');
select is(pg_temp.item('Concordata') || ' ' || pg_temp.pays('Concordata'), 'agreed|1000|1000|Link Nuovo deposit:2000:-:t:2030-01-01',
  'only the supplier changed');
select pg_temp.fp() as before \gset
select is((public.save_supplier(pg_temp.sj(:'w1_wedding'::uuid, 'Link Nuovo', '55000000-0000-4000-8000-000000000002'),
  pg_temp.act('link', 'Concordata'), null) ->> 'repeated'), 'true', 'link, new supplier: the second call is a repeat');
select is(pg_temp.fp(), :'before', 'and writes nothing');
select pg_temp.save(pg_temp.old(:'w1_wedding'::uuid, pg_temp.sid('Link Nuovo'), 1), pg_temp.act('link', 'Concordata B')) as q \gset
select lives_ok(:'q', 'link, existing supplier: written');
select throws_ok(:'q', 'P0001', 'supplier_changed', 'link, existing supplier: the second call is refused');

-- item_changed
select pg_temp.fp() as before \gset
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'No'), c.item), 'P0001', 'item_changed', c.label)
from (values
  (pg_temp.act('link', 'Voce zero'), 'another supplier has it'),
  (pg_temp.act('agree', 'Concordata', 1), 'agree on an agreed item'),
  (pg_temp.act('link', 'Cancellata'), 'a deleted item'),
  (pg_temp.act('link', 'Arco') || '{"version":99}', 'another version'),
  (pg_temp.act('link', 'Voce altrui'), 'an item of another wedding')
) c(item, label);
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'No'),
  pg_temp.new_item('No', 1, null, null, null, 'c5000000-0000-4000-8000-000000000002')), '23503', null, 'a category of another wedding');
select throws_ok(format('update public.budget_items set supplier_id = %L where description = %L', gen_random_uuid(), 'Arco'),
  '23503', null, 'no link to a supplier that is not of the wedding');
select is(pg_temp.fp(), :'before', 'nothing is written');

-- another supplier's item, replaced (REV-5): only from the one that has it now
select pg_temp.sid('Zero Prova') as from_id \gset
:su
insert into public.suppliers (wedding_id, name) values (:'w2_wedding'::uuid, 'Di altre nozze') returning id as foreign_id \gset
select tests.login(:'w1_founder'::uuid);
select pg_temp.fp() as before \gset
select throws_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'No'), pg_temp.act(c.mode, 'Voce zero', 1) || jsonb_build_object('from_supplier_id', c.id)),
  'P0001', 'item_changed', c.label)
from (values ('link', pg_temp.sid('Uno Prova'), 'link: a from id that is not the current one'),
  ('agree', pg_temp.sid('Uno Prova'), 'agree: a wrong from id'),
  ('link', :'foreign_id'::uuid, 'link: a supplier of another wedding as from id')) c(mode, id, label);
select is(pg_temp.fp(), :'before', 'nothing is written');
:su
delete from public.suppliers where id = :'foreign_id';
select tests.login(:'w1_founder'::uuid);
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Sostituto'),
  pg_temp.act('link', 'Voce zero') || jsonb_build_object('from_supplier_id', :'from_id')), 'link: the current supplier is replaced');
select is(pg_temp.item('Voce zero'), 'agreed|120000|100000|Sostituto', 'only the supplier changed');
update public.budget_items set status = 'planned', agreed_cents = null where description = 'Voce zero';
select lives_ok(pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'Sostituto due'),
  pg_temp.act('agree', 'Voce zero', 500) || jsonb_build_object('from_supplier_id', pg_temp.sid('Sostituto'))), 'agree: the current supplier is replaced');
select is(pg_temp.item('Voce zero'), 'agreed|120000|500|Sostituto due', 'agreed and replaced');

-- ===== 7. Who may not: error code, and no row changed in either wedding ==========================
select pg_temp.sid('Fiorista Prova') as fid, pg_temp.sver('Fiorista Prova') as fver \gset
select format('select public.delete_supplier(%L, %s)', :'fid', :'fver') as del_q,
  format('select public.restore_supplier(%L::jsonb, ''{}'')', pg_temp.sj(:'w1_wedding'::uuid, 'No')) as res_q,
  pg_temp.save(pg_temp.sj(:'w1_wedding'::uuid, 'No'), pg_temp.new_item('No', 1)) as save_q \gset
select pg_temp.fp() as before \gset
:su
select tests.login_anon();
select throws_ok('select count(*) from public.suppliers', '42501', null, 'anon reads nothing');
select throws_ok(:'save_q', '42501', null, 'anon: save');
select throws_ok(:'del_q', '42501', null, 'anon: delete');
select throws_ok(:'res_q', '42501', null, 'anon: restore');
:su
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.suppliers), 0, 'another wedding sees no supplier');
select is(pg_temp.rows(format('update public.suppliers set name = %L where id = %L', 'Rubato', :'fid')), 0, 'and updates none');
select throws_ok(format('delete from public.suppliers where id = %L', :'fid'), '42501', null, 'no direct delete');
select throws_ok(:'save_q', '42501', null, 'other wedding: save');
select throws_ok(pg_temp.save(pg_temp.old(:'w2_wedding'::uuid, :'fid', :fver)), 'P0001', 'supplier_gone', 'other wedding: its own wedding, a foreign supplier');
select throws_ok(:'del_q', 'P0001', 'supplier_gone', 'other wedding: delete');
select throws_ok(:'res_q', '42501', null, 'other wedding: restore');
:su
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.suppliers), 0, 'no permission: reads nothing');
select throws_ok(:'save_q', '42501', null, 'no permission: save');
select throws_ok(:'del_q', 'P0001', 'supplier_gone', 'no permission: delete');
select throws_ok(:'res_q', '42501', null, 'no permission: restore');
:su
select tests.login(:'pl'::uuid);
select cmp_ok((select count(*)::int from public.suppliers), '>', 0, 'read only: reads');
select is(pg_temp.rows(format('update public.suppliers set name = %L where id = %L', 'Letto', :'fid')), 0, 'read only: updates nothing');
select throws_ok(format('insert into public.suppliers (wedding_id, name) values (%L, %L)', :'w1_wedding', 'No'), '42501', null, 'read only: no insert');
select throws_ok(:'save_q', '42501', null, 'read only: save');
select throws_ok(:'del_q', '42501', null, 'read only: delete');
select throws_ok(:'res_q', '42501', null, 'read only: restore');
:su
select is(pg_temp.fp(), :'before', 'no row changed in either wedding');
select tests.login(:'w1_founder'::uuid);
select throws_ok(format('delete from public.suppliers where id = %L', :'fid'), '42501', null, 'write: no direct delete either');

-- ===== 8. Delete and "Annulla" ====================================================================
:su
update public.budget_items set supplier_id = :'fid' where description in ('Cancellata', 'Annullata');
select pg_temp.sver('Fiorista Prova') as fver \gset
select tests.login(:'w1_founder'::uuid);
select throws_ok(format('select public.delete_supplier(%L, %s)', :'fid', :fver - 1), 'P0001', 'supplier_changed', 'delete with an old version');
select (select count(*) from public.payments) as pays_before, (select count(*) from public.budget_items) as items_before \gset
select public.delete_supplier(:'fid', :fver) as gone \gset
select is(jsonb_array_length(:'gone'::jsonb -> 'item_ids'), 4, 'delete returns every linked item, cancelled and deleted too');
select is(pg_temp.sid('Fiorista Prova'), null, 'the supplier is gone');
select is((select count(*)::int from public.budget_items where id in (select (jsonb_array_elements_text(:'gone'::jsonb -> 'item_ids'))::uuid)
  and supplier_id is null), 4, 'its items are free');
select is((select count(*) from public.payments)::text || '/' || (select count(*) from public.budget_items), :'pays_before' || '/' || :'items_before',
  'items and payments stay');
select throws_ok(format('select public.delete_supplier(%L, %s)', :'fid', :fver), 'P0001', 'supplier_gone', 'deleted twice');
update public.budget_items set supplier_id = pg_temp.sid('Zero Prova') where description = 'Prevista B';
select public.restore_supplier(:'gone'::jsonb -> 'supplier',
  array(select (jsonb_array_elements_text(:'gone'::jsonb -> 'item_ids'))::uuid)) as back \gset
select is((:'back'::jsonb ->> 'relinked')::int, 3, 'restore relinks only the items still free');
select isnt((:'back'::jsonb ->> 'supplier_id')::uuid, :'fid'::uuid, 'with a new id');
select is((select concat_ws('|', request_key, contact_name, phone, email, site, notes, version) from public.suppliers where name = 'Fiorista Prova'),
  '55000000-0000-4000-8000-000000000001|Referente Finto|333 1234567|fiori@example.test|https://fiori.example.test|Nota segreta finta|1',
  'same key and contacts, version 1');
select is(pg_temp.item('Prevista B'), 'agreed|8000|8500|Zero Prova', 'the item given to someone else stays there');
select is(public.restore_supplier(:'gone'::jsonb -> 'supplier', array[pg_temp.iid('Prevista B')]),
  jsonb_build_object('supplier_id', (:'back'::jsonb ->> 'supplier_id')::uuid, 'relinked', 0), 'restored twice: no second one');
select is(public.restore_supplier(:'gone'::jsonb -> 'supplier',
  array(select (jsonb_array_elements_text(:'gone'::jsonb -> 'item_ids'))::uuid)), :'back'::jsonb, 'and the same answer for the same items');
:su
select tests.login(:'w2_founder'::uuid);
select is((public.restore_supplier(pg_temp.sj(:'w2_wedding'::uuid, 'Ladro'), array[pg_temp.iid('Arco')]) ->> 'relinked')::int, 0,
  'restore never takes an item of another wedding');
:su
select is(pg_temp.item('Arco'), 'planned|40000|-|Arco Fornitore', 'that item is as before');

-- ===== 9. The log never holds the contacts (BR5) ==================================================
select is((select array_agg(distinct op order by op) from public.audit_log where table_name = 'suppliers'),
  array['DELETE', 'INSERT', 'UPDATE'], 'added, changed and deleted are logged');
select is((select count(*)::int from public.audit_log a
  where (coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '')) ~ 'Fiorista Prova|Referente Finto|333 1234567|fiori@example|fiori\.example|Nota segreta'),
  0, 'no personal value anywhere in the log');
select is((select count(*)::int from public.audit_log where table_name = 'suppliers'
  and (coalesce(old_data, '{}') || coalesce(new_data, '{}')) ?| array['name', 'contact_name', 'phone', 'email', 'site', 'notes']),
  0, 'the personal columns are not copied at all');

-- ===== 10. At most 100 suppliers (BR7), restore included ==========================================
insert into public.suppliers (wedding_id, name)
  select :'w2_wedding'::uuid, 'Limite ' || g from generate_series(1, 100 - pg_temp.n(:'w2_wedding'::uuid)) g;
select tests.login(:'w2_founder'::uuid);
select pg_temp.fp() as before \gset
select throws_ok(pg_temp.save(pg_temp.sj(:'w2_wedding'::uuid, 'Centouno'), pg_temp.new_item('No', 1, null, null, null, 'c5000000-0000-4000-8000-000000000002')),
  'P0001', 'too_many_suppliers', 'the 101st is refused');
select is(pg_temp.fp(), :'before', 'with no row');
select public.delete_supplier(pg_temp.sid('Limite 1'), 1) as gone \gset
select lives_ok(pg_temp.save(pg_temp.sj(:'w2_wedding'::uuid, 'Al posto suo')), 'a delete frees one place');
select throws_ok(format('select public.restore_supplier(%L::jsonb, ''{}'')', :'gone'::jsonb -> 'supplier'),
  'P0001', 'too_many_suppliers', 'the limit holds on restore too');
:su

-- ===== 11. The job's secret key reads three columns and writes nothing ============================
select tests.login_service();
select lives_ok('select id, wedding_id, name from public.suppliers', 'the secret key reads id, wedding and name');
select throws_ok(format('select %I from public.suppliers', c), '42501', null, 'the secret key cannot read ' || c)
from unnest(array['contact_name', 'phone', 'email', 'site', 'notes']) c;
select throws_ok(c.q, '42501', null, c.label)
from (values ($$insert into public.suppliers (wedding_id, name) values (gen_random_uuid(), 'No')$$, 'no insert'),
  ($$update public.suppliers set name = 'No'$$, 'no update'), ($$delete from public.suppliers$$, 'no delete'),
  ($$select public.save_supplier('{}', null, null)$$, 'no save'), ($$select public.delete_supplier(gen_random_uuid(), 1)$$, 'no delete function'),
  ($$select public.restore_supplier('{}', '{}')$$, 'no restore')) c(q, label);
:su

select * from finish();
rollback;
