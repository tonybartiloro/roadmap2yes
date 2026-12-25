-- FEAT-2026-036 / T1 (R-21): private.task_facts, public.auto_done_tasks, keep_open, tasks reopened before the
-- release, grants. AC1, AC3, AC4, AC5, AC8; BR3, BR4, BR6. Every key: true, one piece missing, false again.
-- All names are FAKE. Each check looks only at this transaction's two weddings.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(67);

select * from tests.make_wedding('ad1') \gset w1_
select * from tests.make_wedding('ad2') \gset w2_
select set_config('t.w', :'w1_wedding', true), set_config('t.o', :'w2_wedding', true) \g /dev/null

-- the facts of the first wedding, in order, as one string
create function pg_temp.facts() returns text language sql security definer as
  $$ select coalesce(string_agg(k, ',' order by k collate "C"), '')
     from private.task_facts(current_setting('t.w')::uuid) k $$;
create function pg_temp.has(p_key text) returns boolean language sql security definer as
  $$ select exists (select 1 from private.task_facts(current_setting('t.w')::uuid) k where k = p_key) $$;
-- stable: without it a `where id = pg_temp.g(..)` runs the lookup once for every row of the table
create function pg_temp.w() returns uuid language sql stable as $$ select current_setting('t.w')::uuid $$;
create function pg_temp.g(p_name text) returns uuid language sql stable security definer as
  $$ select id from public.guests where first_name = p_name and wedding_id = current_setting('t.w')::uuid $$;

-- ---------------------------------------------------------------- nothing is true on a new wedding
select is(pg_temp.facts(), '', 'a new wedding (spouses only, empty list) has no fact');

-- ---------------------------------------------------------------- rite
update public.weddings set rite = 'unknown' where id = pg_temp.w();
select ok(not pg_temp.has('scegli-il-rito'), 'rite "unknown" is not a choice');
update public.weddings set rite = 'civile' where id = pg_temp.w();
select ok(pg_temp.has('scegli-il-rito'), 'a chosen rite closes "Scegliere il rito"');
update public.weddings set rite = null where id = pg_temp.w();
select ok(not pg_temp.has('scegli-il-rito'), 'no rite any more: open again');

-- ---------------------------------------------------------------- date and location
select tests.login(:'w1_founder'::uuid);
select public.complete_onboarding('[{"kind":"fixed","date_from":"2031-06-12","label":"Giugno"}]', '[]') \g /dev/null
:su
insert into public.decision_options (id, wedding_id, decision_id, title)
  select o.id::uuid, d.wedding_id, d.id, o.title from public.decisions d,
    (values ('e6000000-0000-4000-8000-000000000001', 'Villa Prova'),
            ('e6000000-0000-4000-8000-000000000002', 'Castello Prova')) o (id, title)
  where d.wedding_id = pg_temp.w() and d.key = 'location';
select tests.login(:'w1_founder'::uuid);
select public.choose_option(o.decision_id, o.id, d.version, null)
  from public.decision_options o join public.decisions d on d.id = o.decision_id
  where o.id = 'e6000000-0000-4000-8000-000000000001' \g /dev/null
:su
select ok(not pg_temp.has('scegli-data-e-location'), 'the location alone is not enough');
select tests.login(:'w1_founder'::uuid);
select public.choose_option(o.decision_id, o.id, d.version, null)
  from public.decision_options o join public.decisions d on d.id = o.decision_id
  where d.wedding_id = pg_temp.w() and d.key = 'date' \g /dev/null
:su
select ok(pg_temp.has('scegli-data-e-location'), 'date and location taken');
select tests.login(:'w1_founder'::uuid);
select public.reopen_decision(d.id, 'ripensamento', d.version) from public.decisions d
  where d.wedding_id = pg_temp.w() and d.key = 'date' \g /dev/null
:su
select ok(not pg_temp.has('scegli-data-e-location'), 'date reopened: open again');

