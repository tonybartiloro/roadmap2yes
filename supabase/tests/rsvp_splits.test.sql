-- FEAT-2026-026 / T1 (M1, ADR-0011): a group divided into invitations. Coverage of every mode x target, links that
-- survive when people join or leave, removal, trash and permanent deletion, gifts per invitation, order of the
-- names, two partners, privileges from the CATALOG, audit without names. The behaviour of before M1 is in
-- tests/acceptance/rsvp.golden.test.ts. All data is FAKE.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(204);

select * from tests.make_wedding('sp1') \gset w1_
select * from tests.make_wedding('sp2') \gset w2_
select tests.make_user('sp.planner@example.test') as pl \gset
select tests.make_user('sp.stranger@example.test') as st \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');

create temp table who (name text primary key, id uuid not null);
create temp table grp (name text primary key, id uuid not null);
grant select on who, grp to public;

-- Helpers. `q` runs one statement as the partner of W1 and gives its text, or the error message.
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from who where name = p $$;
create function pg_temp.gid(p text) returns uuid language sql stable as $$ select id from grp where name = p $$;
create function pg_temp.h(p text) returns bytea language sql immutable as $$ select extensions.digest('sp-' || p, 'sha256') $$;
create temp table actor (uid uuid);
insert into actor values (:'w1_founder'::uuid);
create function pg_temp.q(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.login((select uid from actor));
  begin
    execute p_sql into v;
  exception when others then
    v := 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
end $$;
create function pg_temp.ver(p text) returns integer language sql volatile as
  $$ select version from public.guest_groups where id = (select id from grp where name = p) $$;
-- One item of p_splits: people by name, existing invitation and origin optional.
create function pg_temp.inv(p_people text[], p_id uuid default null, p_origin text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('id', p_id, 'origin_guest_id', (select id from who where name = p_origin),
    'guest_ids', (select jsonb_agg((select w.id from who w where w.name = x.n) order by x.o)
                  from unnest(p_people) with ordinality x (n, o))) $$;
create function pg_temp.split(p_group text, p_mode text, p_splits jsonb default null, p_version integer default null) returns text language sql volatile as $$
  select pg_temp.q(format('select public.rsvp_set_split(%L, %L, %L, %L)::text', pg_temp.gid(p_group),
    coalesce(p_version, pg_temp.ver(p_group)), p_mode, p_splits)) $$;
create function pg_temp.mk(p_target text, p_id uuid, p_label text) returns integer language sql volatile as $$
  select jsonb_array_length(pg_temp.q(format('select public.rsvp_create_links(%L)::text', jsonb_build_array(jsonb_build_object(
    'link_id', gen_random_uuid(), 'token_hash', pg_temp.h(p_label)::text, p_target, p_id))))::jsonb -> 'created') $$;
-- Who the page of a link shows ("-" = the neutral page), in the order of the page.
create function pg_temp.pg(p_label text) returns text language sql volatile as $$
  select coalesce((select string_agg(e ->> 'first_name', ',' order by e ->> 'first_name')
    from jsonb_array_elements(public.rsvp_page(pg_temp.h(p_label)) -> 'people') e), '-') $$;
-- The invitation (id) a person is in, live ones only.
create function pg_temp.of(p text) returns uuid language sql volatile as $$
  select s.id from public.rsvp_split_people sp join public.rsvp_splits s on s.id = sp.split_id
  where sp.guest_id = (select id from who where name = p) and s.removed_at is null $$;
create function pg_temp.status(p_key text) returns jsonb language sql volatile as
  $$ select pg_temp.q('select public.rsvp_status()::text')::jsonb -> p_key $$;
-- The invitations of a group as rsvp_status says them: "Marta,Luca|Sofia*" (* = uses the link of its origin).
-- Alphabetical by default: here every call shares one now(), so only invitations of one call have an order.
create function pg_temp.shape(p_group text, p_as_given boolean default false) returns text language sql volatile as $$
  select coalesce(string_agg(x.t, '|' order by case when p_as_given then x.n end, x.t), '') from (
    select s.n, (select string_agg(w.name, ',' order by g.n) from jsonb_array_elements_text(s.e -> 'guest_ids') with ordinality g (id, n)
                 join who w on w.id = g.id::uuid)
                || case when s.e ->> 'origin_guest_id' is not null then '*' else '' end as t
    from jsonb_array_elements(pg_temp.status('splits')) with ordinality s (e, n)
    where s.e ->> 'group_id' = pg_temp.gid(p_group)::text) x $$;
create function pg_temp.names(p uuid[]) returns text language sql stable as
  $$ select string_agg(w.name, ',' order by x.n) from unnest(p) with ordinality x (id, n) join who w on w.id = x.id $$;
-- Nobody is ever covered by two links, and every (link, person) pair comes from the one target of the person.
create function pg_temp.double() returns integer language sql volatile as $$
  select count(*)::integer from (
    select c.guest_id from public.weddings w cross join lateral private.rsvp_cover(w.id) c group by c.guest_id having count(*) > 1) x $$;

-- A new family through the real RPC, typed Marta first.
insert into grp select 'F', (pg_temp.q($$select public.create_guest_family('Famiglia Finta', null, '[
  {"first_name":"Marta"}, {"first_name":"Nina","category":"infant"}, {"first_name":"Luca","last_name":"Finto"},
  {"first_name":"Leo","category":"child"}, {"first_name":"Sofia"}, {"first_name":"Anna","party_only":true}]')::text$$)::jsonb ->> 'group_id')::uuid;
insert into who select first_name, id from public.guests where group_id = pg_temp.gid('F');
insert into public.guest_groups (id, wedding_id, name) values
  ('f9000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Altro gruppo'),
  ('f9000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Gruppo W2');
insert into grp values ('G', 'f9000000-0000-4000-8000-000000000001'), ('W2', 'f9000000-0000-4000-8000-000000000009');
insert into public.guests (id, wedding_id, first_name, group_id) values
  ('c9000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Paolo', 'f9000000-0000-4000-8000-000000000001'),
  ('c9000000-0000-4000-8000-000000000009', :'w2_wedding'::uuid, 'Estraneo', 'f9000000-0000-4000-8000-000000000009');
insert into who values ('Paolo', 'c9000000-0000-4000-8000-000000000001'), ('Estraneo', 'c9000000-0000-4000-8000-000000000009'),
  ('Sposo', (select id from public.guests where wedding_id = :'w1_wedding'::uuid and spouse = 'A'));

-- ===== Order of the names (BR1) ===================================================================
select is(pg_temp.names(array(select po.person_id from private.rsvp_people_order(:'w1_wedding'::uuid) po join public.guests g on g.id = po.person_id
  where g.group_id = pg_temp.gid('F') order by po.ord)), 'Marta,Luca,Sofia,Anna,Leo,Nina', 'BR1: adults, children, infants; inside a band the order the family was typed in');
select is((select count(distinct created_at)::int from public.guests where group_id = pg_temp.gid('F')), 6, 'a new family: six different created_at');
select is((select string_agg(first_name, ',' order by created_at) from public.guests where group_id = pg_temp.gid('F')), 'Marta,Nina,Luca,Leo,Sofia,Anna', 'created_at follows the typing order');
insert into public.guests (id, wedding_id, first_name, group_id, created_at) values
  ('c9000000-0000-4000-8000-0000000000b1', :'w2_wedding'::uuid, 'Zoe', null, '2026-01-01'), ('c9000000-0000-4000-8000-0000000000b2', :'w2_wedding'::uuid, 'Bea', null, '2026-01-01');
select is((select string_agg(g.first_name, ',' order by po.ord) from private.rsvp_people_order(:'w2_wedding'::uuid) po join public.guests g on g.id = po.person_id
  where g.first_name in ('Zoe', 'Bea')), 'Bea,Zoe', 'PO-1: same created_at (families of before M1): alphabetical');

create function pg_temp.ord(p_seen text[], p_want text[]) returns text language sql volatile as $$
  select pg_temp.q(format('select public.rsvp_set_name_order(%L, %L)::text',
    array(select w.id from unnest(p_seen) with ordinality x (n, o) join who w on w.name = x.n order by x.o),
    array(select w.id from unnest(p_want) with ordinality x (n, o) join who w on w.name = x.n order by x.o))) $$;
create function pg_temp.now_order(p text[]) returns text language sql volatile as $$
  select string_agg(w.name, ',' order by x.n) from jsonb_array_elements_text(pg_temp.status('people_order')) with ordinality x (id, n)
  join who w on w.id = x.id::uuid where w.name = any (p) $$;
select ok(pg_temp.ord('{Marta,Luca}', '{Luca,Marta}') like '{"order": [%', 'BR1: "Luca e Marta" instead of "Marta e Luca"');
select is(pg_temp.now_order('{Marta,Luca}'), 'Luca,Marta', 'and rsvp_status says the new order');
select is(pg_temp.now_order('{Marta,Luca,Sofia}'), 'Luca,Marta,Sofia', 'who joins a reordered invitation goes last');
select ok(pg_temp.ord('{Luca,Marta,Leo}', '{Marta,Luca,Leo}') like '{"order": [%', 'the couple moves two adults of an invitation with a child');
select ok(pg_temp.ord('{Marta,Luca,Leo}', '{Luca,Marta,Leo}') like '{"order": [%', 'and moves them again');
select is(pg_temp.now_order('{Marta,Luca,Leo,Sofia}'), 'Luca,Marta,Leo,Sofia', 'REV2-4: explicit positions first: an adult added later goes after the child');
select is(pg_temp.now_order('{Nina,Sofia,Anna}'), 'Sofia,Anna,Nina', 'REV2-4: among people nobody moved: adults, children, infants');
select is(pg_temp.ord('{Marta,Luca}', '{Marta,Luca}'), 'ERR P0001 order_changed', 'BR13: the order seen is no longer the current one');
select is(pg_temp.ord('{Luca,Marta}', '{Luca,Sofia}'), 'ERR P0001 invalid_order', 'not the same people');
select is(pg_temp.ord('{Luca,Luca}', '{Luca,Luca}'), 'ERR P0001 invalid_order', 'a person twice');
select is(pg_temp.ord('{}', '{}'), 'ERR P0001 invalid_order', 'nobody');
select is(pg_temp.ord('{Estraneo}', '{Estraneo}'), 'ERR P0001 order_changed', 'a person of another wedding is not there');
select is(pg_temp.q('select public.rsvp_set_name_order(null, null)::text'), 'ERR P0001 invalid_order', 'null arguments');
select ok(pg_temp.ord('{Luca,Marta,Leo}', '{Marta,Luca,Leo}') like '{"order": [%', 'back to the natural order');
select is((select count(*)::int from public.rsvp_name_order), 0, 'which forgets the positions (a row only for who was moved)');
update public.guests set deleted_at = now() where id = pg_temp.id('Luca');
select is(pg_temp.ord('{Marta,Luca}', '{Luca,Marta}'), 'ERR P0001 order_changed', 'somebody went to the trash meanwhile');
update public.guests set deleted_at = null where id = pg_temp.id('Luca');

-- ===== Mode x target ==============================================================================
select is(pg_temp.mk('group_id', pg_temp.gid('F'), 'group'), 1, 'together: the group gets its link');
select is(pg_temp.pg('group'), 'Anna,Leo,Luca,Marta,Nina,Sofia', 'together: everybody');
select is(pg_temp.mk('guest_id', pg_temp.id('Sofia'), 'no1'), 0, 'together: no link for a person');
select ok(pg_temp.split('F', 'separate') like '%"splits": []%', 'separate through the new RPC');
select is(pg_temp.pg('group'), '-', 'BR15: the group link stops');
select is(pg_temp.mk('guest_id', pg_temp.id('Sofia'), 'sofia') + pg_temp.mk('guest_id', pg_temp.id('Leo'), 'leo'), 2, 'separate: one link each');
select is(pg_temp.pg('sofia') || '/' || pg_temp.pg('leo'), 'Sofia/Leo', 'separate: each their own');

select is(pg_temp.split('F', 'custom', '[]') like '%"splits": []%', true, '"Scegli tu" with nobody together yet');
select is(pg_temp.pg('sofia') || '/' || pg_temp.pg('leo') || '/' || pg_temp.pg('group'), 'Sofia/Leo/-', 'P2: who is on their own keeps their link; the group link covers nobody');
select is(pg_temp.mk('group_id', pg_temp.gid('F'), 'no2'), 0, 'custom: no link for the whole group');

select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Sofia,Nina}'), pg_temp.inv('{Anna,Leo}'), pg_temp.inv('{Marta,Luca}'))) not like 'ERR%', 'three invitations in one save');
select is(pg_temp.shape('F', true), 'Sofia,Nina|Anna,Leo|Marta,Luca', 'given back in the order they were written, names in the order of BR1');
select ok(pg_temp.split('F', 'custom', '[]') not like 'ERR%', 'and taken away');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}'))) not like 'ERR%', 'Marta and Luca together');
select is(pg_temp.shape('F'), 'Marta,Luca', 'one saved invitation; the others are on their own, not rows');
select is(pg_temp.mk('guest_id', pg_temp.id('Luca'), 'no3'), 0, 'a person inside an invitation is not a recipient');
select is(pg_temp.mk('split_id', pg_temp.of('Luca'), 'ml'), 1, 'the invitation gets its own link');
select is(pg_temp.mk('split_id', pg_temp.of('Luca'), 'no4'), 0, 'one active link per invitation');
select is(pg_temp.pg('ml'), 'Luca,Marta', 'AC17: it shows only its people');
select is(pg_temp.double(), 0, 'nobody is covered twice');
select pg_temp.of('Luca') as ml \gset

-- AC17: a link answers only for its people
select ok(public.rsvp_submit(pg_temp.h('ml'), null, jsonb_build_array(
  jsonb_build_object('id', pg_temp.id('Marta'), 'status', 'yes'), jsonb_build_object('id', pg_temp.id('Nina'), 'status', 'yes'),
  jsonb_build_object('id', pg_temp.id('Paolo'), 'status', 'no'))) ->> 'ok' = 'true', 'AC17: an answer sent with people of other invitations inside');
select is((select string_agg(w.name, ',') from public.rsvp_responses r join who w on w.id = r.id where w.name <> 'Sposo'), 'Marta', 'AC17: only the person of the link is written');

-- ===== PO-2: Leo joins Sofia, who was on her own ===================================================
select is(pg_temp.q(format('select (public.rsvp_mark_shared(id) is not null)::text from public.rsvp_links where guest_id = %L', pg_temp.id('Sofia'))), 'true', 'Sofia''s link was sent');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Sofia,Leo}', null, 'Sofia'))) not like 'ERR%', 'Leo joins Sofia');
select is(pg_temp.pg('sofia'), 'Leo,Sofia', 'PO-2: Sofia''s link still works, for both');
select is(pg_temp.pg('leo'), '-', 'Leo''s own link covers nobody now');
select is(pg_temp.pg('ml'), 'Luca,Marta', 'the invitation listed by id keeps its link');
select is(pg_temp.shape('F'), 'Marta,Luca|Sofia,Leo*', 'rsvp_status: the new one uses the link of its origin');
select pg_temp.of('Leo') as sl \gset
select is(pg_temp.mk('split_id', :'sl', 'no5') + pg_temp.mk('guest_id', pg_temp.id('Sofia'), 'no6'), 0, 'it already has a link: nothing new, by either name');
select is(pg_temp.status('resend_guest_ids'), '[]'::jsonb, 'nobody to send again: the sent link works');

-- gifts follow the invitation
insert into public.gift_items (id, wedding_id, kind, name) select ('e9000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, :'w1_wedding'::uuid, 'item', 'Regalo ' || n from generate_series(1, 8) n;
create function pg_temp.gift(p_label text, p_n integer, p_op text default 'reserve') returns text language sql volatile as $$
  select public.rsvp_gift_choose(pg_temp.h(p_label), null, ('e9000000-0000-4000-8000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, p_op, 'item') ->> 'outcome' $$;
create function pg_temp.mine(p_label text) returns text language sql volatile as $$
  select coalesce(string_agg(right(e ->> 'name', 1), ',' order by e ->> 'name'), '') from jsonb_array_elements(public.rsvp_page(pg_temp.h(p_label)) -> 'gifts' -> 'items') e where e ->> 'state' = 'mine' $$;
select is(pg_temp.gift('sofia', 1) || '/' || pg_temp.gift('ml', 2), 'reserved/reserved', 'two invitations of the same group choose');
select is(pg_temp.gift('ml', 1), 'taken', 'a gift of the other invitation is taken');
select is(pg_temp.mine('sofia') || '/' || pg_temp.mine('ml'), '1/2', 'each sees its own as "mine"');
select is((select string_agg(pg_temp.gift('ml', n), ',' order by n) from generate_series(3, 6) n), 'reserved,reserved,reserved,reserved', 'up to five for one invitation');
select is(pg_temp.gift('ml', 7) || '/' || pg_temp.gift('sofia', 7), 'limit/reserved', 'the limit of 5 is per invitation');
select is(pg_temp.gift('sofia', 7, 'cancel') || '/' || pg_temp.gift('ml', 2, 'cancel') || '/' || pg_temp.gift('ml', 2), 'cancelled/cancelled/reserved', 'cancel and take again');
select is(pg_temp.q('select string_agg(label || '':'' || active, '' / '' order by label) from (select distinct label, active from public.gift_reservations_list()) x'),
  'Marta e Luca:true / Sofia e Leo:true', 'the couple reads the names of the invitation, also for the one that uses Sofia''s link');
select id as r1 from public.gift_reservations where split_id = :'ml' and item_id = 'e9000000-0000-4000-8000-000000000002' \gset
select is(pg_temp.q(format('select public.gift_reservation_remove(%L) ->> ''split_id''', :'r1')), :'ml', '"Togli" gives back the invitation');
select ok(pg_temp.q(format('select public.gift_reservation_restore(''e9000000-0000-4000-8000-000000000002'', null, null, %L)::text', :'ml')) like '{"id"%', 'and "Annulla" puts it back');
select is(pg_temp.q(format('select public.gift_reservation_restore(''e9000000-0000-4000-8000-000000000008'', %L, null, %L)::text', pg_temp.gid('F'), :'ml')), 'ERR P0001 invalid_target', 'two targets are refused');
select ok(pg_temp.q(format('select public.gift_reservation_restore(p_item_id => ''e9000000-0000-4000-8000-000000000008'', p_group_id => %L, p_guest_id => null)::text', pg_temp.gid('F'))) like '{"id"%', 'the call of the old code (three named arguments) still works');

-- Another GROUP: link and gifts follow Sofia, Leo needs one; and back again (computed, nothing copied)
update public.guests set group_id = pg_temp.gid('G') where id = pg_temp.id('Sofia');
update public.guest_groups set rsvp_mode = 'separate' where id = pg_temp.gid('G');
select is(pg_temp.pg('sofia') || '/' || pg_temp.mine('sofia'), 'Sofia/1', 'Sofia left the group: link and gifts are hers');
select is(pg_temp.shape('F'), 'Leo|Marta,Luca', 'Leo''s invitation has no link any more');
update public.guests set group_id = pg_temp.gid('F') where id = pg_temp.id('Sofia');
select is(pg_temp.pg('sofia') || '/' || pg_temp.mine('sofia'), 'Leo,Sofia/1', '"Annulla" of the move: everything as before');

-- SEC2-2: a personal link follows its person. Sofia goes out of the invitation, on her own.
select ok(pg_temp.q(format('select public.rsvp_mark_shared(id, p_invite => true)::text from public.rsvp_links where guest_id = %L', pg_temp.id('Sofia'))) not like 'ERR%', 'her link was sent, with the invitation');
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w1_wedding'::uuid and slot = 'A';
select ok(pg_temp.q(format('select public.rsvp_open_invite(id)::text from public.rsvp_links where guest_id = %L', pg_temp.id('Sofia'))) like '%"invited": true%', 'and opened');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo}', :'sl'))) not like 'ERR%', 'Sofia goes out of the invitation');
select is(pg_temp.pg('sofia'), 'Sofia', 'SEC2-2: her link opens only her, at once');
select ok(public.rsvp_page(pg_temp.h('sofia'))::text !~ pg_temp.id('Leo')::text, 'nothing of Leo, not even his id');
select ok(public.rsvp_submit(pg_temp.h('sofia'), null, jsonb_build_array(jsonb_build_object('id', pg_temp.id('Leo'), 'status', 'no'))) is not null
  and not exists (select 1 from public.rsvp_responses where id = pg_temp.id('Leo')), 'and she cannot answer for him');
select is(pg_temp.shape('F'), 'Leo|Marta,Luca', 'no invitation for her: she is on her own');
select is((select origin_guest_id from public.rsvp_splits where id = :'sl'), null, 'the invitation has forgotten the origin');
select is(pg_temp.pg('leo'), '-', 'Leo is in an invitation without a link');
select is(pg_temp.status('resend_guest_ids'), jsonb_build_array(pg_temp.id('Leo')), 'Leo is "Da rimandare"');
select is(pg_temp.mine('sofia'), '', 'the gift is not hers any more');
select is(pg_temp.mk('split_id', :'sl', 'leo2'), 1, 'the invitation gets a link of its own');
select is(pg_temp.pg('leo2') || '/' || pg_temp.mine('leo2'), 'Leo/1', 'with its gifts');
select is((select invite_at from public.rsvp_links where token_hash = pg_temp.h('leo2')), null, 'BR16: not sent yet, the mark does not pass on');
select is(pg_temp.double(), 0, 'nobody is covered twice');

-- ... and into ANOTHER invitation: her old link opens nobody. First Leo goes, she starts one with Nina.
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo}', :'sl'), pg_temp.inv('{Sofia,Nina}', null, 'Sofia'))) not like 'ERR%', 'Nina joins Sofia');
select is(pg_temp.pg('sofia'), 'Nina,Sofia', 'BR15: who joins a person on their own uses their link');
select is(pg_temp.gift('sofia', 7), 'reserved', 'they reserve a gift');
select pg_temp.of('Nina') as sn \gset
select is(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo}', :'sl'), pg_temp.inv('{Nina}', :'sn'), pg_temp.inv('{Sofia,Anna}', null, 'Sofia'))),
  'ERR P0001 invalid_split', 'the link of a person who is already in an invitation cannot start another one');
select is(pg_temp.pg('sofia'), 'Nina,Sofia', 'and nothing was written');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo,Sofia}', :'sl'), pg_temp.inv('{Nina}', :'sn'))) not like 'ERR%', 'Sofia moves to Leo''s invitation');
select is(pg_temp.pg('sofia') || '/' || pg_temp.pg('leo2'), '-/Leo,Sofia', 'SEC2-2: her old link opens nobody, the one of the invitation opens both');
select is(pg_temp.mk('split_id', :'sn', 'nina') || pg_temp.mine('nina'), '17', 'Nina''s invitation needs a link, and keeps the gift');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo}', :'sl'), pg_temp.inv('{Nina,Sofia}', :'sn'))) not like 'ERR%', 'Sofia goes back to Nina');
select is(pg_temp.pg('sofia') || '/' || pg_temp.pg('nina'), '-/Nina,Sofia', 'one link per invitation: the old one does not come back');
select is(pg_temp.double(), 0, 'nobody is covered twice');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo}', :'sl'), pg_temp.inv('{Sofia}', :'sn'))) not like 'ERR%', 'Nina goes out');
select is(pg_temp.gift('nina', 7, 'cancel'), 'cancelled', 'the gift is free again');
select ok(pg_temp.mk('split_id', pg_temp.of('Sofia'), 'no7') = 0, 'and Sofia''s invitation has its link');

