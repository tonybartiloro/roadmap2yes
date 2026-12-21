-- FEAT-2026-020 / T3: public.email_texts. Model (unique, kind immutable, version, audit without the texts),
-- grants (column grants, no DELETE), RLS, the permission area, and the text rules of the BEFORE trigger
-- (permission first: 42501, then normalise and validate: P0001 invalid_text, detail `{field}:{reason}`).
-- Expected values are written BY HAND from brief B10 / plan section 2, never computed. All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(127);

select * from tests.make_wedding('et1') \gset w1_
select * from tests.make_wedding('et2') \gset w2_
select tests.make_user('et.partnerb@example.test') as pb \gset
select tests.make_user('et.family@example.test') as fam \gset
select tests.make_user('et.planner@example.test') as pl \gset
select tests.make_user('et.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role, partner_slot) values
  (:'w1_wedding'::uuid, :'pb'::uuid, 'partner', 'B'),
  (:'w1_wedding'::uuid, :'fam'::uuid, 'family', null),
  (:'w1_wedding'::uuid, :'pl'::uuid, 'planner', null);
select set_config('t.w', :'w1_wedding', false);

-- Writes ONE field of the pre-created row of that kind as the current user. Returns the stored value, or
-- 'E:<sqlstate>:<detail>' when the write is refused.
create function pg_temp.p(p_kind text, p_field text, p_val text) returns text language plpgsql as $$
declare
  r text;
  v_state text;
  v_detail text;
begin
  execute format('update public.email_texts set %I = $1 where wedding_id = $2 and kind = $3 returning %I', p_field, p_field)
    into r using p_val, current_setting('t.w')::uuid, p_kind;
  return r;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_detail = pg_exception_detail;
  return 'E:' || v_state || ':' || coalesce(v_detail, '');
end;
$$;

-- ===== Catalog ======================================================================================
select has_table('public', 'email_texts', 'email_texts exists');
select is((select relrowsecurity from pg_class where oid = 'public.email_texts'::regclass), true, 'RLS is on');
select is((select array_agg(role || ':' || area || ':' || action order by role, action) from private.role_permissions where area = 'email_texts'),
  array['partner:email_texts:read', 'partner:email_texts:write']::text[], 'area email_texts: partner read and write, nobody else');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'public' and table_name = 'email_texts'
  and grantee = 'authenticated' and privilege_type = 'DELETE'), 0, 'authenticated has no DELETE on email_texts');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'public' and table_name = 'email_texts'
  and grantee = 'anon'), 0, 'anon has no privilege on email_texts');
select is((select array_agg(column_name::text order by column_name::text) from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'email_texts' and grantee = 'authenticated' and privilege_type = 'INSERT'),
  array['body', 'greeting', 'kind', 'subject', 'wedding_id']::text[], 'INSERT is granted on 5 columns only');
select is((select array_agg(column_name::text order by column_name::text) from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'email_texts' and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  array['body', 'greeting', 'subject']::text[], 'UPDATE is granted on the 3 text columns only');
select is((select count(*)::int from pg_trigger t where t.tgrelid = 'public.email_texts'::regclass and not t.tgisinternal), 5,
  'five triggers: check, audit cols, version, guard, audit');
select is((select t.tgname::text from pg_trigger t where t.tgrelid = 'public.email_texts'::regclass and not t.tgisinternal
  and (t.tgtype & 2) = 2 order by t.tgname::text limit 1), 'email_texts_0_check', 'the check fires first among the BEFORE triggers (name order)');
select ok(not has_function_privilege('authenticated', 'private.email_text_clean(text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'private.email_texts_check()', 'execute')
  and not has_function_privilege('anon', 'private.email_texts_check()', 'execute'), 'the trigger functions are not executable by API roles');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'private'::regnamespace
  and p.proname in ('email_text_clean', 'email_texts_check') and p.prolang = (select oid from pg_language where lanname = 'plpgsql')
  and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=pg_catalog, pg_temp')), 2, 'both trigger functions: plpgsql with a fixed search_path');
select is((select encode(t.tgargs, 'hex') from pg_trigger t where t.tgrelid = 'public.email_texts'::regclass and t.tgname = 'email_texts_audit'),
  '7375626a656374006772656574696e6700626f647900',  -- subject NUL greeting NUL body NUL
  'the audit trigger excludes subject, greeting, body');

-- ===== Rows and permissions =========================================================================
select tests.login(:'w1_founder'::uuid);
insert into public.email_texts (wedding_id, kind) values
  (:'w1_wedding'::uuid, 'invite'), (:'w1_wedding'::uuid, 'reminder'), (:'w1_wedding'::uuid, 'digest'), (:'w1_wedding'::uuid, 'recovery');
select is((select count(*)::int from public.email_texts), 4, 'partner A creates the four rows (all null = defaults)');
select is((select count(*)::int from public.email_texts where version = 1 and created_by = :'w1_founder'::uuid and subject is null and greeting is null and body is null), 4,
  'version 1, author set, fields null');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind) values (%L, 'invite')$$, :'w1_wedding'), '23505', null, 'unique (wedding, kind)');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind) values (%L, 'other')$$, :'w1_wedding'), '23514', null, 'kind is one of the four');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, version) values (%L, 'invite', 7)$$, :'w1_wedding'), '42501', null, 'version is not insertable');
