-- QA (T13, T23) FEAT-2026-026: privileges "as in production" for everything M1 (rsvp_splits), M2 (invite_settings) and
-- M3 (invites_sent) create or change, straight from the catalog, plus the RLS between two weddings and the refusal of
-- every role without `guests/write` (f2-qa QA-2, the answer: `anon` runs NOTHING, not even rsvp_page, which is for service_role only).
-- HTTP/integration twins: tests/integration/rsvp.division*.test.ts, tests/acceptance/rsvp.invitation.test.ts.
-- All data is FAKE (@example.test). One transaction, rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(499);
-- production has no default table grant for service_role (FEAT-2026-022): the same here, inside this transaction
revoke all on all tables in schema public from service_role;

-- ===== 0. Fixtures: W1 (founder), W2 (founder), a stranger, family, a planner ================================
select * from tests.make_wedding('qi1') \gset w1_
select * from tests.make_wedding('qi2') \gset w2_
select tests.make_user('qi.stranger@example.test') as stranger \gset
select tests.make_user('qi.family@example.test') as fam \gset
select tests.make_user('qi.planner@example.test') as plan_user \gset
insert into public.memberships (wedding_id, user_id, role) values
  (:'w1_wedding'::uuid, :'fam'::uuid, 'family'), (:'w1_wedding'::uuid, :'plan_user'::uuid, 'planner');
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
update public.wedding_partners set first_name = 'Tito' where wedding_id = :'w2_wedding'::uuid and slot = 'A';

select 'a1000000-0000-4000-8000-000000000001'::uuid as g1, 'a1000000-0000-4000-8000-000000000002'::uuid as g2,
  'a1000000-0000-4000-8000-000000000003'::uuid as g3, 'a1000000-0000-4000-8000-0000000000b1'::uuid as x1,
  'a1000000-0000-4000-8000-0000000000b2'::uuid as x2, 'a1000000-0000-4000-8000-0000000000c1'::uuid as grp1,
  'a1000000-0000-4000-8000-0000000000c2'::uuid as grp2, 'a1000000-0000-4000-8000-0000000000d1'::uuid as sp1,
  'a1000000-0000-4000-8000-0000000000d2'::uuid as sp2, 'a1000000-0000-4000-8000-0000000000e1'::uuid as l1,
  'a1000000-0000-4000-8000-0000000000e2'::uuid as l2 \gset
insert into public.guest_groups (id, wedding_id, name, rsvp_mode) values
  (:'grp1', :'w1_wedding'::uuid, 'Gruppo Uno', 'custom'), (:'grp2', :'w2_wedding'::uuid, 'Gruppo Due', 'custom');
insert into public.guests (id, wedding_id, first_name, group_id) values
  (:'g1', :'w1_wedding'::uuid, 'Anna', :'grp1'), (:'g2', :'w1_wedding'::uuid, 'Luca', :'grp1'), (:'g3', :'w1_wedding'::uuid, 'Marta', :'grp1'),
  (:'x1', :'w2_wedding'::uuid, 'Nina', :'grp2'), (:'x2', :'w2_wedding'::uuid, 'Paolo', :'grp2');
insert into public.rsvp_splits (id, wedding_id, group_id) values (:'sp1', :'w1_wedding'::uuid, :'grp1'), (:'sp2', :'w2_wedding'::uuid, :'grp2');
insert into public.rsvp_split_people (guest_id, split_id, wedding_id) values
  (:'g1', :'sp1', :'w1_wedding'::uuid), (:'g2', :'sp1', :'w1_wedding'::uuid), (:'x1', :'sp2', :'w2_wedding'::uuid), (:'x2', :'sp2', :'w2_wedding'::uuid);
insert into public.rsvp_name_order (guest_id, wedding_id, position) values (:'g2', :'w1_wedding'::uuid, 1), (:'x2', :'w2_wedding'::uuid, 1);
insert into public.invite_settings (wedding_id, wedding_style, wedding_palette, party_style, party_palette, first_partner) values
  (:'w1_wedding'::uuid, 'fedi', 2, 'luci', 3, 1), (:'w2_wedding'::uuid, 'fioritura', 1, 'champagne', 1, 2);
insert into public.invite_texts (wedding_id, event, field, value) values
  (:'w1_wedding'::uuid, 'wedding', 'phrase', 'frase uno'), (:'w2_wedding'::uuid, 'wedding', 'phrase', 'frase due');
