-- QA (T30) FEAT-2026-026: the fake guest of BR18 who got the invitation BY E-MAIL, up to "Elimina definitivamente" with the
-- partner's own rights: afterwards name and address are in NO table of the database (every table of every schema is read),
-- also when an e-mail to him is leaving at that moment and its outcome comes later; the 24-hour count stays (BR8, BR12,
-- AC14-AC16). Rules of claim and settle: invite_emails.test.sql; privileges: qa_invites_security.test.sql; two real
-- sessions: tests/acceptance/invite-emails.concurrency.test.ts. All data is FAKE. One transaction, rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(24);

select * from tests.make_wedding('qe1') \gset w_
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w_wedding'::uuid and slot = 'A';
-- a chosen date: without it no e-mail leaves (BR4)
select tests.login(:'w_founder'::uuid);
select public.complete_onboarding('[{"kind":"fixed","date_from":"2098-06-12","label":"Giugno"}]', '[]') \g /dev/null
select public.choose_option(o.decision_id, o.id) from public.decision_options o where o.wedding_id = :'w_wedding'::uuid \g /dev/null
:su
insert into public.guest_groups (id, wedding_id, name) values ('ec000000-0000-4000-8000-000000000001', :'w_wedding'::uuid, 'Gruppo Prova');
insert into public.guests (id, wedding_id, first_name, last_name, group_id, email, created_at) values
  ('ec000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'Paolo Qmail', 'Qmail', 'ec000000-0000-4000-8000-000000000001', 'qmail@example.test', '2026-01-01'),
  ('ec000000-0000-4000-8000-0000000000a2', :'w_wedding'::uuid, 'Anna', null, 'ec000000-0000-4000-8000-000000000001', 'anna.qe@example.test', '2026-01-02');
insert into public.guests (id, wedding_id, first_name, email, created_at) values
  ('ec000000-0000-4000-8000-0000000000a3', :'w_wedding'::uuid, 'Sofia Qmail', 'sofia.qmail@example.test', '2026-01-03');
insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash) values
  ('ec000000-0000-4000-8000-0000000000e1', :'w_wedding'::uuid, 'ec000000-0000-4000-8000-000000000001', null, extensions.digest('qe-1', 'sha256')),
  ('ec000000-0000-4000-8000-0000000000e2', :'w_wedding'::uuid, null, 'ec000000-0000-4000-8000-0000000000a3', extensions.digest('qe-2', 'sha256'));

-- Where a word is: every table of every schema, whole rows as text ('' = nowhere).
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
create function pg_temp.claim(p_link uuid, p_guest uuid, p_cap int default 300) returns jsonb language sql volatile as $$
  select public.invite_email_claim(p_link, 'wedding', p_guest, public.invite_prepare(p_link) #>> '{wedding,hash}',
    '{"subject":"L''invito per {nomi}","message":"Ciao {nomi}","phrase":"Con gioia {vi} invitiamo"}', 'gmail', null, false, p_cap) $$;
create function pg_temp.purge(p_guest uuid) returns bigint language plpgsql as $$
declare n bigint;
begin
  update public.guests set deleted_at = now() where id = p_guest;
  delete from public.guests where id = p_guest;
  get diagnostics n = row_count;
  return n;
end $$;
create function pg_temp.used() returns int language sql volatile as $$ select (public.invite_email_usage('gmail') ->> 'used')::int $$;

-- ===== He got two e-mails, and a third is leaving when he is deleted ===============================================
select tests.login(:'w_founder'::uuid);
select pg_temp.claim('ec000000-0000-4000-8000-0000000000e1', 'ec000000-0000-4000-8000-0000000000a1') as c \gset one_
select is(:'one_c'::jsonb ->> 'state', 'claimed', 'an e-mail to him is leaving');
select is(:'one_c'::jsonb ->> 'to', 'qmail@example.test', 'to his address, taken from the list');
select pg_temp.claim('ec000000-0000-4000-8000-0000000000e1', 'ec000000-0000-4000-8000-0000000000a2') as c \gset two_
select is(public.invite_email_settle((:'two_c'::jsonb ->> 'send_id')::uuid, :'two_c'::jsonb ->> 'key', 'sent') ->> 'settled', 'true', 'and Anna, of the same group, got hers: the card names them both');
select pg_temp.claim('ec000000-0000-4000-8000-0000000000e2', 'ec000000-0000-4000-8000-0000000000a3') as c \gset three_
select is(:'three_c'::jsonb ->> 'state', 'claimed', 'one to Sofia, alone behind her link, is leaving too');
select is(pg_temp.used(), 3, 'three places of the day are taken');
:su
select matches(pg_temp.trace('qmail'), 'public\.guests:2.*public\.sent_invite_people:3', 'the trace is not blind: it finds them in the list and in the copies');
select is((select count(*)::int from public.sent_invites s where s::text ilike '%qmail%'), 0, 'BR12: subject, text and phrase of a copy are templates, with no name in them');
select is((select count(*)::int from private.invite_email_slots t where t::text ilike '%qmail%' or t::text ilike '%example%'), 0, 'the count of the day knows nobody');
select is((select count(*)::int from private.invite_email_slots t where t::text like '%' || (:'one_c'::jsonb ->> 'key') || '%'), 0, 'and does not keep the key either');