select throws_ok($$delete from public.email_texts$$, '42501', null, 'partner cannot DELETE');
select throws_ok($$update public.email_texts set kind = 'digest' where kind = 'invite'$$, '42501', null, 'kind is not updatable (column grant)');
select throws_ok(format($$update public.email_texts set wedding_id = %L$$, :'w2_wedding'), '42501', null, 'wedding_id is not updatable (column grant)');

select is(pg_temp.p('invite', 'subject', 'Ciao da noi'), 'Ciao da noi', 'partner A writes a subject');
select is((select version from public.email_texts where kind = 'invite'), 2, 'the version moved by one');
:su
select tests.login(:'pb'::uuid);
select is(pg_temp.p('invite', 'greeting', 'Ciao {nome},'), 'Ciao {nome},', 'partner B writes the same row');
select is((select updated_by from public.email_texts where kind = 'invite'), :'pb'::uuid, 'updated_by is partner B');
select is((select subject from public.email_texts where kind = 'invite'), 'Ciao da noi', 'the other fields are kept');
select throws_ok($$update public.email_texts set subject = subject, kind = 'digest'$$, '42501', null, 'kind stays out of the grant also for B');

-- Direct writes by anybody with no user (service key, owner) are refused too: no auth.uid() means no permission.
reset role;
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'digest', 'x')$$, :'w2_wedding'), '42501', null, 'owner without a user: 42501');
select tests.login_service();
select throws_ok(format($$update public.email_texts set subject = 'x' where wedding_id = %L$$, :'w1_wedding'), '42501', null, 'service key: 42501');
:su
select tests.login_anon();
select throws_ok($$select * from public.email_texts$$, '42501', null, 'anon cannot read');
:su

-- Other roles: nothing visible, nothing written. 42501 comes BEFORE any text rule (the text below is invalid on purpose).
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.email_texts), 0, 'family sees no row');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'digest', %L)$$, :'w1_wedding', 'https://x.test'), '42501', null,
  'family: INSERT is 42501, not invalid_text');
select is(pg_temp.p('invite', 'subject', 'family'), null, 'family: UPDATE hits no row');
:su
select tests.login(:'pl'::uuid);
select is((select count(*)::int from public.email_texts), 0, 'planner sees no row');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'digest', %L)$$, :'w1_wedding', 'https://x.test'), '42501', null,
  'planner: INSERT is 42501, not invalid_text');
:su
select tests.login(:'st'::uuid);
select is((select count(*)::int from public.email_texts), 0, 'a stranger sees no row');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'digest', %L)$$, :'w1_wedding', repeat('x', 500)), '42501', null,
  'stranger: INSERT is 42501, not invalid_text');
:su
select tests.login(:'w2_founder'::uuid);
select is((select count(*)::int from public.email_texts), 0, 'the other wedding''s partner sees no row of W1');
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'digest', 'x')$$, :'w1_wedding'), '42501', null, 'the other wedding''s partner cannot write W1');
:su

-- ===== Text rules ===================================================================================
select tests.login(:'w1_founder'::uuid);

