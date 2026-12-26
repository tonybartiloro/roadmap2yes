-- FEAT-2026-026 / T16 (M3): what to draw (invite_prepare), the send with its frozen copy and its undo in every order,
-- what stays after changes, a division, the trash and "Elimina definitivamente" (AC10, AC12, AC18, BR11, BR12, BR16),
-- reading in pages, permissions, privileges from the CATALOG, no name in the audit. All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(134);

select * from tests.make_wedding('se1') \gset w1_
select * from tests.make_wedding('se2') \gset w2_
select tests.make_user('se.planner@example.test') as pl \gset
select tests.make_user('se.b@example.test') as pb \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
insert into public.wedding_partners (wedding_id, slot, first_name, email, user_id) values (:'w1_wedding'::uuid, 'B', 'Tito', 'se.b@example.test', :'pb'::uuid)
  on conflict (wedding_id, slot) do update set first_name = excluded.first_name, user_id = excluded.user_id;
insert into public.memberships (wedding_id, user_id, role, partner_slot) values (:'w1_wedding'::uuid, :'pb'::uuid, 'partner', 'B');
update public.wedding_partners set first_name = ' Jolanda ' where slot = 'A' and wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid);

create temp table who (name text primary key, id uuid not null);
create temp table actor (uid uuid);
insert into actor values (:'w1_founder'::uuid);
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from who where name = p $$;
create function pg_temp.h(p text) returns bytea language sql immutable as $$ select extensions.digest('se-' || p, 'sha256') $$;
create function pg_temp.lid(p text) returns uuid language sql stable as $$ select id from public.rsvp_links where token_hash = pg_temp.h(p) $$;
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
create function pg_temp.prep(p_label text) returns jsonb language sql volatile as
  $$ select pg_temp.q(format('select public.invite_prepare(%L)::text', pg_temp.lid(p_label)))::jsonb $$;
-- The answer of invite_prepare as the browser hands it back: with the phrase it drew.
create function pg_temp.drawn(p_label text) returns jsonb language sql volatile as $$
  select jsonb_object_agg(e.key, case when e.value = 'null'::jsonb then e.value
    else e.value || jsonb_build_object('phrase', coalesce(e.value ->> 'phrase', 'Con gioia {vi} invitiamo')) end)
  from jsonb_each(pg_temp.prep(p_label)) e $$;
create function pg_temp.send(p_label text, p_drawn jsonb, p_channel text default 'video', p_message text default 'Ciao {nomi}! {link}',
                             p_text text default null, p_opened text default null) returns text language sql volatile as $$
  select pg_temp.q(format('select public.invite_mark_sent(%L, %L, %L, %L, %L, null, %L) ->> ''sent_id''',
    pg_temp.lid(p_label), p_channel, p_drawn, p_message, p_text, p_opened)) $$;
create function pg_temp.undo(p_sent text) returns text language sql volatile as
  $$ select pg_temp.q(format('select public.invite_unmark_sent(%L) ->> ''restored''', p_sent)) $$;
create function pg_temp.list(p_names text, p_before text default null, p_limit int default null) returns jsonb language sql volatile as $$
  select pg_temp.q(format('select public.invite_sent_list(%L, %L, %L)::text',
    (select array_agg(pg_temp.id(n)) from unnest(string_to_array(p_names, ',')) n), p_before, p_limit))::jsonb $$;
create function pg_temp.names(p_people jsonb) returns text language sql immutable as
  $$ select string_agg(coalesce(e ->> 'first_name', '-') || case e ->> 'part' when 'party' then '*' else '' end, ',' order by n) from jsonb_array_elements(p_people) with ordinality x (e, n) $$;
create function pg_temp.keys(p jsonb) returns text language sql immutable as $$ select string_agg(k, ',' order by k) from jsonb_object_keys(p) k $$;
-- "shared/open/people of the link/copies" of a link
create function pg_temp.st(p_label text) returns text language sql volatile as $$
  select (l.shared_at is not null)::text || '/' || (l.invite_at is not null)::text || '/' || (select count(*) from public.rsvp_link_people p where p.link_id = l.id)
    || '/' || (select count(*) from public.sent_invites s where s.link_id = l.id)
  from public.rsvp_links l where l.token_hash = pg_temp.h(p_label) $$;

insert into public.guest_groups (id, wedding_id, name) values
  ('ea000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Gruppo Segreto'),
  ('ea000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Misto'),
  ('ea000000-0000-4000-8000-000000000003', :'w2_wedding'::uuid, 'Altrove');
