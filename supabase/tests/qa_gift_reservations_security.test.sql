-- QA (FEAT-2026-016 / T8a): security matrix of the gift list on the guests' page (R-15, ADR-0008), AC1 and AC12.
-- INDEPENDENT ORACLE: written from the brief (AC1, AC12, "Users and permissions") and ADR-0008, not from the migration.
-- Actors: anon, other (founder of another wedding), stranger (no membership), fam (family), pl0 (planner, no rows),
-- plR (planner with a gifts/read test row), plRG (gifts/read + guests/read), plW (gifts/write ONLY), partner (founder),
-- service (the secret key). Planner rows are test rows in private.role_permissions, rolled back at the end.
-- Public calls (rsvp_page, rsvp_gift_choose) are DEFINER and caller-independent: they run as the owner, the grants
-- are tested with the real roles. All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(186);  -- includes the generated cases (qg_cases, qc_cases)

create function pg_temp.h(p text) returns bytea language sql as $$ select extensions.digest('gl-' || p, 'sha256') $$;
create function pg_temp.keys(p jsonb) returns text[] language sql as $$ select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(p) k $$;
create function pg_temp.act(who text) returns void language plpgsql as $$
begin
  if who = 'anon' then perform tests.login_anon(); return; end if;
  if who = 'service' then perform tests.login_service(); return; end if;
  if who like 'pl%' and who <> 'pl' then
    delete from private.role_permissions where role = 'planner' and area in ('gifts', 'guests');
    if who in ('plR', 'plRG') then insert into private.role_permissions (role, area, action) values ('planner', 'gifts', 'read'); end if;
    if who = 'plRG' then insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read'); end if;
    if who = 'plW' then insert into private.role_permissions (role, area, action) values ('planner', 'gifts', 'write'); end if;
    perform tests.login((select v::uuid from ctx where k = 'u_pl'));
  else
    perform tests.login((select v::uuid from ctx where k = 'u_' || who));
  end if;
end $$;
create temp table ctx (k text primary key, v text);
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
-- one value (text) as `who`: 'NULL' for null, 'ERR <sqlstate> <message>' on error
create function pg_temp.q(who text, p_sql text) returns text language plpgsql as $$
declare v text; r text; v_sql text := pg_temp.sub(p_sql);
begin
  perform pg_temp.act(who);
  begin execute v_sql into v; r := coalesce(v, 'NULL');
  exception when others then r := 'ERR ' || sqlstate || ' ' || sqlerrm; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- row count of a statement as `who`: 'ok:<n>' or 'ERR <sqlstate>'
create function pg_temp.x(who text, p_sql text) returns text language plpgsql as $$
declare n bigint; r text; v_sql text := pg_temp.sub(p_sql);
begin
  perform pg_temp.act(who);
  begin execute v_sql; get diagnostics n = row_count; r := 'ok:' || n;
  exception when others then r := 'ERR ' || sqlstate; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- a recipient (together-group with one adult and a working link) for a wedding; returns the group id
create function pg_temp.recipient(p_wedding uuid, p_tag text, p_group text, p_guest text) returns uuid language plpgsql as $$
declare g uuid;
begin
  insert into public.guest_groups (wedding_id, name, rsvp_mode) values (p_wedding, p_group, 'together') returning id into g;
  insert into public.guests (wedding_id, first_name, last_name, category, group_id) values (p_wedding, p_guest, 'Finto', 'adult', g);
  insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values (gen_random_uuid(), p_wedding, g, pg_temp.h(p_tag));
  return g;
end $$;

-- Fixtures (as the owner) ---------------------------------------------------------------------------------------
select * from tests.make_wedding('gr1') \gset w1_
select * from tests.make_wedding('gr2') \gset w2_
-- W3: list on, no item at all. W4: list on, only deleted items.
select * from tests.make_wedding('gr3') \gset w3_
select * from tests.make_wedding('gr4') \gset w4_
select tests.make_user('gr.stranger@example.test') as st \gset
select tests.make_user('gr.family@example.test') as fam \gset
select tests.make_user('gr.planner@example.test') as pl \gset
insert into public.memberships (wedding_id, user_id, role)
values (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
select pg_temp.recipient(:'w1_wedding'::uuid, 'ga', 'Famiglia Uno', 'Anna') as ga \gset
select pg_temp.recipient(:'w1_wedding'::uuid, 'gb', 'Famiglia Altra', 'Altrui') as gb \gset
select pg_temp.recipient(:'w2_wedding'::uuid, 'gc', 'Gruppo Mondo', 'Estraneo') as gc \gset
select pg_temp.recipient(:'w3_wedding'::uuid, 'gd', 'Gruppo Vuoto', 'Vuoto') as gd \gset
select pg_temp.recipient(:'w4_wedding'::uuid, 'ge', 'Gruppo Eliminato', 'Eliminato') as ge \gset
insert into public.rsvp_links (id, wedding_id, group_id, token_hash, revoked_at)
  values (gen_random_uuid(), :'w1_wedding'::uuid, :'ga'::uuid, pg_temp.h('ga-old'), now());
-- W1 items: ia available gift, ib promised gift, ic gift with a live received gift, ig gift reserved by GB below,
-- id deleted gift, if a fund (goal in amount_cents). Notes, promised_by and the giver are sentinels that must never leak.
insert into public.gift_items (wedding_id, kind, name, url, amount_cents, notes) values
  (:'w1_wedding'::uuid, 'item', 'Frullatore Finto', 'https://negozio.example.test/frullatore', 5000, 'Nota Segretissima') returning id as ia \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents, promised, promised_by) values
  (:'w1_wedding'::uuid, 'item', 'Tostapane Finto', 7000, true, 'Zio Segreto') returning id as ib \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w1_wedding'::uuid, 'item', 'Bilancia Finta', 8000) returning id as ic \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w1_wedding'::uuid, 'item', 'Lampada Finta', 9000) returning id as ig \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents, deleted_at) values (:'w1_wedding'::uuid, 'item', 'Eliminato Segreto', 100, now()) returning id as idel \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w1_wedding'::uuid, 'fund', 'Viaggio Finto', 1234567) returning id as ifu \gset