-- limits: exact and +1 (code points; emoji count as 1)
select is(pg_temp.p('digest', 'subject', repeat('a', 100)), repeat('a', 100), 'subject: 100 accepted');
select is(pg_temp.p('digest', 'subject', repeat('a', 101)), 'E:P0001:subject:too_long', 'subject: 101 refused');
select is(pg_temp.p('digest', 'greeting', repeat('a', 80)), repeat('a', 80), 'greeting: 80 accepted');
select is(pg_temp.p('digest', 'greeting', repeat('a', 81)), 'E:P0001:greeting:too_long', 'greeting: 81 refused');
select is(pg_temp.p('digest', 'body', repeat('a', 1000)), repeat('a', 1000), 'body: 1000 accepted');
select is(pg_temp.p('digest', 'body', repeat('a', 1001)), 'E:P0001:body:too_long', 'body: 1001 refused');
select is(pg_temp.p('digest', 'subject', repeat(chr(128512), 100)), repeat(chr(128512), 100), 'a simple emoji counts 1: 100 accepted');
select is(pg_temp.p('digest', 'subject', repeat(chr(128512), 101)), 'E:P0001:subject:too_long', 'a simple emoji counts 1: 101 refused');
select is(pg_temp.p('digest', 'body', chr(128104) || chr(8205) || chr(128105) || chr(8205) || chr(128103)), chr(128104) || chr(8205) || chr(128105) || chr(8205) || chr(128103),
  'a composed emoji (family, with U+200D) is accepted');
select is(pg_temp.p('digest', 'subject', repeat('a', 100) || ' '), repeat('a', 100), 'the limit counts after the trim');

-- line breaks
select is(pg_temp.p('digest', 'body', 'a' || chr(13) || chr(10) || 'b'), E'a\nb', 'CRLF -> LF');
select is(pg_temp.p('digest', 'body', 'a' || chr(13) || 'b'), E'a\nb', 'CR -> LF');
select is(pg_temp.p('digest', 'body', 'a' || chr(133) || 'b'), E'a\nb', 'U+0085 -> LF');
select is(pg_temp.p('digest', 'body', 'a' || chr(8232) || 'b'), E'a\nb', 'U+2028 -> LF');
select is(pg_temp.p('digest', 'body', 'a' || chr(8233) || 'b'), E'a\nb', 'U+2029 -> LF');
select is(pg_temp.p('digest', 'body', E'a\n\nb'), E'a\n\nb', 'inner blank lines are kept');
select is(pg_temp.p('digest', 'subject', 'a' || chr(133) || 'b'), 'E:P0001:subject:multi_line', 'U+0085 inside a subject is a line break: multi_line');
select is(pg_temp.p('digest', 'subject', E'a\nb'), 'E:P0001:subject:multi_line', 'subject: a line break is refused');
select is(pg_temp.p('digest', 'greeting', E'a\nb'), 'E:P0001:greeting:multi_line', 'greeting: a line break is refused');
select is(pg_temp.p('digest', 'subject', E'a\t' || 'b'), 'a b', 'TAB -> one space');
select is(pg_temp.p('digest', 'body', E'\ta\t'), 'a', 'TAB at the edges: space, then trimmed');

-- trim: every code point of the explicit list, at both edges; and the ones that are NOT in it
select is((select array_agg(c order by c) from unnest(array[32, 10, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8203,
    8239, 8287, 8288, 12288, 65279]) c where pg_temp.p('digest', 'body', chr(c) || chr(c) || 'x' || chr(c)) is distinct from 'x'),
  null::int[], 'every code point of the trim list is trimmed at both edges');
select is((select array_agg(c order by c) from unnest(array[8204, 8205, 6158]) c
    where pg_temp.p('digest', 'subject', 'x' || chr(c)) is distinct from 'x' || chr(c)), null::int[],
  'U+200C, U+200D and U+180E are not in the list: they stay at the edge');
select is(pg_temp.p('digest', 'subject', chr(6158) || 'x'), chr(6158) || 'x', 'U+180E is not trimmed');
select is(pg_temp.p('digest', 'subject', 'a' || chr(8203) || 'b'), 'a' || chr(8203) || 'b', 'inner U+200B is kept');
select is(pg_temp.p('digest', 'body', E'\n\n  a  \n\n'), 'a', 'LF and spaces at the edges');
select is(pg_temp.p('digest', 'body', chr(8232) || 'a' || chr(8233)), 'a', 'U+2028/U+2029 at the edges: LF, then trimmed');
select is(pg_temp.p('digest', 'subject', '   '), null, 'only spaces: null (the default)');
select is(pg_temp.p('digest', 'subject', chr(160) || chr(65279) || chr(12288)), null, 'only list characters: null');
select is((select subject from public.email_texts where kind = 'digest'), null, 'and the stored value is really null');
select is(pg_temp.p('digest', 'body', ''), null, 'empty string: null');
select is(pg_temp.p('digest', 'body', null), null, 'null stays null');