insert into public.rsvp_links (id, wedding_id, split_id, token_hash) values
  (:'l1', :'w1_wedding'::uuid, :'sp1', extensions.digest('qi-l1', 'sha256')),
  (:'l2', :'w2_wedding'::uuid, :'sp2', extensions.digest('qi-l2', 'sha256'));

-- M3: one copy per wedding, written by the owner of the tables (the functions are tried below and in invites_sent)
insert into public.sent_invites (id, wedding_id, link_id, channel, event, sent_by, mark, style, palette, couple, phrase, message) values
  ('a1000000-0000-4000-8000-0000000000f1', :'w1_wedding'::uuid, :'l1', 'video', 'wedding', :'w1_founder'::uuid, '2027-01-05', 'fedi', 2, '{Jolanda}', 'frase uno', 'Ciao {nomi} {link}'),
  ('a1000000-0000-4000-8000-0000000000f2', :'w2_wedding'::uuid, :'l2', 'message', 'wedding', :'w2_founder'::uuid, '2027-01-05', 'fioritura', 1, '{Tito}', 'frase due', 'Ciao {nomi} {link}');
insert into public.sent_invite_people (wedding_id, sent_id, position, part, guest_id, first_name) values
  (:'w1_wedding'::uuid, 'a1000000-0000-4000-8000-0000000000f1', 1, 'wedding', :'g1', 'Anna'), (:'w1_wedding'::uuid, 'a1000000-0000-4000-8000-0000000000f1', 2, 'wedding', :'g2', 'Luca'),
  (:'w2_wedding'::uuid, 'a1000000-0000-4000-8000-0000000000f2', 1, 'wedding', :'x1', 'Nina');

-- ===== 1. Catalog: the seven new tables ============================================================
create temp table qi_tables as select t from unnest(array['rsvp_splits', 'rsvp_split_people', 'rsvp_name_order', 'invite_settings', 'invite_texts', 'sent_invites', 'sent_invite_people']) t;
select is(relrowsecurity, true, 'RLS on ' || t) from qi_tables join pg_class c on c.oid = ('public.' || t)::regclass;
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = t and cmd <> 'SELECT'), 0, 'no write policy on ' || t) from qi_tables;
select is(has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete, truncate, references, trigger')
       or has_any_column_privilege('anon', 'public.' || t, 'select, insert, update, references'), false, 'anon: nothing on ' || t) from qi_tables;
select is(has_table_privilege('service_role', 'public.' || t, 'select, insert, update, delete, truncate, references, trigger')
       or has_any_column_privilege('service_role', 'public.' || t, 'select, insert, update, references'), false, 'service_role: nothing on ' || t) from qi_tables;
select is(has_table_privilege('authenticated', 'public.' || t, 'select'), true, 'authenticated reads ' || t || ' (RLS guests/read)') from qi_tables;
select is(has_table_privilege('authenticated', 'public.' || t, 'insert, update, delete, truncate, references, trigger')
       or has_any_column_privilege('authenticated', 'public.' || t, 'insert, update, references'), false, 'authenticated: select only on ' || t) from qi_tables;
select is((select count(*)::int from pg_class c, aclexplode(c.relacl) a where c.oid = ('public.' || t)::regclass and a.grantee = 0), 0, 'no PUBLIC grant on ' || t) from qi_tables;

-- the new columns of tables that existed before: readable by the partners only, written by nobody but the functions
create temp table qi_cols as select * from (values ('rsvp_links', 'split_id'), ('rsvp_links', 'invite_at'), ('rsvp_links', 'invite_marks'), ('gift_reservations', 'split_id')) v (tbl, col);
select is(has_column_privilege('anon', 'public.' || tbl, col, 'select, insert, update, references'), false, 'anon: nothing on ' || tbl || '.' || col) from qi_cols;
select is(has_column_privilege('service_role', 'public.' || tbl, col, 'select, insert, update, references'), false, 'service_role: nothing on ' || tbl || '.' || col) from qi_cols;
select is(has_column_privilege('authenticated', 'public.' || tbl, col, 'insert, update, references'), false, 'authenticated cannot write ' || tbl || '.' || col) from qi_cols;
select is(has_column_privilege('authenticated', 'public.rsvp_links', 'token_hash', 'select'), false, 'the token hash is still unreadable');