-- ---------------------------------------------------------------- budget
insert into public.budget_versions (wedding_id, total_cents, created_at) values (pg_temp.w(), 0, now() - interval '3 days');
select ok(not pg_temp.has('definisci-budget-iniziale'), 'a budget of zero is not a budget');
insert into public.budget_versions (wedding_id, total_cents, created_at) values (pg_temp.w(), 100000, now() - interval '2 days');
select ok(pg_temp.has('definisci-budget-iniziale'), 'the latest total is above zero');
insert into public.budget_versions (wedding_id, total_cents, created_at) values (pg_temp.w(), 0, now() - interval '1 day');
select ok(not pg_temp.has('definisci-budget-iniziale'), 'the latest total is what counts');

-- ---------------------------------------------------------------- location agreed and deposit paid
insert into public.budget_categories (id, wedding_id, name, default_key) values
  ('c6000000-0000-4000-8000-000000000001', pg_temp.w(), 'Location', 'location'),
  ('c6000000-0000-4000-8000-000000000002', pg_temp.w(), 'Concertino', 'musica');
-- the link to a location is accepted only with a user who reads the decisions: owner role, founder's claims
select tests.login(:'w1_founder'::uuid);
reset role;
insert into public.budget_items (id, wedding_id, category_id, description, status, agreed_cents, location_option_id) values
  ('16000000-0000-4000-8000-000000000001', pg_temp.w(), 'c6000000-0000-4000-8000-000000000001', 'Villa', 'agreed', 500000,
   'e6000000-0000-4000-8000-000000000001');
:su
insert into public.payments (id, wedding_id, item_id, kind, amount_cents, paid) values
  ('26000000-0000-4000-8000-000000000001', pg_temp.w(), '16000000-0000-4000-8000-000000000001', 'deposit', 50000, false);
select ok(not pg_temp.has('conferma-location-e-caparra'), 'deposit not paid');
update public.payments set paid = true where id = '26000000-0000-4000-8000-000000000001';
select ok(pg_temp.has('conferma-location-e-caparra'), 'item agreed and deposit paid on the chosen location');
update public.payments set kind = 'other' where id = '26000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('conferma-location-e-caparra'), 'a payment written as "Altro" is not the deposit (BR5)');
update public.payments set kind = 'deposit', deleted_at = now() where id = '26000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('conferma-location-e-caparra'), 'deleted payment');
update public.payments set deleted_at = null where id = '26000000-0000-4000-8000-000000000001';
update public.budget_items set status = 'cancelled' where id = '16000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('conferma-location-e-caparra'), 'cancelled item');
update public.budget_items set status = 'agreed' where id = '16000000-0000-4000-8000-000000000001';
select tests.login(:'w1_founder'::uuid);
select public.reopen_decision(d.id, 'altra', d.version) from public.decisions d
  where d.wedding_id = pg_temp.w() and d.key = 'location' \g /dev/null
select public.choose_option(o.decision_id, o.id, d.version, null)
  from public.decision_options o join public.decisions d on d.id = o.decision_id
  where o.id = 'e6000000-0000-4000-8000-000000000002' \g /dev/null
:su
select ok(not pg_temp.has('conferma-location-e-caparra'), 'the deposit is on another location than the chosen one');

-- ---------------------------------------------------------------- suppliers
insert into public.suppliers (id, wedding_id, name) values
  ('36000000-0000-4000-8000-000000000001', pg_temp.w(), 'Fornitore Prova');
insert into public.budget_items (id, wedding_id, category_id, description, status, agreed_cents) values
  ('16000000-0000-4000-8000-000000000002', pg_temp.w(), 'c6000000-0000-4000-8000-000000000002', 'Menu', 'agreed', 100);
select ok(not pg_temp.has('scegli-musica'), 'agreed without a supplier');
update public.budget_items set supplier_id = '36000000-0000-4000-8000-000000000001'
  where id = '16000000-0000-4000-8000-000000000002';
select ok(pg_temp.has('scegli-musica'), 'agreed with a supplier (category renamed by the couple, same key: BR6)');
insert into public.budget_items (id, wedding_id, category_id, description, status) values
  ('16000000-0000-4000-8000-000000000003', pg_temp.w(), 'c6000000-0000-4000-8000-000000000002', 'Torta', 'planned');