-- ===== A person moved to an invitation of ANOTHER group ============================================
update public.guests set group_id = pg_temp.gid('G') where id = pg_temp.id('Leo');
select ok(pg_temp.split('G', 'custom', jsonb_build_array(pg_temp.inv('{Paolo,Leo}'))) not like 'ERR%', 'Leo in an invitation of the other group');
select is((select count(*)::int from public.rsvp_split_people where guest_id = pg_temp.id('Leo')), 1, 'one invitation per person, by construction');
select is(pg_temp.pg('leo2'), '-', 'the invitation he left covers nobody');
update public.guests set group_id = pg_temp.gid('F') where id = pg_temp.id('Leo');
select is(pg_temp.shape('G'), 'Paolo', 'he goes back: Paolo''s invitation stays');
select is(pg_temp.pg('leo'), 'Leo', 'BR15: who joins a divided group is on their own, with their own link');

-- ===== Join, move, trash ===========================================================================
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca,Nina}', :'ml'), pg_temp.inv('{Anna,Sofia}'))) not like 'ERR%', 'Nina joins; Anna (solo party) with Sofia');
select is(pg_temp.pg('ml'), 'Luca,Marta,Nina', 'BR15: the same link covers the current people');
select is(pg_temp.pg('nina'), '-', 'BR15: the invitation taken away: its link stops');
select is((select removed_people from public.rsvp_splits where id = (select split_id from public.rsvp_links where token_hash = pg_temp.h('nina'))), array[pg_temp.id('Sofia')], 'and its history stays, ids only');
select pg_temp.of('Anna') as an \gset
select is(pg_temp.mk('split_id', :'an', 'as'), 1, 'a mixed invitation (solo al party and not)');
select is((select jsonb_object_agg(e ->> 'first_name', e -> 'party_only') from jsonb_array_elements(public.rsvp_page(pg_temp.h('as')) -> 'people') e), '{"Anna": true, "Sofia": false}'::jsonb, 'the page says who comes only to the party');
update public.guests set deleted_at = now() where id = pg_temp.id('Nina');
select is(pg_temp.pg('ml'), 'Luca,Marta', 'who is in the trash is out');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Anna,Sofia}', :'an'))) not like 'ERR%', 'saving meanwhile (the caller does not see Nina)');
update public.guests set deleted_at = null where id = pg_temp.id('Nina');
select is(pg_temp.pg('ml'), 'Luca,Marta,Nina', 'restored: back in the same invitation');
update public.guests set deleted_at = now() where id in (pg_temp.id('Anna'), pg_temp.id('Sofia'));
select is(pg_temp.shape('F'), 'Marta,Luca,Nina', 'an invitation with everybody in the trash is not shown');
select is(pg_temp.pg('as'), '-', 'and its link is neutral');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca,Nina}', :'ml'))) not like 'ERR%', 'saving without it');
update public.guests set deleted_at = null where id in (pg_temp.id('Anna'), pg_temp.id('Sofia'));
select is(pg_temp.pg('as'), 'Anna,Sofia', 'does not take it away: the link works again after the restore');
update public.guest_groups set deleted_at = now() where id = pg_temp.gid('F');
select is(pg_temp.pg('ml') || '/' || pg_temp.pg('leo'), '-/Leo', 'group in the trash: as without a group, personal links only');
select is(pg_temp.split('F', 'custom', '[]'), 'ERR P0001 group_changed', 'and it cannot be divided');
update public.guest_groups set deleted_at = null where id = pg_temp.gid('F');
select is(pg_temp.pg('ml'), 'Luca,Marta,Nina', 'group restored: the division is there');