insert into public.gifts_received (wedding_id, item_id, giver, received_on) values (:'w1_wedding'::uuid, :'ic'::uuid, 'Zia Finta', '2027-01-01');
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w2_wedding'::uuid, 'item', 'Altrui Mondo', 100) returning id as xa \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents, deleted_at) values (:'w4_wedding'::uuid, 'item', 'Solo Eliminato', 100, now());
insert into ctx values ('u_partner', :'w1_founder'), ('u_other', :'w2_founder'), ('u_stranger', :'st'), ('u_fam', :'fam'), ('u_pl', :'pl'),
  ('w1', :'w1_wedding'), ('w2', :'w2_wedding'), ('ga', :'ga'), ('gb', :'gb'), ('gc', :'gc'),
  ('ia', :'ia'), ('ib', :'ib'), ('ic', :'ic'), ('ig', :'ig'), ('idel', :'idel'), ('ifu', :'ifu'), ('xa', :'xa');

-- A. AC1: ON by default, for every wedding (also the existing ones): no row = visible, no backfill ------------------
select is((select count(*)::int from public.gift_settings where wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid)), 0,
  'AC1: no gift_settings row for a wedding that never touched the switch (absent = on, no backfill)');
select is((select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
    where d.adrelid = 'public.gift_settings'::regclass and a.attname = 'visible'), 'true', 'AC1: gift_settings.visible defaults to true');
select is(jsonb_typeof(public.rsvp_page(pg_temp.h('ga'), null) -> 'gifts'), 'object', 'AC1: no row = visible: the page carries the list');
-- from here the list is switched off EXPLICITLY (a row with visible = false), then the row is removed again
insert into public.gift_settings (wedding_id, visible) values (:'w1_wedding'::uuid, false);
select is(public.rsvp_page(pg_temp.h('ga'), null) -> 'gifts', 'null'::jsonb, 'AC1: list switched off: the page carries gifts = null, no item');
select is(public.rsvp_page(pg_temp.h('ga'), null)::text !~* 'frullatore|tostapane|bilancia|lampada|viaggio', true, 'AC1: list off: no gift name anywhere in the page');
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('ga'), null)), array['couple', 'date', 'deadline', 'gifts', 'invitation', 'location', 'ok', 'people', 'theme_id']::text[],
  'QA-2: off list: gifts key present (null) next to the same keys as before');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'reserve', 'item') ->> 'outcome', 'list_off', 'AC1: list off: a write answers list_off');
select is((select count(*)::int from public.gift_reservations), 0, 'AC1: list off: nothing was written');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'reserve', 'item') -> 'gifts', 'null'::jsonb, 'AC1: list off: the answer carries no list');
delete from public.gift_settings where wedding_id = :'w1_wedding'::uuid;

-- B. Catalog (independent of the migration) -------------------------------------------------------------------
select is((select array_agg(t order by t) from unnest(array['gift_settings', 'gift_reservations']) t
    where to_regclass('public.' || t) is null), null, 'both tables exist');
select is((select array_agg(c.relname::text order by c.relname::text) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname in ('gift_settings', 'gift_reservations') and not c.relrowsecurity), null,
  'AC12: RLS is on for both tables');
select is((select array_agg(t || ':' || p order by t, p) from unnest(array['gift_settings', 'gift_reservations']) t
    cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
    where has_table_privilege('anon', ('public.' || t)::regclass, p) or has_any_column_privilege('anon', ('public.' || t)::regclass, 'select, insert, update, references')), null,
  'AC12: anon has no privilege of any kind on the tables (table or column level)');
select is((select array_agg(t || ':' || p order by t, p) from unnest(array['gift_settings', 'gift_reservations']) t
    cross join unnest(array['insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
    where has_table_privilege('authenticated', ('public.' || t)::regclass, p)
       or (p in ('insert', 'update', 'references') and has_any_column_privilege('authenticated', ('public.' || t)::regclass, p))), null,
  'AC12: authenticated can only SELECT: no INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER at table or column level');
select is((select array_agg(t order by t) from unnest(array['gift_settings', 'gift_reservations']) t
    where not has_table_privilege('authenticated', ('public.' || t)::regclass, 'select')), null, 'authenticated reads both tables (RLS filters)');
select is((select array_agg(p.polrelid::regclass::text || ':' || p.polcmd::text order by p.polrelid::regclass::text)
    from pg_policy p where p.polrelid in ('public.gift_settings'::regclass, 'public.gift_reservations'::regclass)),
  array['gift_reservations:r', 'gift_settings:r'], 'AC12: exactly one policy per table, SELECT only (no write policy)');
select is((select count(*)::int from pg_policy p where p.polrelid in ('public.gift_settings'::regclass, 'public.gift_reservations'::regclass)
    and (p.polroles is distinct from array[(select oid from pg_roles where rolname = 'authenticated')]
      or pg_get_expr(p.polqual, p.polrelid) !~ 'has_permission\(wedding_id, ''gifts''.*''read''')), 0,
  'AC12: both policies are TO authenticated and require has_permission(wedding_id, gifts, read)');
select is((select array_agg(distinct p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore', 'rsvp_gift_choose')),
  array['gift_reservation_remove', 'gift_reservation_restore', 'gift_reservations_list', 'gifts_set_visible', 'rsvp_gift_choose'], 'the 5 public functions exist, one signature each');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore', 'rsvp_gift_choose')), 5, 'no overload');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore', 'rsvp_gift_choose')
      and not (p.prosecdef and coalesce(p.proconfig, '{}') @> array['search_path=pg_catalog, pg_temp'])), null,
  'the 5 functions are SECURITY DEFINER with search_path = pg_catalog, pg_temp');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p where p.pronamespace = 'private'::regnamespace
    and p.proname in ('rsvp_link_target', 'rsvp_gifts_json', 'rsvp_hit_gifts') and not (coalesce(p.proconfig, '{}') @> array['search_path=pg_catalog, pg_temp'])), null,
  'the 3 private helpers pin search_path = pg_catalog, pg_temp');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('rsvp_link_target', 'rsvp_gifts_json', 'rsvp_hit_gifts')), 3,
  'the 3 private helpers exist');
