-- QA (FEAT-2026-020 / T4): security of the editable e-mail texts and of the recovery limiter, AC15, B6, B7.
-- INDEPENDENT ORACLE: written from the brief ("Utenti e permessi", AC6, AC15, B6, B7) and ADR-0009, not from the migration.
-- Actors: pa (founder = partner A), pb (partner B), po (founder of ANOTHER wedding), fam (family), pl (planner),
-- str (no membership), anon, service (the secret key). Brief: only the two partners read and write the texts of their own
-- wedding; family, planner, users without a wedding and anon do neither; nobody deletes (restore empties the fields).
-- All names and e-mails are FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(56);

create temp table ctx (k text primary key, v text);
grant select on ctx to public;
create function pg_temp.act(who text) returns void language plpgsql as $$
begin
  if who = 'anon' then perform tests.login_anon(); return; end if;
  if who = 'service' then perform tests.login_service(); return; end if;
  perform tests.login((select v::uuid from ctx where k = 'u_' || who));
end $$;
create function pg_temp.sub(p text) returns text language plpgsql as $$
declare r record;
begin
  for r in select * from ctx loop p := replace(p, '{' || r.k || '}', r.v); end loop;
  return p;
end $$;
-- one value as `who`: 'NULL' for null, 'ERR <sqlstate>' on error
create function pg_temp.q(who text, p_sql text) returns text language plpgsql as $$
declare v text; r text; v_sql text := pg_temp.sub(p_sql);
begin
  perform pg_temp.act(who);
  begin execute v_sql into v; r := coalesce(v, 'NULL');
  exception when others then r := 'ERR ' || sqlstate; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return r;
end $$;
-- rows touched by a statement as `who`: 'ok:<n>' or 'ERR <sqlstate>'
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

-- Fixtures (as the owner) ---------------------------------------------------------------------------------------
select * from tests.make_wedding('et1') \gset w1_
select * from tests.make_wedding('et2') \gset w2_
select tests.make_user('et1.b@example.test') as ub \gset
select tests.make_user('et1.family@example.test') as ufam \gset
select tests.make_user('et1.planner@example.test') as upl \gset
select tests.make_user('et.stranger@example.test') as ustr \gset
insert into public.wedding_partners (wedding_id, slot, email, user_id) values (:'w1_wedding'::uuid, 'B', 'et1.b@example.test', :'ub'::uuid);
insert into public.memberships (wedding_id, user_id, role, partner_slot) values (:'w1_wedding'::uuid, :'ub'::uuid, 'partner', 'B');
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'ufam'::uuid, 'family'), (:'w1_wedding'::uuid, :'upl'::uuid, 'planner');
insert into ctx values ('w1', :'w1_wedding'), ('w2', :'w2_wedding'), ('u_pa', :'w1_founder'), ('u_pb', :'ub'), ('u_po', :'w2_founder'),
  ('u_fam', :'ufam'), ('u_pl', :'upl'), ('u_str', :'ustr');
-- the texts are written by the partners only: each founder inserts the row of the own wedding
select tests.login(:'w1_founder'::uuid);
insert into public.email_texts (wedding_id, kind, subject, greeting, body) values (:'w1_wedding'::uuid, 'invite', 'Oggetto uno', 'Ciao {nome}', 'Testo uno');
:su
select tests.login(:'w2_founder'::uuid);
insert into public.email_texts (wedding_id, kind, subject, greeting, body) values (:'w2_wedding'::uuid, 'invite', 'Oggetto due', 'Ciao {nome}', 'Testo due');
:su

-- 1. The permission area: partner only, read and write. Nobody else, not even planner or family (brief).
select is(
  (select coalesce(array_agg(role || ':' || action order by role, action), '{}') from private.role_permissions where area = 'email_texts'),
  array['partner:read', 'partner:write'], 'permission area email_texts: exactly partner read + write');

-- 2. READ: both partners see their own wedding only; every other actor sees nothing.
select is(pg_temp.q('pa', $$select count(*) from public.email_texts where wedding_id = '{w1}'$$), '1', 'partner A reads the texts of the own wedding');
select is(pg_temp.q('pb', $$select count(*) from public.email_texts where wedding_id = '{w1}'$$), '1', 'partner B reads the texts of the own wedding');
select is(pg_temp.q('pa', $$select count(*) from public.email_texts where wedding_id = '{w2}'$$), '0', 'partner A reads nothing of another wedding');
select is(pg_temp.q('po', $$select count(*) from public.email_texts where wedding_id = '{w1}'$$), '0', 'a partner of another wedding reads nothing of W1');
select is(pg_temp.q('fam', $$select count(*) from public.email_texts$$), '0', 'family reads nothing');
select is(pg_temp.q('pl', $$select count(*) from public.email_texts$$), '0', 'planner reads nothing');
select is(pg_temp.q('str', $$select count(*) from public.email_texts$$), '0', 'a user without a wedding reads nothing');
select is(pg_temp.q('anon', $$select count(*) from public.email_texts$$), 'ERR 42501', 'anon cannot even select (no grant)');

