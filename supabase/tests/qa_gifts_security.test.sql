-- QA (FEAT-2026-009 / T4): security matrix of the wishlist (gift_items) and received gifts (gifts_received).
-- AC12, AC14, QA-11. Actors: anon, other (founder of another wedding), stranger (no membership), fam (family),
-- pl0 (planner, no rows), plR (planner with gifts/read test row), plW (planner with gifts/write ONLY test row),
-- partner (the founder). Planner rows are test rows in private.role_permissions, rolled back at the end.
-- Every case is one line of qg_cases (who, statement, expected 'ok:<rows>' or 'ERR <sqlstate>'), run with \gexec.
-- All names are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(109);

create temp table ctx (k text primary key, v text);
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
create function pg_temp.act(who text) returns void language plpgsql as $$
begin
  if who = 'anon' then perform tests.login_anon(); return; end if;
  if who like 'pl%' and who <> 'pl' then
    delete from private.role_permissions where role = 'planner' and area = 'gifts';
    if who = 'plR' then insert into private.role_permissions (role, area, action) values ('planner', 'gifts', 'read'); end if;
    if who = 'plW' then insert into private.role_permissions (role, area, action) values ('planner', 'gifts', 'write'); end if;
    perform tests.login((select v::uuid from ctx where k = 'u_pl'));
  else
    perform tests.login((select v::uuid from ctx where k = 'u_' || who));
  end if;
end $$;
create function pg_temp.x(who text, p_sql text) returns text language plpgsql as $$
declare v_sql text := pg_temp.sub(p_sql); n bigint; r text;
begin
  perform pg_temp.act(who);
  begin
    execute v_sql; get diagnostics n = row_count; r := 'ok:' || n;
  exception when others then r := 'ERR ' || sqlstate; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- one value as `who` ('NULL' for null, 'ERR <sqlstate>' on error)
create function pg_temp.q(who text, p_sql text) returns text language plpgsql as $$
declare v text; r text;
begin
  perform pg_temp.act(who);
  begin execute pg_temp.sub(p_sql) into v; r := coalesce(v, 'NULL'); exception when others then r := 'ERR ' || sqlstate; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;

-- Fixtures (as the owner): W1 has a gift (it1), a fund (fu1) and an off-list received gift (r1); W2 has a gift (it2).
select * from tests.make_wedding('qg1') \gset w1_
select * from tests.make_wedding('qg2') \gset w2_
select tests.make_user('qg.stranger@example.test') as st \gset
select tests.make_user('qg.family@example.test') as fam \gset
select tests.make_user('qg.planner@example.test') as pl \gset
insert into public.memberships (wedding_id, user_id, role)
values (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w1_wedding'::uuid, 'item', 'Frullatore', 5000) returning id as it1 \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w1_wedding'::uuid, 'fund', 'Viaggio', 100000) returning id as fu1 \gset
insert into public.gift_items (wedding_id, kind, name, amount_cents) values (:'w2_wedding'::uuid, 'item', 'Altrui', 100) returning id as it2 \gset
insert into public.gifts_received (wedding_id, giver, what, received_on) values (:'w1_wedding'::uuid, 'Zia Finta', 'Vaso', '2027-01-01') returning id as r1 \gset
insert into ctx values ('u_partner', :'w1_founder'), ('u_other', :'w2_founder'), ('u_stranger', :'st'), ('u_fam', :'fam'), ('u_pl', :'pl'),
  ('w1', :'w1_wedding'), ('w2', :'w2_wedding'), ('it1', :'it1'), ('fu1', :'fu1'), ('it2', :'it2'), ('r1', :'r1');

-- A. Oracles of grants and permissions (catalog, no role switching) ------------------------------------------
select is((select coalesce(array_agg(action order by action), '{}') from private.role_permissions where role = 'partner' and area = 'gifts'),
  array['read', 'write'], 'AC12: partner has exactly gifts/read and gifts/write');
select is((select count(*)::int from private.role_permissions where area = 'gifts' and role <> 'partner'), 0,
  'AC12: family and planner have no gifts permission row (denied by default)');
select is((select count(*)::int from private.role_permissions where area = 'gifts'), 2, 'AC12: no other gifts permission exists (no delete action)');
select is((select array_agg(t || ':' || p order by t, p) from unnest(array['gift_items', 'gifts_received']) t
    cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
    where has_table_privilege('anon', ('public.' || t)::regclass, p)), null,
  'AC12: anon has no table privilege on the gifts tables');