select is((select array_agg(p.proname::text || ':' || r order by p.proname::text, r) from pg_proc p cross join unnest(array['anon', 'authenticated']) r
    where p.pronamespace = 'private'::regnamespace and p.proname in ('rsvp_link_target', 'rsvp_gifts_json', 'rsvp_hit_gifts') and has_function_privilege(r, p.oid, 'execute')), null,
  'the private helpers are not executable by anon or authenticated');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore', 'rsvp_gift_choose')
    and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
         or has_function_privilege('anon', p.oid, 'execute'))), null, 'no EXECUTE for PUBLIC or anon on any of the 5 functions');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore') and not has_function_privilege('authenticated', p.oid, 'execute')), null,
  'the 4 couple functions are executable by authenticated');
select is((select array_agg(r order by r) from unnest(array['anon', 'authenticated', 'public']) r
    cross join pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'rsvp_gift_choose'
      and (case when r = 'public' then exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
                else has_function_privilege(r, p.oid, 'execute') end)), null,
  'ADR-0008 s.3: rsvp_gift_choose is executable by no role but service_role (not anon, not authenticated, not PUBLIC)');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('gifts_set_visible', 'gift_reservations_list', 'gift_reservation_remove', 'gift_reservation_restore', 'rsvp_gift_choose', 'rsvp_page')
    and not has_function_privilege('service_role', p.oid, 'execute')), null, 'service_role can execute the 5 functions and rsvp_page');
