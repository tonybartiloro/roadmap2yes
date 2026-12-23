-- FEAT-2026-016 / T1 (R-15): gift reservations on the guests' page. Model (XOR, composite FK, unique indexes,
-- cascade, soft delete, BR9, audit), rsvp_page `gifts` block (AC12), rsvp_gift_choose outcomes and idempotency
-- (AC3-AC5, AC7, AC11, BR1-BR4, D4), limits (BR7, D10), races in sequence and guards (BR10), the couple's RPCs
-- (AC1, AC9, AC10), grants. The QA matrix is qa_gift_reservations_security. All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(215);

create function pg_temp.h(p text) returns bytea language sql as $$ select extensions.digest('gr-' || p, 'sha256') $$;
create function pg_temp.ik(p text) returns bytea language sql as $$ select extensions.digest('gr-ip-' || p, 'sha256') $$;
create function pg_temp.keys(p jsonb) returns text[] language sql as $$ select array_agg(k order by k) from jsonb_object_keys(p) k $$;
-- one action by a link (no IP key: the IP limiter is not what is tested here)
create function pg_temp.ch(p_tok text, p_item uuid, p_op text) returns jsonb language sql as
  $$ select public.rsvp_gift_choose(pg_temp.h(p_tok), null, p_item, p_op,
       coalesce((select i.kind from public.gift_items i where i.id = p_item), 'item')) $$;
create function pg_temp.oc(p_tok text, p_item uuid, p_op text) returns text language sql as
  $$ select pg_temp.ch(p_tok, p_item, p_op) ->> 'outcome' $$;
-- the state of one item for one link, as the page says it
create function pg_temp.stt(p_tok text, p_item uuid) returns text language sql as $$
  select e ->> 'state' from jsonb_array_elements(public.rsvp_page(pg_temp.h(p_tok), null) -> 'gifts' -> 'items') e
  where e ->> 'id' = p_item::text $$;
create function pg_temp.hits_reset() returns void language sql as $$
  delete from private.rsvp_attempts a using public.rsvp_links l
  where a.key_hash in (extensions.digest('gifts:' || l.id::text, 'sha256'), extensions.digest(l.id::text, 'sha256')) $$;
create function pg_temp.ans(p_id uuid, p_status text) returns jsonb language sql as
  $$ select jsonb_build_object('id', p_id, 'status', p_status) $$;