insert into public.guests (wedding_id, first_name, group_id, category, party_only, created_at) values
  (:'w1_wedding'::uuid, 'Nina', 'ea000000-0000-4000-8000-000000000001', 'infant', false, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Luca', 'ea000000-0000-4000-8000-000000000001', 'adult', false, '2026-01-02'),
  (:'w1_wedding'::uuid, 'Marta', 'ea000000-0000-4000-8000-000000000001', 'adult', false, '2026-01-03'),
  (:'w1_wedding'::uuid, 'Anna', 'ea000000-0000-4000-8000-000000000002', 'adult', false, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Leo', 'ea000000-0000-4000-8000-000000000002', 'child', true, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Paolo', null, 'adult', false, '2026-01-01'),
  (:'w1_wedding'::uuid, 'Sofia', null, 'adult', true, '2026-01-01'),
  (:'w2_wedding'::uuid, 'Anna', 'ea000000-0000-4000-8000-000000000003', 'adult', false, '2026-01-01');
insert into who select first_name, id from public.guests where wedding_id = :'w1_wedding'::uuid and spouse is null;
insert into who select 'Altra', id from public.guests where wedding_id = :'w2_wedding'::uuid and spouse is null;
insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash) values
  (gen_random_uuid(), :'w1_wedding'::uuid, 'ea000000-0000-4000-8000-000000000001', null, pg_temp.h('fam')),
  (gen_random_uuid(), :'w1_wedding'::uuid, 'ea000000-0000-4000-8000-000000000002', null, pg_temp.h('mix')),
  (gen_random_uuid(), :'w1_wedding'::uuid, null, pg_temp.id('Paolo'), pg_temp.h('paolo')),
  (gen_random_uuid(), :'w1_wedding'::uuid, null, pg_temp.id('Sofia'), pg_temp.h('sofia')),
  (gen_random_uuid(), :'w2_wedding'::uuid, 'ea000000-0000-4000-8000-000000000003', null, pg_temp.h('other'));

-- ===== What to draw ===================================================================================
select pg_temp.prep('fam') as p \gset p0_
select is(pg_temp.keys(:'p0_p'::jsonb) || ' ' || pg_temp.keys(:'p0_p'::jsonb -> 'wedding'), 'party,wedding couple,date,event,hash,palette,people,phrase,place,style,time', 'the parts and their keys');
select is(:'p0_p'::jsonb -> 'party', 'null'::jsonb, 'nobody is only at the party');
select is((:'p0_p'::jsonb -> 'wedding') - array['people', 'hash'],
  '{"event":"wedding","style":"ceralacca","palette":1,"couple":["Jolanda","Tito"],"date":null,"time":null,"place":null,"phrase":null}'::jsonb, 'nothing chosen: the defaults, names trimmed');