-- ===== 2. Catalog: every function M1, M2, M3 and M4 create or replace ========================================
-- who: u = authenticated with guests/write (couple RPCs), s = service_role only (the public page), n = nobody (private)
create temp table qi_fns (sig text, who text);
insert into qi_fns values
  ('public.rsvp_set_split(uuid,integer,text,jsonb)', 'u'), ('public.rsvp_set_name_order(uuid[],uuid[])', 'u'),
  ('public.invite_settings_save(integer,jsonb)', 'u'), ('public.invite_text_save(text,text,integer,text)', 'u'),
  ('public.rsvp_open_invite(uuid,timestamptz)', 'u'), ('public.rsvp_mark_shared(uuid,timestamptz,boolean)', 'u'),
  ('public.rsvp_unmark_shared(uuid,jsonb)', 'u'), ('public.rsvp_status(timestamptz)', 'u'),
  ('public.rsvp_create_links(jsonb,timestamptz)', 'u'), ('public.rsvp_rotate_link(uuid,uuid,bytea,timestamptz)', 'u'),
  ('public.create_guest_family(text,text,jsonb)', 'u'), ('public.gift_reservations_list()', 'u'),
  ('public.gift_reservation_restore(uuid,uuid,uuid,uuid)', 'u'), ('public.gift_reservation_remove(uuid)', 'u'),
  ('public.rsvp_page(bytea,bytea,timestamptz)', 's'), ('public.rsvp_gift_choose(bytea,bytea,uuid,text,text,timestamptz)', 's'),
  ('private.rsvp_links_guard_target()', 'n'), ('private.rsvp_targets(uuid)', 'n'), ('private.rsvp_cover(uuid,uuid,timestamptz)', 'n'),
  ('private.rsvp_people_order(uuid,boolean)', 'n'), ('private.rsvp_splits_json(uuid,uuid)', 'n'), ('private.rsvp_names(uuid,uuid[])', 'n'),
  ('private.rsvp_split_label(uuid,uuid)', 'n'), ('private.guests_rsvp_delete()', 'n'), ('private.rsvp_origin_free(uuid,uuid)', 'n'),
  ('private.rsvp_link_target(uuid)', 'n'), ('private.gift_live_choices(uuid,uuid,uuid,uuid)', 'n'), ('private.rsvp_gifts_json(uuid,uuid)', 'n'),
  ('private.invite_text_clean(text,text)', 'n'), ('private.invite_texts_check()', 'n'), ('private.invite_settings_json(uuid)', 'n'),
  ('private.invite_has_couple(uuid)', 'n'), ('private.rsvp_invitation_json(uuid,uuid,timestamptz)', 'n'),
  ('private.rsvp_mark_link(uuid,timestamptz,boolean,boolean)', 'n'),
  ('public.invite_prepare(uuid,timestamptz)', 'u'), ('public.invite_mark_sent(uuid,text,jsonb,text,text,timestamptz,timestamptz)', 'u'),
  ('public.invite_unmark_sent(uuid)', 'u'), ('public.invite_sent_list(uuid[],timestamptz,integer)', 'u'), ('public.invite_sent_latest()', 'u'),
  ('private.guests_sent_delete()', 'n'), ('private.invite_part_json(uuid,text,uuid[])', 'n'), ('private.invite_message_clean(text,boolean)', 'n'),
  ('private.invite_sent_json(public.sent_invites)', 'n'),
  ('public.invite_email_claim(uuid,text,uuid,text,jsonb,text,uuid,boolean,integer,timestamptz)', 'u'), ('public.invite_email_settle(uuid,text,text,text)', 'u'), ('public.invite_email_usage(text,integer)', 'u'),  -- M4
  ('private.invite_email_status(public.sent_invites)', 'n'), ('private.invite_same_card(public.sent_invites,jsonb)', 'n'), ('private.invite_email_used(uuid,text,integer)', 'n');