select * from tests.make_wedding('gr1') \gset w1_
select * from tests.make_wedding('gr2') \gset w2_
select * from tests.make_wedding('gr3') \gset w3_
select tests.make_user('gr.planner@example.test') as pl \gset
select tests.make_user('gr.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
update public.wedding_partners set first_name = 'Anna' where wedding_id = :'w1_wedding'::uuid and slot = 'A';

-- W1 recipients: GT together (Mario Verdi, Gigi, Neo), GS separate (Sara), GH together (Estraneo), GX (empty),
-- loose Lia and Tito. W2: one group.
insert into public.guest_groups (id, wedding_id, name, rsvp_mode) values
  ('f7000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'GT', 'together'),
  ('f7000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'GS', 'separate'),
  ('f7000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'GH', 'together'),
  ('f7000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'GX', 'together'),
  ('f7000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'G2', 'together');
insert into public.guests (id, wedding_id, first_name, last_name, group_id) values
  ('c7000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Mario', 'Verdi', 'f7000000-0000-4000-8000-000000000001'),
  ('c7000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Gigi', 'Verdi', 'f7000000-0000-4000-8000-000000000001'),
  ('c7000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Neo', null, 'f7000000-0000-4000-8000-000000000001'),
  ('c7000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'Sara', 'Bianchi', 'f7000000-0000-4000-8000-000000000002'),
  ('c7000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'Estraneo', 'Neri', 'f7000000-0000-4000-8000-000000000003'),
  ('c7000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'Lia', 'Neri', null),
  ('c7000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'Tito', 'Finto', null),
  ('c7000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Mario', 'Verdi', 'f7000000-0000-4000-8000-000000000009');
insert into public.rsvp_links (id, wedding_id, group_id, guest_id, revoked_at, token_hash) values
  ('d7000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'f7000000-0000-4000-8000-000000000001', null, null, pg_temp.h('gt')),
  ('d7000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, null, 'c7000000-0000-4000-8000-000000000004', null, pg_temp.h('sara')),
  ('d7000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, null, 'c7000000-0000-4000-8000-000000000006', null, pg_temp.h('lia')),
  ('d7000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'f7000000-0000-4000-8000-000000000003', null, null, pg_temp.h('gh')),
  ('d7000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, null, 'c7000000-0000-4000-8000-000000000005', now(), pg_temp.h('revoked')),
  ('d7000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, null, 'c7000000-0000-4000-8000-000000000001', null, pg_temp.h('dormant')),
  ('d7000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'f7000000-0000-4000-8000-000000000009', null, null, pg_temp.h('gt2'));

-- W1 items. 01 free gift (with a note and a URL), 02 promised, 03 received, 04 and 05 free, 06-0b for the limit,
-- 0c-0d free, 0e-0f/12 for the cascade, 10 fund with a goal and a contribution, 11 fund, 13 free, 20 deleted.
insert into public.gift_items (id, wedding_id, kind, name, url, amount_cents, notes, promised, promised_by) values
  ('e7000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'item', 'Frullatore', 'https://shop.example.test/frullatore', 12000, 'Nota Segreta Frull', false, null),
  ('e7000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'item', 'Aspirapolvere', null, 30000, null, true, 'Zio Finto'),
  ('e7000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'item', 'Bollitore', null, 0, null, false, null),
  ('e7000000-0000-4000-8000-000000000004', :'w1_wedding'::uuid, 'item', 'Servizio piatti', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000005', :'w1_wedding'::uuid, 'item', 'Lampada', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000006', :'w1_wedding'::uuid, 'item', 'L6', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000007', :'w1_wedding'::uuid, 'item', 'L7', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000008', :'w1_wedding'::uuid, 'item', 'L8', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000009', :'w1_wedding'::uuid, 'item', 'L9', null, null, null, false, null),
  ('e7000000-0000-4000-8000-00000000000a', :'w1_wedding'::uuid, 'item', 'La', null, null, null, false, null),
  ('e7000000-0000-4000-8000-00000000000b', :'w1_wedding'::uuid, 'item', 'Lb', null, null, null, false, null),
  ('e7000000-0000-4000-8000-00000000000c', :'w1_wedding'::uuid, 'item', 'Lc', null, null, null, false, null),
  ('e7000000-0000-4000-8000-00000000000d', :'w1_wedding'::uuid, 'item', 'Ld', null, null, null, false, null),
  ('e7000000-0000-4000-8000-00000000000e',:'w1_wedding'::uuid, 'item', 'Le', null, null, null, false, null),
  ('e7000000-0000-4000-8000-00000000000f', :'w1_wedding'::uuid, 'item', 'Lf', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000010', :'w1_wedding'::uuid, 'fund', 'Viaggio', null, 555000, 'Nota Segreta Quota', false, null),
  ('e7000000-0000-4000-8000-000000000011', :'w1_wedding'::uuid, 'fund', 'Cena', null, 100000, null, false, null),
  ('e7000000-0000-4000-8000-000000000012', :'w1_wedding'::uuid, 'fund', 'Lune', null, 100000, null, false, null),
  ('e7000000-0000-4000-8000-000000000013', :'w1_wedding'::uuid, 'item', 'L13', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000014', :'w1_wedding'::uuid, 'item', 'M14', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000015', :'w1_wedding'::uuid, 'item', 'M15', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000016', :'w1_wedding'::uuid, 'item', 'M16', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000017', :'w1_wedding'::uuid, 'item', 'M17', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000018', :'w1_wedding'::uuid, 'item', 'M18', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000019', :'w1_wedding'::uuid, 'item', 'M19', null, null, null, false, null),
  ('e7000000-0000-4000-8000-000000000020', :'w1_wedding'::uuid, 'item', 'Vecchio', null, 1, null, false, null),
  ('e7000000-0000-4000-8000-000000000030', :'w2_wedding'::uuid, 'item', 'Altrui', null, 100, null, false, null);
update public.gift_items set deleted_at = now() where id = 'e7000000-0000-4000-8000-000000000020';
insert into public.gifts_received (wedding_id, item_id, giver, received_on) values
  (:'w1_wedding'::uuid, 'e7000000-0000-4000-8000-000000000003', 'Zia Finta', '2027-01-01');
insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values
  (:'w1_wedding'::uuid, 'e7000000-0000-4000-8000-000000000010', 'Cugino Finto', 7100, '2027-01-01');

\set i01 'e7000000-0000-4000-8000-000000000001'
\set i02 'e7000000-0000-4000-8000-000000000002'
\set i03 'e7000000-0000-4000-8000-000000000003'
\set i04 'e7000000-0000-4000-8000-000000000004'
\set i05 'e7000000-0000-4000-8000-000000000005'
\set i06 'e7000000-0000-4000-8000-000000000006'
\set i07 'e7000000-0000-4000-8000-000000000007'
\set i08 'e7000000-0000-4000-8000-000000000008'
\set i09 'e7000000-0000-4000-8000-000000000009'
\set i0a 'e7000000-0000-4000-8000-00000000000a'
\set i0b 'e7000000-0000-4000-8000-00000000000b'
\set i0c 'e7000000-0000-4000-8000-00000000000c'
\set i0d 'e7000000-0000-4000-8000-00000000000d'
\set i0e 'e7000000-0000-4000-8000-00000000000e'
\set i0f 'e7000000-0000-4000-8000-00000000000f'
\set i10 'e7000000-0000-4000-8000-000000000010'
\set i11 'e7000000-0000-4000-8000-000000000011'
\set i12 'e7000000-0000-4000-8000-000000000012'
\set i13 'e7000000-0000-4000-8000-000000000013'
\set i20 'e7000000-0000-4000-8000-000000000020'
\set i30 'e7000000-0000-4000-8000-000000000030'
\set gGT 'f7000000-0000-4000-8000-000000000001'
\set gGS 'f7000000-0000-4000-8000-000000000002'
\set gGX 'f7000000-0000-4000-8000-000000000004'
\set gG2 'f7000000-0000-4000-8000-000000000009'
\set uMario 'c7000000-0000-4000-8000-000000000001'
\set uSara 'c7000000-0000-4000-8000-000000000004'
\set uEstraneo 'c7000000-0000-4000-8000-000000000005'
\set uLia 'c7000000-0000-4000-8000-000000000006'
\set uTito 'c7000000-0000-4000-8000-000000000007'
\set uMario2 'c7000000-0000-4000-8000-000000000009'

-- ===== Catalog: grants, definers, RLS, columns, audit =============================================
select tests.login_anon();
select throws_ok($$select public.rsvp_gift_choose(null, null, null, 'reserve', 'item')$$, '42501', null, 'anon: no EXECUTE on rsvp_gift_choose');
:su
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.rsvp_gift_choose(null, null, null, 'reserve', 'item')$$, '42501', null, 'a signed-in partner: no EXECUTE on rsvp_gift_choose');
:su
select tests.login_service();
select lives_ok($$select public.rsvp_gift_choose(extensions.digest('x', 'sha256'), null, null, 'reserve', 'item')$$, 'service_role: rsvp_gift_choose');
:su
select ok(not has_function_privilege('anon', 'public.rsvp_gift_choose(bytea,bytea,uuid,text,text,timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.gifts_set_visible(boolean)', 'execute')
  and not has_function_privilege('anon', 'public.gift_reservations_list()', 'execute')
  and not has_function_privilege('anon', 'public.gift_reservation_remove(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.gift_reservation_restore(uuid,uuid,uuid,uuid)', 'execute'), 'AC12: anon executes none of the five new functions');
select ok(has_function_privilege('authenticated', 'public.gifts_set_visible(boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.gift_reservations_list()', 'execute')
  and has_function_privilege('authenticated', 'public.gift_reservation_remove(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.gift_reservation_restore(uuid,uuid,uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.rsvp_gift_choose(bytea,bytea,uuid,text,text,timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.rsvp_gift_choose(bytea,bytea,uuid,text,text,timestamptz)', 'execute'),
  'the couple RPCs are for authenticated, rsvp_gift_choose for service_role only');
select ok(not has_function_privilege('anon', 'private.rsvp_link_target(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.rsvp_link_target(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.rsvp_gifts_json(uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.rsvp_hit_gifts(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.gift_items_guard_promised()', 'execute'), 'the private helpers and the new guard are not executable by API roles');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('rsvp_gift_choose', 'gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore')
  and p.prosecdef and 'search_path=pg_catalog, pg_temp' = any (p.proconfig)), 5, 'the five new functions are SECURITY DEFINER with a fixed search_path');
select is((select count(*)::int from pg_class c where c.oid in ('public.gift_settings'::regclass, 'public.gift_reservations'::regclass) and c.relrowsecurity), 2, 'RLS on both tables');
select is((select count(*)::int from pg_policies where tablename in ('gift_settings', 'gift_reservations') and cmd <> 'SELECT'), 0, 'AC12: the only policies are SELECT (no direct write)');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'public'
  and table_name in ('gift_settings', 'gift_reservations') and grantee = 'anon'), 0, 'AC12: anon has no grant on the two tables');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'public'
  and table_name in ('gift_settings', 'gift_reservations') and grantee = 'authenticated' and privilege_type <> 'SELECT'), 0, 'AC12: authenticated has only SELECT on the two tables');
select is((select count(*)::int from pg_indexes where tablename = 'gift_reservations'
  and indexname in ('gift_reservations_one_per_item', 'gift_reservations_item_group', 'gift_reservations_item_guest')), 3, 'BR1: the three unique indexes exist');
select is((select array_agg(a.attname::text order by a.attname::text) from pg_attribute a
  where a.attrelid = 'public.gift_reservations'::regclass and a.attnum > 0 and not a.attisdropped),
  array['created_at', 'created_by', 'group_id', 'guest_id', 'id', 'item_id', 'kind', 'split_id', 'wedding_id']::text[],
  'gift_reservations: ids and dates only, no personal column, no version (BR9, AC13)');
select is((select array_agg(a.attname::text order by a.attname::text) from pg_attribute a
  where a.attrelid = 'public.gift_settings'::regclass and a.attnum > 0 and not a.attisdropped),
  array['created_at', 'created_by', 'updated_at', 'updated_by', 'version', 'visible', 'wedding_id']::text[], 'gift_settings: the structural columns');
select is((select count(*)::int from pg_trigger t where t.tgrelid in ('public.gift_settings'::regclass, 'public.gift_reservations'::regclass)
  and t.tgname like '%\_audit' and length(t.tgargs) = 0), 2, 'AC13: both audit triggers exclude no column (no personal data)');

-- ===== Model ======================================================================================
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind) values (%L, %L, 'item')$$, :'w1_wedding', :'i04'),
  '23514', null, 'a reservation with no recipient is refused (XOR)');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id, guest_id) values (%L, %L, 'item', %L, %L)$$, :'w1_wedding', :'i04', :'gGT', :'uLia'),
  '23514', null, 'a reservation with two recipients is refused (XOR)');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (%L, %L, 'item', %L)$$, :'w1_wedding', :'i30', :'gGT'),
  '23503', null, 'an item of another wedding is refused (composite FK)');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (%L, %L, 'fund', %L)$$, :'w1_wedding', :'i04', :'gGT'),
  '23503', null, 'a kind that is not the kind of the item is refused (composite FK, ARC-7)');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (%L, %L, 'item', %L)$$, :'w1_wedding', :'i04', :'gG2'),
  '23503', null, 'a group of another wedding is refused (composite FK)');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, guest_id) values (%L, %L, 'item', %L)$$, :'w1_wedding', :'i04', :'uMario2'),
  '23503', null, 'a person of another wedding is refused (composite FK)');