select is((select array_agg(t || ':' || p order by t, p) from unnest(array['gift_items', 'gifts_received']) t
    cross join unnest(array['delete', 'truncate', 'references', 'trigger']) p
    where has_table_privilege('authenticated', ('public.' || t)::regclass, p)), null,
  'AC12/D11: authenticated has no DELETE, TRUNCATE, REFERENCES or TRIGGER on the gifts tables');
select is((select array_agg(t || ':' || p order by t, p) from unnest(array['gift_items', 'gifts_received']) t
    cross join unnest(array['insert', 'update']) p
    where has_table_privilege('authenticated', ('public.' || t)::regclass, p)), null,
  'AC12: no table-level INSERT/UPDATE for authenticated (column grants only)');
select is((select array_agg(c.relname::text || '.' || a.attname::text order by c.relname::text, a.attname::text)
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relname in ('gift_items', 'gifts_received')
      and (has_column_privilege('authenticated', c.oid, a.attnum, 'update') or has_column_privilege('authenticated', c.oid, a.attnum, 'insert'))
      and a.attname::text in ('id', 'version', 'created_at', 'created_by', 'updated_at', 'updated_by', 'deleted_by')), null,
  'AC12: system columns (id, version, created_*, updated_*, deleted_by) are not writable by authenticated');
select is((select array_agg(c.relname::text || '.' || a.attname::text) from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relname in ('gift_items', 'gifts_received')
      and a.attname = 'wedding_id' and has_column_privilege('authenticated', c.oid, a.attnum, 'update')), null,
  'AC12: wedding_id is insert-only (a row never moves between weddings)');
select is((select array_agg(p.polrelid::regclass::text || ':' || p.polcmd::text order by p.polrelid::regclass::text, p.polcmd::text)
    from pg_policy p where p.polrelid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass)),
  array['gift_items:a', 'gift_items:r', 'gift_items:w', 'gifts_received:a', 'gifts_received:r', 'gifts_received:w'],
  'AC12: three policies per table (select, insert, update), none for delete');