-- ===== Round trip between the modes ================================================================
select ok(pg_temp.split('F', 'together') not like 'ERR%', 'back to "Insieme"');
select is(pg_temp.pg('group') || '/' || pg_temp.pg('ml') || '/' || pg_temp.pg('as'), 'Anna,Leo,Luca,Marta,Nina,Sofia/-/-', 'BR15: the group link works again, the others stop');
select is(pg_temp.shape('F'), 'Marta,Luca,Nina|Sofia,Anna', 'the division is remembered (and offered again)');
select ok(pg_temp.split('F', 'separate') not like 'ERR%', '"Ognuno per se''"');
select is(pg_temp.pg('sofia') || '/' || pg_temp.pg('leo') || '/' || pg_temp.pg('ml'), 'Sofia/Leo/-', 'the personal links work again');
select ok(pg_temp.split('F', 'custom') not like 'ERR%', '"Scegli tu" without a division = the one of before');
select is(pg_temp.pg('ml') || '/' || pg_temp.pg('as') || '/' || pg_temp.pg('leo') || '/' || pg_temp.pg('sofia'), 'Luca,Marta,Nina/Anna,Sofia/Leo/-', 'BR15: and its links work again');
select is(pg_temp.double(), 0, 'nobody is covered twice');
-- the old code writes the column directly
select is(pg_temp.q(format('with u as (update public.guest_groups set rsvp_mode = ''together'' where id = %L returning 1) select count(*)::text from u', pg_temp.gid('F'))), '1', 'the old code can change the mode of a divided group');
select ok(pg_temp.split('F', 'custom') not like 'ERR%' and pg_temp.pg('ml') = 'Luca,Marta,Nina', 'and the division survives');