select lives_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (%L, %L, 'item', %L)$$, :'w1_wedding', :'i04', :'gGT'),
  'a group reserves a Regalo');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, guest_id) values (%L, %L, 'item', %L)$$, :'w1_wedding', :'i04', :'uLia'),
  '23505', null, 'BR1: a Regalo has at most one reservation, whoever the recipient');
select lives_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (%L, %L, 'fund', %L)$$, :'w1_wedding', :'i11', :'gGT'),
  'a group joins a Quota');
select lives_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, guest_id) values (%L, %L, 'fund', %L)$$, :'w1_wedding', :'i11', :'uLia'),
  'BR1: more recipients on the same Quota');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (%L, %L, 'fund', %L)$$, :'w1_wedding', :'i11', :'gGT'),
  '23505', null, 'BR1: one participation per recipient and Quota');
select throws_ok(format($$insert into public.gift_reservations (wedding_id, item_id, kind, guest_id) values (%L, %L, 'fund', %L)$$, :'w1_wedding', :'i11', :'uLia'),
  '23505', null, 'BR1: ...also for a person');
select is((select created_by from public.gift_reservations where item_id = :'i04'::uuid), null, 'a row written outside the couple has no author');
delete from public.gift_reservations where item_id in (:'i04'::uuid, :'i11'::uuid);
select is((select count(*)::int from public.gift_reservations), 0, 'fixture rows removed');

-- ===== rsvp_page: the `gifts` block (AC1, AC12) =====================================================
select pg_temp.hits_reset();
select ok(public.rsvp_page(pg_temp.h('gt'), null) ? 'gifts', 'QA-8: a wedding without a gift_settings row: the key `gifts` is there...');
select is(jsonb_typeof(public.rsvp_page(pg_temp.h('gt'), null) -> 'gifts'), 'object', '...and carries the list: no row = visible (on for everybody until the couple turns it off)');
insert into public.gift_settings (wedding_id, visible) values (:'w1_wedding'::uuid, false), (:'w2_wedding'::uuid, true);
select is(jsonb_typeof(public.rsvp_page(pg_temp.h('gt'), null) -> 'gifts'), 'null', 'AC1: switch off: gifts null, though the items exist');
update public.gift_items set deleted_at = now() where id = :'i30'::uuid;
select is(jsonb_typeof(public.rsvp_page(pg_temp.h('gt2'), null) -> 'gifts'), 'null', 'AC2: switch on but only deleted items: gifts null');
update public.gift_settings set visible = true where wedding_id = :'w1_wedding'::uuid;
select public.rsvp_page(pg_temp.h('gt'), null) as pg \gset a_
select is(pg_temp.keys(:'a_pg'::jsonb -> 'gifts'), array['items', 'limit_reached']::text[], 'AC12: the block has EXACTLY items and limit_reached');
select is(pg_temp.keys(:'a_pg'::jsonb -> 'gifts' -> 'items' -> 0), array['id', 'kind', 'name', 'price_cents', 'state', 'url']::text[], 'AC12: each item has EXACTLY these six keys');
select is((select array_agg(e ->> 'id' order by o) from jsonb_array_elements(:'a_pg'::jsonb -> 'gifts' -> 'items') with ordinality x (e, o)),
  (select array_agg(i.id::text order by i.created_at, i.id) from public.gift_items i where i.wedding_id = :'w1_wedding'::uuid and i.deleted_at is null),
  'items in the order of the couple (created_at, id), deleted ones left out');
select is(jsonb_array_length(:'a_pg'::jsonb -> 'gifts' -> 'items'), (select count(*)::int from public.gift_items where wedding_id = :'w1_wedding'::uuid and deleted_at is null), 'every live item, no other');
select is((select count(*)::int from jsonb_array_elements(:'a_pg'::jsonb -> 'gifts' -> 'items') e where e ->> 'name' = 'Vecchio'), 0, 'AC12: a deleted item is not there');
select is((select (e -> 'price_cents')::text from jsonb_array_elements(:'a_pg'::jsonb -> 'gifts' -> 'items') e where e ->> 'name' = 'Frullatore'), '12000', 'D1: the price of a Regalo');
select is((select (e -> 'price_cents')::text from jsonb_array_elements(:'a_pg'::jsonb -> 'gifts' -> 'items') e where e ->> 'name' = 'Viaggio'), 'null', 'D1: never the goal of a Quota');
select is((select (e -> 'price_cents')::text from jsonb_array_elements(:'a_pg'::jsonb -> 'gifts' -> 'items') e where e ->> 'name' = 'Bollitore'), '0', 'P6: a price of 0 is passed as is (the page does not show it)');
select is(pg_temp.stt('gt', :'i01'::uuid), 'available', 'a free Regalo is available');
select is(pg_temp.stt('gt', :'i02'::uuid), 'taken', 'D3: promised by the couple = taken');
select is(pg_temp.stt('gt', :'i03'::uuid), 'taken', 'D3: received = taken');
select is(pg_temp.stt('gt', :'i10'::uuid), 'open', 'a Quota is open');
select is((:'a_pg'::jsonb -> 'gifts' ->> 'limit_reached'), 'false', 'no choice: limit not reached');
select is(:'a_pg'::jsonb -> 'gifts' ->> 'items' ~* 'Nota Segreta|Zio Finto|Zia Finta|Cugino Finto|555000|7100|promised|notes|received|giver|goal', false,
  'AC12: no note, "promised by", received gift, goal or amount of a contribution in the block');