select ok(to_regprocedure(sig) is not null, 'exists: ' || sig) from qi_fns;
select is(has_function_privilege('anon', to_regprocedure(sig), 'execute'), false, 'anon cannot EXECUTE ' || sig) from qi_fns;
select is(has_function_privilege('authenticated', to_regprocedure(sig), 'execute'), who = 'u', 'authenticated EXECUTE ' || sig || ': ' || (who = 'u')::text) from qi_fns;
-- service_role: the public page yes; the private helpers and the ten RPCs that did not exist before never. The older
-- RPCs it still may execute (default privileges of Supabase) raise `forbidden` without a user: see section 5.
select is(has_function_privilege('service_role', to_regprocedure(sig), 'execute'), who = 's', 'service_role EXECUTE ' || sig || ': ' || (who = 's')::text)
  from qi_fns where who <> 'u' or sig ~ 'rsvp_set_split|rsvp_set_name_order|invite_settings_save|invite_text_save|rsvp_open_invite|invite_prepare|invite_mark_sent|invite_unmark_sent|invite_sent|invite_email';
select is((select count(*)::int from pg_proc p, aclexplode(p.proacl) a where p.oid = to_regprocedure(sig) and a.grantee = 0), 0, 'no PUBLIC grant: ' || sig) from qi_fns;
select ok(coalesce((select p.proconfig from pg_proc p where p.oid = to_regprocedure(sig)) @> array['search_path=pg_catalog, pg_temp'], false), 'search_path fixed: ' || sig)
  from qi_fns where who <> 'n' or sig ~ 'guests_(rsvp|sent)_delete';
select is((select p.prosecdef from pg_proc p where p.oid = to_regprocedure(sig)), true, 'SECURITY DEFINER: ' || sig) from qi_fns where who in ('u', 's') and sig not like '%rsvp_status%';

-- the three overloads M1 and M2 replaced are gone (a stale overload would keep the old grants)
select is(to_regprocedure('public.rsvp_mark_shared(uuid,timestamptz)'), null, 'the old rsvp_mark_shared(uuid,timestamptz) is gone');
select is(to_regprocedure('public.gift_reservation_restore(uuid,uuid,uuid)'), null, 'the old gift_reservation_restore(uuid,uuid,uuid) is gone');
select is(to_regprocedure('private.gift_live_choices(uuid,uuid,uuid)'), null, 'the old gift_live_choices(uuid,uuid,uuid) is gone');

-- ===== 3. RLS between two weddings, per table ========================================================
select tests.login(:'w1_founder'::uuid);
select is((select count(*)::int from public.rsvp_splits), 1, 'W1 partner: one invitation (its own)');
select is((select count(*)::int from public.rsvp_split_people), 2, 'W1 partner: its two people');
select is((select count(*)::int from public.rsvp_name_order), 1, 'W1 partner: its name order');
select is((select count(*)::int from public.invite_settings), 1, 'W1 partner: its choices');
select is((select wedding_style from public.invite_settings), 'fedi', 'W1 partner reads its own style');
select is((select count(*)::int from public.invite_texts), 1, 'W1 partner: its text');
select is((select count(*)::int from public.rsvp_splits where wedding_id = :'w2_wedding'::uuid)
        + (select count(*)::int from public.rsvp_split_people where wedding_id = :'w2_wedding'::uuid)
        + (select count(*)::int from public.rsvp_name_order where wedding_id = :'w2_wedding'::uuid)
        + (select count(*)::int from public.invite_settings where wedding_id = :'w2_wedding'::uuid)
        + (select count(*)::int from public.invite_texts where wedding_id = :'w2_wedding'::uuid), 0, 'W1 partner reads nothing of W2');
select is((select string_agg(id::text, ',') from public.sent_invites), 'a1000000-0000-4000-8000-0000000000f1', 'W1 partner: its own copy only');
select is((select string_agg(first_name, ',' order by position) from public.sent_invite_people), 'Anna,Luca', 'W1 partner: the names of its own copy only');
select is((select count(*)::int from public.rsvp_links where split_id = :'sp2'), 0, 'W1 partner does not see W2''s invitation link');
select is((select count(*)::int from public.rsvp_links where split_id = :'sp1'), 1, 'W1 partner sees its own invitation link');
select is((select invite_at is null from public.rsvp_links where id = :'l1'), true, 'the mark columns are readable by the partner');
:su
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.rsvp_splits where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.rsvp_split_people where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.rsvp_name_order where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.invite_settings where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.invite_texts where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.sent_invites where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.sent_invite_people where wedding_id = :'w1_wedding'::uuid)
        + (select count(*)::int from public.rsvp_links where wedding_id = :'w1_wedding'::uuid), 0, 'W2 partner reads nothing of W1');