select ok(not pg_temp.has('scegli-musica'), 'one item still "Previsto" keeps it open');
update public.budget_items set status = 'cancelled' where id = '16000000-0000-4000-8000-000000000003';
select ok(pg_temp.has('scegli-musica'), 'cancelled items are ignored');
update public.budget_items set status = 'planned', deleted_at = now() where id = '16000000-0000-4000-8000-000000000003';
select ok(pg_temp.has('scegli-musica'), 'deleted items are ignored');
insert into public.budget_categories (id, wedding_id, name, default_key) values
  ('c6000000-0000-4000-8000-000000000007', pg_temp.w(), 'Catering', 'catering');
insert into public.budget_items (wedding_id, category_id, description, status, agreed_cents, supplier_id) values
  (pg_temp.w(), 'c6000000-0000-4000-8000-000000000007', 'Torta nuziale', 'agreed', 100, '36000000-0000-4000-8000-000000000001');
select ok(not pg_temp.has('scegli-catering'), 'catering is never proved: a cake agreed alone would close it');
-- a category can be deleted only when empty: nothing is left to prove the choice
insert into public.budget_categories (id, wedding_id, name, default_key) values
  ('c6000000-0000-4000-8000-000000000004', pg_temp.w(), 'Fiori', 'fiori-allestimento'),
  ('c6000000-0000-4000-8000-000000000005', pg_temp.w(), 'Fedi', 'fedi'),
  ('c6000000-0000-4000-8000-000000000006', pg_temp.w(), 'Mia', null);
insert into public.budget_items (wedding_id, category_id, description, status, agreed_cents, supplier_id)
  select pg_temp.w(), c.id, 'Voce ' || c.name, 'agreed', 100, '36000000-0000-4000-8000-000000000001'
  from public.budget_categories c
  where c.wedding_id = pg_temp.w() and c.name in ('Fiori', 'Fedi', 'Mia');
select ok(pg_temp.has('scegli-fiori-allestimento') and pg_temp.has('scegli-fedi'),
  'flowers and rings by their own category key');
update public.budget_items set agreed_cents = null, status = 'planned' where wedding_id = pg_temp.w() and description like 'Voce %';
select ok(not (pg_temp.has('scegli-fiori-allestimento') or pg_temp.has('scegli-fedi')),
  'back to "Previsto": open again');

-- ---------------------------------------------------------------- gifts
select ok(not pg_temp.has('apri-lista-nozze'), 'no gift yet');
insert into public.gift_items (id, wedding_id, kind, name) values
  ('46000000-0000-4000-8000-000000000001', pg_temp.w(), 'item', 'Tostapane');
select ok(pg_temp.has('apri-lista-nozze'), 'one gift, list shown by default (no settings row)');
insert into public.gift_settings (wedding_id, visible) values (pg_temp.w(), false);
select ok(not pg_temp.has('apri-lista-nozze'), 'list hidden from the guests');
update public.gift_settings set visible = true where wedding_id = pg_temp.w();
select ok(pg_temp.has('apri-lista-nozze'), 'shown again');
update public.gift_items set deleted_at = now() where id = '46000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('apri-lista-nozze'), 'no live gift');

-- ---------------------------------------------------------------- invitations, answers, tables
insert into public.guest_groups (id, wedding_id, name, rsvp_mode) values
  ('56000000-0000-4000-8000-000000000001', pg_temp.w(), 'Famiglia Prova', 'together');
insert into public.guests (wedding_id, first_name, group_id, party_only) values
  (pg_temp.w(), 'Ada', '56000000-0000-4000-8000-000000000001', false),
  (pg_temp.w(), 'Bea', '56000000-0000-4000-8000-000000000001', false),
  (pg_temp.w(), 'Ciro', null, false),
  (pg_temp.w(), 'Dino', null, true);
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values
  ('66000000-0000-4000-8000-000000000001', pg_temp.w(), '56000000-0000-4000-8000-000000000001', sha256('ad-1'));
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values
  ('66000000-0000-4000-8000-000000000002', pg_temp.w(), pg_temp.g('Ciro'), sha256('ad-2')),
  ('66000000-0000-4000-8000-000000000003', pg_temp.w(), pg_temp.g('Dino'), sha256('ad-3'));