select is((:'a_pg'::jsonb -> 'gifts')::text ~* 'GT|GS|GH|Lia|Sara|Mario|Verdi|Tito|Anna', false, 'AC12: no name of a recipient or of the couple in the block');
select is(public.rsvp_page(pg_temp.h('revoked'), null), '{"ok": false}'::jsonb, 'QA-2: the neutral answer stays exactly {ok:false}, without gifts');
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('sara'), null) -> 'gifts'), array['items', 'limit_reached']::text[], 'a personal link gets the same block');

-- ===== rsvp_gift_choose: outcomes and idempotency (AC3-AC5, BR1-BR4) =================================
select pg_temp.hits_reset();
select is(pg_temp.oc('gt', :'i01'::uuid, 'reserve'), 'reserved', 'AC3: "Lo regalo io" -> reserved');
select is(pg_temp.stt('gt', :'i01'::uuid), 'mine', 'AC3: for the recipient it is "Lo regali tu"');
select is(pg_temp.stt('lia', :'i01'::uuid) || ':' || pg_temp.stt('gh', :'i01'::uuid), 'taken:taken', 'AC3: for every other link it is "Già preso"');
select is(pg_temp.keys(pg_temp.ch('gt', :'i01'::uuid, 'reserve')), array['gifts', 'ok', 'outcome']::text[], 'the answer is exactly ok, outcome and the updated block');
select is(pg_temp.oc('gt', :'i01'::uuid, 'reserve'), 'already_mine', 'AC3: reserving again is "già tuo", never an error');
select is(pg_temp.oc('gh', :'i01'::uuid, 'reserve'), 'taken', 'AC3: another recipient gets taken');
select is(pg_temp.ch('gh', :'i01'::uuid, 'reserve') -> 'gifts', public.rsvp_page(pg_temp.h('gh'), null) -> 'gifts', 'AC3: the answer carries the same block as the page (section updated even without JS)');
select is(pg_temp.oc('gh', :'i01'::uuid, 'cancel'), 'already_free', 'AC3: cancelling a choice that is not yours is idempotent');
select is((select count(*)::int from public.gift_reservations where item_id = :'i01'::uuid and group_id = :'gGT'::uuid), 1, '...and does not touch the choice of the owner');
select is((select version from public.gift_items where id = :'i01'::uuid), 1, 'BR9: reserving does not change the version of the item');
select is(pg_temp.oc('gt', :'i01'::uuid, 'cancel'), 'cancelled', 'AC3: "Non lo regalo più" -> cancelled');
select is(pg_temp.oc('gt', :'i01'::uuid, 'cancel'), 'already_free', 'AC3: ...and again: already_free');
select is(pg_temp.stt('gh', :'i01'::uuid), 'available', 'AC3: available again for everybody');
select is((select version from public.gift_items where id = :'i01'::uuid), 1, 'BR9: cancelling does not change the version either');
select is(pg_temp.oc('lia', :'i02'::uuid, 'reserve'), 'taken', 'AC5: a promised Regalo cannot be reserved');
select is(pg_temp.oc('lia', :'i03'::uuid, 'reserve'), 'taken', 'AC5: a received Regalo cannot be reserved');
select is(pg_temp.oc('gt', :'i01'::uuid, 'reserve'), 'reserved', 'gt reserves again (kept for the couple tests)');
select is(pg_temp.stt('lia', :'i02'::uuid) || pg_temp.stt('lia', :'i03'::uuid) || pg_temp.stt('lia', :'i01'::uuid), 'takentakentaken', 'D3: promised, received and reserved by others are one and the same state');
-- BR3: received on a reserved Regalo
select is(pg_temp.oc('gt', :'i04'::uuid, 'reserve'), 'reserved', 'BR3: gt reserves i04');
insert into public.gifts_received (id, wedding_id, item_id, giver, received_on)
  values ('b7000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, :'i04'::uuid, 'Zia Finta', '2027-01-01');
select is(pg_temp.stt('gt', :'i04'::uuid) || ':' || pg_temp.stt('lia', :'i04'::uuid), 'mine:taken', 'BR3/BR10: reservation first, then received: both stay (mine for the owner, taken for the others)');
select is(pg_temp.oc('gt', :'i04'::uuid, 'cancel'), 'cancelled', 'BR3: the owner can still cancel');
select is(pg_temp.stt('lia', :'i04'::uuid), 'taken', 'BR3: ...and the item stays taken for the others, because received');
update public.gifts_received set deleted_at = now() where id = 'b7000000-0000-4000-8000-000000000001';
select is(pg_temp.stt('lia', :'i04'::uuid), 'available', 'BR3: deleting the received gift brings the item back');
-- BR10: received first
insert into public.gifts_received (id, wedding_id, item_id, giver, received_on)
  values ('b7000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, :'i05'::uuid, 'Zia Finta', '2027-01-01');
select is(pg_temp.oc('gh', :'i05'::uuid, 'reserve'), 'taken', 'BR10: received first: the reservation is refused (taken)');
update public.gifts_received set deleted_at = now() where id = 'b7000000-0000-4000-8000-000000000002';
select is(pg_temp.oc('gh', :'i05'::uuid, 'reserve') || ':' || pg_temp.oc('gh', :'i05'::uuid, 'cancel'), 'reserved:cancelled', 'BR3: with the received gift deleted it can be reserved');
-- Quote
select is(pg_temp.oc('gt', :'i10'::uuid, 'reserve'), 'joined', 'AC4: "Partecipo alla quota" -> joined');
select is(pg_temp.oc('gt', :'i10'::uuid, 'reserve'), 'already_joined', 'AC4: again: already_joined');
select is(pg_temp.oc('lia', :'i10'::uuid, 'reserve'), 'joined', 'AC4: more recipients on the same Quota');
select is(pg_temp.stt('gt', :'i10'::uuid) || ':' || pg_temp.stt('gh', :'i10'::uuid), 'joined:open', 'AC4: joined for the recipient; open for a third one (nobody sees others)');
select is(pg_temp.ch('gt', :'i10'::uuid, 'reserve') -> 'gifts' @> '{"items": [{"kind": "fund", "price_cents": null}]}', true, 'AC4: a Quota never has a price in the answer');
select is(pg_temp.oc('gt', :'i10'::uuid, 'cancel'), 'left', 'AC4: "Non partecipo più" -> left');
select is(pg_temp.oc('gt', :'i10'::uuid, 'cancel'), 'already_left', 'AC4: again: already_left');
select is((select count(*)::int from public.gift_reservations where item_id = :'i10'::uuid), 1, 'AC4: the other participation stays');
-- gone, off, invalid input
select is(pg_temp.oc('gt', :'i20'::uuid, 'reserve'), 'gone', 'BR4: a deleted item: gone');
update public.gift_items set deleted_at = null where id = :'i30'::uuid;
select is(pg_temp.oc('gt', :'i30'::uuid, 'reserve'), 'gone', 'AC12: an item of another wedding: gone (never "taken", never an error)');
select is(pg_temp.oc('gt', gen_random_uuid(), 'reserve'), 'gone', 'BR4: an id that does not exist: gone');
select isnt(pg_temp.ch('gt', :'i20'::uuid, 'reserve') -> 'gifts', null, 'BR4: gone carries the updated block (the section refreshes)');
update public.gift_settings set visible = false where wedding_id = :'w2_wedding'::uuid;
select is(pg_temp.ch('gt2', :'i30'::uuid, 'reserve'), '{"ok": true, "outcome": "list_off", "gifts": null}'::jsonb, 'BR4: switch off: list_off, nothing saved');
select is((select count(*)::int from public.gift_reservations where wedding_id = :'w2_wedding'::uuid), 0, 'AC1: ...and no row written');
select throws_ok($$select public.rsvp_gift_choose(extensions.digest('gr-gt', 'sha256'), null, gen_random_uuid(), 'toggle', 'item')$$, 'P0001', 'invalid_choice', 'an unknown operation: invalid_choice');
select throws_ok($$select public.rsvp_gift_choose(extensions.digest('gr-gt', 'sha256'), null, null, 'reserve', 'item')$$, 'P0001', 'invalid_choice', 'no item: invalid_choice');
select throws_ok($$select public.rsvp_gift_choose(extensions.digest('gr-gt', 'sha256'), null, gen_random_uuid(), null, 'item')$$, 'P0001', 'invalid_choice', 'no operation: invalid_choice');
select throws_ok($$select public.rsvp_gift_choose(extensions.digest('gr-gt', 'sha256'), null, gen_random_uuid(), 'reserve', 'bundle')$$, 'P0001', 'invalid_choice', 'an unknown kind: invalid_choice');
select throws_ok($$select public.rsvp_gift_choose(extensions.digest('gr-gt', 'sha256'), null, gen_random_uuid(), 'reserve', null)$$, 'P0001', 'invalid_choice', 'no kind: invalid_choice');
select throws_ok($$select public.rsvp_gift_choose(extensions.digest('gr-gt', 'sha256'), '\x0011', gen_random_uuid(), 'reserve', 'item')$$, 'P0001', 'invalid_key', 'a wrong IP key length: invalid_key');
-- AC6: the page showed the other kind (the couple changed it meanwhile): nothing is written, `gone`
select is(public.rsvp_gift_choose(pg_temp.h('gt'), null, :'i0d'::uuid, 'reserve', 'fund') ->> 'outcome', 'gone', 'AC6: the page showed a Quota, the item is a Regalo: gone');
select is(public.rsvp_gift_choose(pg_temp.h('gt'), null, :'i11'::uuid, 'reserve', 'item') ->> 'outcome', 'gone', 'AC6: the page showed a Regalo, the item is a Quota: gone, not a silent participation');
select is(public.rsvp_gift_choose(pg_temp.h('gt'), null, :'i11'::uuid, 'cancel', 'item') ->> 'outcome', 'gone', 'AC6: cancel with the wrong kind: gone');
select is((select count(*)::int from public.gift_reservations where group_id = :'gGT'::uuid and item_id in (:'i0d'::uuid, :'i11'::uuid)), 0, 'AC6: and nothing was written');
-- a link that does not work
select is(public.rsvp_gift_choose(pg_temp.h('revoked'), pg_temp.ik('bx'), :'i01'::uuid, 'reserve', 'item'), '{"ok": false}'::jsonb, 'AC7: revoked link: the neutral answer');
select is(public.rsvp_gift_choose(pg_temp.h('nope'), pg_temp.ik('bx'), :'i01'::uuid, 'reserve', 'item'), '{"ok": false}'::jsonb, 'AC7: unknown link: the neutral answer');
select is(public.rsvp_gift_choose(pg_temp.h('dormant'), pg_temp.ik('bx'), :'i01'::uuid, 'reserve', 'item'), '{"ok": false}'::jsonb, 'AC7: a person who is not a recipient: the neutral answer');
select is((select failed_count from private.rsvp_attempts where key_hash = pg_temp.ik('bx')), 3, 'AC7: each of them is a hit on the IP key');
select is((select count(*)::int from public.gift_reservations where guest_id in (:'uEstraneo'::uuid, :'uMario'::uuid)), 0, 'AC7: and nothing was saved');
select is(public.rsvp_gift_choose(null, null, :'i01'::uuid, 'reserve', 'item'), '{"ok": false}'::jsonb, 'a null token: the neutral answer');

-- ===== D4: closed answers, "No", new link, dormant link (AC2, AC11) ==================================
insert into public.rsvp_settings (wedding_id, responses_until) values (:'w1_wedding'::uuid, date '2020-01-01');
insert into public.rsvp_responses (id, wedding_id, status) values (:'uSara'::uuid, :'w1_wedding'::uuid, 'no');
select is(public.rsvp_page(pg_temp.h('gh'), null) -> 'deadline' ->> 'closed', 'true', 'D4: the answers are closed...');
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('gh'), null) -> 'gifts'), array['items', 'limit_reached']::text[], 'D4: ...and the list is still there');
select is(pg_temp.oc('sara', :'i13'::uuid, 'reserve'), 'reserved', 'D4/PO-1: closed, and the only answer is "No": the reservation works');
select is(pg_temp.stt('sara', :'i13'::uuid), 'mine', 'PO-1: ...and is shown');
delete from public.rsvp_settings where wedding_id = :'w1_wedding'::uuid;
update public.rsvp_links set revoked_at = now() where id = 'd7000000-0000-4000-8000-000000000001';
insert into public.rsvp_links (id, wedding_id, group_id, token_hash)
  values ('d7000000-0000-4000-8000-00000000000a', :'w1_wedding'::uuid, :'gGT'::uuid, pg_temp.h('gtn'));