select is((select count(*)::int from public.rsvp_splits), 1, 'W2 partner: its own invitation');
:su
select tests.login(:'stranger'::uuid);
select is((select count(*)::int from public.rsvp_splits) + (select count(*)::int from public.rsvp_split_people) + (select count(*)::int from public.rsvp_name_order)
        + (select count(*)::int from public.invite_settings) + (select count(*)::int from public.invite_texts)
        + (select count(*)::int from public.sent_invites) + (select count(*)::int from public.sent_invite_people), 0, 'no wedding: reads nothing');
:su
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.rsvp_splits) + (select count(*)::int from public.rsvp_split_people) + (select count(*)::int from public.rsvp_name_order)
        + (select count(*)::int from public.invite_settings) + (select count(*)::int from public.invite_texts)
        + (select count(*)::int from public.sent_invites) + (select count(*)::int from public.sent_invite_people),
  case when public.has_permission(:'w1_wedding'::uuid, 'guests', 'read') then 9 else 0 end, 'family: as much as guests/read allows, never W2');
:su
select tests.login(:'plan_user'::uuid);
select is((select count(*)::int from public.rsvp_splits where wedding_id <> :'w1_wedding'::uuid), 0, 'planner: never another wedding''s invitation');
:su
select tests.login_anon();
select throws_ok($$select count(*) from public.rsvp_splits$$, '42501', null, 'anon: rsvp_splits refused');
select throws_ok($$select count(*) from public.invite_texts$$, '42501', null, 'anon: invite_texts refused');
select throws_ok($$select count(*) from public.sent_invites$$, '42501', null, 'anon: sent_invites refused');
select throws_ok($$select count(*) from public.sent_invite_people$$, '42501', null, 'anon: sent_invite_people refused');
:su
select tests.login_service();
select throws_ok($$select count(*) from public.rsvp_split_people$$, '42501', null, 'service_role: rsvp_split_people refused (production has no default grant)');
select throws_ok($$select count(*) from public.invite_settings$$, '42501', null, 'service_role: invite_settings refused');
select throws_ok($$select count(*) from public.sent_invites$$, '42501', null, 'service_role: sent_invites refused');
select throws_ok($$select count(*) from public.sent_invite_people$$, '42501', null, 'service_role: sent_invite_people refused');
:su

-- ===== 4. Writes are not reachable through the tables, only through the functions =====================
select tests.login(:'w1_founder'::uuid);
select throws_ok(format($$insert into public.rsvp_splits (wedding_id, group_id) values (%L, %L)$$, :'w1_wedding', :'grp1'), '42501', null, 'partner: no insert into rsvp_splits');
select throws_ok(format($$update public.invite_settings set wedding_style = 'ceralacca' where wedding_id = %L$$, :'w1_wedding'), '42501', null, 'partner: no update of invite_settings');
select throws_ok($$delete from public.invite_texts$$, '42501', null, 'partner: no delete from invite_texts');
select throws_ok($$update public.sent_invites set phrase = 'x'$$, '42501', null, 'partner: a copy is never changed');
select throws_ok($$delete from public.sent_invites$$, '42501', null, 'partner: nor deleted, but by its Annulla');
select throws_ok($$update public.sent_invite_people set first_name = 'Marta'$$, '42501', null, 'partner: nor are its names');
select throws_ok(format($$update public.rsvp_links set invite_at = now() where id = %L$$, :'l1'), '42501', null, 'partner: no direct write of the mark');
select throws_ok(format($$update public.rsvp_links set split_id = %L where id = %L$$, :'sp2', :'l1'), '42501', null, 'partner: no direct write of split_id');
:su

-- ===== 5. EXECUTE: every role without guests/write is refused, and nothing changes ====================
select md5(coalesce(string_agg(x, '|' order by x), '')) as s_before from (
  select r::text x from public.rsvp_splits r union all select r::text from public.rsvp_split_people r union all select r::text from public.rsvp_name_order r
  union all select r::text from public.invite_settings r union all select r::text from public.invite_texts r
  union all select r::text from public.sent_invites r union all select r::text from public.sent_invite_people r
  union all select r::text from public.rsvp_links r where wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid)) t \gset
