-- QA (T23) FEAT-2026-026: the fake guest of BR18, from "Manda l'invito" to "Elimina definitivamente", done with the
-- partner's own rights: afterwards his name, address, phone and notes are in NO table of the database (every table of
-- every schema is read, not a list somebody has to keep up to date), and the copies of the others are as they were
-- (BR12, AC18). Rules, orders of undo and refusals: invites_sent.test.sql; privileges: qa_invites_security.test.sql;
-- two real sessions: tests/integration/invites.sent.concurrency.test.ts. All data is FAKE. One transaction, rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(28);

select * from tests.make_wedding('qs1') \gset w_
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w_wedding'::uuid and slot = 'A';

-- The fake guest has a name nobody else in the database can have.
insert into public.guest_groups (id, wedding_id, name) values
  ('eb000000-0000-4000-8000-000000000001', :'w_wedding'::uuid, 'Gruppo Prova'), ('eb000000-0000-4000-8000-000000000002', :'w_wedding'::uuid, 'Gruppo Misto');
insert into public.guests (id, wedding_id, first_name, last_name, group_id, party_only, email, phone, notes, created_at) values
  ('eb000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'Paolo Qtrace', 'Qtrace', 'eb000000-0000-4000-8000-000000000001', false, 'qtrace@example.test', '000 7357001', 'nota qtrace', '2026-01-01'),
  ('eb000000-0000-4000-8000-0000000000a2', :'w_wedding'::uuid, 'Anna', null, 'eb000000-0000-4000-8000-000000000001', false, null, null, null, '2026-01-02'),
  ('eb000000-0000-4000-8000-0000000000a3', :'w_wedding'::uuid, 'Luca', null, 'eb000000-0000-4000-8000-000000000002', false, null, null, null, '2026-01-01'),
  ('eb000000-0000-4000-8000-0000000000a4', :'w_wedding'::uuid, 'Sofia Qtrace', null, 'eb000000-0000-4000-8000-000000000002', true, null, null, null, '2026-01-02');
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values
  ('eb000000-0000-4000-8000-0000000000e1', :'w_wedding'::uuid, 'eb000000-0000-4000-8000-000000000001', extensions.digest('qs-1', 'sha256')),
  ('eb000000-0000-4000-8000-0000000000e2', :'w_wedding'::uuid, 'eb000000-0000-4000-8000-000000000002', extensions.digest('qs-2', 'sha256'));

-- Where a word is: every table of every schema, whole rows as text. "schema.table:rows", sorted; '' = nowhere.
create function pg_temp.trace(p_word text) returns text language plpgsql as $$
declare t record; n bigint; v text[] := '{}';
begin
  for t in select c.oid::regclass as tbl, s.nspname || '.' || c.relname as name from pg_class c join pg_namespace s on s.oid = c.relnamespace
           where c.relkind in ('r', 'p', 'm') and s.nspname not in ('pg_catalog', 'information_schema', 'tests') and s.nspname !~ '^pg_(toast|temp)'
           order by 2 loop
    execute format('select count(*) from %s x where x::text ilike %L', t.tbl, '%' || p_word || '%') into n;
    if n > 0 then v := v || (t.name || ':' || n); end if;
  end loop;
  return array_to_string(v, ' ');
end $$;
-- The answer of invite_prepare as the browser hands it back, with the phrase it drew.
create function pg_temp.drawn(p_link uuid) returns jsonb language sql volatile as $$
  select jsonb_object_agg(e.key, case when e.value = 'null'::jsonb then e.value else e.value || jsonb_build_object('phrase', 'Con gioia {vi} invitiamo') end)
  from jsonb_each(public.invite_prepare(p_link)) e $$;

-- "Elimina definitivamente" as the app does it: one DELETE with the rights of whoever is logged in; rows removed.
create function pg_temp.purge(p_guest uuid) returns bigint language plpgsql as $$
declare n bigint;
begin
  delete from public.guests where id = p_guest;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===== The fake guest lives: sent four ways, moved in the order, answered, in the trash =========================
select tests.login(:'w_founder'::uuid);
select pg_temp.drawn('eb000000-0000-4000-8000-0000000000e1') as d \gset
select public.invite_mark_sent('eb000000-0000-4000-8000-0000000000e1', 'video', :'d'::jsonb, 'Ciao {nomi}! {link}') ->> 'sent_id' as id \gset video_
select public.invite_mark_sent('eb000000-0000-4000-8000-0000000000e1', 'message', :'d'::jsonb, null, 'Cari Paolo Qtrace e Anna {link}') ->> 'sent_id' as id \gset hand_
select public.invite_mark_sent('eb000000-0000-4000-8000-0000000000e1', 'message', :'d'::jsonb, '{link}') ->> 'sent_id' as id \gset last_
select pg_temp.drawn('eb000000-0000-4000-8000-0000000000e2') as d2 \gset
select public.invite_mark_sent('eb000000-0000-4000-8000-0000000000e2', 'video', :'d2'::jsonb, 'Ciao {nomi}! C''è anche il party per {nomi_party}. {link}') ->> 'sent_id' as id \gset mixed_
select is((select string_agg(first_name, ',' order by position) from public.sent_invite_people where sent_id = :'video_id'::uuid), 'Paolo Qtrace,Anna', 'the copy has both names, the partner reads them');
select lives_ok($$select public.rsvp_set_name_order(array['eb000000-0000-4000-8000-0000000000a1', 'eb000000-0000-4000-8000-0000000000a2']::uuid[], array['eb000000-0000-4000-8000-0000000000a2', 'eb000000-0000-4000-8000-0000000000a1']::uuid[])$$, 'his name is moved');
select is((select count(*)::int from public.sent_invites where message ilike '%qtrace%' or phrase ilike '%qtrace%' or array_to_string(couple, ' ') ilike '%qtrace%' or place ilike '%qtrace%'), 0,
  'BR12: templates, phrase, couple and place never have a name: names are in their own table');
select is((select count(*)::int from public.sent_invite_people where address is not null), 0, 'in chat no address is used');
:su
insert into public.rsvp_responses (id, wedding_id, status, diet_note) values ('eb000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'yes', 'dieta qtrace');
select matches(pg_temp.trace('qtrace'), 'public\.guests:2.*public\.sent_invite_people:4.*public\.sent_invites:1', 'the trace is not blind: it finds him in the list, in the archive and in the text by hand');

-- frozen copies of the other people, to compare afterwards
create function pg_temp.others() returns text language sql volatile as $$
  select md5(string_agg(p.id || coalesce(p.first_name, '') || p.position, '|' order by p.id)) from public.sent_invite_people p where p.first_name in ('Anna', 'Luca') $$;
select pg_temp.others() as before \gset others_

-- ===== The trash is not enough: nothing goes yet ==================================================================
select tests.login(:'w_founder'::uuid);
select is(pg_temp.purge('eb000000-0000-4000-8000-0000000000a1'), 0::bigint, 'who is not in the trash cannot be deleted for good');
update public.guests set deleted_at = now() where id in ('eb000000-0000-4000-8000-0000000000a1', 'eb000000-0000-4000-8000-0000000000a4');
select is((select count(*)::int from public.sent_invite_people where first_name ilike '%qtrace%'), 4, 'in the trash: the archive still says who it was sent to');
select is(public.invite_sent_latest() -> 'latest' ? 'eb000000-0000-4000-8000-0000000000a1', false, 'but there is nothing to send to him again');
select is(jsonb_array_length(public.invite_prepare('eb000000-0000-4000-8000-0000000000e1') #> '{wedding,people}'), 1, 'and he is not in the next invitation');

-- ===== "Elimina definitivamente", as the screen does it: one DELETE under RLS =====================================
select is(pg_temp.purge('eb000000-0000-4000-8000-0000000000a1'), 1::bigint, 'the partner deletes him for good');
select is(public.invite_sent_list(array['eb000000-0000-4000-8000-0000000000a1']::uuid[]), '{"items": [], "next": null}'::jsonb, 'his archive is empty');
select is((select string_agg(coalesce(first_name, '-') || (guest_id is null)::text, ',' order by position) from public.sent_invite_people where sent_id = :'video_id'::uuid), '-true,Annafalse', 'in the copy his place is left, without name and without id');
select is((select coalesce(message, '-') || coalesce(message_text, '-') from public.sent_invites where id = :'hand_id'::uuid), '--', 'the text edited by hand goes with him');
select is((select message from public.sent_invites where id = :'video_id'::uuid), 'Ciao {nomi}! {link}', 'the template stays');
select is((select count(*)::int from public.sent_invites), 4, 'no copy is lost while somebody is left in it');
select is(pg_temp.purge('eb000000-0000-4000-8000-0000000000a4'), 1::bigint, 'the guest of the party alone too');
select is((select string_agg(part || ':' || coalesce(first_name, '-'), ',' order by position) from public.sent_invite_people where sent_id = :'mixed_id'::uuid), 'wedding:Luca,party:-', 'a mixed invitation: only the party''s name goes');
:su
select is(pg_temp.trace('qtrace'), '', 'BR18: name, surname, address, notes and diet are in no table of the database, audit included');
select is(pg_temp.trace('7357001'), '', 'nor is the phone');
select is(pg_temp.others(), :'others_before', 'the names of the others are as they were');

-- ===== Nothing brings him back =====================================================================================
select tests.login(:'w_founder'::uuid);
select lives_ok(format('select public.invite_mark_sent(''eb000000-0000-4000-8000-0000000000e1'', ''video'', %L, null, ''Cari Paolo Qtrace e Anna {link}'')', :'d'::jsonb), 'the other partner sends the card drawn before, with his name in the text');
select lives_ok(format('select public.invite_unmark_sent(%L)', :'last_id'), 'an undo of a send that had him');
select is(public.invite_unmark_sent(:'hand_id'::uuid) ->> 'restored', 'true', 'and of the one whose text is gone');
:su
select is(pg_temp.trace('qtrace'), '', 'still nowhere');
select is((select count(*)::int from public.rsvp_link_people where guest_id not in (select id from public.guests))
        + (select count(*)::int from public.sent_invites s, unnest(s.prev_people) x where x::text like 'eb000000-0000-4000-8000-0000000000a_' and x not in (select id from public.guests)), 0, 'not even his id is left behind by the undos');

-- ===== The last one goes: the copy goes, and the wedding keeps working =============================================
select tests.login(:'w_founder'::uuid);
update public.guests set deleted_at = now() where id = 'eb000000-0000-4000-8000-0000000000a2';
delete from public.guests where id = 'eb000000-0000-4000-8000-0000000000a2';
select is((select string_agg(id::text, ',') from public.sent_invites), :'mixed_id', 'nobody of the group is left: its copies are gone, the other group''s stays');
select is((select count(*)::int from public.sent_invite_people p where not exists (select 1 from public.sent_invites s where s.id = p.sent_id)), 0, 'no row without its copy');
select lives_ok($$select public.invite_mark_sent('eb000000-0000-4000-8000-0000000000e2', 'message', pg_temp.drawn('eb000000-0000-4000-8000-0000000000e2'), 'Ciao {nomi}! {link}')$$, 'the invitation of the others can be sent again');
:su

select * from finish();
rollback;