-- control and direction characters
select is(pg_temp.p('digest', 'subject', 'a' || chr(1) || 'b'), 'E:P0001:subject:control_char', 'U+0001 refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(11) || 'b'), 'E:P0001:body:control_char', 'U+000B refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(27) || 'b'), 'E:P0001:body:control_char', 'U+001B refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(127) || 'b'), 'E:P0001:body:control_char', 'U+007F refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(150) || 'b'), 'E:P0001:body:control_char', 'U+0096 refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(159) || 'b'), 'E:P0001:body:control_char', 'U+009F refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8238) || 'b'), 'E:P0001:body:control_char', 'U+202E (right-to-left override) refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8234) || 'b'), 'E:P0001:body:control_char', 'U+202A refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8294) || 'b'), 'E:P0001:body:control_char', 'U+2066 refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8297) || 'b'), 'E:P0001:body:control_char', 'U+2069 refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8206) || 'b'), 'E:P0001:body:control_char', 'U+200E refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8207) || 'b'), 'E:P0001:body:control_char', 'U+200F refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(1564) || 'b'), 'E:P0001:body:control_char', 'U+061C refused');
select is(pg_temp.p('digest', 'body', 'a' || chr(8205) || 'b'), 'a' || chr(8205) || 'b', 'U+200D alone (the emoji joiner) is accepted');

-- web addresses, any case
select is(pg_temp.p('digest', 'body', 'vai su www.esempio.test'), 'E:P0001:body:web_address', 'www. refused');
select is(pg_temp.p('digest', 'body', 'vai su WWW.esempio.test'), 'E:P0001:body:web_address', 'WWW. refused');
select is(pg_temp.p('digest', 'subject', 'HTTPS://x'), 'E:P0001:subject:web_address', 'HTTPS:// refused');
select is(pg_temp.p('digest', 'greeting', 'ftp://x'), 'E:P0001:greeting:web_address', '://refused in the greeting');
select is(pg_temp.p('digest', 'body', 'scrivi a esempio.test'), 'scrivi a esempio.test', 'a bare domain is accepted (B5)');
select is(pg_temp.p('digest', 'body', 'wwwx'), 'wwwx', 'www without a dot is text');

-- placeholders
select is(pg_temp.p('invite', 'body', 'Ciao {nome}, {partner}'), 'Ciao {nome}, {partner}', 'invite: {nome} and {partner}');
select is(pg_temp.p('digest', 'body', 'Ciao {nome}, {partner}'), 'Ciao {nome}, {partner}', 'digest: {nome} and {partner}');
select is(pg_temp.p('reminder', 'body', 'Ciao {nome}'), 'Ciao {nome}', 'reminder: {nome}');
select is(pg_temp.p('recovery', 'body', 'Ciao {nome}'), 'Ciao {nome}', 'recovery: {nome}');
select is(pg_temp.p('reminder', 'body', 'Ciao {partner}'), 'E:P0001:body:unknown_placeholder', 'reminder: {partner} refused');
select is(pg_temp.p('recovery', 'greeting', 'Ciao {partner}'), 'E:P0001:greeting:unknown_placeholder', 'recovery: {partner} refused');
select is(pg_temp.p('invite', 'body', '{Nome}'), 'E:P0001:body:unknown_placeholder', 'case matters: {Nome} refused');
select is(pg_temp.p('invite', 'body', '{link}'), 'E:P0001:body:unknown_placeholder', '{link} refused');
select is(pg_temp.p('invite', 'subject', '{nmoe}'), 'E:P0001:subject:unknown_placeholder', 'a typo is refused');
select is(pg_temp.p('invite', 'body', 'a {} b'), 'E:P0001:body:unknown_placeholder', '{} refused');
select is(pg_temp.p('invite', 'body', 'a { b'), 'a { b', 'a lone brace is text');
select is(pg_temp.p('invite', 'body', 'a } b'), 'a } b', 'a lone closing brace is text');
select is(pg_temp.p('invite', 'body', E'a { b\nc } d'), E'a { b\nc } d', '{ and } on different lines are text');
select is(pg_temp.p('invite', 'body', '{{nome}}'), '{{nome}}', 'braces around an allowed placeholder: the inner one is the token');
select is(pg_temp.p('invite', 'body', '{nome} {x}'), 'E:P0001:body:unknown_placeholder', 'one valid and one unknown: refused');