-- chat or video: shared, with the mark of the same moment
update public.rsvp_links set shared_at = now(), invite_at = now(), invite_marks = array[now()]
  where id in ('66000000-0000-4000-8000-000000000001', '66000000-0000-4000-8000-000000000002');
select ok(not pg_temp.has('invia-partecipazioni'), 'one person (party only) not invited yet');
-- "Scarica il video" on a link of before: the mark is much later than the share
update public.rsvp_links set shared_at = now() - interval '2 days', invite_at = now(), invite_marks = array[now()]
  where id = '66000000-0000-4000-8000-000000000003';
select ok(not pg_temp.has('invia-partecipazioni'), 'a mark later than the share is a download, not a send');
-- an email that did not leave, then one whose outcome is not known, then one that left
insert into public.sent_invites (id, wedding_id, link_id, channel, event, sent_by, mark, style, palette, couple, phrase,
  message, service, status, reason, claimed_at, subject)
  values ('76000000-0000-4000-8000-000000000001', pg_temp.w(), '66000000-0000-4000-8000-000000000003', 'email',
    'wedding', :'w1_founder'::uuid, now(), 'fedi', 1, '{Uno,Due}', 'Ci sposiamo', 'Ciao', 'gmail', 'failed',
    'refused', now(), 'Invito');
select ok(not pg_temp.has('invia-partecipazioni'), 'a failed email does not count (BR4)');
update public.sent_invites set status = 'uncertain' where id = '76000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('invia-partecipazioni'), 'an email of unknown outcome does not count');
update public.sent_invites set status = 'sent', reason = null where id = '76000000-0000-4000-8000-000000000001';
select ok(pg_temp.has('invia-partecipazioni') and pg_temp.has('lista-invitati-preliminare'),
  'everybody invited (chat and email): both list tasks');
update public.rsvp_links set revoked_at = now() where id = '66000000-0000-4000-8000-000000000002';
select ok(not pg_temp.has('invia-partecipazioni'), 'a revoked link does not count');
update public.rsvp_links set revoked_at = null where id = '66000000-0000-4000-8000-000000000002';
-- the links expire after the wedding: the fact stays (BR4)
update public.weddings set applied_reference_date = date '2000-01-02' where id = pg_temp.w();
select ok(pg_temp.has('invia-partecipazioni'), 'expired links: still invited');
insert into public.guests (wedding_id, first_name) values (pg_temp.w(), 'Elia');
select ok(not pg_temp.has('lista-invitati-preliminare'), 'a new person without invitation reopens (BR3)');
delete from public.guests where id = pg_temp.g('Elia');
-- the group is divided: each one needs their own link
update public.guest_groups set rsvp_mode = 'separate' where id = '56000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('invia-partecipazioni'), 'the family link covers nobody once the group is divided');
update public.guest_groups set rsvp_mode = 'together' where id = '56000000-0000-4000-8000-000000000001';

select ok(not pg_temp.has('raccogli-conferme'), 'no answer yet');
insert into public.rsvp_responses (id, wedding_id, status)
  select pg_temp.g(n), pg_temp.w(), 'yes' from unnest(array['Ada', 'Bea', 'Dino']) n;
select ok(not pg_temp.has('raccogli-conferme'), 'one person has not answered');
insert into public.rsvp_responses (id, wedding_id, status) values (pg_temp.g('Ciro'), pg_temp.w(), 'no');
select ok(pg_temp.has('raccogli-conferme'), 'everybody answered, yes or no');

insert into public.guest_tables (id, wedding_id, name) values
  ('86000000-0000-4000-8000-000000000001', pg_temp.w(), 'Tavolo 1');