select is((select string_agg(e ->> 'first_name', ',') from jsonb_array_elements(:'p0_p'::jsonb #> '{wedding,people}') e), 'Luca,Marta,Nina', 'BR1: the one order of the names');
select is(pg_temp.prep('fam'), :'p0_p'::jsonb, 'nothing changed: the same hash');

select pg_temp.q($$select public.complete_onboarding(
  '[{"kind":"fixed","date_from":"2098-06-12","label":"Giugno"}]', '[{"template_key":"scegli-data-e-location","template_version":1,"title":"Scegliere","offset":null}]')$$) \gset ob_
insert into public.decision_options (decision_id, wedding_id, title, comune) select id, wedding_id, 'Villa Aurora', 'Fiesole' from public.decisions where wedding_id = :'w1_wedding'::uuid and key = 'location';
select pg_temp.q(format('select public.choose_option(%L, %L)::text', o.decision_id, o.id)) from public.decision_options o where o.wedding_id = :'w1_wedding'::uuid \g /dev/null
-- a date already chosen cannot be edited in the app (it is reopened first): here only the value matters
alter table public.date_scenarios disable trigger user;
select pg_temp.q($$select public.invite_settings_save(0, '{"wedding_style":"fedi","wedding_palette":5,"ceremony_time":"16:30","party_time":"21:30","first_partner":2}')::text$$) \g /dev/null
select pg_temp.q($$select public.invite_text_save('party', 'phrase', 0, 'Si balla con {sposi}')::text$$) \g /dev/null
select pg_temp.prep('mix') as p \gset p1_
select is((:'p1_p'::jsonb -> 'wedding') - array['people', 'hash'],
  '{"event":"wedding","style":"fedi","palette":5,"couple":["Tito","Jolanda"],"date":"2098-06-12","time":"16:30","place":"Villa Aurora, Fiesole","phrase":null}'::jsonb, 'the choices of the couple, date and place decided');
select is((:'p1_p'::jsonb -> 'party') - array['people', 'hash', 'couple', 'date', 'place'],
  '{"event":"party","style":"nero-oro","palette":1,"time":"21:30","phrase":"Si balla con {sposi}"}'::jsonb, 'the party has its own');
select is((:'p1_p'::jsonb #>> '{wedding,people,0,first_name}') || (:'p1_p'::jsonb #>> '{party,people,0,first_name}'), 'AnnaLeo', 'each part names its own people');
select isnt(pg_temp.prep('fam') #>> '{wedding,hash}', :'p0_p'::jsonb #>> '{wedding,hash}', 'something changed: another hash');
create temp table hashes (what text, h text);
insert into hashes values ('before', pg_temp.prep('fam') #>> '{wedding,hash}');
update public.guests set first_name = 'Martina' where id = pg_temp.id('Marta');
insert into hashes values ('name', pg_temp.prep('fam') #>> '{wedding,hash}');
update public.guests set first_name = 'Marta' where id = pg_temp.id('Marta');
select pg_temp.q(format('select public.rsvp_set_name_order(%L, %L)::text', array[pg_temp.id('Luca'), pg_temp.id('Marta'), pg_temp.id('Nina')], array[pg_temp.id('Marta'), pg_temp.id('Luca'), pg_temp.id('Nina')])) \g /dev/null
insert into hashes values ('order', pg_temp.prep('fam') #>> '{wedding,hash}');
update public.date_scenarios set date_from = '2098-06-13' where wedding_id = :'w1_wedding'::uuid;
insert into hashes values ('date', pg_temp.prep('fam') #>> '{wedding,hash}');
update public.date_scenarios set kind = 'period', date_to = '2098-06-20' where wedding_id = :'w1_wedding'::uuid;
select is(pg_temp.prep('fam') #> '{wedding,date}', 'null'::jsonb, 'BR4: a period is not a date');
update public.date_scenarios set kind = 'fixed', date_to = null, date_from = '2098-06-12' where wedding_id = :'w1_wedding'::uuid;
select is((select count(distinct h)::int from hashes), 4, 'a name, their order and the date change the hash');
update public.wedding_partners set first_name = null where wedding_id = :'w1_wedding'::uuid;
select is(pg_temp.prep('fam'), '{"wedding":null,"party":null}'::jsonb, 'BR4: no partner has a name: nothing to draw');
update public.wedding_partners set first_name = case slot when 'A' then 'Jolanda' else 'Tito' end where wedding_id = :'w1_wedding'::uuid;

-- ===== The send: mark, "Condiviso" and copy in one step (AC10, BR16) ====================================
select is(pg_temp.st('fam'), 'false/false/0/0', 'before');
select pg_temp.drawn('fam') as d \gset fam_
select pg_temp.send('fam', :'fam_d') as s \gset a_
select is(pg_temp.st('fam'), 'true/true/3/1', 'sent: shared, open, the people of the link, one copy');
select is((select s.mark = l.invite_at and s.sent_at = l.shared_at and s.sent_by = l.shared_by from public.sent_invites s join public.rsvp_links l on l.id = s.link_id where s.id = :'a_s'::uuid), true, 'the copy has the mark and the "Condiviso il" of the link');
select is(jsonb_typeof(public.rsvp_page(pg_temp.h('fam')) -> 'invitation'), 'object', 'the page has the invitation at once');
select pg_temp.list('Marta') #> '{items,0}' as c \gset a_
select is(pg_temp.keys(:'a_c'::jsonb), 'channel,couple,date,event,id,link_id,message,message_text,palette,people,phrase,place,sent_at,sent_by,style,time', 'AC18: the keys of a copy');
select is(:'a_c'::jsonb - array['id', 'link_id', 'sent_at', 'people'], jsonb_build_object('channel', 'video', 'event', 'wedding', 'sent_by', :'w1_founder', 'style', 'fedi', 'palette', 5,
  'couple', '["Tito","Jolanda"]'::jsonb, 'date', '2098-06-12', 'time', '16:30', 'place', 'Villa Aurora, Fiesole', 'phrase', 'Con gioia {vi} invitiamo', 'message', 'Ciao {nomi}! {link}', 'message_text', null), 'AC18: how, when, by whom, and everything drawn');
select is(pg_temp.names(:'a_c'::jsonb -> 'people'), 'Marta,Luca,Nina', 'to whom, in the order drawn');

-- the copy is frozen
update public.guests set first_name = 'Martina' where id = pg_temp.id('Marta');
update public.date_scenarios set date_from = '2098-07-01' where wedding_id = :'w1_wedding'::uuid;
update public.decision_options set title = 'Villa Nuova' where wedding_id = :'w1_wedding'::uuid and title = 'Villa Aurora';
select pg_temp.q($$select public.invite_settings_save(1, '{"wedding_style":"fioritura","ceremony_time":"11:00","first_partner":1}')::text$$) \g /dev/null
select pg_temp.q($$select public.invite_text_save('wedding', 'phrase', 0, 'Altra frase')::text$$) \g /dev/null
select is(pg_temp.list('Marta') #> '{items,0}', :'a_c'::jsonb, 'AC18: whatever changes later, it is as it was');
select is(pg_temp.q('select public.invite_sent_latest()::text')::jsonb #>> '{copies,0,date}', '2098-06-12', 'AC12: what "Da rimandare" compares is what was sent');
update public.guests set first_name = 'Marta' where id = pg_temp.id('Marta');
select is(pg_temp.undo(:'a_s'), 'true', 'share cancelled');
select is(pg_temp.st('fam'), 'false/false/0/0', 'as if it had never been sent: the copy too');
select is((select count(*)::int from public.sent_invite_people), 0, 'and its names');
select is(pg_temp.undo(:'a_s'), 'false', 'a second undo finds nothing');
-- drawn before the change, sent after: the copy says what was DRAWN
select pg_temp.send('fam', :'fam_d') as s \gset a_
select is((select date || ' ' || style from public.sent_invites where id = :'a_s'::uuid), '2098-06-12 fedi', 'the copy is what was drawn, not what is there now');
select pg_temp.undo(:'a_s') \g /dev/null

-- ===== Two partners, every order (BR16) =================================================================
-- fam_before = one plain share before this feature (or none); A and B send; then the undos in the order given.
create function pg_temp.orders(p_before boolean, p_undo text) returns text language plpgsql as $$
declare a text; b text; x text; v text := ''; d jsonb := pg_temp.drawn('fam');
begin
  update public.rsvp_links set shared_at = case when p_before then timestamptz '2026-12-01' end, shared_by = null, invite_at = null, invite_marks = '{}' where token_hash = pg_temp.h('fam');
  delete from public.sent_invites;
  delete from public.rsvp_link_people;
  update actor set uid = (select user_id from public.wedding_partners where first_name = 'Jolanda' and user_id is not null and wedding_id = (select wedding_id from public.rsvp_links where token_hash = pg_temp.h('fam')));
  a := pg_temp.send('fam', d);
  update actor set uid = (select user_id from public.wedding_partners where first_name = 'Tito');
  b := pg_temp.send('fam', d);
  foreach x in array string_to_array(p_undo, ',') loop
    v := v || pg_temp.undo(case x when 'A' then a else b end) || ' ';
  end loop;
  return v || pg_temp.st('fam') || coalesce((select ' ' || string_agg(case when s.id::text = a then 'A' else 'B' end || case when s.mark = l.invite_at then '!' else '' end, '' order by s.mark)
    from public.sent_invites s join public.rsvp_links l on l.id = s.link_id), '')
    || case when (select shared_at from public.rsvp_links where token_hash = pg_temp.h('fam')) = '2026-12-01' then ' before' else '' end;
end $$;
select is(pg_temp.orders(false, 'A'), 'true true/true/3/1 B!', 'only the first cancels: the second copy stays and is in force');
select is(pg_temp.orders(false, 'B'), 'true true/true/3/1 A!', 'only the second cancels: the first copy stays and is in force');
select is(pg_temp.orders(false, 'A,B'), 'true true false/false/0/0', 'both, the first sender first: nothing was ever sent');
select is(pg_temp.orders(false, 'B,A'), 'true true false/false/0/0', 'both, the last sender first: the same');
select is(pg_temp.orders(true, 'A,B'), 'true true true/false/0/0 before', 'shared before this feature: that "Condiviso il" is back, without invitation');
select is(pg_temp.orders(true, 'B,A'), 'true true true/false/0/0 before', 'in the other order too');
select is(pg_temp.orders(false, 'A,A,B,B'), 'true false true false false/false/0/0', 'each undo works once');
update actor set uid = :'w1_founder'::uuid;

-- something shared after it by the code of release 2 is not touched
select pg_temp.send('paolo', pg_temp.drawn('paolo')) as s \gset p_
update public.rsvp_links set shared_at = now() + interval '1 minute' where token_hash = pg_temp.h('paolo');
select is(pg_temp.undo(:'p_s') || ' ' || pg_temp.st('paolo'), 'true true/false/1/0', 'a later plain share stays shared; the mark of this send goes');
update public.rsvp_links set shared_at = null, shared_by = null where token_hash = pg_temp.h('paolo');
delete from public.rsvp_link_people;

-- more sends than the marks a link keeps
create temp table many as select n, pg_temp.send('paolo', pg_temp.drawn('paolo')) as s from generate_series(1, 12) n;
select is((select count(distinct s)::int from many where s !~ 'ERR') || pg_temp.st('paolo'), '12true/true/1/12', 'twelve sends, twelve copies');
select is((select string_agg(pg_temp.undo(s), ',') from (select s from many where n > 1 order by n desc) x), repeat('true,', 10) || 'true', 'eleven are cancelled');
select is(pg_temp.st('paolo') || (select s.mark = l.invite_at from public.sent_invites s join public.rsvp_links l on l.id = s.link_id), 'true/true/1/1true', 'the first is still there and still open');
select is(pg_temp.undo((select s from many where n = 1)) || ' ' || pg_temp.st('paolo'), 'true false/false/0/0', 'and then nothing');

-- "L'ho mandato": the link was opened before
select pg_temp.q(format('select public.rsvp_open_invite(%L) #>> ''{previous,invite_mark}''', pg_temp.lid('paolo'))) as m \gset op_
select is(pg_temp.st('paolo'), 'false/true/0/0', 'opened, not shared');
select pg_temp.send('paolo', pg_temp.drawn('paolo'), p_opened => :'op_m') as s \gset p_
select is((select cardinality(invite_marks) from public.rsvp_links where token_hash = pg_temp.h('paolo')), 1, 'the send takes over the mark of the opening');
select is(pg_temp.undo(:'p_s') || ' ' || pg_temp.st('paolo'), 'true false/false/0/0', 'one undo closes the link again');
select pg_temp.send('paolo', pg_temp.drawn('paolo')) as s \gset p_
select pg_temp.send('paolo', pg_temp.drawn('paolo'), p_opened => (select mark::text from public.sent_invites where id = :'p_s'::uuid)) as s \gset p2_
select is((select cardinality(invite_marks) from public.rsvp_links where token_hash = pg_temp.h('paolo')), 2, 'but never the mark of another send');
select pg_temp.undo(:'p_s'), pg_temp.undo(:'p2_s') \g /dev/null

-- the code of release 2 on this schema
select pg_temp.q(format('select public.rsvp_mark_shared(p_link_id => %L, p_now => null, p_invite => true)::text', pg_temp.lid('paolo'))) as r \gset old_
select is(pg_temp.st('paolo'), 'true/true/1/0', 'rsvp_mark_shared without the new data works, and leaves no copy');
select is(pg_temp.q(format('select public.rsvp_unmark_shared(%L, %L) ->> ''restored''', pg_temp.lid('paolo'), :'old_r'::jsonb -> 'previous')) || ' ' || pg_temp.st('paolo'), 'true false/false/0/0', 'and its undo');

-- ===== Channels, texts, mixed invitations ================================================================
select pg_temp.send('mix', pg_temp.drawn('mix'), 'message', E'Ciao {nomi}!\r\nParty per {nomi_party}\n{link}') as s \gset m_
select pg_temp.list('Leo') #> '{items,0}' as c \gset m_
select is(:'m_c'::jsonb ->> 'channel' || ' ' || (:'m_c'::jsonb ->> 'event') || ' ' || pg_temp.names(:'m_c'::jsonb -> 'people'), 'message wedding Anna,Leo*', 'a mixed invitation: the wedding''s, with the party''s people apart');
select is(:'m_c'::jsonb ->> 'message', E'Ciao {nomi}!\nParty per {nomi_party}\n{link}', 'only the message: its whole text, with the placeholders');
create function pg_temp.last(p text) returns text language sql volatile as $$
  select x.j -> 'latest' ->> pg_temp.id(p)::text || ' ' || (select e ->> 'channel' from jsonb_array_elements(x.j -> 'copies') e where e ->> 'id' = x.j -> 'latest' ->> pg_temp.id(p)::text)
  from (select pg_temp.q('select public.invite_sent_latest()::text')::jsonb as j) x $$;
select is(pg_temp.last('Anna') || ' ' || pg_temp.last('Leo'), :'m_s' || ' message ' || :'m_s' || ' message', 'AC12: a message is the last send of its people too, with its channel');
select pg_temp.send('mix', pg_temp.drawn('mix')) as v \gset m_
select pg_temp.send('mix', pg_temp.drawn('mix'), 'message') as l \gset m_
select is(pg_temp.last('Anna'), :'m_l' || ' message', 'AC12: only the message after a video: the message is the last send');
select pg_temp.undo(:'m_l') \g /dev/null
select is(pg_temp.last('Anna'), :'m_v' || ' video', 'and once it is cancelled the video is again');
select pg_temp.undo(:'m_v') \g /dev/null
select pg_temp.send('sofia', pg_temp.drawn('sofia'), 'video', null, 'Cara Sofia, {a presto} {link}') as s \gset so_
select is((select event || ' ' || style || ' ' || coalesce(message, '-') || ' ' || message_text from public.sent_invites where id = :'so_s'::uuid), 'party nero-oro - Cara Sofia, {a presto} {link}', 'only at the party; a text edited by hand is kept as it is');
select is(pg_temp.send('sofia', pg_temp.drawn('sofia'), 'video', f.m, f.t), 'ERR P0001 invalid_message ' || f.d, 'refused: ' || f.d) from (values
  (null, null, 'one_of_two'), ('{link}', '{link}', 'one_of_two'), ('  ', null, 'empty'), ('Ciao {nomi}', null, 'no_link'), (null, 'Ciao', 'no_link'), (repeat('a', 2001), null, 'too_long'),
  ('Ciao {nome} {link}', null, 'unknown_placeholder'), (E'Ciao \u202E{link}', null, 'control_char'),
  (null, 'https://example.test/rsvp/' || repeat('a', 43) || ' {link}', 'has_link'),
  (null, 'example.test%2Frsvp%2F' || repeat('a', 43) || ' {link}', 'has_link')) f (m, t, d);
select is(pg_temp.send('sofia', pg_temp.drawn('sofia'), 'email'), 'ERR P0001 invalid_channel', 'email comes with release 4');
select pg_temp.drawn('sofia') as d \gset so_
select is(pg_temp.send('sofia', f.d), 'ERR P0001 invalid_drawn', 'refused: ' || f.l) from (values
  ('nothing drawn', '{"wedding":null,"party":null}'::jsonb), ('a list', '[]'), ('nobody', jsonb_set(:'so_d', '{party,people}', '[]')), ('people of another shape', jsonb_set(:'so_d', '{party,people}', '"x"')),
  ('not an id', jsonb_set(:'so_d', '{party,people,0,id}', '"x"')), ('no name', :'so_d'::jsonb #- '{party,people,0,first_name}'), ('twice the same person', jsonb_insert(:'so_d', '{party,people,0}', :'so_d'::jsonb #> '{party,people,0}')),
  ('a style of the other event', jsonb_set(:'so_d', '{party,style}', '"fedi"')), ('a palette that does not exist', jsonb_set(:'so_d', '{party,palette}', '6')), ('no couple', jsonb_set(:'so_d', '{party,couple}', '[]')),
  ('not a date', jsonb_set(:'so_d', '{party,date}', '"domani"')), ('no phrase: the default must be written too', jsonb_set(:'so_d', '{party,phrase}', 'null')), ('a phrase too long', jsonb_set(:'so_d', '{party,phrase}', to_jsonb(repeat('a', 91)))),
  -- SEC3-5: what the reader could not read back
  ('a date without end', jsonb_set(:'so_d', '{party,date}', '"infinity"')), ('a date that does not exist', jsonb_set(:'so_d', '{party,date}', '"2098-02-30"')), ('a word that Postgres takes for a date', jsonb_set(:'so_d', '{party,date}', '"tomorrow"')),
  ('a date out of any calendar', jsonb_set(:'so_d', '{party,date}', '"9999-01-01"')), ('a word that Postgres takes for a time', jsonb_set(:'so_d', '{party,time}', '"allballs"')),
  ('a null partner', jsonb_set(:'so_d', '{party,couple}', '["Tito", null]')), ('a blank partner', jsonb_set(:'so_d', '{party,couple}', '["Tito", " "]')),
  -- SEC3-4: invented people are rows too
  ('101 people', jsonb_set(:'so_d', '{party,people}', (:'so_d'::jsonb #> '{party,people}') || (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'first_name', 'x')) from generate_series(1, 100))))) f (l, d);
select is(pg_temp.send('sofia', jsonb_set(:'so_d', '{party,phrase}', to_jsonb(f.p || repeat('a', 43)))), 'ERR P0001 invalid_message has_link', 'SEC3-3: the phrase refuses an address too: ' || f.p) from (values ('example.test/rsvp/'), ('x%2Frsvp%2F')) f (p);
select is(pg_temp.send('sofia', null), 'ERR P0001 invalid_drawn', 'refused: null');
select is((select count(*) || '/' || cardinality(max(l.invite_marks)) from public.sent_invites s join public.rsvp_links l on l.id = s.link_id where l.token_hash = pg_temp.h('sofia')), '1/1', 'a refused send writes nothing: neither copy nor mark');
select pg_temp.send('sofia', jsonb_set(:'so_d', '{party,people}', (:'so_d'::jsonb #> '{party,people}') || (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'first_name', 'x')) from generate_series(1, 99)))) as h \gset so_
select is((select count(*)::int from public.sent_invite_people where sent_id::text = :'so_h'), 100, 'a hundred people are accepted');
select pg_temp.undo(:'so_h') \g /dev/null
-- SEC3-4: the count of the cap is taken by one send at a time (two real sessions cannot be opened here)
select is((select count(*)::int from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted
  and (classid::bigint << 32 | objid::bigint) = hashtextextended('sent_invites:' || :'w1_wedding', 0)), 1, 'a send holds the lock of its wedding until it commits');
select is(pg_temp.send('sofia', pg_temp.drawn('paolo')), 'ERR P0001 invite_changed', 'the card of somebody else');
select is(pg_temp.send('fam', jsonb_insert(pg_temp.drawn('fam'), '{wedding,people,0}', jsonb_build_object('id', pg_temp.id('Altra'), 'first_name', 'Rubata'))) !~ 'ERR'
  and not exists (select 1 from public.sent_invite_people where first_name = 'Rubata' or guest_id = pg_temp.id('Altra')), true, 'a person of another wedding is written as nobody');
update public.wedding_partners set first_name = null where wedding_id = :'w1_wedding'::uuid;
select is(pg_temp.send('sofia', :'so_d'), 'ERR P0001 no_couple', 'BR4: without a name of the couple there is no invitation');
update public.wedding_partners set first_name = case slot when 'A' then 'Jolanda' else 'Tito' end where wedding_id = :'w1_wedding'::uuid;
select is(pg_temp.q(format('select public.invite_mark_sent(%L, ''video'', %L, ''{link}'')::text', gen_random_uuid(), :'so_d'::jsonb)), 'ERR P0001 link_not_found', 'no such link');
delete from public.sent_invites;
delete from public.rsvp_link_people;
update public.rsvp_links set shared_at = null, shared_by = null, invite_at = null, invite_marks = '{}';

-- ===== Division, move, "Nuovo link", trash =================================================================
select pg_temp.send('fam', pg_temp.drawn('fam')) as s \gset f_
select version as v from public.guest_groups where id = 'ea000000-0000-4000-8000-000000000001' \gset g_
select pg_temp.q(format('select public.rsvp_set_split(''ea000000-0000-4000-8000-000000000001'', %s, ''custom'', %L)::text', :'g_v',
  jsonb_build_array(jsonb_build_object('id', null, 'origin_guest_id', null, 'guest_ids', jsonb_build_array(pg_temp.id('Marta'), pg_temp.id('Nina')))))) \g /dev/null
select is((pg_temp.list('Marta,Nina') #>> '{items,0,id}') || (pg_temp.list('Luca') #>> '{items,0,id}'), :'f_s' || :'f_s', 'AC18: after a division it is in the sheet of every invitation with one of them');
select is(pg_temp.names(pg_temp.list('Luca') #> '{items,0,people}'), 'Marta,Luca,Nina', 'with everybody it was sent to');
select is(jsonb_array_length(pg_temp.list('Paolo') -> 'items'), 0, 'and in no other');
update public.guests set group_id = null where id = pg_temp.id('Luca');
update public.rsvp_links set revoked_at = now() where token_hash = pg_temp.h('fam');
select is(pg_temp.list('Luca') #>> '{items,0,id}', :'f_s', 'moved away, and the link revoked: still there');
update public.guests set deleted_at = now() where id = pg_temp.id('Luca');
select is(pg_temp.names(pg_temp.list('Marta') #> '{items,0,people}'), 'Marta,Luca,Nina', 'the trash changes nothing in a copy');
select is(pg_temp.q('select public.invite_sent_latest()::text')::jsonb -> 'latest', jsonb_build_object(pg_temp.id('Marta'), :'f_s', pg_temp.id('Nina'), :'f_s'), 'but who is in the trash has nothing to be sent again');
select is(pg_temp.undo(:'f_s') || ' ' || pg_temp.st('fam'), 'true false/false/0/0', 'the undo works on a revoked link too');
update public.rsvp_links set revoked_at = null where token_hash = pg_temp.h('fam');
update public.guests set deleted_at = null, group_id = 'ea000000-0000-4000-8000-000000000001' where id = pg_temp.id('Luca');
update public.guest_groups set rsvp_mode = 'together' where id = 'ea000000-0000-4000-8000-000000000001';

-- ===== "Elimina definitivamente" (BR12) ====================================================================
select pg_temp.drawn('fam') as d \gset fam_
select pg_temp.send('fam', :'fam_d', 'video', null, 'Cari Marta e Luca {link}') as s \gset e1_
select pg_temp.send('fam', :'fam_d') as s \gset e2_
select pg_temp.send('paolo', pg_temp.drawn('paolo'), 'message', null, 'Caro Paolo {link}') as s \gset e3_
select is((select pg_temp.id('Luca') = any (prev_people) from public.sent_invites where id = :'e2_s'::uuid), true, 'the second send remembers who the link had');
update public.guests set deleted_at = now() where id = pg_temp.id('Luca');
delete from public.guests where id = pg_temp.id('Luca');
select is(pg_temp.names(pg_temp.list('Marta') #> '{items,0,people}') || ' ' || pg_temp.names(pg_temp.list('Marta') #> '{items,1,people}'), 'Marta,-,Nina Marta,-,Nina', 'the name goes from every copy, the place stays ("1 persona eliminata")');
select is((select string_agg(coalesce(message, '-') || '|' || coalesce(message_text, '-'), ' ' order by mark) from public.sent_invites where id in (:'e1_s'::uuid, :'e2_s'::uuid)), '-|- Ciao {nomi}! {link}|-', 'the text edited by hand goes, the template (no name in it) stays');
select is((select message_text from public.sent_invites where id = :'e3_s'::uuid), 'Caro Paolo {link}', 'the copies of others are untouched');
select is((select count(*)::int from (select row_to_json(s)::text t from public.sent_invites s union all select row_to_json(p)::text from public.sent_invite_people p) x where t like '%Luca%' or t like '%' || pg_temp.id('Luca') || '%'), 0, 'neither the name nor the id is anywhere');
select is(pg_temp.send('fam', :'fam_d') !~ 'ERR' and not exists (select 1 from public.sent_invite_people where first_name = 'Luca'), true, 'a card drawn before the deletion does not bring the name back');
select pg_temp.send('fam', :'fam_d', 'video', null, 'Cari Marta e Luca {link}') as s \gset e4_
select is((select coalesce(message, '-') || '|' || coalesce(message_text, '-') from public.sent_invites where id::text = :'e4_s'), '-|-', 'SEC3-1: nor does a text edited by hand: it is not kept, as after the deletion');
select pg_temp.undo(:'e4_s') \g /dev/null
select throws_ok(format('update public.sent_invite_people set guest_id = null where guest_id = %L', pg_temp.id('Marta')), '23514', null, 'a name without its person cannot exist');
select is(pg_temp.undo(:'e1_s'), 'true', 'an emptied copy can still be cancelled');
delete from public.guests where id = pg_temp.id('Paolo');
select is((select count(*)::int from public.sent_invites where id = :'e3_s'::uuid), 0, 'the last person gone: the copy disappears');
select is(pg_temp.undo(:'e3_s'), 'false', 'and there is nothing to cancel');
delete from public.guest_groups where id = 'ea000000-0000-4000-8000-000000000001';
select is((select count(*) || '/' || count(link_id) from public.sent_invites), '2/0', 'the group deleted: its people and their copies stay, without a link');
select is(pg_temp.undo(:'e2_s'), 'true', 'a copy without its link can be cancelled');
update public.guests set deleted_at = now() where id in (pg_temp.id('Marta'), pg_temp.id('Nina'));
delete from public.guests where id in (pg_temp.id('Marta'), pg_temp.id('Nina'));
select is((select count(*) from public.sent_invites) + (select count(*) from public.sent_invite_people), 0::bigint, 'everybody deleted by one statement: no copy is left');

-- ===== Reading in pages, and the limit ======================================================================
create temp table pages as select n, pg_temp.send('mix', pg_temp.drawn('mix')) as s from generate_series(1, 5) n;
create function pg_temp.walk(p_limit int) returns text language plpgsql as $$
declare v text := ''; r jsonb; b text;
begin
  loop
    r := pg_temp.list('Anna,Leo', b, p_limit);
    v := v || coalesce((select string_agg((select n::text from pages where s = e ->> 'id'), '' order by o) from jsonb_array_elements(r -> 'items') with ordinality x (e, o)), '') || ';';
    b := r ->> 'next';
    exit when b is null;
  end loop;
  return v;
end $$;
select is(pg_temp.walk(2), '54;32;1;', 'newest first, page after page, each copy once');
select is(pg_temp.walk(5), '54321;', 'a full last page has no next');
select is(jsonb_array_length(pg_temp.list('Anna', null, 0) -> 'items'), 1, 'at least one per page');
select is(pg_temp.q('select public.invite_sent_list(null)::text')::jsonb, '{"items":[],"next":null}'::jsonb, 'nobody asked: nothing');
select is(pg_temp.q('select public.invite_sent_latest()::text')::jsonb -> 'latest', (select jsonb_build_object(pg_temp.id('Anna'), s, pg_temp.id('Leo'), s) from pages where n = 5), 'the last send of each person');
insert into public.sent_invites (wedding_id, channel, event, sent_by, mark, style, palette, couple, phrase)
  select :'w1_wedding'::uuid, 'video', 'wedding', :'w1_founder'::uuid, '2026-01-01', 'fedi', 1, '{Tito}', 'x' from generate_series(1, 4994);
select is(pg_temp.send('mix', pg_temp.drawn('mix')) ~ '^[0-9a-f-]{36}$', true, 'the 5000th copy');
select is(pg_temp.send('mix', pg_temp.drawn('mix')), 'ERR P0001 too_many_sent', 'and no more: the archive is bounded');
delete from public.sent_invites where phrase = 'x';

-- ===== Permissions and RLS ===================================================================================
select s as id from pages where n = 5 \gset keep_
select pg_temp.drawn('mix') as d \gset mix_
create function pg_temp.seen() returns text language sql volatile as
  $$ select pg_temp.q('select (select count(*) from public.sent_invites) || ''/'' || (select count(*) from public.sent_invite_people)') $$;
create function pg_temp.reads() returns text language sql volatile as
  $$ select coalesce(pg_temp.q(format('select jsonb_array_length(public.invite_sent_list(array[%L]::uuid[]) -> ''items'')::text', pg_temp.id('Anna'))), '') || ' ' || pg_temp.q('select jsonb_array_length(public.invite_sent_latest() -> ''copies'')::text') $$;
create function pg_temp.writes(p_drawn jsonb, p_copy text) returns text language sql volatile as $$
  select string_agg(distinct x, ' | ') from unnest(array[pg_temp.q(format('select public.invite_prepare(%L)::text', pg_temp.lid('mix'))), pg_temp.send('mix', p_drawn), pg_temp.undo(p_copy)]) x $$;
select is(pg_temp.seen() || ' ' || pg_temp.reads(), '6/12 6 1', 'the partner reads');
select is((select string_agg(left(pg_temp.q(x), 9), ',') from unnest(array['update public.sent_invites set phrase = ''x''', 'delete from public.sent_invites', 'update public.sent_invite_people set first_name = ''x''',
  'delete from public.sent_invite_people', 'insert into public.sent_invites (phrase) values (''x'')', 'insert into public.sent_invite_people (first_name) values (''x'')']) x), 'ERR 42501,ERR 42501,ERR 42501,ERR 42501,ERR 42501,ERR 42501', 'BR12: and changes nothing directly');
update actor set uid = :'w2_founder'::uuid;
select is(pg_temp.seen() || ' ' || pg_temp.reads(), '0/0 0 0', 'another wedding reads nothing, by table or by function');
select is(pg_temp.writes(:'mix_d', :'keep_id'), 'ERR P0001 link_not_found | false', 'and writes nothing here');
update actor set uid = :'pl'::uuid;
select is(pg_temp.seen() || ' ' || pg_temp.reads(), '0/0 ERR 42501 forbidden ERR 42501 forbidden', 'no guests/read: nothing');
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
select is(pg_temp.seen() || ' ' || pg_temp.reads(), '6/12 6 1', 'guests/read reads');
select is(pg_temp.writes(:'mix_d', :'keep_id'), 'ERR 42501 forbidden', 'and does not write');
update public.sent_invites set link_id = null;
update actor set uid = :'w2_founder'::uuid;
select is(pg_temp.seen() || pg_temp.undo(:'keep_id'), '0/0false', 'a copy without its link belongs to its wedding all the same');
update actor set uid = :'w1_founder'::uuid;
select is(pg_temp.seen(), '6/12', 'nothing is gone');
select ok(public.rsvp_page(pg_temp.h('mix'))::text !~ 'sent_|message|channel', 'the public page never has the archive');

-- ===== Privileges, from the catalog (production gives service_role no default) ================================
select is((select string_agg(r || ':' || t || ':' || p, ', ') from unnest(array['sent_invites', 'sent_invite_people']) t, unnest(array['anon', 'service_role', 'authenticated']) r,
  unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p where has_table_privilege(r, ('public.' || t)::regclass, p)), 'authenticated:sent_invites:select, authenticated:sent_invite_people:select', 'only the couple''s session, only SELECT');
select is((select string_agg(p.pronamespace::regnamespace || '.' || p.proname || ':' || r, ', ' order by p.proname, r) from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.proname in ('invite_prepare', 'invite_mark_sent', 'invite_unmark_sent', 'invite_sent_list', 'invite_sent_latest', 'guests_sent_delete', 'invite_part_json', 'invite_message_clean', 'invite_sent_json') and has_function_privilege(r, p.oid, 'execute')),
  'public.invite_mark_sent:authenticated, public.invite_prepare:authenticated, public.invite_sent_latest:authenticated, public.invite_sent_list:authenticated, public.invite_unmark_sent:authenticated', 'the five RPCs: only the couple''s session; the helpers: nobody');

-- ===== Audit ==================================================================================================
select is((select count(*)::int from public.audit_log where table_name in ('sent_invites', 'sent_invite_people')), 0, 'BR12: the archive is never in the audit');
select is((select count(*)::int from public.audit_log a where a.table_name in ('rsvp_links', 'guests', 'guest_groups') and coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '') ~ 'Luca|Marta|Paolo|Sofia|Con gioia|Caro |Cari '), 0, 'nor are its names and texts, by another way');

select * from finish();
rollback;