select is((select array_agg(p.proname::text) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'rsvp_page'
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') or not p.prosecdef)), null,
  'rsvp_page stays service_role-only and SECURITY DEFINER with the new block');
select is((select array_agg(t.tgrelid::regclass::text || '.' || t.tgname order by t.tgname) from pg_trigger t
    where not t.tgisinternal and t.tgrelid in ('public.gift_settings'::regclass, 'public.gift_reservations'::regclass) and t.tgenabled <> 'O'), null,
  'every trigger of the two tables is enabled');
select is((select count(*)::int from pg_depend d join pg_rewrite r on r.oid = d.objid
    where d.refobjid in ('public.gift_settings'::regclass, 'public.gift_reservations'::regclass) and d.classid = 'pg_rewrite'::regclass), 0, 'no view reads the two tables (views bypass RLS)');

-- C. Behaviour per actor on the tables (generated) ------------------------------------------------------------------
-- gift_settings gets its row, and gift_reservations one row, from the owner (the only writers besides the RPCs).
insert into public.gift_settings (wedding_id, visible) values (:'w1_wedding'::uuid, true);
insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values (:'w1_wedding'::uuid, :'ig'::uuid, 'item', :'gb'::uuid);
create temp table qg_cases (n serial primary key, who text, label text, stmt text, expect text);
grant select on qg_cases to public;
insert into qg_cases (who, label, stmt, expect) values
  ('anon', 'anon SELECT gift_settings', 'select * from public.gift_settings', 'ERR 42501'),
  ('anon', 'anon SELECT gift_reservations', 'select * from public.gift_reservations', 'ERR 42501'),
  ('anon', 'anon INSERT gift_reservations', $$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('{w1}', '{ia}', 'item', '{ga}')$$, 'ERR 42501'),
  ('anon', 'anon INSERT gift_settings', $$insert into public.gift_settings (wedding_id, visible) values ('{w1}', true)$$, 'ERR 42501'),
  ('anon', 'anon UPDATE gift_settings', 'update public.gift_settings set visible = true', 'ERR 42501'),
  ('anon', 'anon DELETE gift_reservations', 'delete from public.gift_reservations', 'ERR 42501'),
  ('other', 'other wedding reads no gift_settings of W1', $$select * from public.gift_settings where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding reads no gift_reservations of W1', $$select * from public.gift_reservations where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding cannot INSERT a reservation into W1', $$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('{w1}', '{ia}', 'item', '{ga}')$$, 'ERR 42501'),
  ('other', 'other wedding cannot INSERT a reservation into its own wedding (no grant at all)', $$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('{w2}', '{xa}', 'item', '{gc}')$$, 'ERR 42501'),
  ('other', 'other wedding cannot INSERT gift_settings for W1', $$insert into public.gift_settings (wedding_id, visible) values ('{w1}', false)$$, 'ERR 42501'),
  ('other', 'other wedding cannot UPDATE gift_settings of W1', $$update public.gift_settings set visible = false where wedding_id = '{w1}'$$, 'ERR 42501'),
  ('other', 'other wedding cannot DELETE reservations of W1', $$delete from public.gift_reservations where wedding_id = '{w1}'$$, 'ERR 42501'),
  ('stranger', 'stranger reads no gift_settings', 'select * from public.gift_settings', 'ok:0'),
  ('stranger', 'stranger reads no gift_reservations', 'select * from public.gift_reservations', 'ok:0'),
  ('fam', 'family reads no gift_settings', 'select * from public.gift_settings', 'ok:0'),
  ('fam', 'family reads no gift_reservations', 'select * from public.gift_reservations', 'ok:0'),
  ('fam', 'family cannot INSERT a reservation', $$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('{w1}', '{ia}', 'item', '{ga}')$$, 'ERR 42501'),
  ('pl0', 'planner without rows reads no gift_settings', 'select * from public.gift_settings', 'ok:0'),
  ('pl0', 'planner without rows reads no gift_reservations', 'select * from public.gift_reservations', 'ok:0'),
  ('plW', 'write-only member reads no gift_settings', 'select * from public.gift_settings', 'ok:0'),
  ('plW', 'write-only member reads no gift_reservations', 'select * from public.gift_reservations', 'ok:0'),
  ('plR', 'read-only member reads the switch', 'select * from public.gift_settings', 'ok:1'),
  ('plR', 'read-only member reads the reservation', 'select * from public.gift_reservations', 'ok:1'),
  ('plR', 'read-only member cannot INSERT a reservation', $$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('{w1}', '{ia}', 'item', '{ga}')$$, 'ERR 42501'),
  ('plR', 'read-only member cannot UPDATE the switch', $$update public.gift_settings set visible = false$$, 'ERR 42501'),
  ('plR', 'read-only member cannot DELETE a reservation', 'delete from public.gift_reservations', 'ERR 42501'),
  ('partner', 'partner reads the switch', 'select * from public.gift_settings', 'ok:1'),
  ('partner', 'partner reads the reservation', 'select * from public.gift_reservations', 'ok:1'),
  ('partner', 'partner reads nothing of W2', $$select * from public.gift_reservations where wedding_id = '{w2}'$$, 'ok:0'),
  ('partner', 'partner cannot INSERT a reservation directly (the guest path is the only writer)', $$insert into public.gift_reservations (wedding_id, item_id, kind, group_id) values ('{w1}', '{ia}', 'item', '{ga}')$$, 'ERR 42501'),
  ('partner', 'partner cannot INSERT gift_settings directly', $$insert into public.gift_settings (wedding_id, visible) values ('{w2}', true)$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_settings directly (gifts_set_visible is the only way)', 'update public.gift_settings set visible = false', 'ERR 42501'),
  ('partner', 'partner cannot UPDATE a reservation', $$update public.gift_reservations set group_id = '{ga}'$$, 'ERR 42501'),
  ('partner', 'partner cannot DELETE a reservation directly (gift_reservation_remove is the only way)', 'delete from public.gift_reservations', 'ERR 42501'),
  ('partner', 'partner cannot TRUNCATE gift_reservations', 'truncate public.gift_reservations', 'ERR 42501');
select format($$select is(pg_temp.x(%L, %L), %L, %L)$$, c.who, c.stmt, c.expect, 'AC12: ' || c.label) from qg_cases c order by c.n \gexec

-- D. Direct calls to the private helpers are refused to API roles -------------------------------------------------
select is(left(pg_temp.q('partner', $$select private.rsvp_gifts_json(gen_random_uuid(), '{w1}'::uuid)::text$$), 9), 'ERR 42501', 'AC12: a partner cannot call private.rsvp_gifts_json directly');
select is(left(pg_temp.q('anon', $$select private.rsvp_gifts_json(gen_random_uuid(), '{w1}'::uuid)::text$$), 9), 'ERR 42501', 'AC12: anon cannot call private.rsvp_gifts_json');
select is(left(pg_temp.q('anon', 'select private.rsvp_hit_gifts(gen_random_uuid())::text'), 9), 'ERR 42501', 'AC12: anon cannot burn the limiter of a link through private.rsvp_hit_gifts');

-- E. Couple functions: role x operation -----------------------------------------------------------------------------
create temp table qc_cases (n serial primary key, who text, label text, stmt text, expect text);
grant select on qc_cases to public;
insert into qc_cases (who, label, stmt, expect) values
  ('anon', 'anon cannot list', 'select count(*) from public.gift_reservations_list()', '^ERR 42501'),
  ('anon', 'anon cannot switch', 'select public.gifts_set_visible(true)::text', '^ERR 42501'),
  ('anon', 'anon cannot remove', $$select public.gift_reservation_remove(gen_random_uuid())::text$$, '^ERR 42501'),
  ('anon', 'anon cannot restore', $$select public.gift_reservation_restore('{ia}', '{ga}', null)::text$$, '^ERR 42501'),
  ('stranger', 'a user without a wedding cannot switch', 'select public.gifts_set_visible(true)::text', '^ERR 42501'),
  ('fam', 'family cannot switch', 'select public.gifts_set_visible(true)::text', '^ERR 42501'),
  ('pl0', 'planner without rows cannot switch', 'select public.gifts_set_visible(true)::text', '^ERR 42501'),
  ('plR', 'read-only member cannot switch', 'select public.gifts_set_visible(true)::text', '^ERR 42501'),
  ('plR', 'read-only member cannot restore', $$select public.gift_reservation_restore('{ia}', '{ga}', null)::text$$, '^ERR 42501'),
  -- the function (unlike a plain SELECT under RLS) refuses without gifts/read: 42501 only, an empty list would be a regression (REV-6)
  ('plW', 'write-only member cannot list (needs read)', 'select count(*) from public.gift_reservations_list()', '^ERR 42501'),
  ('fam', 'family cannot list', 'select count(*) from public.gift_reservations_list()', '^ERR 42501'),
  ('pl0', 'planner without rows cannot list', 'select count(*) from public.gift_reservations_list()', '^ERR 42501'),
  ('stranger', 'a user without a wedding cannot list', 'select count(*) from public.gift_reservations_list()', '^ERR 42501'),
  ('other', 'another wedding lists nothing of W1', 'select count(*) from public.gift_reservations_list()', '^0$'),
  ('plR', 'read-only member lists the reservation', 'select count(*) from public.gift_reservations_list()', '^1$'),
  ('plR', 'P3: without guests/read no name and no link state', $$select coalesce(label, 'NULL') || ':' || coalesce(active::text, 'NULL') from public.gift_reservations_list()$$, '^NULL:NULL$'),
  ('plRG', 'P3: with guests/read the name of the recipient and the link state', $$select coalesce(label, 'NULL') || ':' || coalesce(active::text, 'NULL') from public.gift_reservations_list()$$, '^Famiglia Altra:true$'),
  ('partner', 'P3: the partner sees the name and the state', $$select coalesce(label, 'NULL') || ':' || coalesce(active::text, 'NULL') from public.gift_reservations_list()$$, '^Famiglia Altra:true$'),
  ('partner', 'the list carries the item and the recipient ids', $$select item_id::text from public.gift_reservations_list()$$, '^{ig}$'),
  ('partner', 'the partner cannot list W2 (own wedding only)', 'select count(*) from public.gift_reservations_list() where item_id = ''{xa}''', '^0$');
select format($$select ok(pg_temp.q(%L, %L) ~ %L, %L)$$, c.who, c.stmt, pg_temp.sub(c.expect), 'AC12: ' || c.label) from qc_cases c order by c.n \gexec
-- read-only access cannot remove either, and the failed attempts removed nothing
select ok(pg_temp.q('plR', $$select public.gift_reservation_remove((select id from public.gift_reservations limit 1))::text$$) ~ '^ERR 42501', 'AC12: a read-only member cannot remove a reservation');
select ok(pg_temp.q('fam', $$select public.gift_reservation_remove(gen_random_uuid())::text$$) ~ '^ERR 42501', 'AC12: family cannot remove');
select ok(pg_temp.q('pl0', $$select public.gift_reservation_remove(gen_random_uuid())::text$$) ~ '^ERR 42501', 'AC12: planner without rows cannot remove');
select ok(pg_temp.q('plW', $$select public.gift_reservation_remove(gen_random_uuid())::text$$) !~ '^ERR 42501', 'AC12: a write member is allowed to call remove (an unknown id is a fact, not a permission error)');
select is((select count(*)::int from public.gift_reservations), 1, 'AC12: none of the denied attempts removed the reservation');
-- another wedding can neither remove nor restore into W1
select pg_temp.q('other', format($$select public.gift_reservation_remove(%L)::text$$, (select id from public.gift_reservations limit 1))) as ro \gset
select is(:'ro' ~ ('item_id'), false, 'AC12: another wedding removing a W1 reservation gets no data back (refused or already_removed)');
select is((select count(*)::int from public.gift_reservations where wedding_id = :'w1_wedding'::uuid), 1, 'AC12: and the W1 reservation is still there');
select ok(pg_temp.q('other', $$select public.gift_reservation_restore('{ia}', '{gc}', null)::text$$) ~ '^ERR', 'AC12: another wedding cannot restore a choice on a W1 item');
select ok(pg_temp.q('other', $$select public.gift_reservation_restore('{xa}', '{ga}', null)::text$$) ~ '^ERR', 'AC12: nor with a recipient of W1 on its own item');
select ok(pg_temp.q('partner', $$select public.gift_reservation_restore('{xa}', '{ga}', null)::text$$) ~ '^ERR', 'AC12: a partner cannot reserve an item of another wedding');
select ok(pg_temp.q('partner', $$select public.gift_reservation_restore('{ia}', '{gc}', null)::text$$) ~ '^ERR', 'AC12: nor give an item to a recipient of another wedding');
select ok(pg_temp.q('partner', $$select public.gift_reservation_restore('{ia}', null, null)::text$$) ~ '^ERR', 'AC12: a restore with no recipient is refused');
select ok(pg_temp.q('partner', $$select public.gift_reservation_restore('{ia}', '{ga}', (select id::text from public.guests limit 1)::uuid)::text$$) ~ '^ERR', 'AC12: a restore with both a group and a person is refused');
select is((select count(*)::int from public.gift_reservations where wedding_id <> :'w1_wedding'::uuid or item_id <> :'ig'::uuid), 0,
  'AC12: no refused restore left a row behind (not in W1 either)');
-- the switch: only the partner, only its own wedding, explicit value, idempotent
select is(pg_temp.q('other', 'select public.gifts_set_visible(true)::text'), '{"visible": true}', 'AC1: the founder of another wedding switches ITS OWN list on');
select is((select visible from public.gift_settings where wedding_id = :'w1_wedding'::uuid), true, 'AC1: and the W1 row is untouched (still on)');
select is((select count(*)::int from public.gift_settings where wedding_id = :'w2_wedding'::uuid and visible), 1, 'AC1: the switch landed on the caller''s wedding only');
select is(pg_temp.q('partner', 'select public.gifts_set_visible(false)::text'), '{"visible": false}', 'AC1: the partner switches off: immediate, the value is explicit');
select is(pg_temp.q('partner', 'select public.gifts_set_visible(false)::text'), '{"visible": false}', 'AC1: switching off twice is idempotent');
select is(pg_temp.q('partner', 'select public.gifts_set_visible(null)::text') ~ '^ERR', true, 'AC1: a null value is refused');
select is(pg_temp.q('plR', 'select visible::text from public.gift_settings'), 'false', 'AC1: the read-only member sees the state of the switch');

-- F. AC1: switched off = the page receives nothing, the choices stay saved -----------------------------------------
select is(public.rsvp_page(pg_temp.h('gb'), null) -> 'gifts', 'null'::jsonb, 'AC1: off: no list on the page, even for the recipient who has a choice');
select is(public.rsvp_gift_choose(pg_temp.h('gb'), null, :'ig'::uuid, 'cancel', 'item') ->> 'outcome', 'list_off', 'AC1: off: even a cancel is list_off');
select is((select count(*)::int from public.gift_reservations where item_id = :'ig'::uuid), 1, 'AC1: off: the choice is still saved');
select is(pg_temp.q('partner', 'select public.gifts_set_visible(true)::text'), '{"visible": true}', 'AC1: switched back on');
select is(public.rsvp_page(pg_temp.h('gb'), null) #>> '{gifts,items}' is not null, true, 'AC1: on again: the list is back with the saved choice');
select is((select e ->> 'state' from jsonb_array_elements(public.rsvp_page(pg_temp.h('gb'), null) #> '{gifts,items}') e where e ->> 'name' = 'Lampada Finta'), 'mine',
  'AC1: and the saved choice is still the recipient''s (mine)');

-- G. AC12: the closed set of keys and the neutral answer --------------------------------------------------------------
select public.rsvp_page(pg_temp.h('ga'), null) as pg \gset a_
select is(pg_temp.keys(:'a_pg'::jsonb), array['couple', 'date', 'deadline', 'gifts', 'invitation', 'location', 'ok', 'people', 'theme_id']::text[], 'AC12: top-level keys with the list on: the old ones plus gifts');
select is(pg_temp.keys(:'a_pg'::jsonb -> 'gifts'), array['items', 'limit_reached']::text[], 'AC12: the gifts block has EXACTLY items and limit_reached');
select is((select array_agg(distinct pg_temp.keys(e)::text) from jsonb_array_elements(:'a_pg'::jsonb #> '{gifts,items}') e),
  array['{id,kind,name,price_cents,state,url}'], 'AC12: every item has EXACTLY id, kind, name, url, price_cents, state');
select is(jsonb_typeof(:'a_pg'::jsonb #> '{gifts,limit_reached}'), 'boolean', 'AC12: limit_reached is a plain yes/no');
select is((select jsonb_object_agg(e ->> 'name', e ->> 'state') from jsonb_array_elements(:'a_pg'::jsonb #> '{gifts,items}') e),
  '{"Frullatore Finto": "available", "Tostapane Finto": "taken", "Bilancia Finta": "taken", "Lampada Finta": "taken", "Viaggio Finto": "open"}'::jsonb,
  'AC12/D3: for GA: free gift available; promised, received and reserved-by-others are all just taken; fund open; the deleted item is absent');
select is((select e -> 'price_cents' from jsonb_array_elements(:'a_pg'::jsonb #> '{gifts,items}') e where e ->> 'kind' = 'fund'), 'null'::jsonb, 'AC12/D1: a fund never shows its goal (price_cents null)');
select is((select (e ->> 'price_cents')::int from jsonb_array_elements(:'a_pg'::jsonb #> '{gifts,items}') e where e ->> 'name' = 'Frullatore Finto'), 5000, 'AC12/D1: a gift shows its indicative price');
select is((select count(*)::int from (select distinct e -> 'state' from jsonb_array_elements(:'a_pg'::jsonb #> '{gifts,items}') e where e ->> 'name' in ('Tostapane Finto', 'Bilancia Finta', 'Lampada Finta')) x), 1,
  'AC12/D3: promised, received and reserved-by-others look exactly the same');
select is(:'a_pg'::text ~* 'segretissim|segreto|zia finta|zio |eliminato|promised|giver|notes|received|amount_cents|deleted|wedding_id|group_id|guest_id|goal|1234567|famiglia altra|altrui|mondo',
  false, 'AC12: no note, promised-by, giver, deleted item, goal, raw amount, id of a group/person, or name of another recipient');
select is(:'a_pg'::jsonb ->> 'ok', 'true', 'a working link still answers ok');
-- same key set for off, empty and only-deleted (QA-2): the three give gifts = null and the same top-level keys
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('ge'), null)), pg_temp.keys(:'a_pg'::jsonb), 'QA-2: a wedding with its list OFF has the same key set as one with the list on');
insert into public.gift_settings (wedding_id, visible) values (:'w3_wedding'::uuid, true), (:'w4_wedding'::uuid, true);
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('gd'), null)), pg_temp.keys(:'a_pg'::jsonb), 'QA-2: list on but EMPTY: the same key set');
select is(public.rsvp_page(pg_temp.h('gd'), null) -> 'gifts', 'null'::jsonb, 'AC12: list on but empty: gifts is null');
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('ge'), null)), pg_temp.keys(:'a_pg'::jsonb), 'QA-2: list on with only deleted items: the same key set');
select is(public.rsvp_page(pg_temp.h('ge'), null) -> 'gifts', 'null'::jsonb, 'AC12: only deleted items: gifts is null');
select is(public.rsvp_page(pg_temp.h('ge'), null)::text !~* 'solo eliminato', true, 'AC12: and the deleted item''s name is nowhere');
-- the neutral answer: byte-identical, list on or off, without a gifts key
select is(public.rsvp_page(pg_temp.h('nope'), null)::text, '{"ok": false}', 'QA-2: unknown token: exactly {"ok": false}');
select is(public.rsvp_page(pg_temp.h('ga-old'), null)::text, '{"ok": false}', 'QA-2: revoked link (list on for its wedding): exactly {"ok": false}, no gifts key');
select is(public.rsvp_page(null, null)::text, '{"ok": false}', 'QA-2: null hash: exactly {"ok": false}');
select is(public.rsvp_gift_choose(pg_temp.h('nope'), null, :'ia'::uuid, 'reserve', 'item')::text, '{"ok": false}', 'ADR-0008: unknown token on the write: the same neutral answer, byte for byte');
select is(public.rsvp_gift_choose(pg_temp.h('ga-old'), null, :'ia'::uuid, 'reserve', 'item')::text, '{"ok": false}', 'ADR-0008: revoked link on the write: neutral');
select is(public.rsvp_gift_choose(null, null, :'ia'::uuid, 'reserve', 'item')::text, '{"ok": false}', 'ADR-0008: null hash on the write: neutral');
select is(public.rsvp_gift_choose(pg_temp.h('nope'), null, gen_random_uuid(), 'cancel', 'item')::text, public.rsvp_gift_choose(pg_temp.h('nope'), null, :'ia'::uuid, 'reserve', 'item')::text,
  'ADR-0008: the neutral answer does not depend on the item or the operation');
select is((select count(*)::int from public.gift_reservations where item_id = :'ia'::uuid), 0, 'ADR-0008: neutral answers wrote nothing');

-- H. AC12: the write by token ----------------------------------------------------------------------------------------
select tests.login_anon();
select throws_ok($$select public.rsvp_gift_choose(null::bytea, null::bytea, null::uuid, null::text, null::text)$$, '42501', null, 'ADR-0008: anon: no EXECUTE on rsvp_gift_choose');
:su
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.rsvp_gift_choose(null::bytea, null::bytea, null::uuid, null::text, null::text)$$, '42501', null, 'ADR-0008: a signed-in partner: no EXECUTE on rsvp_gift_choose (not even the couple writes as a guest)');
:su
select tests.login_service();
select lives_ok($$select public.rsvp_gift_choose(extensions.digest('x', 'sha256'), null, gen_random_uuid(), 'reserve', 'item')$$, 'ADR-0008: service_role can execute rsvp_gift_choose');
:su
select throws_ok(format($$select public.rsvp_gift_choose(%L, '\x00'::bytea, %L, 'reserve', 'item')$$, pg_temp.h('ga'), :'ia'), 'P0001', 'invalid_key', 'ADR-0008: a malformed IP key is a server bug: invalid_key');
select throws_ok(format($$select public.rsvp_gift_choose(%L, null, %L, 'invert', 'item')$$, pg_temp.h('ga'), :'ia'), 'P0001', 'invalid_choice', 'ADR-0008: an unknown operation is refused (no inversion exists)');
select throws_ok(format($$select public.rsvp_gift_choose(%L, null, null, 'reserve', 'item')$$, pg_temp.h('ga')), 'P0001', 'invalid_choice', 'ADR-0008: a null item is refused');
select throws_ok(format($$select public.rsvp_gift_choose(%L, null, %L, 'reserve', null)$$, pg_temp.h('ga'), :'ia'), 'P0001', 'invalid_choice', 'p_kind: a null kind is refused');
select throws_ok(format($$select public.rsvp_gift_choose(%L, null, %L, 'reserve', 'regalo')$$, pg_temp.h('ga'), :'ia'), 'P0001', 'invalid_choice', 'p_kind: an unknown kind is refused');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'reserve', 'fund') ->> 'outcome', 'gone', 'p_kind: a page that showed a Quota while the item is a Regalo: gone');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ifu'::uuid, 'reserve', 'item') ->> 'outcome', 'gone', 'p_kind: a page that showed a Regalo while the item is a Quota: gone');
select is((select count(*)::int from public.gift_reservations where group_id = :'ga'::uuid), 0, 'p_kind: a mismatch writes nothing');
select public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'reserve', 'item') as r1 \gset a_
select is(:'a_r1'::jsonb ->> 'outcome', 'reserved', 'GA reserves the free gift');
select is(pg_temp.keys(:'a_r1'::jsonb), array['gifts', 'ok', 'outcome']::text[], 'AC12: the answer has EXACTLY ok, outcome and gifts');
select is((select e ->> 'state' from jsonb_array_elements(:'a_r1'::jsonb #> '{gifts,items}') e where e ->> 'name' = 'Frullatore Finto'), 'mine', 'and the answer already shows it as mine');
select is(:'a_r1'::text ~* 'segretissim|segreto|zia finta|eliminato|promised|giver|notes|received|amount_cents|deleted|wedding_id|group_id|guest_id|goal|1234567|famiglia altra|altrui|mondo', false,
  'AC12: the answer of the write leaks nothing either');
select is((select count(*)::int from public.gift_reservations where item_id = :'ia'::uuid and group_id = :'ga'::uuid and wedding_id = :'w1_wedding'::uuid and kind = 'item'), 1,
  'the choice belongs to the RECIPIENT (the group), in the link''s wedding');
select is((select e ->> 'state' from jsonb_array_elements(public.rsvp_page(pg_temp.h('gb'), null) #> '{gifts,items}') e where e ->> 'name' = 'Frullatore Finto'), 'taken',
  'AC12: another recipient sees it as taken, nothing about who');
select is(public.rsvp_page(pg_temp.h('gb'), null)::text !~* 'famiglia uno|anna', true, 'AC12: and the name of GA appears nowhere on the page of GB');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'reserve', 'item') ->> 'outcome', 'already_mine', 'the same POST twice: idempotent (already_mine)');
select is(public.rsvp_gift_choose(pg_temp.h('gb'), null, :'ia'::uuid, 'reserve', 'item') ->> 'outcome', 'taken', 'AC12: another recipient cannot take it');
select is(public.rsvp_gift_choose(pg_temp.h('gb'), null, :'ia'::uuid, 'cancel', 'item') ->> 'outcome', 'already_free', 'AC12: and cannot cancel the choice of another (for GB it is simply not theirs)');
select is((select count(*)::int from public.gift_reservations where item_id = :'ia'::uuid and group_id = :'ga'::uuid), 1, 'AC12: GA''s choice survived the attack');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ib'::uuid, 'reserve', 'item') ->> 'outcome', 'taken', 'AC12: a promised gift cannot be reserved');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ic'::uuid, 'reserve', 'item') ->> 'outcome', 'taken', 'AC12: a received gift cannot be reserved');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ig'::uuid, 'reserve', 'item') ->> 'outcome', 'taken', 'AC12: a gift reserved by another cannot be reserved');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'idel'::uuid, 'reserve', 'item') ->> 'outcome', 'gone', 'AC12: a deleted item is "gone"');
-- another wedding's item: "gone", the same answer as a deleted item or a random id, and nothing is written
-- (the list of W2 was switched on by its founder above, and it has one live item)
select is(public.rsvp_gift_choose(pg_temp.h('gc'), null, :'ia'::uuid, 'reserve', 'item') ->> 'outcome', 'gone', 'ADR-0008 s.3: an item of ANOTHER wedding is "gone"');
select is(public.rsvp_gift_choose(pg_temp.h('gc'), null, :'ia'::uuid, 'reserve', 'item')::text, public.rsvp_gift_choose(pg_temp.h('gc'), null, gen_random_uuid(), 'reserve', 'item')::text,
  'ADR-0008: and the answer is byte-identical to the one for a random id (no way to probe other weddings'' ids)');
select is(public.rsvp_gift_choose(pg_temp.h('gc'), null, :'ia'::uuid, 'cancel', 'item') ->> 'outcome', 'gone', 'ADR-0008: a cancel on an item of another wedding is "gone" too');
select is((select count(*)::int from public.gift_reservations where group_id = :'gc'::uuid), 0, 'AC12: nothing was written for the other wedding''s recipient');
select is((select count(*)::int from public.gift_reservations where item_id = :'ia'::uuid), 1, 'AC12: and the W1 reservation is untouched');
-- cancel by the owner of the choice
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'cancel', 'item') ->> 'outcome', 'cancelled', 'GA cancels their own choice');
select is(public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'cancel', 'item') ->> 'outcome', 'already_free', 'the same cancel twice: idempotent');
-- W3/W4 (list on, empty): the write answers with a null block and the same keys
select is(pg_temp.keys(public.rsvp_gift_choose(pg_temp.h('gd'), null, gen_random_uuid(), 'reserve', 'item')), array['gifts', 'ok', 'outcome']::text[], 'QA-2: the write answers with the same keys on an empty list');
select is(public.rsvp_gift_choose(pg_temp.h('gd'), null, gen_random_uuid(), 'reserve', 'item') -> 'gifts', 'null'::jsonb, 'AC12: empty list: the write answer carries gifts = null');

-- I. Couple remove/restore: the permitted path, with fresh data ---------------------------------------------------
select public.rsvp_gift_choose(pg_temp.h('ga'), null, :'ia'::uuid, 'reserve', 'item') ->> 'outcome' as o_again \gset
select id as rid from public.gift_reservations where item_id = :'ia'::uuid \gset
insert into ctx values ('rid', :'rid');
select is(pg_temp.keys(pg_temp.q('partner', $$select public.gift_reservation_remove('{rid}')$$)::jsonb), array['group_id', 'guest_id', 'item_id', 'kind', 'split_id']::text[],
  'AC12: the partner removes a choice: the answer has EXACTLY item_id, kind, group_id, guest_id, split_id');
select is((select count(*)::int from public.gift_reservations where id = :'rid'::uuid), 0, 'the choice is gone');
select ok(pg_temp.q('partner', $$select public.gift_reservation_remove('{rid}')::text$$) ~ 'already_removed', 'removing twice: already_removed (a fact, not a failure of permissions)');
select is(pg_temp.keys(pg_temp.q('partner', $$select public.gift_reservation_restore('{ia}', '{ga}', null)$$)::jsonb), array['id']::text[], 'AC12: the partner restores it (Annulla): the answer is {id}');
select is((select count(*)::int from public.gift_reservations where item_id = :'ia'::uuid and group_id = :'ga'::uuid), 1, 'and the choice is back');
select ok(pg_temp.q('partner', $$select public.gift_reservation_restore('{ia}', '{gb}', null)::text$$) ~ 'item_taken', 'AC9: a restore never overwrites the choice of another (item_taken)');
select is((select count(*)::int from public.gift_reservations where item_id = :'ia'::uuid), 1, 'and still exactly one choice for a gift');

-- J. Audit: ids only, no actor for the guest ------------------------------------------------------------------------
select is((select count(*)::int from public.audit_log where table_name = 'gift_reservations' and op = 'INSERT' and wedding_id = :'w1_wedding'::uuid), 4,
  'audit: every insert of a choice is recorded (the seed, 2 guest reserves, the couple''s restore), whoever made it');
select is((select count(*)::int from public.audit_log a where a.table_name in ('gift_reservations', 'gift_settings')
    and (coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '')) ~* 'frullatore|lampada|famiglia|anna|altrui|segret'), 0, 'AC12: no name or note in the audit of the two tables (ids only)');
select is((select count(*)::int from public.audit_log a where a.table_name = 'gift_reservations'
    and exists (select 1 from jsonb_object_keys(coalesce(a.old_data, '{}') || coalesce(a.new_data, '{}')) k where k in ('name', 'label', 'first_name', 'last_name', 'email', 'phone', 'token_hash'))), 0,
  'AC12: no personal-data key in the audit payload of gift_reservations');
select is((select count(*)::int from public.audit_log a where a.table_name = 'gift_reservations' and a.op = 'INSERT' and a.actor_id is null), 3,
  'audit: the two choices made by guests (and the owner''s seed row) have no actor (null = "invitato"); the couple''s restore has one');
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.audit_log where table_name in ('gift_reservations', 'gift_settings') and wedding_id = :'w1_wedding'::uuid), 0, 'AC12: another wedding reads no audit row of W1''s choices');
:su

select * from finish();
rollback;
