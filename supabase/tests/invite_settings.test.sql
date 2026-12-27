-- FEAT-2026-026 / T2 (M2): the couple's choices and texts, the mark that opens an invitation and its undo, the
-- `invitation` key of the public page, privileges from the CATALOG, audit without texts. The text rules, case by
-- case, are in tests/integration/invite-texts.rules.test.ts; two partners at the same instant in
-- tests/acceptance/invite-settings.concurrency.test.ts. All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(159);

select * from tests.make_wedding('in1') \gset w1_
select * from tests.make_wedding('in2') \gset w2_
select tests.make_user('in.planner@example.test') as pl \gset
select tests.make_user('in.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
update public.wedding_partners set first_name = null where wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid);

create temp table who (name text primary key, id uuid not null);
create temp table actor (uid uuid);
grant select on who to public;
insert into actor values (:'w1_founder'::uuid);
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from who where name = p $$;
create function pg_temp.h(p text) returns bytea language sql immutable as $$ select extensions.digest('in-' || p, 'sha256') $$;
-- One statement as the actor: its text, or "ERR sqlstate message detail".
create function pg_temp.q(p_sql text) returns text language plpgsql as $$
declare v text; d text;
begin
  perform tests.login((select uid from actor));
  begin
    execute p_sql into v;
  exception when others then
    get stacked diagnostics d = pg_exception_detail;
    v := rtrim('ERR ' || sqlstate || ' ' || sqlerrm || ' ' || coalesce(d, ''));
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
end $$;
create function pg_temp.keys(p jsonb) returns text language sql immutable as $$ select string_agg(k, ',' order by k) from jsonb_object_keys(p) k $$;
create function pg_temp.save(p_version integer, p_fields jsonb) returns text language sql volatile as
  $$ select pg_temp.q(format('select public.invite_settings_save(%L, %L)::text', p_version, p_fields)) $$;
create function pg_temp.txt(p_event text, p_field text, p_version integer, p_value text) returns text language sql volatile as
  $$ select pg_temp.q(format('select public.invite_text_save(%L, %L, %L, %L)::text', p_event, p_field, p_version, p_value)) $$;
create function pg_temp.lid(p_label text) returns uuid language sql stable as $$ select id from public.rsvp_links where token_hash = pg_temp.h(p_label) $$;
create function pg_temp.mark(p_label text, p_invite boolean default true) returns jsonb language sql volatile as
  $$ select pg_temp.q(format('select public.rsvp_mark_shared(%L, p_invite => %L)::text', pg_temp.lid(p_label), p_invite))::jsonb $$;
create function pg_temp.undo(p_label text, p_answer jsonb) returns text language sql volatile as
  $$ select pg_temp.q(format('select public.rsvp_unmark_shared(%L, %L) ->> ''restored''', pg_temp.lid(p_label), p_answer -> 'previous')) $$;
create function pg_temp.inv(p_label text) returns jsonb language sql volatile as $$ select public.rsvp_page(pg_temp.h(p_label)) -> 'invitation' $$;
create function pg_temp.names(p jsonb) returns text language sql stable as
  $$ select string_agg(w.name, ',' order by x.n) from jsonb_array_elements_text(p) with ordinality x (id, n) join who w on w.id = x.id::uuid $$;
-- "shared/invited" of a link, as rsvp_status says it.
create function pg_temp.st(p_label text) returns text language sql volatile as $$
  select (e ->> 'shared_at' is not null)::text || '/' || (e ->> 'invite_at' is not null)::text
  from jsonb_array_elements(pg_temp.q('select public.rsvp_status()::text')::jsonb -> 'links') e where e ->> 'id' = pg_temp.lid(p_label)::text $$;

insert into public.guest_groups (id, wedding_id, name) values
  ('fa000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Gruppo Segreto'),
  ('fa000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Solo festa'),
  ('fa000000-0000-4000-8000-000000000003', :'w1_wedding'::uuid, 'Misto');