select is(pg_temp.q('service', $$select count(*) from public.email_texts where wedding_id = '{w1}'$$), '1', 'the secret key reads the texts (the sending jobs need them)');

-- 3. UPDATE of the three texts: the partners only, own wedding only.
select is(pg_temp.x('pa', $$update public.email_texts set subject = 'Nuovo A' where wedding_id = '{w1}' and kind = 'invite'$$), 'ok:1', 'partner A edits the own texts');
select is(pg_temp.x('pb', $$update public.email_texts set greeting = 'Ciao B' where wedding_id = '{w1}' and kind = 'invite'$$), 'ok:1', 'partner B edits the own texts');
select is(pg_temp.x('po', $$update public.email_texts set subject = 'Hacked' where wedding_id = '{w1}'$$), 'ok:0', 'a partner of another wedding edits 0 rows of W1');
select is(pg_temp.x('fam', $$update public.email_texts set subject = 'Hacked' where wedding_id = '{w1}'$$), 'ok:0', 'family edits 0 rows');
select is(pg_temp.x('pl', $$update public.email_texts set subject = 'Hacked' where wedding_id = '{w1}'$$), 'ok:0', 'planner edits 0 rows');
select is(pg_temp.x('str', $$update public.email_texts set subject = 'Hacked' where wedding_id = '{w1}'$$), 'ok:0', 'a user without a wedding edits 0 rows');
select is(pg_temp.x('anon', $$update public.email_texts set subject = 'Hacked'$$), 'ERR 42501', 'anon cannot update');
select is((select subject from public.email_texts where wedding_id = :'w1_wedding'::uuid and kind = 'invite'), 'Nuovo A', 'no refused write left a trace (owner check)');

-- 4. INSERT: the partners only, for their own wedding; kind is one of the four.
select is(pg_temp.x('pa', $$insert into public.email_texts (wedding_id, kind, greeting) values ('{w1}', 'reminder', 'Ciao {nome},')$$), 'ok:1', 'partner A inserts a text of the own wedding');
select is(pg_temp.x('pb', $$insert into public.email_texts (wedding_id, kind, greeting) values ('{w1}', 'digest', 'Ciao')$$), 'ok:1', 'partner B inserts a text of the own wedding');
select is(pg_temp.x('pa', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w2}', 'reminder', 'Altrui')$$), 'ERR 42501', 'partner A cannot insert naming another wedding');
select is(pg_temp.x('po', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'recovery', 'Altrui')$$), 'ERR 42501', 'a partner of another wedding cannot insert into W1');
select is(pg_temp.x('fam', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'recovery', 'Hacked')$$), 'ERR 42501', 'family cannot insert');
select is(pg_temp.x('pl', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'recovery', 'Hacked')$$), 'ERR 42501', 'planner cannot insert');
select is(pg_temp.x('str', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'recovery', 'Hacked')$$), 'ERR 42501', 'a user without a wedding cannot insert');
select is(pg_temp.x('anon', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'recovery', 'Hacked')$$), 'ERR 42501', 'anon cannot insert');
select is(pg_temp.x('pa', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'invite', 'Doppione')$$), 'ERR 23505', 'one row per wedding and kind (the second insert is refused)');
select isnt(pg_temp.x('pa', $$insert into public.email_texts (wedding_id, kind, subject) values ('{w1}', 'newsletter', 'Altro')$$), 'ok:1', 'only the four kinds exist');
select is((select count(*)::int from public.email_texts where wedding_id = :'w2_wedding'::uuid), 1, 'W2 still holds only its own row after every attack on it');

-- 5. NO DELETE for anybody on the API (restoring the defaults empties the fields).
select is(pg_temp.x('pa', $$delete from public.email_texts where wedding_id = '{w1}'$$), 'ERR 42501', 'partner A cannot delete');
select is(pg_temp.x('pb', $$delete from public.email_texts where wedding_id = '{w1}'$$), 'ERR 42501', 'partner B cannot delete');
select is(pg_temp.x('po', $$delete from public.email_texts where wedding_id = '{w1}'$$), 'ERR 42501', 'a partner of another wedding cannot delete');
select is(pg_temp.x('anon', $$delete from public.email_texts$$), 'ERR 42501', 'anon cannot delete');