-- ===== Two partners, refusals =====================================================================
select pg_temp.ver('F') as v \gset
select is((pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca,Nina}', :'ml'), pg_temp.inv('{Anna,Sofia}', :'an')), :v)::jsonb ->> 'version')::int, :v + 1, 'a save moves the version, even with nothing new');
select is(pg_temp.split('F', 'custom', '[]', :v), 'ERR P0001 group_changed', 'BR13: the second partner, on the old version, does not overwrite');
select is(pg_temp.shape('F'), 'Marta,Luca,Nina|Sofia,Anna', 'nothing was written');
select is(pg_temp.split('F', x.mode, x.splits), 'ERR P0001 ' || x.err, x.why)
from (values
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Luca,Anna}')), 'invalid_split', 'a person in two invitations'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Marta}')), 'invalid_split', 'a person twice in one'),
  ('custom', jsonb_build_array(jsonb_build_object('id', :'ml', 'guest_ids', '[]'::jsonb)), 'invalid_split', 'an empty invitation'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta}', :'ml'), pg_temp.inv('{Luca}', :'ml')), 'invalid_split', 'the same invitation twice'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', gen_random_uuid())), 'invalid_split', 'an unknown invitation'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', pg_temp.of('Paolo'))), 'invalid_split', 'an invitation of another group'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'sl')), 'invalid_split', 'an invitation already taken away'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', null, 'Leo')), 'invalid_split', 'an origin that is not in it'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Estraneo}')), 'invalid_split', 'a person of another wedding'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Sposo}')), 'invalid_split', 'a spouse has no invitation'),
  ('custom', jsonb_build_array(pg_temp.inv('{Marta,Paolo}')), 'group_changed', 'a person who is in another group now'),
  ('custom', '{"a":1}'::jsonb, 'invalid_split', 'not a list'),
  ('custom', '[1]'::jsonb, 'invalid_split', 'not an object'),
  ('custom', '[{"guest_ids":["x"]}]'::jsonb, 'invalid_split', 'not an id'),
  ('custom', '[{"guest_ids":[null]}]'::jsonb, 'invalid_split', 'a null id'),
  ('custom', '[{"guest_ids":"x"}]'::jsonb, 'invalid_split', 'guest_ids not a list'),
  ('both', null, 'invalid_split', 'an unknown mode'),
  (null, null, 'invalid_split', 'no mode'),
  ('together', jsonb_build_array(pg_temp.inv('{Marta,Luca}')), 'invalid_split', 'a division with another mode')) x (mode, splits, err, why);