select is(public.rsvp_page(pg_temp.h('gt'), null), '{"ok": false}'::jsonb, 'AC11: the old link is dead (neutral)');
select is(pg_temp.stt('gtn', :'i01'::uuid), 'mine', 'AC11: "Nuovo link": the new link finds the choice (it belongs to the recipient)');
select is(pg_temp.oc('gtn', :'i01'::uuid, 'reserve'), 'already_mine', 'AC11: ...and it is theirs to keep or cancel');
update public.guest_groups set deleted_at = now() where id = :'gGT'::uuid;
select is(public.rsvp_page(pg_temp.h('gtn'), null), '{"ok": false}'::jsonb, 'AC11: the group is deleted: the link does not work');
select is((select count(*)::int from public.gift_reservations where group_id = :'gGT'::uuid), 1, 'AC11: ...and the choice stays (soft delete)');
update public.guest_groups set deleted_at = null where id = :'gGT'::uuid;
select is(pg_temp.stt('gtn', :'i01'::uuid), 'mine', 'PO-2: the dormant link works again and finds the choice');

-- ===== Limit of 5 (AC7, BR7) =======================================================================
select pg_temp.hits_reset();
select is(pg_temp.oc('lia', :'i06'::uuid, 'reserve'), 'reserved', '1st Regalo');
select is(pg_temp.oc('lia', :'i07'::uuid, 'reserve'), 'reserved', '2nd Regalo');
select is(pg_temp.oc('lia', :'i08'::uuid, 'reserve'), 'reserved', '3rd Regalo');
select is(pg_temp.oc('lia', :'i09'::uuid, 'reserve'), 'reserved', '4th Regalo');
select is(pg_temp.ch('lia', :'i0a'::uuid, 'reserve') -> 'gifts' ->> 'limit_reached', 'true', 'AC7: the 5th is saved and the answer says limit_reached');
select is(pg_temp.oc('lia', :'i0b'::uuid, 'reserve'), 'limit', 'AC7/D5: the 6th is refused: limit');
select is(pg_temp.stt('lia', :'i0b'::uuid), 'available', 'AC7: ...and the item stays available (it is the limit, not "taken")');
select is(pg_temp.oc('lia', :'i11'::uuid, 'reserve'), 'joined', 'D5: Quote are outside the limit');
select is(pg_temp.oc('lia', :'i06'::uuid, 'cancel'), 'cancelled', 'cancel one');
select is(public.rsvp_page(pg_temp.h('lia'), null) -> 'gifts' ->> 'limit_reached', 'false', 'AC7: below the limit again');
select is(pg_temp.oc('lia', :'i0b'::uuid, 'reserve'), 'reserved', 'and the 5th again');
select tests.login(:'w1_founder'::uuid);
select lives_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i0c', :'uLia'), 'BR7: the couple can restore a 6th choice (no limit for them)');
:su
select is((select count(*)::int from public.gift_reservations where guest_id = :'uLia'::uuid and kind = 'item'), 6, 'BR7: the recipient holds 6');
select is(public.rsvp_page(pg_temp.h('lia'), null) -> 'gifts' ->> 'limit_reached', 'true', 'BR7: limit_reached with more than 5');
select is(pg_temp.oc('lia', :'i06'::uuid, 'reserve'), 'limit', 'BR7: and a new one is refused');