-- not editable
select is(pg_temp.p('reminder', 'subject', 'Promemoria'), 'E:P0001:subject:not_editable', 'reminder subject is not editable');
select is(pg_temp.p('reminder', 'subject', repeat('a', 101)), 'E:P0001:subject:not_editable', 'not_editable comes before too_long');
select is(pg_temp.p('reminder', 'subject', '   '), null, 'reminder subject: blank is null, allowed');
select is(pg_temp.p('reminder', 'greeting', 'Ciao'), 'Ciao', 'reminder greeting is editable');

-- order of the reasons (several errors at once)
select is(pg_temp.p('digest', 'subject', repeat('a', 100) || chr(1)), 'E:P0001:subject:too_long', 'too_long before control_char');
select is(pg_temp.p('digest', 'subject', E'a\n' || chr(1)), 'E:P0001:subject:control_char', 'control_char before multi_line');
select is(pg_temp.p('digest', 'subject', E'www.x\ny'), 'E:P0001:subject:multi_line', 'multi_line before web_address');
select is(pg_temp.p('digest', 'subject', 'www.x {y}'), 'E:P0001:subject:web_address', 'web_address before unknown_placeholder');

-- the same trigger on INSERT, with the message; and the fields in order
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'recovery', %L)$$, :'w1_wedding', 'x'), '23505', null,
  'INSERT: the row exists, so unique (sanity for the next test)');
:su
select tests.login(:'w2_founder'::uuid);
select throws_ok(format($$insert into public.email_texts (wedding_id, kind, subject) values (%L, 'recovery', %L)$$, :'w2_wedding', 'https://x'), 'P0001', 'invalid_text',
  'INSERT: invalid_text for a direct write');
select is((select count(*)::int from public.email_texts), 0, 'and nothing was written');
select lives_ok(format($$insert into public.email_texts (wedding_id, kind, subject, body) values (%L, 'recovery', '  Il tuo accesso  ', %L)$$, :'w2_wedding', E'a\r\nb'), 'INSERT: valid');
select is((select subject || '|' || replace(body, E'\n', '/') from public.email_texts), 'Il tuo accesso|a/b', 'INSERT: values are stored normalised');
:su

-- ===== Audit ========================================================================================
select tests.login(:'w1_founder'::uuid);
select is(pg_temp.p('invite', 'body', 'SENTINELLA-TESTO-ZZ'), 'SENTINELLA-TESTO-ZZ', 'sentinel text written');
select is(pg_temp.p('invite', 'subject', 'SENTINELLA-OGGETTO-ZZ'), 'SENTINELLA-OGGETTO-ZZ', 'sentinel subject written');
select is(pg_temp.p('invite', 'greeting', 'SENTINELLA-SALUTO-ZZ'), 'SENTINELLA-SALUTO-ZZ', 'sentinel greeting written');
:su
select is((select count(*)::int from public.audit_log a where (coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '')) like '%SENTINELLA%'), 0,
  'no sentinel text in any audit row');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'email_texts' and wedding_id = :'w1_wedding'::uuid), '>=', 8, 'writes are audited');
select is((select count(*)::int from public.audit_log where table_name = 'email_texts' and op = 'INSERT' and actor_id = :'w1_founder'::uuid), 4,
  'the four inserts are audited with the author');
select is((select array_agg(k order by k) from jsonb_object_keys((select a.new_data from public.audit_log a where a.table_name = 'email_texts' and a.op = 'INSERT' limit 1)) k),
  array['created_at', 'created_by', 'id', 'kind', 'updated_at', 'updated_by', 'version', 'wedding_id']::text[], 'the audit row names who, when and which email, and no text');
select is((select count(*)::int from public.audit_log where table_name = 'email_texts' and op = 'UPDATE' and actor_id = :'pb'::uuid), 1, 'partner B''s update is audited with B');
select is((select count(*)::int from public.audit_log where table_name = 'email_texts' and op = 'UPDATE' and new_data ? 'subject'), 0, 'no UPDATE audit row has a text key');

select * from finish();
rollback;