select is(pg_temp.shape('F'), 'Marta,Luca,Nina|Sofia,Anna', 'no refusal wrote anything');
select is(pg_temp.q(format('select public.rsvp_set_split(%L, null, ''custom'')::text', pg_temp.gid('F'))), 'ERR P0001 group_changed', 'no version, no write');
select is(pg_temp.q(format('select public.rsvp_set_split(%L, 1, ''custom'')::text', pg_temp.gid('W2'))), 'ERR P0001 group_changed', 'a group of another wedding is "not there"');

-- ===== Links: rotate, revoke ======================================================================
select id as lml from public.rsvp_links where split_id = :'ml' and revoked_at is null \gset
select ok(pg_temp.q(format('select public.rsvp_rotate_link(%L, gen_random_uuid(), %L)::text', :'lml', pg_temp.h('ml2')::text)) like '{"link_id"%', '"Nuovo link" of an invitation');
select is(pg_temp.pg('ml') || '/' || pg_temp.pg('ml2'), '-/Luca,Marta,Nina', 'the old one stops, the new one covers the same invitation');
select ok(pg_temp.mine('ml2') = '2,3,4,5,6', 'the gifts stay with the invitation');
select id as lml2 from public.rsvp_links where token_hash = pg_temp.h('ml2') \gset
select ok(pg_temp.q(format('select public.rsvp_revoke_link(%L)::text', :'lml2')) like '{"link_id"%' and pg_temp.pg('ml2') = '-', 'revoked: neutral');
select is(pg_temp.mk('split_id', :'ml', 'ml3'), 1, 'and it can have another one');
select throws_ok(format('update public.rsvp_links set split_id = %L where token_hash = %L', :'an', pg_temp.h('ml3')::text), '23000', 'immutable_column', 'the target of a link cannot be changed');
select throws_ok(format('insert into public.rsvp_links (id, wedding_id, split_id, guest_id, token_hash) values (gen_random_uuid(), %L, %L, %L, %L)', :'w1_wedding', :'an', pg_temp.id('Leo'), pg_temp.h('x')::text), '23514', null, 'exactly one target');
select throws_ok(format('insert into public.rsvp_links (id, wedding_id, split_id, token_hash, revoked_at) values (gen_random_uuid(), %L, %L, %L, now())', :'w2_wedding', :'an', pg_temp.h('x')::text), '23503', null, 'never the invitation of another wedding');
select is(pg_temp.q(format('select public.rsvp_create_links(%L)::text', jsonb_build_array(jsonb_build_object('link_id', gen_random_uuid(), 'token_hash', pg_temp.h('y')::text, 'split_id', :'an', 'guest_id', pg_temp.id('Leo'))))), 'ERR P0001 invalid_items', 'create: exactly one target');