-- A deleted item stops counting toward the limit (BR7)
select pg_temp.hits_reset();
select is((select count(*)::int from generate_series(14, 18) n, lateral (select pg_temp.oc('gh', ('e7000000-0000-4000-8000-0000000000' || n)::uuid, case when n > 0 then 'reserve' end) o) x where x.o = 'reserved'), 5, 'BR7: gh reserves five Regali');
select is(pg_temp.oc('gh', :'i0d'::uuid, 'reserve'), 'limit', 'BR7: the 6th is refused');
update public.gift_items set deleted_at = now() where id = 'e7000000-0000-4000-8000-000000000014';
select is(pg_temp.oc('gh', :'i0d'::uuid, 'reserve'), 'reserved', 'BR7: a deleted item no longer counts: the 6th is saved');
delete from public.gift_reservations where group_id = 'f7000000-0000-4000-8000-000000000003';

-- ===== Rate limit of the list (D10, AC7) ===========================================================
select pg_temp.hits_reset();
select is((select count(*)::int from generate_series(1, 20) i,
  lateral (select pg_temp.ch('gh', :'i01'::uuid, case when i > 0 then 'cancel' end) r) x where x.r ->> 'outcome' = 'already_free'), 20, 'D10: 20 actions on a link are accepted');
select is(pg_temp.ch('gh', :'i01'::uuid, 'cancel') ->> 'blocked', 'true', 'D10: the 21st is blocked');
select ok((pg_temp.ch('gh', :'i01'::uuid, 'cancel') ->> 'retry_after_seconds')::int between 1 and 900, 'D10: with the seconds to wait (15 minutes at most)');
select is(public.rsvp_submit(pg_temp.h('gh'), null, jsonb_build_array(pg_temp.ans(:'uEstraneo'::uuid, 'yes'))) ->> 'ok', 'true', 'D10: the answers on the same link still go through');
select is(pg_temp.oc('sara', :'i13'::uuid, 'reserve'), 'already_mine', 'D10: another link is not affected');
select pg_temp.hits_reset();
select is((select count(*)::int from generate_series(1, 20) i,
  lateral (select public.rsvp_submit(pg_temp.h('gh'), null, jsonb_build_array(pg_temp.ans(:'uEstraneo'::uuid, case when i > 0 then 'yes' end))) r) x where x.r ->> 'ok' = 'true'), 20, 'D10: 20 submits on a link are accepted');
select is(public.rsvp_submit(pg_temp.h('gh'), null, jsonb_build_array(pg_temp.ans(:'uEstraneo'::uuid, 'yes'))) ->> 'blocked', 'true', 'D10: the 21st submit is blocked');
select is(pg_temp.oc('gh', :'i01'::uuid, 'cancel'), 'already_free', 'D10: ...and the list on the same link still works');
select pg_temp.hits_reset();