update public.guests set table_id = '86000000-0000-4000-8000-000000000001' where id = pg_temp.g('Ada');
select ok(not pg_temp.has('organizza-tavoli'), 'one person without a table');
update public.guests set table_id = '86000000-0000-4000-8000-000000000001' where id = pg_temp.g('Bea');
select ok(pg_temp.has('organizza-tavoli'), 'who said no and the party only need no table');
update public.guest_tables set deleted_at = now() where id = '86000000-0000-4000-8000-000000000001';
select ok(not pg_temp.has('organizza-tavoli'), 'a deleted table is not a seat');
update public.guest_tables set deleted_at = null where id = '86000000-0000-4000-8000-000000000001';
update public.guests set deleted_at = now() where id in (pg_temp.g('Ada'), pg_temp.g('Bea'));
select ok(not pg_temp.has('organizza-tavoli'), 'nobody left to seat: nothing is proved');
update public.guests set deleted_at = now() where id = pg_temp.g('Ciro');
select ok(pg_temp.has('invia-partecipazioni'), 'trashed people are out of the list');
update public.guests set deleted_at = now() where id = pg_temp.g('Dino');
select ok(not (pg_temp.has('invia-partecipazioni') or pg_temp.has('lista-invitati-preliminare')
  or pg_temp.has('raccogli-conferme') or pg_temp.has('organizza-tavoli')), 'empty list: none of the "everybody" facts');
update public.guests set deleted_at = null where wedding_id = pg_temp.w();

-- ---------------------------------------------------------------- auto_done_tasks
insert into public.tasks (id, wedding_id, title, source, template_key, template_version) values
  ('96000000-0000-4000-8000-000000000001', pg_temp.w(), 'Conferme', 'template', 'raccogli-conferme', 1),
  ('96000000-0000-4000-8000-000000000002', pg_temp.w(), 'Tavoli', 'template', 'organizza-tavoli', 1),
  ('96000000-0000-4000-8000-000000000003', pg_temp.w(), 'Rito', 'template', 'scegli-il-rito', 1),
  ('96000000-0000-4000-8000-000000000004', pg_temp.w(), 'Fedi', 'template', 'scegli-fedi', 1),
  ('96000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Rito altrui', 'template', 'scegli-il-rito', 1);
insert into public.tasks (id, wedding_id, title) values
  ('96000000-0000-4000-8000-000000000005', pg_temp.w(), 'Scritta da noi');
update public.weddings set rite = 'civile' where id in (pg_temp.w(), :'w2_wedding'::uuid);
create function pg_temp.closed(p_w uuid default null) returns text language sql as
  $$ select coalesce(string_agg(right(x::text, 1), '' order by x), '') from public.auto_done_tasks(p_w) x $$;

select tests.login(:'w1_founder'::uuid);
select is(pg_temp.closed(), '123', 'open template tasks with a true fact; no fact (4) and written by hand (5) stay open');
select is(pg_temp.closed(:'w2_wedding'::uuid), '123', 'a signed-in user gets their own wedding, the argument is ignored (AC8)');
update public.tasks set keep_open = true where id = '96000000-0000-4000-8000-000000000001';
select is(pg_temp.closed(), '23', '"Riapri": keep_open never closes again');
select is((select version from public.tasks where id = '96000000-0000-4000-8000-000000000001'), 2,
  'keep_open is versioned like any field');
update public.tasks set status = 'done' where id = '96000000-0000-4000-8000-000000000002';
update public.tasks set deleted_at = now() where id = '96000000-0000-4000-8000-000000000003';
select is(pg_temp.closed(), '', 'done by hand and deleted are not listed');
update public.tasks set deleted_at = null where id = '96000000-0000-4000-8000-000000000003';
select is(pg_temp.closed(), '3', 'a restored task follows the rules again (BR7)');
:su
select tests.login(:'w2_founder'::uuid);
select is(pg_temp.closed(), '9', 'the other wedding sees only its own');
:su
select tests.make_user('ad1.planner@example.test') as pl \gset
insert into public.memberships (wedding_id, user_id, role) values (pg_temp.w(), :'pl'::uuid, 'planner');
delete from private.role_permissions where role = 'planner' and area in ('tasks', 'guests', 'budget', 'gifts');
insert into private.role_permissions (role, area, action) values ('planner', 'tasks', 'read');
select tests.login(:'pl'::uuid);
select is(pg_temp.closed(), '3', 'read only on Percorso, nothing on Invitati, Soldi and Regali: same state');
:su
delete from private.role_permissions where role = 'planner' and area = 'tasks';
select tests.login(:'pl'::uuid);
select throws_ok('select public.auto_done_tasks()', '42501', 'forbidden', 'without tasks/read: refused');
:su
select tests.make_user('ad.nobody@example.test') as nobody \gset
select tests.login(:'nobody'::uuid);
select throws_ok(format('select public.auto_done_tasks(%L)', :'w1_wedding'), '42501', 'forbidden', 'no wedding: refused');
:su
select tests.login_anon();
select throws_ok('select public.auto_done_tasks()', '42501', null, 'anon cannot execute it');
:su
select tests.login_service();
select is(pg_temp.closed(current_setting('t.w')::uuid), '3', 'the secret key (daily job) passes the wedding');
select is(pg_temp.closed(), '', 'the secret key without a wedding gets nothing');
:su