-- ===== "Elimina definitivamente" ===================================================================
-- Leo's own link starts an invitation with Nina; then Leo is deleted for good
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Marta,Luca}', :'ml'), pg_temp.inv('{Leo,Nina}', null, 'Leo'), pg_temp.inv('{Anna,Sofia}', :'an'))) not like 'ERR%', 'Nina joins Leo, who had a link');
select is(pg_temp.pg('leo') || '/' || pg_temp.gift('leo', 7), 'Leo,Nina/reserved', 'one link for both, and a gift');
select pg_temp.id('Leo') as leo, pg_temp.id('Marta') as marta, pg_temp.of('Nina') as nl \gset
update public.guests set deleted_at = now() where id = :'leo';
select is(pg_temp.pg('leo'), 'Nina', 'Leo in the trash: the link goes on for Nina');
select is(pg_temp.q(format('with d as (delete from public.guests where id = %L returning 1) select count(*)::text from d', :'leo')), '1', 'deleted for good');
select is(pg_temp.pg('leo') || '/' || pg_temp.mine('leo'), 'Nina/7', 'the link and the gift now belong to the invitation, not to who is gone');
select is((select count(*)::int from public.rsvp_links where guest_id = :'leo') + (select count(*)::int from public.gift_reservations where guest_id = :'leo')
  + (select count(*)::int from public.rsvp_split_people where guest_id = :'leo') + (select count(*)::int from public.rsvp_link_people where guest_id = :'leo'), 0, 'BR12: no row points to them any more');