-- 6. Column grants: only the three texts are editable; kind, wedding, version and audit columns never.
select is(pg_temp.x('pa', $$update public.email_texts set kind = 'digest' where wedding_id = '{w1}' and kind = 'reminder'$$), 'ERR 42501', 'kind is not editable');
select is(pg_temp.x('pa', $$update public.email_texts set wedding_id = '{w2}' where wedding_id = '{w1}'$$), 'ERR 42501', 'a row never moves to another wedding');
select is(pg_temp.x('pa', $$update public.email_texts set version = 99 where wedding_id = '{w1}'$$), 'ERR 42501', 'version is not editable');
select is(pg_temp.x('pa', $$update public.email_texts set updated_by = null where wedding_id = '{w1}'$$), 'ERR 42501', 'updated_by is not editable');
select is(pg_temp.x('pa', $$update public.email_texts set created_by = null where wedding_id = '{w1}'$$), 'ERR 42501', 'created_by is not editable');
select is(pg_temp.x('pa', $$insert into public.email_texts (wedding_id, kind, version) values ('{w1}', 'recovery', 5)$$), 'ERR 42501', 'version cannot be set on insert');

-- 7. Restore = empty the fields (null is the default), allowed to the partner, and the row stays.
select is(pg_temp.x('pb', $$update public.email_texts set subject = null, greeting = null, body = null where wedding_id = '{w1}' and kind = 'invite'$$), 'ok:1', 'restore: partner empties the three fields');
select is((select (subject is null and greeting is null and body is null) from public.email_texts where wedding_id = :'w1_wedding'::uuid and kind = 'invite'), true, 'restore: the three fields are null again');
select is((select count(*)::int from public.email_texts where wedding_id = :'w1_wedding'::uuid and kind = 'invite'), 1, 'restore: the row is still there');

-- 8. Audit (B6): who, when and which e-mail, never the text.
select is(pg_temp.x('pa', $$update public.email_texts set body = 'QA-SENTINEL-4f9a', greeting = 'QA-SENTINEL-4f9a-s' where wedding_id = '{w1}' and kind = 'reminder'$$), 'ok:1',
  'the sentinel text is written (control for the audit checks)');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'email_texts' and wedding_id = :'w1_wedding'::uuid), '>', 0,
  'the texts are audited (control)');
select is((select count(*)::int from public.audit_log where to_jsonb(audit_log)::text like '%QA-SENTINEL-4f9a%'), 0,
  'no audit row, in any column, carries the text of the three fields');
select is((select count(*)::int from public.audit_log where to_jsonb(audit_log)::text like '%Oggetto uno%' or to_jsonb(audit_log)::text like '%Nuovo A%' or to_jsonb(audit_log)::text like '%Testo uno%'), 0,
  'earlier texts (insert and update) are not in the audit either');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'email_texts' and to_jsonb(audit_log)::text like '%' || :'w1_founder' || '%'), '>', 0,
  'the audit names who changed it');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'email_texts' and to_jsonb(audit_log)::text like '%reminder%'), '>', 0,
  'the audit names which e-mail (kind)');

-- 9. recovery_take (B7, ADR-0009): the secret key only; the attempts table is closed to every API role.
select is(
  (select array_agg(r order by r) from unnest(array['anon', 'authenticated', 'service_role']) r
   where has_function_privilege(r, 'public.recovery_take(bytea, bytea)', 'execute')),
  array['service_role'], 'recovery_take: only service_role can execute it');
select is(pg_temp.q('anon', $$select public.recovery_take(extensions.digest('et-anon', 'sha256'))$$), 'ERR 42501', 'anon calls recovery_take: refused');
select is(pg_temp.q('pa', $$select public.recovery_take(extensions.digest('et-user', 'sha256'), extensions.digest('et-ip', 'sha256'))$$), 'ERR 42501', 'a signed-in partner calls recovery_take: refused');
select is(pg_temp.q('service', $$select public.recovery_take(extensions.digest('et-svc-' || clock_timestamp()::text, 'sha256'))->>'allowed'$$), 'true', 'the secret key calls recovery_take and is allowed');
select is(
  (select array_agg(r order by r) from unnest(array['anon', 'authenticated']) r
   where has_table_privilege(r, 'private.recovery_attempts', 'select') or has_table_privilege(r, 'private.recovery_attempts', 'insert')
      or has_table_privilege(r, 'private.recovery_attempts', 'update') or has_table_privilege(r, 'private.recovery_attempts', 'delete')),
  null, 'recovery_attempts: no privilege for anon or authenticated');
select is((select relrowsecurity from pg_class where oid = 'private.recovery_attempts'::regclass), true, 'recovery_attempts: RLS on');
select is(pg_temp.x('pa', $$select 1 from private.recovery_attempts$$), 'ERR 42501', 'a user cannot read the attempts (schema private closed)');
select is(pg_temp.x('anon', $$insert into private.recovery_attempts (email_key) values (extensions.digest('et-x', 'sha256'))$$), 'ERR 42501', 'anon cannot write the attempts');

select * from finish();
rollback;