insert into public.guests (wedding_id, first_name, group_id, category, party_only, email, phone, created_at) values
  (:'w1_wedding'::uuid, 'Nina', 'fa000000-0000-4000-8000-000000000001', 'infant', false, null, null, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Luca', 'fa000000-0000-4000-8000-000000000001', 'adult', false, 'luca@example.test', '+390000000001', '2026-01-02'),
  (:'w1_wedding'::uuid, 'Marta', 'fa000000-0000-4000-8000-000000000001', 'adult', false, null, null, '2026-01-03'),
  (:'w1_wedding'::uuid, 'Sofia', 'fa000000-0000-4000-8000-000000000002', 'adult', true, null, null, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Anna', 'fa000000-0000-4000-8000-000000000003', 'adult', false, null, null, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Leo', 'fa000000-0000-4000-8000-000000000003', 'child', true, null, null, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Paolo', null, 'adult', false, null, null, '2026-01-01');
insert into who select first_name, id from public.guests where wedding_id = :'w1_wedding'::uuid and spouse is null;
insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash, shared_at) values
  (gen_random_uuid(), :'w1_wedding'::uuid, 'fa000000-0000-4000-8000-000000000001', null, pg_temp.h('fam'), null),
  (gen_random_uuid(), :'w1_wedding'::uuid, 'fa000000-0000-4000-8000-000000000002', null, pg_temp.h('party'), null),
  (gen_random_uuid(), :'w1_wedding'::uuid, 'fa000000-0000-4000-8000-000000000003', null, pg_temp.h('mix'), null),
  (gen_random_uuid(), :'w1_wedding'::uuid, null, (select id from who where name = 'Paolo'), pg_temp.h('paolo'), '2026-12-01');

-- ===== Before anything is sent (AC19) ==============================================================
select is((select count(*)::int from public.rsvp_links where invite_at is not null), 0, 'a link is born without the mark');
select is(pg_temp.st('paolo'), 'true/false', 'AC19: shared before this feature = "senza invito"');
select is(pg_temp.inv('paolo'), 'null'::jsonb, 'and opens the page of today');
select ok(public.rsvp_page(pg_temp.h('paolo')) ? 'invitation', 'the key is always there');
select is(public.rsvp_page(pg_temp.h('nobody')), '{"ok": false}'::jsonb, 'the neutral answer does not change');

-- ===== No name of the couple (BR4) =================================================================
select pg_temp.mark('paolo') as r \gset nn_
select is(:'nn_r'::jsonb ->> 'invited', 'false', 'BR4: no partner has a name: no mark');
select ok(not (:'nn_r'::jsonb -> 'previous' ? 'invite_at'), 'and nothing to undo about it');
select is(pg_temp.st('paolo'), 'true/false', 'only "Condiviso"');
select is(pg_temp.q(format('select public.rsvp_open_invite(%L) ->> ''invited''', pg_temp.lid('fam'))), 'false', 'rsvp_open_invite says the same');
select is(pg_temp.st('fam'), 'false/false', 'and writes nothing');
update public.wedding_partners set first_name = '  ' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
select is(pg_temp.mark('fam') ->> 'invited', 'false', 'a blank name is no name');
update public.rsvp_links set shared_at = null, shared_by = null where token_hash = pg_temp.h('fam');
delete from public.rsvp_link_people;
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
insert into public.wedding_partners (wedding_id, slot, first_name, email) values (:'w1_wedding'::uuid, 'B', 'Tito', 'tito@example.test')
  on conflict (wedding_id, slot) do update set first_name = excluded.first_name;

-- ===== The mark and its undo (BR16) ================================================================
select ok(not (pg_temp.mark('fam', false) -> 'previous' ? 'invite_at'), 'p_invite false (the code of today): previous as before');
select is(pg_temp.st('fam'), 'true/false', 'and no mark');
select is(pg_temp.q(format('select public.rsvp_mark_shared(p_link_id => %L, p_now => null) ->> ''invited''', pg_temp.lid('fam'))), 'false', 'the named arguments of the code on main still work');
select is(pg_temp.inv('fam'), 'null'::jsonb, 'the page is the one of today');
update public.rsvp_links set shared_at = null, shared_by = null where token_hash = pg_temp.h('fam');
delete from public.rsvp_link_people;

select pg_temp.mark('fam') as r \gset m1_
select is(:'m1_r'::jsonb ->> 'invited', 'true', 'sent with the invitation');
select is(pg_temp.keys(:'m1_r'::jsonb -> 'previous'), 'invite_at,invite_mark,people,shared_at,shared_by', 'previous carries the mark too');
select is(pg_temp.st('fam'), 'true/true', 'shared and open');
select is(jsonb_typeof(pg_temp.inv('fam')), 'object', 'the page has the invitation at once');
select is(pg_temp.undo('fam', :'m1_r'::jsonb), 'true', 'share cancelled: undone');
select is(pg_temp.st('fam'), 'false/false', 'as if it had never been sent');
select is(pg_temp.inv('fam'), 'null'::jsonb, 'the page is the one of today again');
select is((select count(*)::int from public.rsvp_link_people), 0, 'and the snapshot of the people too');

select pg_temp.mark('fam') as r \gset m2_
select invite_at as at from public.rsvp_links where token_hash = pg_temp.h('fam') \gset first_
select pg_temp.mark('fam') as r \gset m3_
select is((:'m3_r'::jsonb #>> '{previous,invite_at}')::timestamptz, :'first_at'::timestamptz, 'sent again: previous has the first mark');
select is(pg_temp.undo('fam', :'m3_r'::jsonb), 'true', 'the second send is cancelled');
select is((select invite_at from public.rsvp_links where token_hash = pg_temp.h('fam')), :'first_at'::timestamptz, 'BR16: already sent, it stays sent (same instant)');

-- Two partners send, then cancel: every order. `fam` starts with one real send (first_at), `mix` with none.
create function pg_temp.orders(p_label text, p_undo text) returns text language plpgsql as $$
declare a jsonb; b jsonb; x text; v text := ''; v_open text;
begin
  a := pg_temp.mark(p_label);
  b := pg_temp.mark(p_label);
  foreach x in array string_to_array(p_undo, ',') loop
    v := v || pg_temp.undo(p_label, case x when 'A' then a else b end) || ' ';
  end loop;
  select case when l.invite_at is null then 'closed' when l.invite_at = (a #>> '{previous,invite_mark}')::timestamptz then 'A'
              when l.invite_at = (b #>> '{previous,invite_mark}')::timestamptz then 'B' else 'before' end || '/' || cardinality(l.invite_marks)
    into v_open from public.rsvp_links l where l.token_hash = pg_temp.h(p_label);
  return v || v_open || ' ' || jsonb_typeof(pg_temp.inv(p_label));
end $$;
select is(pg_temp.orders('mix', 'A,B'), 'true true closed/0 null', 'both cancel, the first sender first: nobody has sent it, it is closed');
select is(pg_temp.orders('mix', 'B,A'), 'true true closed/0 null', 'both cancel, the last sender first: closed');
select is(pg_temp.orders('fam', 'A,B'), 'true true before/1 object', 'with an earlier real send: that one is back');
select is(pg_temp.orders('fam', 'B,A'), 'true true before/1 object', 'in the other order too');
select is((select invite_at from public.rsvp_links where token_hash = pg_temp.h('fam')), :'first_at'::timestamptz, 'at its own instant');
select is(pg_temp.orders('mix', 'A'), 'true B/1 object', 'only the first cancels: the second send holds');
update public.rsvp_links set invite_at = null, invite_marks = '{}', shared_at = null, shared_by = null where token_hash = pg_temp.h('mix');
select is(pg_temp.orders('mix', 'B'), 'true A/1 object', 'only the second cancels: the first send holds');
update public.rsvp_links set invite_at = null, invite_marks = '{}', shared_at = null, shared_by = null where token_hash = pg_temp.h('mix');
select is(pg_temp.orders('mix', 'A,A,B,B'), 'true false true false closed/0 null', 'each undo works once');
select throws_ok(format('update public.rsvp_links set invite_at = now() where id = %L', pg_temp.lid('mix')), '23514', null, 'invite_at is always the last mark');
-- SEC2-5: the list is bounded and stays out of the audit
select jsonb_agg(pg_temp.mark('mix') order by n) as r from generate_series(1, 13) n \gset many_
select is((select cardinality(invite_marks) || '/' || (invite_at = invite_marks[10]) || '/' || (invite_marks[1] = (:'many_r'::jsonb #>> '{3,previous,invite_mark}')::timestamptz)
  from public.rsvp_links where token_hash = pg_temp.h('mix')), '10/true/true', 'thirteen sends: the ten most recent marks are kept, the last one in force');
select is(pg_temp.undo('mix', :'many_r'::jsonb -> 0), 'false', 'the undo of one that is no longer kept takes nothing away');
select is(pg_temp.undo('mix', :'many_r'::jsonb -> 12), 'true', 'the undo of the last one works');
select is((select invite_at = (:'many_r'::jsonb #>> '{11,previous,invite_mark}')::timestamptz from public.rsvp_links where token_hash = pg_temp.h('mix')), true, 'and the one before is in force');
select is((select count(*)::int from public.audit_log where table_name = 'rsvp_links' and (coalesce(old_data, '{}') ? 'invite_marks' or coalesce(new_data, '{}') ? 'invite_marks')), 0, 'the audit never holds the list');
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'rsvp_links' and new_data ->> 'invite_at' is not null), '>', 0, 'but it holds the mark in force');
update public.rsvp_links set invite_at = null, invite_marks = '{}', shared_at = null, shared_by = null where token_hash = pg_temp.h('mix');

select is(pg_temp.q(format('select public.rsvp_unmark_shared(%L, ''{"shared_at":null,"shared_by":null,"people":[]}'') ->> ''link_id''', pg_temp.lid('fam'))), pg_temp.lid('fam')::text, 'the undo of the code on main');
select is(pg_temp.st('fam'), 'false/true', 'does not touch the mark');
select is(pg_temp.q(format('select public.rsvp_unmark_shared(%L, ''{"shared_at":null,"people":[],"invite_at":null}'')::text', pg_temp.lid('fam'))), 'ERR P0001 invalid_previous', 'a previous that lost its mark is refused, not half undone');
select is(pg_temp.q(format('select public.rsvp_unmark_shared(%L, ''{"shared_at":null,"people":[],"invite_at":null,"invite_mark":"ieri sera"}'')::text', pg_temp.lid('fam'))), 'ERR P0001 invalid_previous', 'and so is a mark that is not an instant');

select pg_temp.q(format('select public.rsvp_open_invite(%L)::text', pg_temp.lid('party')))::jsonb as r \gset op_
select is(pg_temp.st('party'), 'false/true', 'rsvp_open_invite: open, not "Condiviso"');
select is((select count(*)::int from public.rsvp_link_people p where p.link_id = pg_temp.lid('party')), 0, 'and no snapshot of the people');
select is(pg_temp.undo('party', :'op_r'::jsonb), 'true', 'its undo');
select is(pg_temp.st('party'), 'false/false', 'closes it');

select is(pg_temp.q(format('select public.rsvp_rotate_link(%L, ''fb000000-0000-4000-8000-000000000001'', %L) ->> ''link_id''', pg_temp.lid('fam'), pg_temp.h('fam2'))), 'fb000000-0000-4000-8000-000000000001', '"Nuovo link"');
select is(pg_temp.st('fam2'), 'false/false', 'starts as not sent');
select is(pg_temp.q(format('select public.rsvp_open_invite(%L)::text', pg_temp.lid('fam'))), 'ERR P0001 link_not_found', 'a revoked link cannot be opened');
select is(pg_temp.q(format('select public.rsvp_mark_shared(%L, p_invite => true)::text', gen_random_uuid())), 'ERR P0001 link_not_found', 'nor one that does not exist');

-- ===== What the guest gets (AC5, AC8) ================================================================
select pg_temp.mark('fam2') is not null as x, pg_temp.mark('party') is not null as y, pg_temp.mark('mix') is not null as z \gset sent_
select pg_temp.inv('fam2') as i \gset f_
select is(pg_temp.keys(public.rsvp_page(pg_temp.h('fam2'))), 'couple,date,deadline,gifts,invitation,location,ok,people,theme_id', 'AC8: exactly the keys of today plus `invitation`');
select is(pg_temp.keys(:'f_i'::jsonb), 'first,party,people,wedding', 'AC8: exactly these keys');
select is(:'f_i'::jsonb -> 'wedding', '{"style": "ceralacca", "palette": 1, "phrase": null, "time": null}'::jsonb, 'nothing chosen: the defaults');
select is(:'f_i'::jsonb -> 'first', '1'::jsonb, 'slot A first');
select is(:'f_i'::jsonb -> 'party', 'null'::jsonb, 'AC5: nobody is only at the party: no party part');
select is(pg_temp.names(:'f_i'::jsonb -> 'people'), 'Luca,Marta,Nina', 'BR1: adults, children, infants');
select is((select array_agg(x order by x) from jsonb_array_elements_text(:'f_i'::jsonb -> 'people') x),
  (select array_agg(e ->> 'id' order by e ->> 'id') from jsonb_array_elements(public.rsvp_page(pg_temp.h('fam2')) -> 'people') e), 'the ids are the ones the page already has');
select is(pg_temp.q(format('select (public.rsvp_set_name_order(%L, %L) is not null)::text',
  array[pg_temp.id('Luca'), pg_temp.id('Marta'), pg_temp.id('Nina')], array[pg_temp.id('Marta'), pg_temp.id('Luca'), pg_temp.id('Nina')])), 'true', 'names moved');
select is(pg_temp.names(pg_temp.inv('fam2') -> 'people'), 'Marta,Luca,Nina', 'the page follows the order chosen');
select is(pg_temp.inv('party') -> 'wedding', 'null'::jsonb, 'only at the party: nothing about the wedding invitation');
select is(pg_temp.inv('party') -> 'party', '{"style": "nero-oro", "palette": 1, "phrase": null, "time": null}'::jsonb, 'and the default of the party');
select is(jsonb_typeof(pg_temp.inv('mix') -> 'wedding') || jsonb_typeof(pg_temp.inv('mix') -> 'party'), 'objectobject', 'AC5: a mixed group has both');
update public.guests set deleted_at = now() where id = pg_temp.id('Leo');
select is(pg_temp.names(pg_temp.inv('mix') -> 'people') || jsonb_typeof(pg_temp.inv('mix') -> 'party'), 'Annanull', 'who is in the trash is in no part');
update public.guests set deleted_at = null where id = pg_temp.id('Leo');
update public.wedding_partners set first_name = null where wedding_id = :'w1_wedding'::uuid;
select is(pg_temp.inv('fam2'), 'null'::jsonb, 'BR4: names of the couple taken away: the page of today, though marked');
update public.wedding_partners set first_name = 'Tito' where wedding_id = :'w1_wedding'::uuid and slot = 'B';
select is(jsonb_typeof(pg_temp.inv('fam2')), 'object', 'one name is enough');

-- ===== Choices (AC2, AC4) ===========================================================================
select is(pg_temp.save(0, '{}')::jsonb, '{"wedding_style":"ceralacca","wedding_palette":1,"party_style":"nero-oro","party_palette":1,"ceremony_time":null,"party_time":null,"first_partner":1,"wedding_music":null,"party_music":null,"save_the_date_music":null,"version":0}'::jsonb, 'nothing saved: the defaults, version 0');
select is(pg_temp.save(0, '{"wedding_style":"ceralacca"}')::jsonb ->> 'version', '0', 'choosing the default over nothing writes nothing');
select is((select count(*)::int from public.invite_settings), 0, 'no row yet');
select is(pg_temp.save(0, '{"wedding_style":"fedi","wedding_palette":4,"ceremony_time":"16:30","first_partner":2}')::jsonb,
  '{"wedding_style":"fedi","wedding_palette":4,"party_style":"nero-oro","party_palette":1,"ceremony_time":"16:30","party_time":null,"first_partner":2,"wedding_music":null,"party_music":null,"save_the_date_music":null,"version":1}'::jsonb, 'the first save');
select is(pg_temp.save(0, '{"party_style":"luci"}'), 'ERR P0001 changed_elsewhere', 'BR13: the other partner had seen nothing saved');
select is(pg_temp.save(null, '{"party_style":"luci"}'), 'ERR P0001 changed_elsewhere', 'no version is version 0');
select is(pg_temp.save(1, '{"party_style":"luci","party_palette":5,"party_time":"21:30"}')::jsonb ->> 'version', '2', 'on the current version');
select is(pg_temp.save(1, '{"wedding_style":"fioritura"}'), 'ERR P0001 changed_elsewhere', 'BR13: an old page overwrites nothing');
select is(pg_temp.save(2, '{"party_time":"21:30"}')::jsonb ->> 'version', '2', 'the same again writes nothing');
select is(pg_temp.inv('mix') - 'people', '{"first":2,"wedding":{"style":"fedi","palette":4,"phrase":null,"time":"16:30"},"party":{"style":"luci","palette":5,"phrase":null,"time":"21:30"}}'::jsonb, 'AC1: the page of an invitation already sent changes at once');
select is(pg_temp.inv('party') #>> '{party,time}', '21:30', 'BR7: the hour of the party for who is only there');
select ok(pg_temp.inv('party')::text !~ '16:30|fedi', 'and no hour of the ceremony');
select is(pg_temp.save(2, '{"ceremony_time":null,"wedding_style":null,"wedding_palette":null,"first_partner":null}')::jsonb,
  '{"wedding_style":"ceralacca","wedding_palette":1,"party_style":"luci","party_palette":5,"ceremony_time":null,"party_time":"21:30","first_partner":1,"wedding_music":null,"party_music":null,"save_the_date_music":null,"version":3}'::jsonb, 'null = back to the default, the rest stays');
select is(pg_temp.save(3, f.j::jsonb), 'ERR P0001 invalid_field ' || f.k, 'refused: ' || f.j) from (values
  ('{"wedding_style":"nero-oro"}', 'wedding_style'), ('{"party_style":"fedi"}', 'party_style'), ('{"wedding_style":1}', 'wedding_style'),
  ('{"wedding_palette":0}', 'wedding_palette'), ('{"party_palette":6}', 'party_palette'), ('{"party_palette":"1"}', 'party_palette'), ('{"party_palette":1.5}', 'party_palette'),
  ('{"first_partner":3}', 'first_partner'), ('{"ceremony_time":"24:00"}', 'ceremony_time'), ('{"party_time":"9:30"}', 'party_time'),
  ('{"party_time":"21:30:15"}', 'party_time'), ('{"party_time":""}', 'party_time'), ('{"party_time":2130}', 'party_time'), ('{"version":9}', 'version'),
  ('{"wedding_music":"ave-maria"}', 'wedding_music'), ('{"party_music":""}', 'party_music'), ('{"save_the_date_music":1}', 'save_the_date_music'), ('{"music":"canone"}', 'music'),
  ('{"wedding_id":null}', 'wedding_id'), ('[]', 'fields')) f (j, k);
select is(pg_temp.q('select public.invite_settings_save(3, null)::text'), 'ERR P0001 invalid_field fields', 'no fields');
select is((select version from public.invite_settings where wedding_id = :'w1_wedding'::uuid), 3, 'nothing was written by the refused ones');
select throws_ok(format('update public.invite_settings set party_time = ''21:30:15'' where wedding_id = %L', :'w1_wedding'), '23514', null, 'the table refuses seconds too');

-- ===== Music (FEAT-2026-039): one track per use, null = none ==========================================
select is(pg_temp.inv('mix')::text ~ 'music', false, 'no music chosen: the page has no key for it');
savepoint music;
select is(pg_temp.save(3, '{"wedding_music":"canone","save_the_date_music":"promessa"}')::jsonb - array['wedding_style','wedding_palette','party_style','party_palette','ceremony_time','party_time','first_partner'],
  '{"wedding_music":"canone","party_music":null,"save_the_date_music":"promessa","version":4}'::jsonb, 'each use has its own');
select is(pg_temp.inv('mix') #>> '{wedding,music}', 'canone', 'the page gets the one of its part');
select ok(not (pg_temp.inv('mix') -> 'party') ? 'music' and pg_temp.inv('mix')::text !~ 'promessa', 'the other part has none, and the one of the save the date is not said');
select is(pg_temp.save(4, '{"party_music":"viva-gli-sposi"}')::jsonb ->> 'version', '5', 'the party too');
select is(pg_temp.inv('party') #>> '{party,music}', 'viva-gli-sposi', 'who is only at the party gets that one');
select ok(pg_temp.inv('party')::text !~ 'canone', 'and not the other');
select is(pg_temp.save(5, '{"wedding_music":null}')::jsonb ->> 'wedding_music', null, 'null = "Nessuna musica"');
select ok(not (pg_temp.inv('mix') -> 'wedding') ? 'music', 'and the key goes away');
rollback to savepoint music;

-- ===== Texts (AC3, BR5) =============================================================================
select is(pg_temp.txt('wedding', 'phrase', 0, '')::jsonb, '{"event":"wedding","field":"phrase","value":null,"version":0}'::jsonb, 'empty over nothing writes nothing');
select is(pg_temp.txt('wedding', 'phrase', 0, '  Con gioia {vi} aspettiamo '), pg_temp.txt('wedding', 'phrase', 1, 'Con gioia {vi} aspettiamo'), 'saved trimmed; the same again writes nothing');
select is(pg_temp.txt('party', 'phrase', 0, 'Si balla con {sposi}')::jsonb ->> 'version', '1', 'each text has its own version');
select is(pg_temp.inv('mix') #>> '{wedding,phrase}', 'Con gioia {vi} aspettiamo', 'the page gets the phrase with its placeholders');
select is(pg_temp.inv('mix') #>> '{party,phrase}', 'Si balla con {sposi}', 'each part has its own');
select ok(pg_temp.inv('party')::text !~ 'gioia', 'who is only at the party does not get the other one');
select is(pg_temp.txt('wedding', 'phrase', 0, 'Altro'), 'ERR P0001 changed_elsewhere', 'BR13: an old page overwrites nothing');
select is(pg_temp.txt('wedding', 'phrase', 1, 'Ciao {nome}'), 'ERR P0001 invalid_text phrase:unknown_placeholder', 'AC3: it says which rule');
select is(pg_temp.txt('wedding', 'phrase', 1, repeat('a', 91)), 'ERR P0001 invalid_text phrase:too_long', 'over the limit');
select is(pg_temp.txt('wedding', 'phrase', 1, null)::jsonb, '{"event":"wedding","field":"phrase","value":null,"version":2}'::jsonb, '"Torna al testo predefinito": the version goes on growing');
select is(pg_temp.inv('mix') #> '{wedding,phrase}', 'null'::jsonb, 'and the page has the default one');
select is(pg_temp.txt('wedding', 'chat', 0, 'MESSAGGIO DI CHAT')::jsonb ->> 'version', '1', 'the message of the chat');
select ok(public.rsvp_page(pg_temp.h('mix'))::text !~ 'MESSAGGIO DI CHAT', 'AC8: never reaches the page');
select is(pg_temp.txt('cena', 'phrase', 0, 'x'), 'ERR P0001 invalid_field event', 'unknown event');
select is(pg_temp.txt('party', 'luogo', 0, 'x'), 'ERR P0001 invalid_field field', 'unknown field');
select is(pg_temp.txt(null, null, 0, 'x'), 'ERR P0001 invalid_field event', 'nulls');
select throws_ok(format('update public.invite_texts set value = ''{x}'' where wedding_id = %L', :'w1_wedding'), 'P0001', 'invalid_text', 'the rules hold for every write, not only the RPC');

-- AC8: nothing about contacts, other recipients, the group or the sending, in any page
select ok(p.j !~* 'luca@|\+39000|Gruppo Segreto|invite_at|invite_mark|shared|version', 'nothing private in ' || p.l)
  from (select l, public.rsvp_page(pg_temp.h(l))::text as j from unnest(array['fam2', 'party', 'mix', 'paolo']) l) p;
select ok(public.rsvp_page(pg_temp.h('mix'))::text !~ 'Luca|Marta|Sofia|Paolo', 'nor somebody else''s name');

-- ===== Permissions and RLS ===========================================================================
create function pg_temp.seen() returns text language sql volatile as
  $$ select pg_temp.q('select (select count(*) from public.invite_settings) || ''/'' || (select count(*) from public.invite_texts)') $$;
create function pg_temp.writes() returns text language sql volatile as $$
  select coalesce(string_agg(distinct x, ' | '), '') from unnest(array[pg_temp.save(3, '{"party_palette":2}'), pg_temp.txt('party', 'phrase', 1, 'Preso'),
    pg_temp.q(format('select public.rsvp_open_invite(%L)::text', pg_temp.lid('paolo'))),
    pg_temp.q(format('select public.rsvp_mark_shared(%L, p_invite => true)::text', pg_temp.lid('paolo')))]) x $$;
select is(pg_temp.seen(), '1/3', 'the partner reads both tables');
select ok(pg_temp.q('update public.invite_settings set party_palette = 2') like 'ERR 42501%', 'and has no direct UPDATE');
select ok(pg_temp.q(format('insert into public.invite_texts (wedding_id, event, field, value) values (%L, ''party'', ''chat'', ''x'')', :'w1_wedding')) like 'ERR 42501%', 'nor INSERT');
select ok(pg_temp.q('update public.rsvp_links set invite_at = now()') like 'ERR 42501%', 'nor on the mark');
update actor set uid = :'w2_founder'::uuid;
select is(pg_temp.seen(), '0/0', 'another wedding reads nothing');
select is(pg_temp.writes(), 'ERR P0001 changed_elsewhere | ERR P0001 link_not_found', 'and writes nothing here');
update actor set uid = :'st'::uuid;
select is(pg_temp.seen(), '0/0', 'no membership: nothing');
select is(pg_temp.writes(), 'ERR 42501 forbidden', 'no membership: refused');
update actor set uid = :'pl'::uuid;
select is(pg_temp.seen(), '0/0', 'no guests/read: nothing');
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
select is(pg_temp.seen(), '1/3', 'guests/read reads');
select is(pg_temp.writes(), 'ERR 42501 forbidden', 'and does not write');
update actor set uid = :'w1_founder'::uuid;

-- ===== Privileges, from the catalog (production gives service_role no default) =========================
create temp table objs (t text);
insert into objs values ('invite_settings'), ('invite_texts');
select is((select string_agg(r || ':' || t || ':' || p, ', ') from objs, unnest(array['anon', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
  where has_table_privilege(r, ('public.' || t)::regclass, p)), null, 'anon and service_role: no privilege on the two tables');
select is((select string_agg(r || ':' || t, ', ') from objs, unnest(array['anon', 'service_role']) r where has_any_column_privilege(r, ('public.' || t)::regclass, 'select, insert, update, references')), null, 'nor on a column');
select is((select string_agg(t || ':' || p, ', ') from objs, unnest(array['insert', 'update', 'delete', 'truncate']) p where has_table_privilege('authenticated', ('public.' || t)::regclass, p)), null, 'authenticated: no direct write');
select is((select count(*)::int from objs join pg_class c on c.oid = ('public.' || t)::regclass where c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select')), 2, 'authenticated: SELECT under RLS');
select ok(has_column_privilege('authenticated', 'public.rsvp_links', 'invite_at', 'select') and not has_column_privilege('authenticated', 'public.rsvp_links', 'invite_at', 'update')
  and not has_column_privilege('anon', 'public.rsvp_links', 'invite_at', 'select') and not has_column_privilege('authenticated', 'public.rsvp_links', 'token_hash', 'select'), 'the mark: the couple reads it, nobody writes it');
select is((select string_agg(p.proname || ':' || r, ', ' order by p.proname, r) from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.pronamespace = 'public'::regnamespace and p.proname in ('invite_settings_save', 'invite_text_save', 'rsvp_open_invite') and has_function_privilege(r, p.oid, 'execute')),
  'invite_settings_save:authenticated, invite_text_save:authenticated, rsvp_open_invite:authenticated', 'the three new RPCs: only the couple''s session');
select is((select string_agg(p.proname || ':' || r, ', ' order by p.proname) from pg_proc p, unnest(array['anon', 'authenticated']) r
  where p.pronamespace = 'public'::regnamespace and p.proname in ('rsvp_mark_shared', 'rsvp_unmark_shared', 'rsvp_page') and has_function_privilege(r, p.oid, 'execute')),
  'rsvp_mark_shared:authenticated, rsvp_unmark_shared:authenticated', 'the rewritten ones keep their privileges');
select is((select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname = 'rsvp_mark_shared'), 1, 'one rsvp_mark_shared, no overload');
select is((select string_agg(p.proname || ':' || r, ', ') from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.pronamespace = 'private'::regnamespace and p.proname in ('invite_text_clean', 'invite_texts_check', 'invite_settings_json', 'invite_has_couple', 'rsvp_invitation_json', 'rsvp_mark_link')
    and has_function_privilege(r, p.oid, 'execute')), null, 'the private helpers: nobody');

-- ===== Audit =========================================================================================
select is((select string_agg(distinct k, ',' order by k) from public.audit_log a, jsonb_object_keys(coalesce(a.new_data, a.old_data)) k where a.table_name = 'invite_texts'),
  'created_at,created_by,event,field,id,updated_at,updated_by,version,wedding_id', 'who, when, which text: never `value` (a new column fails until classified)');
select is((select string_agg(distinct k, ',' order by k) from public.audit_log a, jsonb_object_keys(coalesce(a.new_data, a.old_data)) k where a.table_name = 'invite_settings'),
  'ceremony_time,created_at,created_by,first_partner,party_music,party_palette,party_style,party_time,save_the_date_music,updated_at,updated_by,version,wedding_id,wedding_music,wedding_palette,wedding_style', 'the choices: complete');
select is((select count(*)::int from public.audit_log where table_name = 'invite_settings'), 3, 'one row per real change');
select is((select count(*)::int from public.audit_log a where a.table_name in ('invite_settings', 'invite_texts', 'rsvp_links')
  and coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '') ~ 'Jolanda|Tito|Marta|Luca|Nina|Sofia|Anna|Leo|Paolo|gioia|balla|MESSAGGIO'), 0, 'no name and no text in the audit');

select * from finish();
rollback;