update public.guests set deleted_at = now() where id = pg_temp.id('Nina');
delete from public.guests where id = pg_temp.id('Nina');
select is((select count(*)::int from public.rsvp_splits where id = :'nl') + (select count(*)::int from public.rsvp_links where token_hash = pg_temp.h('leo'))
  + (select count(*)::int from public.gift_reservations where split_id = :'nl'), 0, 'the last person gone for good: invitation, link and gifts disappear');
update public.guests set deleted_at = now() where id = :'marta';
delete from public.guests where id = :'marta';
select is(pg_temp.pg('ml3'), 'Luca', 'one of two deleted: the invitation goes on');
-- removed invitation: names still readable, then gone with the person
select ok(pg_temp.split('F', 'custom', '[]') not like 'ERR%', 'the whole division taken away');
select is(pg_temp.q(format('select distinct label || '':'' || active from public.gift_reservations_list() where split_id = %L', :'ml')), 'Luca Finto:false', 'the couple still reads who had reserved');
update public.guests set deleted_at = now() where id = pg_temp.id('Luca');
delete from public.guests where id = pg_temp.id('Luca');
select is((select count(*)::int from public.gift_reservations where split_id = :'ml') + (select count(*)::int from public.rsvp_splits where id = :'ml'), 0, 'and when the last of them is deleted for good, nothing is left');
select ok(pg_temp.split('F', 'custom', jsonb_build_array(pg_temp.inv('{Anna,Sofia}'))) not like 'ERR%' and pg_temp.mk('split_id', pg_temp.of('Anna'), 'last') = 1, 'a division again');
update public.guest_groups set deleted_at = now() where id = pg_temp.gid('F');
select is(pg_temp.q(format('with d as (delete from public.guest_groups where id = %L returning 1) select count(*)::text from d', pg_temp.gid('F'))), '1', 'the group deleted for good');
select is((select count(*)::int from public.rsvp_splits where group_id = pg_temp.gid('F')) + (select count(*)::int from public.rsvp_links where token_hash = pg_temp.h('last')), 0, 'takes invitations and links with it');
select is((select count(*)::int from public.guests where id in (pg_temp.id('Anna'), pg_temp.id('Sofia'))), 2, 'the people stay');
select is(pg_temp.pg('sofia'), 'Sofia', 'with their personal links');

-- SEC2-1: everybody in the trash, then "Svuota". p_how: one DELETE per person, or one DELETE for the whole trash.
-- Gives what is left of the invitation, of its links and of its gifts.
create function pg_temp.empty_trash(p_wedding uuid, p_origin boolean, p_how text) returns text language plpgsql as $$
declare
  v_group uuid; v_split uuid; a uuid; b uuid;
  v_item uuid;
begin
  insert into public.guest_groups (wedding_id, name, rsvp_mode) values (p_wedding, 'Svuota', 'custom') returning id into v_group;
  insert into public.guests (wedding_id, first_name, group_id) values (p_wedding, 'Uno', v_group) returning id into a;
  insert into public.guests (wedding_id, first_name, group_id) values (p_wedding, 'Due', v_group) returning id into b;
  insert into public.rsvp_splits (wedding_id, group_id, origin_guest_id) values (p_wedding, v_group, case when p_origin then a end) returning id into v_split;
  insert into public.rsvp_split_people (guest_id, split_id, wedding_id) values (a, v_split, p_wedding), (b, v_split, p_wedding);
  insert into public.rsvp_links (id, wedding_id, guest_id, split_id, token_hash)
  values (gen_random_uuid(), p_wedding, case when p_origin then a end, case when not p_origin then v_split end, extensions.digest(v_split::text, 'sha256'));
  insert into public.gift_items (wedding_id, kind, name) values (p_wedding, 'item', 'Regalo finto') returning id into v_item;
  insert into public.gift_reservations (wedding_id, item_id, kind, guest_id, split_id)
  values (p_wedding, v_item, 'item', case when p_origin then a end, case when not p_origin then v_split end);
  update public.guests set deleted_at = now() where id in (a, b);
  if p_how = 'all' then
    delete from public.guests where id in (a, b);
  elsif p_how = 'first' then
    delete from public.guests where id = a; delete from public.guests where id = b;
  else
    delete from public.guests where id = b; delete from public.guests where id = a;
  end if;
  return (select count(*) from public.rsvp_splits where id = v_split) || '/'
    || (select count(*) from public.rsvp_links where token_hash = extensions.digest(v_split::text, 'sha256')) || '/'
    || (select count(*) from public.gift_reservations where item_id = v_item);