-- ===== Guards and races in sequence (BR10, AC10) ====================================================
select is(pg_temp.oc('gtn', :'i04'::uuid, 'reserve'), 'reserved', 'gtn reserves i04');
select throws_ok(format($$update public.gift_items set promised = true where id = %L$$, :'i04'), 'P0001', 'item_reserved', 'BR10: "Segna promesso" on a reserved Regalo: item_reserved');
select is((select promised from public.gift_items where id = :'i04'::uuid), false, 'BR10: ...and nothing changed');
update public.gift_items set promised = true, promised_by = 'Nonna Finta' where id = :'i05'::uuid;
select is(pg_temp.oc('gh', :'i05'::uuid, 'reserve'), 'taken', 'BR10: promised first: the reservation is refused');
update public.gift_items set promised = false, promised_by = null where id = :'i05'::uuid;
select throws_ok(format($$update public.gift_items set kind = 'fund' where id = %L$$, :'i04'), 'P0001', 'kind_locked', 'BR10: a Regalo with a reservation cannot become a Quota');
select throws_ok(format($$update public.gift_items set kind = 'item' where id = %L$$, :'i11'), 'P0001', 'kind_locked', 'BR10: a Quota with a participation cannot become a Regalo');
select lives_ok(format($$update public.gift_items set kind = 'item', name = 'Servizio piatti' where id = %L$$, :'i04'), 'BR10: writing the same kind is not a change');
select lives_ok(format($$update public.gift_items set name = 'Servizio da tavola', url = null, notes = 'x', amount_cents = 5 where id = %L$$, :'i04'), 'AC10: name, link, price and notes can change with a reservation');
select is(pg_temp.stt('gtn', :'i04'::uuid), 'mine', 'AC10: ...and the choice is untouched');
select is(pg_temp.oc('gtn', :'i04'::uuid, 'cancel'), 'cancelled', 'gtn cancels i04');
select lives_ok(format($$update public.gift_items set kind = 'fund' where id = %L$$, :'i04'), 'BR10: without choices the kind can change');
update public.gift_items set kind = 'item' where id = :'i04'::uuid;
select is(pg_temp.oc('gtn', :'i04'::uuid, 'reserve'), 'reserved', 'gtn reserves i04 again');
update public.gift_items set deleted_at = now() where id = :'i04'::uuid;
select is((select count(*)::int from public.gift_reservations where item_id = :'i04'::uuid), 1, 'BR10/AC10: deleting the item keeps the choice (hidden with it)');
select is(pg_temp.oc('gtn', :'i04'::uuid, 'reserve'), 'gone', 'BR10: deleted first: gone');
select is(pg_temp.stt('gtn', :'i04'::uuid), null, 'AC10: it is gone from the page');
update public.gift_items set deleted_at = null where id = :'i04'::uuid;
select is(pg_temp.stt('gtn', :'i04'::uuid), 'mine', 'AC10: restoring the item brings the choice back');

-- ===== The couple's RPCs (AC1, AC8-AC11) ============================================================
select tests.login(:'w3_founder'::uuid);
select is(public.gifts_set_visible(true), '{"visible": true}'::jsonb, 'AC1: switch on');
select is((select visible::text || ':' || version from public.gift_settings where wedding_id = :'w3_wedding'::uuid), 'true:1', 'AC1: the row is created');
select is(public.gifts_set_visible(true), '{"visible": true}'::jsonb, 'AC1: the same value again');
select is((select version from public.gift_settings where wedding_id = :'w3_wedding'::uuid), 1, 'AC1: ...writes nothing (idempotent)');
select is(public.gifts_set_visible(false), '{"visible": false}'::jsonb, 'AC1: switch off (also the undo of the switch on)');
select is((select visible::text || ':' || version from public.gift_settings where wedding_id = :'w3_wedding'::uuid), 'false:2', 'AC1: the row is updated');
select throws_ok($$select public.gifts_set_visible(null)$$, 'P0001', 'invalid_value', 'a null value is refused');
:su
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.gift_settings where wedding_id = :'w3_wedding'::uuid), 0, 'another wedding does not read the settings');
select is((select count(*)::int from public.gift_reservations_list()), 0, 'another wedding: its own list is empty (not W1''s)');
:su
select is((select count(*)::int from public.audit_log where table_name = 'gift_settings' and wedding_id = :'w3_wedding'::uuid and actor_id = :'w3_founder'::uuid), 2, 'AC13: the switch is audited, with the author');
-- permissions: planner with gifts/read only
delete from private.role_permissions where role = 'planner' and area in ('gifts', 'guests');
insert into private.role_permissions (role, area, action) values ('planner', 'gifts', 'read');
select tests.login(:'pl'::uuid);
select throws_ok($$select public.gifts_set_visible(true)$$, '42501', null, 'read only: no switch');
select throws_ok(format($$select public.gift_reservation_remove(%L)$$, gen_random_uuid()), '42501', null, 'read only: no removal');
select throws_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i0d', :'uLia'), '42501', null, 'read only: no restore');
select ok((select count(*) > 0 and bool_and(label is null and active is null) from public.gift_reservations_list()), 'P3: without guests/read the list has no name and no "active"');
:su
select tests.login(:'st'::uuid);
select throws_ok($$select * from public.gift_reservations_list()$$, '42501', null, 'no membership: no list');
select throws_ok($$select public.gifts_set_visible(true)$$, '42501', null, 'no membership: no switch');
:su
insert into private.role_permissions (role, area, action) values ('planner', 'gifts', 'write');
select tests.login(:'pl'::uuid);
select is(public.gifts_set_visible(true), '{"visible": true}'::jsonb, 'with gifts/write the planner can use the switch...');
select ok((select count(*) > 0 and bool_and(label is null) from public.gift_reservations_list()), 'P3: ...but still sees no name without guests/read');
:su
select tests.login(:'w1_founder'::uuid);
select is((select array_agg(distinct k order by k) from (select jsonb_object_keys(to_jsonb(r)) k from public.gift_reservations_list() r) x),
  array['active', 'created_at', 'group_id', 'guest_id', 'id', 'item_id', 'kind', 'label', 'split_id']::text[], 'AC8: the columns of the list');
select is((select label from public.gift_reservations_list() where group_id = :'gGT'::uuid limit 1), 'GT', 'BR6: the name of the group');
select is((select label from public.gift_reservations_list() where guest_id = :'uLia'::uuid limit 1), 'Lia Neri', 'BR6: first and last name of a person');
select is((select label from public.gift_reservations_list() where guest_id = :'uSara'::uuid limit 1), 'Sara Bianchi', 'BR6: ...also in a "separate" group');
select is((select bool_and(active) from public.gift_reservations_list() where group_id = :'gGT'::uuid), true, 'AC11: the group has a link that covers it');
select is((select bool_and(active) from public.gift_reservations_list() where guest_id in (:'uLia'::uuid, :'uSara'::uuid)), true, 'AC11: the people have a link that covers them');
:su
update public.guest_groups set name = 'GT rinominato' where id = :'gGT'::uuid;
select tests.login(:'w1_founder'::uuid);
select is((select label from public.gift_reservations_list() where group_id = :'gGT'::uuid limit 1), 'GT rinominato', 'BR6: the name is read now (renaming changes it)');
:su
update public.rsvp_links set revoked_at = now() where id = 'd7000000-0000-4000-8000-00000000000a';
select tests.login(:'w1_founder'::uuid);
select is((select bool_or(active) from public.gift_reservations_list() where group_id = :'gGT'::uuid), false, 'AC11: link revoked: "non più tra i link attivi"');
:su
update public.rsvp_links set revoked_at = null where id = 'd7000000-0000-4000-8000-00000000000a';
update public.guest_groups set rsvp_mode = 'together' where id = :'gGS'::uuid;
select tests.login(:'w1_founder'::uuid);
select is((select bool_or(active) from public.gift_reservations_list() where guest_id = :'uSara'::uuid), false, 'AC11: the group answers together now: the personal link no longer covers Sara');
:su
update public.guest_groups set rsvp_mode = 'separate' where id = :'gGS'::uuid;
select id as gtr from public.gift_reservations where item_id = :'i01'::uuid and group_id = :'gGT'::uuid \gset
select id as lir from public.gift_reservations where item_id = :'i0a'::uuid and guest_id = :'uLia'::uuid \gset
select tests.login(:'w1_founder'::uuid);
select is((select array_agg(k order by k) from jsonb_object_keys(public.gift_reservation_remove(:'gtr'::uuid)) k),
  array['group_id', 'guest_id', 'item_id', 'kind', 'split_id']::text[], 'AC9: "Togli": item, kind and recipient come back');