create temp table qi_calls (fn text, args text);
insert into qi_calls values
  ('rsvp_set_split', format('%L::uuid, 1, ''custom'', null::jsonb', :'grp1')),
  ('rsvp_set_name_order', format('array[%L]::uuid[], array[%L]::uuid[]', :'g1', :'g1')),
  ('invite_settings_save', '1, ''{"wedding_style":"fedi"}''::jsonb'),
  ('invite_text_save', '''wedding'', ''phrase'', 1, ''x'''),
  ('rsvp_open_invite', format('%L::uuid, null::timestamptz', :'l1')),
  ('rsvp_mark_shared', format('%L::uuid, null::timestamptz, true', :'l1')),
  ('rsvp_unmark_shared', format('%L::uuid, ''{"shared_at":null,"shared_by":null,"people":[]}''::jsonb', :'l1')),
  ('rsvp_create_links', '''[]''::jsonb, null::timestamptz'),
  ('rsvp_rotate_link', format('%L::uuid, gen_random_uuid(), extensions.digest(''x'', ''sha256''), null::timestamptz', :'l1')),
  ('create_guest_family', '''Gruppo X'', ''both'', ''[]''::jsonb'),
  ('invite_prepare', format('%L::uuid, null::timestamptz', :'l1')),
  ('invite_mark_sent', format('%L::uuid, ''video'', ''{"wedding":{"couple":["Jolanda"],"people":[]},"party":null}''::jsonb, ''{link}''', :'l1')),
  ('invite_unmark_sent', '''a1000000-0000-4000-8000-0000000000f1''::uuid'),
  ('invite_sent_list', format('array[%L]::uuid[]', :'g1')),
  ('invite_sent_latest', ''),
  ('invite_email_claim', format('%L::uuid, ''wedding'', %L::uuid, ''x'', ''{"subject":"a","message":"b"}''::jsonb, ''gmail''', :'l1', :'g1')),
  ('invite_email_settle', '''a1000000-0000-4000-8000-0000000000f3''::uuid, ''x'', ''sent'''),
  ('invite_email_usage', '''gmail''');
grant select on qi_calls to public;
select tests.login_anon();
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', null, 'anon: ' || fn) from qi_calls;
:su
select tests.login_service();
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', null, 'service_role: ' || fn) from qi_calls;
:su
select tests.login(:'stranger'::uuid);
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'no wedding: ' || fn) from qi_calls;
:su
select tests.login(:'fam'::uuid);
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'family: ' || fn) from qi_calls;
:su
select tests.login(:'plan_user'::uuid);
select throws_ok(format($$select public.%I(%s)$$, fn, args), '42501', 'forbidden', 'planner (no guests/write): ' || fn) from qi_calls;
:su
select md5(coalesce(string_agg(x, '|' order by x), '')) as s_after from (
  select r::text x from public.rsvp_splits r union all select r::text from public.rsvp_split_people r union all select r::text from public.rsvp_name_order r
  union all select r::text from public.invite_settings r union all select r::text from public.invite_texts r
  union all select r::text from public.sent_invites r union all select r::text from public.sent_invite_people r
  union all select r::text from public.rsvp_links r where wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid)) t \gset
select is(:'s_after'::text, :'s_before'::text, 'no refused call changed a single row of the new tables or the links');