end $$;
select is(pg_temp.empty_trash(:'w1_wedding'::uuid, o, h), '0/0/0', 'SEC2-1: trash emptied (' || h || case when o then ', with the link of a person' else ', with its own link' end || '): invitation, link and gift are gone')
from unnest(array[false, true]) o, unnest(array['all', 'first', 'last']) h;

-- ===== Privileges, from the catalog (production gives service_role no default) =======================
create temp table objs (t text);
insert into objs values ('rsvp_splits'), ('rsvp_split_people'), ('rsvp_name_order');
select is((select string_agg(r || ':' || t || ':' || p, ', ') from objs, unnest(array['anon', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
  where has_table_privilege(r, ('public.' || t)::regclass, p)), null, 'anon and service_role: no privilege of any kind on the three tables');
select is((select string_agg(r || ':' || t, ', ') from objs, unnest(array['anon', 'service_role']) r where has_any_column_privilege(r, ('public.' || t)::regclass, 'select, insert, update, references')), null, 'nor on a column');
select is((select string_agg(t || ':' || p, ', ') from objs, unnest(array['insert', 'update', 'delete', 'truncate']) p where has_table_privilege('authenticated', ('public.' || t)::regclass, p)), null, 'authenticated: no direct write');
select is((select count(*)::int from objs where has_table_privilege('authenticated', ('public.' || t)::regclass, 'select')), 3, 'authenticated: SELECT (RLS decides)');
select is((select count(*)::int from objs join pg_class c on c.oid = ('public.' || t)::regclass where c.relrowsecurity), 3, 'RLS on');
select is((select string_agg(p.proname || ':' || r, ', ' order by p.proname, r) from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.pronamespace = 'public'::regnamespace and p.proname in ('rsvp_set_split', 'rsvp_set_name_order') and has_function_privilege(r, p.oid, 'execute')),
  'rsvp_set_name_order:authenticated, rsvp_set_split:authenticated', 'the two RPCs: only the couple''s session, not even the secret key');
select is((select string_agg(p.proname || ':' || r, ', ') from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.pronamespace = 'private'::regnamespace and p.proname in ('rsvp_links_guard_target', 'rsvp_targets', 'rsvp_people_order', 'rsvp_splits_json', 'rsvp_names',
    'rsvp_split_label', 'rsvp_origin_free', 'gift_choices_to_split', 'guests_rsvp_delete', 'rsvp_link_target', 'gift_live_choices') and has_function_privilege(r, p.oid, 'execute')), null, 'the private helpers: nobody');
select is((select count(*)::int from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  and p.proname in ('rsvp_set_split', 'rsvp_set_name_order') and exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)), 0, 'nothing granted to PUBLIC');

-- ===== Permissions and RLS, behaviour =================================================================
select ok(pg_temp.split('G', 'custom', jsonb_build_array(pg_temp.inv('{Paolo}', pg_temp.of('Paolo')))) not like 'ERR%', 'a division to look at');
insert into public.rsvp_name_order (guest_id, wedding_id, position) values (pg_temp.id('Paolo'), :'w1_wedding'::uuid, 1);
create function pg_temp.seen() returns text language sql volatile as
  $$ select pg_temp.q('select (select count(*) from public.rsvp_splits where removed_at is null) || ''/'' || (select count(*) from public.rsvp_split_people) || ''/'' || (select count(*) from public.rsvp_name_order)') $$;
select is(pg_temp.seen(), '1/1/1', 'the partner reads the three tables');
update actor set uid = :'w2_founder'::uuid;
select is(pg_temp.seen(), '0/0/0', 'another wedding reads nothing');
select is(pg_temp.split('G', 'together'), 'ERR P0001 group_changed', 'nor changes the division');
select is(pg_temp.ord('{Paolo}', '{Paolo}'), 'ERR P0001 order_changed', 'nor the order');
select is(pg_temp.mk('split_id', pg_temp.of('Paolo'), 'steal'), 0, 'nor makes a link on it');
update actor set uid = :'st'::uuid;
select is(pg_temp.seen(), '0/0/0', 'no membership: nothing');
select is(pg_temp.split('G', 'together'), 'ERR 42501 forbidden', 'no membership: refused');
update actor set uid = :'pl'::uuid;
select is(pg_temp.split('G', 'together') || pg_temp.ord('{Paolo}', '{Paolo}'), 'ERR 42501 forbiddenERR 42501 forbidden', 'without guests/write: refused');
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
select is(pg_temp.seen(), '1/1/1', 'guests/read reads');
select is(pg_temp.split('G', 'together') || pg_temp.ord('{Paolo}', '{Paolo}'), 'ERR 42501 forbiddenERR 42501 forbidden', 'and does not write');
update actor set uid = :'w1_founder'::uuid;
select ok(pg_temp.q(format('insert into public.rsvp_splits (wedding_id, group_id) values (%L, %L)', :'w1_wedding', pg_temp.gid('G'))) like 'ERR 42501%', 'the partner has no direct INSERT');
select ok(pg_temp.q('delete from public.rsvp_split_people') like 'ERR 42501%', 'nor DELETE');

-- ===== Audit: ids and dates, never a name ===============================================================
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'rsvp_splits'), '>', 5, 'the invitations are audited');
select is((select array_agg(distinct k order by k) from public.audit_log a, jsonb_object_keys(coalesce(a.new_data, a.old_data)) k where a.table_name = 'rsvp_splits'),
  array['created_at', 'created_by', 'group_id', 'id', 'origin_guest_id', 'removed_at', 'removed_people', 'updated_at', 'updated_by', 'version', 'wedding_id']::text[],
  'with these columns only (a new one fails until classified)');
select is((select count(*)::int from public.audit_log a where a.table_name in ('rsvp_splits', 'rsvp_links', 'gift_reservations', 'guest_groups')
  and coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '') ~ 'Marta|Luca|Sofia|Leo|Nina|Paolo|Finta'), 0, 'no name in the audit');

select * from finish();
rollback;