select ok(not has_function_privilege('authenticated', 'private.task_facts(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.task_facts(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.record_reopened_tasks()', 'execute'),
  'the private functions are executable by nobody');
select ok(not has_table_privilege('authenticated', 'private.tasks_reopened_before', 'select')
  and not has_table_privilege('service_role', 'private.tasks_reopened_before', 'select'),
  'the list of the reopened tasks is reachable by nobody');

-- ---------------------------------------------------------------- reopened before the release
-- 6 reopened, 7 never touched, 8 reopened and marked again, and reopened then deleted (a)
insert into public.tasks (id, wedding_id, title, source, template_key, template_version) values
  ('96000000-0000-4000-8000-000000000006', pg_temp.w(), 'Budget', 'template', 'definisci-budget-iniziale', 1),
  ('96000000-0000-4000-8000-000000000007', pg_temp.w(), 'Lista', 'template', 'lista-invitati-preliminare', 1),
  ('96000000-0000-4000-8000-000000000008', pg_temp.w(), 'Invio', 'template', 'invia-partecipazioni', 1),
  ('96000000-0000-4000-8000-00000000000a', pg_temp.w(), 'Lista nozze', 'template', 'apri-lista-nozze', 1);
update public.tasks set status = 'done' where id in ('96000000-0000-4000-8000-000000000006',
  '96000000-0000-4000-8000-000000000008', '96000000-0000-4000-8000-00000000000a');
update public.tasks set status = 'todo' where id in ('96000000-0000-4000-8000-000000000006',
  '96000000-0000-4000-8000-000000000008', '96000000-0000-4000-8000-00000000000a');
update public.tasks set notes = 'dopo' where id = '96000000-0000-4000-8000-000000000006';
update public.tasks set status = 'done' where id = '96000000-0000-4000-8000-000000000008';
update public.tasks set deleted_at = now() where id = '96000000-0000-4000-8000-00000000000a';

create temp table before_rows as select id, to_jsonb(t) as row from public.tasks t where wedding_id = pg_temp.w();
select private.record_reopened_tasks() \g /dev/null
select private.record_reopened_tasks() \g /dev/null
select is(
  (select coalesce(string_agg(right(r.task_id::text, 1), '' order by r.task_id), '')
   from private.tasks_reopened_before r join public.tasks t on t.id = r.task_id where t.wedding_id = pg_temp.w()),
  '6a', 'the latest change done -> todo, also of a deleted task; never touched and marked again are not listed');
select is(
  (select count(*)::int from public.tasks t join before_rows b on b.id = t.id where to_jsonb(t) <> b.row), 0,
  'no row of tasks changes (AC5): no status, version or date');
select tests.login(:'w1_founder'::uuid);
update public.tasks set deleted_at = null where id = '96000000-0000-4000-8000-00000000000a';
:su
update public.gift_items set deleted_at = null where id = '46000000-0000-4000-8000-000000000001';
insert into public.budget_versions (wedding_id, total_cents) values (pg_temp.w(), 500);
select ok(pg_temp.has('definisci-budget-iniziale') and pg_temp.has('apri-lista-nozze'), 'their facts are true');
select tests.login(:'w1_founder'::uuid);
select ok(pg_temp.closed() !~ '[6a]', 'reopened before the release: stay open (BR1)');
select ok(pg_temp.closed() ~ '7', 'never touched: closed');
:su

select * from finish();
rollback;