select is((select count(*)::int from pg_policy p where p.polrelid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass)
    and (p.polroles is distinct from array[(select oid from pg_roles where rolname = 'authenticated')]
      or coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') !~ 'has_permission\(wedding_id, ''gifts''')), 0,
  'AC12: every policy is TO authenticated only and anchored on has_permission(wedding_id, gifts, ...)');
select is((select count(*)::int from pg_policy p where p.polrelid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass)
    and p.polcmd = 'r' and pg_get_expr(p.polqual, p.polrelid) !~ '''read'''), 0, 'AC12: SELECT policies need gifts/read');
select is((select count(*)::int from pg_policy p where p.polrelid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass)
    and p.polcmd in ('a', 'w') and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || pg_get_expr(p.polwithcheck, p.polrelid) !~ '''write'''), 0,
  'AC12: INSERT/UPDATE policies need gifts/write (UPDATE has USING and CHECK)');
select is((select count(*)::int from pg_policy p where p.polrelid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass)
    and p.polcmd = 'w' and (p.polqual is null or p.polwithcheck is null)), 0, 'AC12: UPDATE policies carry both USING and WITH CHECK');
select is((select array_agg(p.proname::text || ':' || r order by p.proname::text, r)
    from pg_proc p cross join unnest(array['anon', 'authenticated', 'public']) r
    where p.pronamespace = 'private'::regnamespace and p.proname in ('gifts_received_guard', 'gift_items_guard_kind')
      and (case when r = 'public' then exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
                else has_function_privilege(r, p.oid, 'execute') end)), null,
  'AC12 (QA-11): the SECURITY DEFINER guard functions are not executable by anon, authenticated or PUBLIC');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'private'::regnamespace
    and p.proname in ('gifts_received_guard', 'gift_items_guard_kind') and p.prosecdef
    and exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), 2,
  'AC12: both guard functions are SECURITY DEFINER with a pinned search_path');
select is((select array_agg(t.tgrelid::regclass::text order by t.tgrelid::regclass::text) from pg_trigger t
    where not t.tgisinternal and t.tgrelid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass) and t.tgenabled <> 'O'), null,
  'AC12: every trigger of the gifts tables is enabled (guards, audit)');

-- B. R-04 public surface: nothing of the gifts reaches anon or the public RPCs -------------------------------
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'rsvp\_%' and has_function_privilege('anon', p.oid, 'execute')), null,
  'AC14: anon can execute no RSVP/public function');
-- FEAT-2026-016 (ADR-0008) supersedes the old "nothing of the gifts reaches the public RPCs": the only public
-- functions that may touch gift data are rsvp_page (through private.rsvp_gifts_json) and rsvp_gift_choose.
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('rsvp_gate', 'rsvp_submit', 'invitation_by_token', 'login_gate')
      and p.prosrc ~* 'gift'), null,
  'AC12 (ADR-0008): the other public RPCs (gate, submit, invitation, login) never reference the gifts');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'rsvp\_%'
      and p.prosrc ~* 'gift'),
  array['rsvp_gift_choose', 'rsvp_page', 'rsvp_set_split'], 'AC12 (ADR-0008): among the rsvp_* functions only rsvp_page and rsvp_gift_choose touch gift data, and the couple''s rsvp_set_split (ADR-0011: the choices stay with the invitation)');
select ok(not has_function_privilege('service_role', 'public.rsvp_set_split(uuid,integer,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.rsvp_set_split(uuid,integer,text,jsonb)', 'execute'), 'rsvp_set_split is not part of the public surface');
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'rsvp\_%' and p.proname <> 'rsvp_gift_choose'
      and p.prosrc ~* 'gift_items|gifts_received|gift_reservations|gift_settings'), null,
  'AC12 (ADR-0008): no rsvp_* function but rsvp_gift_choose reads the gifts tables directly (rsvp_page goes through the private helper)');
select is((select array_agg(distinct d.refobjid::regclass::text) from pg_depend d join pg_rewrite r on r.oid = d.objid
    where d.refobjid in ('public.gift_items'::regclass, 'public.gifts_received'::regclass) and d.classid = 'pg_rewrite'::regclass), null,
  'AC14: no view depends on the gifts tables');

-- C. Behaviour per actor (generated) ------------------------------------------------------------------------
create temp table qg_cases (n serial primary key, who text, label text, stmt text, expect text);
grant select on qg_cases to public;
insert into qg_cases (who, label, stmt, expect) values
  -- anon: nothing, on every operation and table
  ('anon', 'anon SELECT gift_items', 'select * from public.gift_items', 'ERR 42501'),
  ('anon', 'anon SELECT gifts_received', 'select * from public.gifts_received', 'ERR 42501'),
  ('anon', 'anon INSERT gift_items', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X')$$, 'ERR 42501'),
  ('anon', 'anon INSERT gifts_received', $$insert into public.gifts_received (wedding_id, giver, what, received_on) values ('{w1}', 'X', 'Y', '2027-01-01')$$, 'ERR 42501'),
  ('anon', 'anon UPDATE gift_items', $$update public.gift_items set name = 'X'$$, 'ERR 42501'),
  ('anon', 'anon UPDATE gifts_received', $$update public.gifts_received set giver = 'X'$$, 'ERR 42501'),
  ('anon', 'anon DELETE gift_items', 'delete from public.gift_items', 'ERR 42501'),
  ('anon', 'anon DELETE gifts_received', 'delete from public.gifts_received', 'ERR 42501'),
  -- other wedding (member of W2): sees and changes nothing of W1
  ('other', 'other wedding reads no gift_items of W1', $$select * from public.gift_items where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding reads no gifts_received of W1', $$select * from public.gifts_received where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding updates 0 gift_items of W1', $$update public.gift_items set name = 'Hacked' where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding updates 0 gifts_received of W1', $$update public.gifts_received set giver = 'Hacked' where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding soft-deletes 0 gift_items of W1', $$update public.gift_items set deleted_at = now() where wedding_id = '{w1}'$$, 'ok:0'),
  ('other', 'other wedding cannot INSERT a gift_item into W1', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X')$$, 'ERR 42501'),
  ('other', 'other wedding cannot INSERT a received gift into W1', $$insert into public.gifts_received (wedding_id, giver, what, received_on) values ('{w1}', 'X', 'Y', '2027-01-01')$$, 'ERR 42501'),
  ('other', 'other wedding cannot link a received gift of W1 to an item of W1', $$insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values ('{w1}', '{fu1}', 'X', 100, '2027-01-01')$$, 'ERR 42501'),
  ('other', 'other wedding cannot link its own received gift to an item of W1 (composite FK)', $$insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values ('{w2}', '{fu1}', 'X', 100, '2027-01-01')$$, 'ERR 23503'),
  ('other', 'other wedding cannot move a row into W1 (wedding_id not writable)', $$update public.gift_items set wedding_id = '{w1}' where id = '{it2}'$$, 'ERR 42501'),
  ('other', 'other wedding DELETE gift_items is refused', $$delete from public.gift_items where wedding_id = '{w1}'$$, 'ERR 42501'),
  ('other', 'other wedding DELETE gifts_received is refused', $$delete from public.gifts_received where wedding_id = '{w1}'$$, 'ERR 42501'),
  -- stranger, family, planner without rows: denied by default
  ('stranger', 'stranger without membership reads nothing', 'select * from public.gift_items', 'ok:0'),
  ('stranger', 'stranger cannot INSERT', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X')$$, 'ERR 42501'),
  ('fam', 'family reads no gift_items', 'select * from public.gift_items', 'ok:0'),
  ('fam', 'family reads no gifts_received', 'select * from public.gifts_received', 'ok:0'),
  ('fam', 'family cannot INSERT a gift_item', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X')$$, 'ERR 42501'),
  ('fam', 'family cannot INSERT a received gift', $$insert into public.gifts_received (wedding_id, giver, what, received_on) values ('{w1}', 'X', 'Y', '2027-01-01')$$, 'ERR 42501'),
  ('fam', 'family updates 0 gift_items', $$update public.gift_items set name = 'Hacked'$$, 'ok:0'),
  ('fam', 'family updates 0 gifts_received', $$update public.gifts_received set giver = 'Hacked'$$, 'ok:0'),
  ('pl0', 'planner without rows reads no gift_items', 'select * from public.gift_items', 'ok:0'),
  ('pl0', 'planner without rows reads no gifts_received', 'select * from public.gifts_received', 'ok:0'),
  ('pl0', 'planner without rows cannot INSERT', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X')$$, 'ERR 42501'),
  ('pl0', 'planner without rows updates 0 gift_items', $$update public.gift_items set name = 'Hacked'$$, 'ok:0'),
  -- read-only member (test row gifts/read): reads, never writes
  ('plR', 'read-only member reads the 2 live W1 gift_items', 'select * from public.gift_items', 'ok:2'),
  ('plR', 'read-only member reads the received gifts', 'select * from public.gifts_received', 'ok:1'),
  ('plR', 'read-only member cannot INSERT a gift_item', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X')$$, 'ERR 42501'),
  ('plR', 'read-only member cannot INSERT a received gift', $$insert into public.gifts_received (wedding_id, giver, what, received_on) values ('{w1}', 'X', 'Y', '2027-01-01')$$, 'ERR 42501'),
  ('plR', 'read-only member updates 0 gift_items', $$update public.gift_items set name = 'Hacked' where id = '{it1}'$$, 'ok:0'),
  ('plR', 'read-only member cannot soft-delete (0 rows)', $$update public.gift_items set deleted_at = now() where id = '{it1}'$$, 'ok:0'),
  ('plR', 'read-only member updates 0 gifts_received', $$update public.gifts_received set giver = 'Hacked' where id = '{r1}'$$, 'ok:0'),
  ('plR', 'read-only member cannot DELETE', 'delete from public.gift_items', 'ERR 42501'),
  -- write without read (does not exist as a role; RLS must still deny RETURNING and the WHERE reads)
  ('plW', 'write-only member reads no gift_items', 'select * from public.gift_items', 'ok:0'),
  ('plW', 'write-only member cannot INSERT ... RETURNING (needs read)', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'X') returning id$$, 'ERR 42501'),
  ('plW', 'write-only member UPDATE ... RETURNING returns nothing', $$update public.gift_items set name = 'Hacked' where id = '{it1}' returning id$$, 'ok:0'),
  ('plW', 'write-only member updates 0 gifts_received', $$update public.gifts_received set giver = 'Hacked' returning id$$, 'ok:0'),
  -- partner: the table, columns and delete matrix of its own wedding
  ('partner', 'partner reads the 2 live gift_items', 'select * from public.gift_items', 'ok:2'),
  ('partner', 'partner reads the received gifts', 'select * from public.gifts_received', 'ok:1'),
  ('partner', 'partner reads no gift_items of W2', $$select * from public.gift_items where wedding_id = '{w2}'$$, 'ok:0'),
  ('partner', 'partner INSERT gift_item', $$insert into public.gift_items (wedding_id, kind, name) values ('{w1}', 'item', 'Nuovo')$$, 'ok:1'),
  ('partner', 'partner INSERT received gift off list', $$insert into public.gifts_received (wedding_id, giver, what, received_on) values ('{w1}', 'Zio Finto', 'Piatti', '2027-01-02')$$, 'ok:1'),
  ('partner', 'partner UPDATE granted columns of gift_items', $$update public.gift_items set name = 'Frullatore 2', notes = 'n', promised = true, promised_by = 'Tizio' where id = '{it1}'$$, 'ok:1'),
  ('partner', 'partner UPDATE granted columns of gifts_received', $$update public.gifts_received set giver = 'Zia Finta 2', thanked_on = '2027-01-05' where id = '{r1}'$$, 'ok:1'),
  ('partner', 'partner soft-deletes a gift_item (deleted_at)', $$update public.gift_items set deleted_at = now() where id = '{it1}'$$, 'ok:1'),
  ('partner', 'partner restores a gift_item', $$update public.gift_items set deleted_at = null where id = '{it1}'$$, 'ok:1'),
  ('partner', 'partner cannot DELETE gift_items (no grant, D11)', $$delete from public.gift_items where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot DELETE gifts_received (no grant, D11)', $$delete from public.gifts_received where id = '{r1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot DELETE even soft-deleted rows', 'delete from public.gift_items where deleted_at is not null', 'ERR 42501'),
  ('partner', 'partner cannot TRUNCATE gift_items', 'truncate public.gift_items', 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_items.version', $$update public.gift_items set version = 99 where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gifts_received.version', $$update public.gifts_received set version = 99 where id = '{r1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_items.created_by', $$update public.gift_items set created_by = null where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gifts_received.created_by', $$update public.gifts_received set created_by = null where id = '{r1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_items.deleted_by', $$update public.gift_items set deleted_by = null where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gifts_received.deleted_by', $$update public.gifts_received set deleted_by = null where id = '{r1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_items.created_at/updated_at', $$update public.gift_items set created_at = now(), updated_at = now() where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_items.id', $$update public.gift_items set id = gen_random_uuid() where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gift_items.wedding_id', $$update public.gift_items set wedding_id = '{w2}' where id = '{it1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot UPDATE gifts_received.wedding_id', $$update public.gifts_received set wedding_id = '{w2}' where id = '{r1}'$$, 'ERR 42501'),
  ('partner', 'partner cannot INSERT gift_items.deleted_at', $$insert into public.gift_items (wedding_id, kind, name, deleted_at) values ('{w1}', 'item', 'X', now())$$, 'ERR 42501'),
  ('partner', 'partner cannot INSERT gifts_received.deleted_at', $$insert into public.gifts_received (wedding_id, giver, what, received_on, deleted_at) values ('{w1}', 'X', 'Y', '2027-01-01', now())$$, 'ERR 42501'),
  ('partner', 'partner cannot INSERT version/created_by/id on gift_items', $$insert into public.gift_items (wedding_id, kind, name, version, created_by) values ('{w1}', 'item', 'X', 5, null)$$, 'ERR 42501'),
  ('partner', 'partner cannot INSERT id on gifts_received', $$insert into public.gifts_received (id, wedding_id, giver, what, received_on) values (gen_random_uuid(), '{w1}', 'X', 'Y', '2027-01-01')$$, 'ERR 42501'),
  ('partner', 'partner cannot INSERT into W2', $$insert into public.gift_items (wedding_id, kind, name) values ('{w2}', 'item', 'X')$$, 'ERR 42501'),
  ('partner', 'partner cannot link a received gift of W1 to an item of W2 (composite FK, INSERT)', $$insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values ('{w1}', '{it2}', 'X', 100, '2027-01-01')$$, 'ERR 23503'),
  ('partner', 'partner cannot re-link a received gift to an item of W2 (composite FK, UPDATE)', $$update public.gifts_received set item_id = '{it2}', what = null where id = '{r1}'$$, 'ERR 23503'),
  ('partner', 'partner cannot read W2 rows through a join', $$select r.* from public.gifts_received r join public.gift_items i on i.id = r.item_id where i.wedding_id = '{w2}'$$, 'ok:0');
select format($$select is(pg_temp.x(%L, %L), %L, %L)$$, c.who, c.stmt, c.expect, 'AC12: ' || c.label) from qg_cases c order by c.n \gexec

-- D. Direct calls to the guard functions and to the schema are refused ------------------------------------------
select is(pg_temp.x('partner', 'select private.gifts_received_guard()'), 'ERR 42501', 'AC12 (QA-11): a partner cannot call gifts_received_guard directly');
select is(pg_temp.x('partner', 'select private.gift_items_guard_kind()'), 'ERR 42501', 'AC12 (QA-11): a partner cannot call gift_items_guard_kind directly');
select is(pg_temp.x('anon', 'select private.gifts_received_guard()'), 'ERR 42501', 'AC12 (QA-11): anon cannot call the guard either');

-- E. Audit carries no personal data, for insert, update and soft delete (AC14) ----------------------------------
select tests.login(:'w1_founder'::uuid);
insert into public.gift_items (wedding_id, kind, name, url, notes, promised, promised_by, amount_cents)
  values (:'w1_wedding'::uuid, 'item', 'Marco Finto Regalo', 'https://finto.example.test/marco', 'Nota Marco Finto', true, 'Marco Finto', 777) returning id as ai \gset
update public.gift_items set name = 'Marco Finto Due', notes = 'Marco Finto Due' where id = :'ai'::uuid;
insert into public.gifts_received (wedding_id, giver, what, received_on, notes) values (:'w1_wedding'::uuid, 'Marco Finto', 'Marco Finto Vaso', '2027-02-01', 'Marco Finto') returning id as ar \gset
update public.gifts_received set giver = 'Marco Finto Tre', thanked_on = '2027-02-02' where id = :'ar'::uuid;
update public.gifts_received set deleted_at = now() where id = :'ar'::uuid;
update public.gift_items set deleted_at = now() where id = :'ai'::uuid;
:su
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gift_items' and row_id = :'ai'), '>=', 3, 'AC14: audit is not vacuous (gift_items: insert, update, soft delete)');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'gifts_received' and row_id = :'ar'), '>=', 3, 'AC14: audit is not vacuous (gifts_received: insert, update, soft delete)');
select is((select count(*)::int from public.audit_log where (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~* 'marco finto|finto\.example'),
  0, 'AC14 (QA-11): the sentinel appears nowhere in the whole audit_log (values)');
select is((select count(*)::int from public.audit_log a where a.table_name in ('gift_items', 'gifts_received')
    and exists (select 1 from jsonb_object_keys(coalesce(a.old_data, '{}') || coalesce(a.new_data, '{}')) k
                where k in ('name', 'url', 'notes', 'promised_by', 'giver', 'what'))), 0,
  'AC14: no audit payload of the gifts tables has a personal-data key');
select is((select count(*)::int from public.audit_log a where a.table_name = 'gift_items' and a.op = 'UPDATE' and a.row_id = :'ai'
    and a.new_data ->> 'deleted_at' is not null), 1, 'AC14: the soft delete is audited (who/when/what, no values)');
select isnt((select actor_id from public.audit_log where table_name = 'gifts_received' and row_id = :'ar' and op = 'INSERT'), null, 'AC14: the audit records who');
select is((select array_agg(distinct a.op order by a.op) from public.audit_log a where a.table_name = 'gifts_received'), array['INSERT', 'UPDATE'],
  'AC14/D11: the audit records insert and update and never a delete (no hard delete exists)');
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.audit_log where table_name in ('gift_items', 'gifts_received') and wedding_id = :'w1_wedding'::uuid), 0,
  'AC12: the audit of W1 gifts is not readable from another wedding');
:su
select tests.login_anon();
select throws_ok($$select * from public.audit_log$$, '42501', null, 'AC14: anon reads no audit_log');
:su

select * from finish();
rollback;