-- the other wedding's partner has guests/write, but only on ITS wedding: W1's objects look like they do not exist
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$select public.rsvp_set_split(%L::uuid, 1, 'together', null)$$, :'grp1'), 'P0001', 'group_changed', 'W2 partner on W1''s group: same answer as a missing group');
select throws_ok(format($$select public.rsvp_mark_shared(%L::uuid, null, true)$$, :'l1'), 'P0001', 'link_not_found', 'W2 partner on W1''s link: link_not_found');
select throws_ok(format($$select public.rsvp_open_invite(%L::uuid)$$, :'l1'), 'P0001', 'link_not_found', 'W2 partner on W1''s link: open_invite not found');
select throws_ok(format($$select public.rsvp_unmark_shared(%L::uuid, '{"shared_at":null,"shared_by":null,"people":[]}'::jsonb)$$, :'l1'), 'P0001', 'link_not_found', 'W2 partner on W1''s link: unmark not found');
select throws_ok(format($$select public.invite_prepare(%L::uuid)$$, :'l1'), 'P0001', 'link_not_found', 'W2 partner on W1''s link: nothing to draw');
select throws_ok(format($$select public.invite_mark_sent(%L::uuid, 'video', '{"wedding":{"event":"wedding","style":"fedi","palette":1,"couple":["Tito"],"phrase":"x","people":[{"id":"%s","first_name":"Anna"}]},"party":null}'::jsonb, '{link}')$$, :'l1', :'g1'), 'P0001', 'link_not_found', 'W2 partner on W1''s link: no send');
select is(public.invite_unmark_sent('a1000000-0000-4000-8000-0000000000f1') ->> 'restored', 'false', 'W2 partner on W1''s copy: as if it did not exist');
select is(public.invite_unmark_sent(gen_random_uuid()), public.invite_unmark_sent('a1000000-0000-4000-8000-0000000000f1'), 'the same answer as an invented id, field by field');
select is(public.invite_sent_list(array[:'g1']::uuid[]), '{"items": [], "next": null}'::jsonb, 'W2 partner asks for W1''s person: an empty archive');
select is(public.invite_sent_latest()::text !~ 'Anna|Luca|Jolanda|frase uno', true, 'W2 partner: the last sends are its own');
select throws_ok(format($$select public.rsvp_set_name_order(array[%L]::uuid[], array[%L]::uuid[])$$, :'g1', :'g1'), 'P0001', 'order_changed', 'W2 partner on W1''s person: nothing to reorder');
select is((select count(*)::int from public.rsvp_name_order where wedding_id = :'w1_wedding'::uuid), 0, 'and still W2 cannot read W1''s order');
:su
select is((select count(*)::int from public.sent_invites where wedding_id = :'w1_wedding'::uuid), 1, 'W1''s copy is still there');
select is((select count(*)::int from public.rsvp_name_order where guest_id = :'g1'), 0, 'the refused reorder wrote no row for W1''s person');
select is((select invite_at is null from public.rsvp_links where id = :'l1'), true, 'the refused mark wrote nothing on W1''s link');

-- ===== 6. The public page, as service_role, keys of the page ===========================================
-- (a) the same call for the invitation or not: always the same nine keys
select tests.login_service();
select is((select array_agg(k order by k) from jsonb_object_keys(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z')) k),
  array['couple', 'date', 'deadline', 'gifts', 'invitation', 'location', 'ok', 'people', 'theme_id'],
  'rsvp_page, a link never sent: the nine keys');
select is(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z') -> 'invitation', 'null'::jsonb, 'never sent: invitation is JSON null');
:su
update public.rsvp_links set invite_at = '2027-01-05T10:00:00Z', invite_marks = array['2027-01-05T10:00:00Z'::timestamptz] where id = :'l1';
select tests.login_service();
select is((select array_agg(k order by k) from jsonb_object_keys(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z')) k),
  array['couple', 'date', 'deadline', 'gifts', 'invitation', 'location', 'ok', 'people', 'theme_id'],
  'rsvp_page, sent: still the same nine keys');
select is((select array_agg(k order by k) from jsonb_object_keys(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z') -> 'invitation') k),
  array['first', 'party', 'people', 'wedding'], 'rsvp_page, sent: the invitation has four keys');
select is((select array_agg(k order by k) from jsonb_object_keys(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z') -> 'invitation' -> 'wedding') k),
  array['palette', 'phrase', 'style', 'time'], 'rsvp_page, sent: the wedding part has four keys');
select is(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z')::text !~ 'Nina|Paolo|Gruppo Due|frase due', true, 'the page of W1 holds nothing of W2');
select is(public.rsvp_page(extensions.digest('qi-l1', 'sha256'), null, '2027-01-10T10:00:00Z') -> 'invitation' -> 'wedding' ->> 'phrase', 'frase uno', 'it holds W1''s phrase');
select is(public.rsvp_page(extensions.digest('qi-nobody', 'sha256'), null, '2027-01-10T10:00:00Z'), '{"ok": false}'::jsonb, 'an unknown token is exactly { ok: false }');
:su
select tests.login(:'w1_founder'::uuid);
select throws_ok($$select public.rsvp_page(extensions.digest('qi-l1', 'sha256'))$$, '42501', null, 'the couple cannot call the public page');
:su
select tests.login_anon();
select throws_ok($$select public.rsvp_page(extensions.digest('qi-l1', 'sha256'))$$, '42501', null, 'anon cannot call the public page');
:su

select * from finish();
rollback;