:su
select is((select count(*)::int from public.gift_reservations where id = :'gtr'::uuid), 0, 'AC9: the choice is gone');
select is((select version from public.gift_items where id = :'i01'::uuid), 1, 'BR9: removing does not change the version of the item');
select is(pg_temp.stt('lia', :'i01'::uuid), 'available', 'AC9: the item is available for everybody');
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.gift_reservation_remove(%L)$$, :'gtr'), 'P0001', 'already_removed', 'AC9: removing twice: already_removed (a fact for the UI)');
:su
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$select public.gift_reservation_remove(%L)$$, :'lir'), 'P0001', 'already_removed', 'another wedding cannot remove it (same answer as "not there")');
:su
select is((select count(*)::int from public.gift_reservations where id = :'lir'::uuid), 1, '...and it is still there');
select tests.login(:'w1_founder'::uuid);
select public.gift_reservation_restore(:'i01'::uuid, :'gGT'::uuid, null) ->> 'id' as rid \gset
:su
select is((select group_id::text || ':' || created_by::text from public.gift_reservations where id = :'rid'::uuid), :'gGT' || ':' || :'w1_founder', 'AC9: "Annulla": the choice is back, written by the couple');
select is(pg_temp.stt('gtn', :'i01'::uuid), 'mine', 'AC9: ...and the recipient sees it again');
select tests.login(:'w1_founder'::uuid);
select is(public.gift_reservation_restore(:'i01'::uuid, :'gGT'::uuid, null) ->> 'id', :'rid', 'AC9: restoring what is already there answers with its id');
select public.gift_reservation_remove(:'rid'::uuid) is not null as removed \gset
:su
select is(pg_temp.oc('gh', :'i01'::uuid, 'reserve'), 'reserved', 'meanwhile another recipient takes it');
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.gift_reservation_restore(%L, %L, null)$$, :'i01', :'gGT'), 'P0001', 'item_taken', 'AC9: "Annulla" does not overwrite: item_taken');
:su
select is(pg_temp.oc('gh', :'i01'::uuid, 'cancel'), 'cancelled', 'gh gives it back');
update public.gift_items set promised = true where id = :'i0d'::uuid;
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i0d', :'uLia'), 'P0001', 'item_taken', 'AC9: promised meanwhile: item_taken');
select throws_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i03', :'uLia'), 'P0001', 'item_taken', 'AC9: received meanwhile: item_taken');
select throws_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i20', :'uLia'), 'P0001', 'item_deleted', 'AC9: item deleted meanwhile: item_deleted');
select throws_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i30', :'uLia'), 'P0001', 'item_deleted', 'an item of another wedding: item_deleted (nothing leaks)');
select throws_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i0e', gen_random_uuid()), 'P0001', 'target_gone', 'AC9/AC11: recipient deleted meanwhile: target_gone');
select throws_ok(format($$select public.gift_reservation_restore(%L, null, null)$$, :'i0e'), 'P0001', 'invalid_target', 'no recipient: invalid_target');
select throws_ok(format($$select public.gift_reservation_restore(%L, %L, %L)$$, :'i0e', :'gGT', :'uLia'), 'P0001', 'invalid_target', 'two recipients: invalid_target');
select is(public.gift_reservation_restore(:'i10'::uuid, null, :'uLia'::uuid) ->> 'id', (select id::text from public.gift_reservations where item_id = :'i10'::uuid and guest_id = :'uLia'::uuid), 'AC9: a Quota already joined: its id');
select lives_ok(format($$select public.gift_reservation_restore(%L, null, %L)$$, :'i10', :'uTito'), 'AC9: another recipient can join the same Quota');
:su
update public.gift_items set promised = false where id = :'i0d'::uuid;

-- ===== Hard delete of the recipient (AC11) and the audit (AC13) =====================================
insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values
  (:'w1_wedding'::uuid, :'i0e'::uuid, 'item', :'gGX'::uuid), (:'w1_wedding'::uuid, :'i12'::uuid, 'fund', :'gGX'::uuid);
insert into public.gift_reservations (wedding_id, item_id, kind, guest_id) values
  (:'w1_wedding'::uuid, :'i0f'::uuid, 'item', :'uTito'::uuid), (:'w1_wedding'::uuid, :'i12'::uuid, 'fund', :'uTito'::uuid);
delete from public.guest_groups where id = :'gGX'::uuid;
select is((select count(*)::int from public.gift_reservations where group_id = :'gGX'::uuid), 0, 'AC11: "Elimina definitivamente" of a group deletes its choices');
select is((select count(*)::int from public.gift_reservations where guest_id = :'uTito'::uuid), 3, 'AC11: ...and not those of others');
delete from public.guests where id = :'uTito'::uuid;
select is((select count(*)::int from public.gift_reservations where guest_id = :'uTito'::uuid), 0, 'AC11: "Elimina definitivamente" of a person deletes their choices');
select is((select count(*)::int from public.gift_items where id in (:'i0e'::uuid, :'i0f'::uuid, :'i12'::uuid)), 3, 'AC11: ...and never an item');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gift_reservations' and op = 'INSERT' and actor_id is null), '>=', 1, 'AC13: a choice by a guest is audited with no author ("invitato")');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gift_reservations' and op = 'INSERT' and actor_id = :'w1_founder'::uuid), '>=', 1, 'AC13: a restore by the couple is audited with the author');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gift_reservations' and op = 'DELETE'), '>=', 1, 'AC13: removals and cascades are audited');
select is((select array_agg(k order by k) from jsonb_object_keys((select a.new_data from public.audit_log a where a.table_name = 'gift_reservations' and a.op = 'INSERT' limit 1)) k),
  array['created_at', 'created_by', 'group_id', 'guest_id', 'id', 'item_id', 'kind', 'split_id', 'wedding_id']::text[], 'AC13: the audit row is complete, ids only');
select is((select count(*)::int from public.audit_log a where a.table_name = 'gift_reservations'
  and (coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '')) ~* 'Frullatore|Verdi|Neri|Bianchi|Tito|Sara|Lia|Anna|Servizio|token'), 0, 'AC13: no name and no token in the audit of the choices');

select * from finish();
rollback;