select tests.login(:'w_founder'::uuid);
select is(pg_temp.purge('ec000000-0000-4000-8000-0000000000a1'), 1::bigint, 'the partner deletes him for good while his e-mail leaves');
select is(pg_temp.purge('ec000000-0000-4000-8000-0000000000a3'), 1::bigint, 'and her, the only one of her invitation');
:su
select is(pg_temp.trace('qmail'), '', 'BR18: names and addresses are in no table of the database, audit included');
select is((select string_agg(coalesce(p.first_name, '-') || ':' || coalesce(p.address, '-'), ',' order by p.position) from public.sent_invite_people p where p.sent_id = (:'two_c'::jsonb ->> 'send_id')::uuid), '-:-,Anna:anna.qe@example.test', 'the copy of Anna keeps her name and address, his place is empty');
select is((select count(*)::int from public.sent_invites s where s.id = (:'three_c'::jsonb ->> 'send_id')::uuid), 0, 'the copy of who was alone is gone');

-- ===== The outcomes come after the deletion ========================================================================
select tests.login(:'w_founder'::uuid);
select is(public.invite_email_settle((:'one_c'::jsonb ->> 'send_id')::uuid, :'one_c'::jsonb ->> 'key', 'sent') ->> 'settled', 'true', 'his e-mail had left: the outcome is written');
select is(public.invite_email_settle((:'three_c'::jsonb ->> 'send_id')::uuid, :'three_c'::jsonb ->> 'key', 'sent') ->> 'status', null, 'hers has no copy to write it on, and it is not an error');
select is(pg_temp.used(), 3, 'BR8: the three places of the day stay taken');
select is(pg_temp.claim('ec000000-0000-4000-8000-0000000000e1', 'ec000000-0000-4000-8000-0000000000a2', 3) ->> 'state', 'limit', 'so deleting somebody is not a way round the limit');
select is(public.invite_sent_list(array['ec000000-0000-4000-8000-0000000000a1', 'ec000000-0000-4000-8000-0000000000a3']::uuid[]), '{"items": [], "next": null}'::jsonb, 'their archive is empty');
select is(public.invite_sent_latest() -> 'email_latest', jsonb_build_object('ec000000-0000-4000-8000-0000000000a2', :'two_c'::jsonb ->> 'send_id'), 'only Anna is among the last e-mails');
select is(public.invite_sent_latest()::text ~* 'qmail', false, 'and no answer names him');
:su
select is(pg_temp.trace('qmail'), '', 'still nowhere after the outcomes');
select is((select count(*)::int from public.rsvp_link_people p where p.guest_id not in (select id from public.guests)), 0, '"Condiviso" does not bring his id back');

-- ===== A failed one gives its place back also when the copy is gone ================================================
insert into public.guests (id, wedding_id, first_name, email) values ('ec000000-0000-4000-8000-0000000000a4', :'w_wedding'::uuid, 'Leo Qmail', 'leo.qmail@example.test');
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values ('ec000000-0000-4000-8000-0000000000e4', :'w_wedding'::uuid, 'ec000000-0000-4000-8000-0000000000a4', extensions.digest('qe-4', 'sha256'));
select tests.login(:'w_founder'::uuid);
select pg_temp.claim('ec000000-0000-4000-8000-0000000000e4', 'ec000000-0000-4000-8000-0000000000a4') as c \gset four_
select pg_temp.purge('ec000000-0000-4000-8000-0000000000a4') \g /dev/null
select public.invite_email_settle((:'four_c'::jsonb ->> 'send_id')::uuid, :'four_c'::jsonb ->> 'key', 'failed', 'address') \g /dev/null
select is(pg_temp.used(), 3, 'nothing left for him: the day has room again');
:su

select * from finish();
rollback;
