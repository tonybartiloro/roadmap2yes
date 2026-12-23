-- FEAT-2026-026 / T25 (M4): the invitation by e-mail. The reservation and its refusals, the outcomes, the 24 hours per
-- service, one address for more people, the mark (BR16) and its undo in every order, what changed (BR11), reading beside
-- the chat, "Elimina definitivamente", permissions and privileges from the CATALOG (AC14-AC16, AC18, BR8, BR12).
-- Two real sessions: tests/acceptance/invite-emails.concurrency.test.ts. All data is FAKE.
begin;
select plan(140);

select * from tests.make_wedding('ie1') \gset w1_
select * from tests.make_wedding('ie2') \gset w2_
select tests.make_user('ie.planner@example.test') as pl \gset
select tests.make_user('ie.b@example.test') as pb \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'pl'::uuid, 'planner');
insert into public.wedding_partners (wedding_id, slot, first_name, email, user_id) values (:'w1_wedding'::uuid, 'B', 'Tito', 'ie.b@example.test', :'pb'::uuid)
  on conflict (wedding_id, slot) do update set first_name = excluded.first_name, user_id = excluded.user_id;
insert into public.memberships (wedding_id, user_id, role, partner_slot) values (:'w1_wedding'::uuid, :'pb'::uuid, 'partner', 'B');
update public.wedding_partners set first_name = 'Jolanda' where slot = 'A' and wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid);

create temp table who (name text primary key, id uuid not null);
create temp table actor (uid uuid);
insert into actor values (:'w1_founder'::uuid);
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from who where name = p $$;
create function pg_temp.h(p text) returns bytea language sql immutable as $$ select extensions.digest('ie-' || p, 'sha256') $$;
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
create function pg_temp.hash(p_label text, p_event text default 'wedding') returns text language sql volatile as
  $$ select pg_temp.q(format('select public.invite_prepare(%L) #>> array[%L, ''hash'']', pg_temp.lid(p_label), p_event)) $$;
create function pg_temp.texts() returns jsonb language sql immutable as
  $$ select '{"subject":"Il matrimonio di {sposi}","message":"Ciao {nomi}, {vi} aspettiamo","phrase":"Con gioia {vi} invitiamo"}'::jsonb $$;
-- The whole answer of a claim, as text, but the key: that goes in a table, for the settle.
create temp table keys_of (send_id uuid primary key, key text not null);
create function pg_temp.claim(p_label text, p_name text, p_after text default null, p_yes boolean default false, p_event text default 'wedding',
                              p_service text default 'gmail', p_cap int default null, p_hash text default null, p_texts jsonb default pg_temp.texts())
returns text language plpgsql as $$
declare v text := pg_temp.q(format('select public.invite_email_claim(%L, %L, %L, %L, %L, %L, %L, %L, %L)::text', pg_temp.lid(p_label), p_event,
    pg_temp.id(p_name), coalesce(p_hash, pg_temp.hash(p_label, p_event)), p_texts, p_service, p_after, p_yes, p_cap));
begin
  if v like '{%"key"%' then
    insert into keys_of select (v::jsonb ->> 'send_id')::uuid, v::jsonb ->> 'key';
    v := (v::jsonb - 'key')::text;
  end if;
  return v;
end $$;
create function pg_temp.settle(p_send text, p_status text, p_reason text default null, p_key text default null) returns text language sql volatile as
  $$ select pg_temp.q(format('select (j ->> ''settled'') || '' '' || coalesce(j ->> ''status'', ''-'') from public.invite_email_settle(%L, %L, %L, %L) j',
    p_send, coalesce(p_key, (select k.key from keys_of k where k.send_id = p_send::uuid), 'x'), p_status, p_reason)) $$;
create function pg_temp.usage(p_cap int default null) returns jsonb language sql volatile as
  $$ select pg_temp.q(format('select public.invite_email_usage(''gmail'', %L)::text', p_cap))::jsonb $$;
-- The slots whose copy a test has deleted by hand.
create function pg_temp.free() returns void language sql volatile as
  $$ delete from private.invite_email_slots t where not exists (select 1 from public.sent_invites s where s.id = t.send_id) $$;
-- claim + settle, for the cases where the way there does not matter: the id
create function pg_temp.mail(p_label text, p_name text, p_status text default 'sent', p_after text default null, p_yes boolean default false, p_event text default 'wedding')
returns text language plpgsql as $$
declare v text := pg_temp.claim(p_label, p_name, p_after, p_yes, p_event)::jsonb ->> 'send_id';
begin
  perform pg_temp.settle(v, p_status, case when p_status <> 'sent' then 'network' end);
  return v;
end $$;
create function pg_temp.chat(p_label text, p_channel text default 'video') returns text language sql volatile as $$
  select pg_temp.q(format('select public.invite_mark_sent(%L, %L, (select jsonb_object_agg(e.key, case when e.value = ''null''::jsonb then e.value
    else e.value || ''{"phrase":"Con gioia"}'' end) from jsonb_each(public.invite_prepare(%L)) e), ''Ciao {nomi} {link}'') ->> ''sent_id''',
    pg_temp.lid(p_label), p_channel, pg_temp.lid(p_label))) $$;
create function pg_temp.undo(p_sent text) returns text language sql volatile as
  $$ select pg_temp.q(format('select (j ->> ''restored'') || '' '' || (j ->> ''invite_at'' is not null)::text from public.invite_unmark_sent(%L) j', p_sent)) $$;
-- "shared/mark/people/page has the invitation" of a link
create function pg_temp.st(p_label text) returns text language sql volatile as $$
  select (l.shared_at is not null)::text || '/' || cardinality(l.invite_marks) || '/' || (select count(*) from public.rsvp_link_people p where p.link_id = l.id)
    || '/' || (jsonb_typeof(public.rsvp_page(l.token_hash) -> 'invitation') = 'object')::text
  from public.rsvp_links l where l.token_hash = pg_temp.h(p_label) $$;
create function pg_temp.latest() returns jsonb language sql volatile as $$ select pg_temp.q('select public.invite_sent_latest()::text')::jsonb $$;
create function pg_temp.list(p_name text, p_before text default null, p_limit int default null) returns jsonb language sql volatile as
  $$ select pg_temp.q(format('select public.invite_sent_list(array[%L]::uuid[], %L, %L)::text', pg_temp.id(p_name), p_before, p_limit))::jsonb $$;
create function pg_temp.keys(p jsonb) returns text language sql immutable as $$ select string_agg(k, ',' order by k) from jsonb_object_keys(p) k $$;
create function pg_temp.back(p_send text, p_by interval) returns void language sql volatile as
  $$ update public.sent_invites set claimed_at = claimed_at - p_by where id = p_send::uuid;
     update private.invite_email_slots set at = at - p_by where send_id = p_send::uuid $$;

insert into public.guest_groups (id, wedding_id, name) values
  ('ec000000-0000-4000-8000-000000000001', :'w1_wedding'::uuid, 'Gruppo Segreto'), ('ec000000-0000-4000-8000-000000000002', :'w1_wedding'::uuid, 'Misto'),
  ('ec000000-0000-4000-8000-000000000003', :'w2_wedding'::uuid, 'Altrove');
insert into public.guests (wedding_id, first_name, group_id, party_only, email, created_at) values
  (:'w1_wedding'::uuid, 'Marta', 'ec000000-0000-4000-8000-000000000001', false, 'marta@example.test', '2026-01-01'),
  (:'w1_wedding'::uuid, 'Luca', 'ec000000-0000-4000-8000-000000000001', false, 'MARTA@Example.test', '2026-01-02'),
  (:'w1_wedding'::uuid, 'Nina', 'ec000000-0000-4000-8000-000000000001', false, null, '2026-01-03'),
  (:'w1_wedding'::uuid, 'Anna', 'ec000000-0000-4000-8000-000000000002', false, 'anna@example.test', '2026-01-01'),
  (:'w1_wedding'::uuid, 'Leo', 'ec000000-0000-4000-8000-000000000002', true, 'anna@example.test', '2026-01-02'),
  (:'w1_wedding'::uuid, 'Paolo', null, false, 'paolo@example.test', '2026-01-01'),
  (:'w1_wedding'::uuid, 'Sofia', null, false, 'a,b@example.test', '2026-01-01'),
  (:'w2_wedding'::uuid, 'Altra', 'ec000000-0000-4000-8000-000000000003', false, 'altra@example.test', '2026-01-01');
insert into who select first_name, id from public.guests where wedding_id in (:'w1_wedding'::uuid, :'w2_wedding'::uuid) and spouse is null;
insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash) values
  (gen_random_uuid(), :'w1_wedding'::uuid, 'ec000000-0000-4000-8000-000000000001', null, pg_temp.h('fam')),
  (gen_random_uuid(), :'w1_wedding'::uuid, 'ec000000-0000-4000-8000-000000000002', null, pg_temp.h('mix')),
  (gen_random_uuid(), :'w1_wedding'::uuid, null, pg_temp.id('Paolo'), pg_temp.h('paolo')),
  (gen_random_uuid(), :'w1_wedding'::uuid, null, pg_temp.id('Sofia'), pg_temp.h('sofia')),
  (gen_random_uuid(), :'w2_wedding'::uuid, 'ec000000-0000-4000-8000-000000000003', null, pg_temp.h('other'));

-- ===== Before anything is written: what stops an e-mail ==========================================================
select is(pg_temp.claim('fam', 'Marta'), '{"state": "no_date"}', 'BR4: no date chosen, no e-mail');
select pg_temp.q($$select public.complete_onboarding(
  '[{"kind":"fixed","date_from":"2098-06-12","label":"Giugno"}]', '[{"template_key":"scegli-data-e-location","template_version":1,"title":"Scegliere","offset":null}]')$$) \gset ob_
select pg_temp.q(format('select public.choose_option(%L, %L)::text', o.decision_id, o.id)) from public.decision_options o where o.wedding_id = :'w1_wedding'::uuid \g /dev/null
-- a date already chosen cannot be edited in the app (it is reopened first): here only the value matters
alter table public.date_scenarios disable trigger user;
select is(pg_temp.claim('fam', 'Nina'), '{"state": "no_address"}', 'no address');
select is(pg_temp.claim('sofia', 'Sofia'), '{"state": "invalid_address"}', 'an address that would be read as two');
select is(pg_temp.claim('fam', 'Marta', p_hash => repeat('0', 64)), '{"state": "changed"}', 'AC14: the card was drawn from other data');
select is(pg_temp.claim('fam', 'Paolo'), '{"state": "changed"}', 'not one of this link');
select is(pg_temp.claim('mix', 'Leo'), '{"state": "changed"}', 'AC5: the card of the wedding is not for who is only at the party');
select is(pg_temp.claim('fam', 'Marta', p_event => 'party'), '{"state": "changed"}', 'nor the other way round');
select is(pg_temp.claim('fam', 'Marta', p_service => 'posta'), 'ERR P0001 invalid_field service', 'an unknown service');
select is(pg_temp.claim('fam', 'Marta', p_event => 'altro'), 'ERR P0001 invalid_field event', 'an unknown event');
select is(pg_temp.claim('fam', 'Marta', p_cap => 0) || ' ' || pg_temp.claim('fam', 'Marta', p_cap => 1001), 'ERR P0001 invalid_field cap ERR P0001 invalid_field cap', 'a limit out of range');
select is(pg_temp.claim('fam', 'Marta', p_texts => '[]'), 'ERR P0001 invalid_field texts', 'texts of another shape');
select is(pg_temp.claim('fam', 'Marta', p_texts => pg_temp.texts() || '{"subject":" "}'), 'ERR P0001 invalid_text subject:empty', 'a subject is needed');
select is(pg_temp.claim('fam', 'Marta', p_texts => pg_temp.texts() || '{"subject":"a\nBcc: b"}'), 'ERR P0001 invalid_text subject:multi_line', 'a header cannot be added');
select is(pg_temp.claim('fam', 'Marta', p_texts => pg_temp.texts() || '{"message":"Ciao {chi}"}'), 'ERR P0001 invalid_text email:unknown_placeholder', 'a placeholder nobody knows');
select is(pg_temp.claim('fam', 'Marta', p_texts => pg_temp.texts() || '{"message":"https://example.test/rsvp/abcdefgh12"}'), 'ERR P0001 invalid_text email:has_link', 'BR12: never the address of a guest');
select is(pg_temp.claim('fam', 'Marta', p_texts => pg_temp.texts() - 'phrase'), 'ERR P0001 invalid_text phrase:empty', 'the default phrase comes from the app');
update public.rsvp_links set revoked_at = now() where token_hash = pg_temp.h('paolo');
select is(pg_temp.claim('paolo', 'Paolo', p_hash => 'x'), 'ERR P0001 link_not_found', 'a revoked link');
update public.rsvp_links set revoked_at = null where token_hash = pg_temp.h('paolo');
update public.wedding_partners set first_name = null where wedding_id = :'w1_wedding'::uuid;
select is(pg_temp.claim('fam', 'Marta', p_hash => 'x'), 'ERR P0001 no_couple', 'BR4: no name of the couple');
update public.wedding_partners set first_name = case slot when 'A' then 'Jolanda' else 'Tito' end where wedding_id = :'w1_wedding'::uuid;
select is((select count(*)::int from public.sent_invites where wedding_id = :'w1_wedding'::uuid), 0, 'nothing was written');
select is(pg_temp.st('fam'), 'false/0/0/false', 'and the link is as it was');

-- ===== The reservation ===========================================================================================
select pg_temp.claim('fam', 'Marta') as c \gset a_
select :'a_c'::jsonb ->> 'send_id' as s \gset a_
select is(pg_temp.keys(:'a_c'::jsonb), 'cap,card,send_id,state,subject,to,updated,used', 'the keys of the answer');
select is(:'a_c'::jsonb - array['send_id', 'card'], '{"state":"claimed","to":"marta@example.test","updated":false,"subject":"Il matrimonio di {sposi}","used":1,"cap":300}'::jsonb, 'the address is the one of the database');
select is(:'a_c'::jsonb #>> '{card,phrase}', 'Con gioia {vi} invitiamo', 'the card has the phrase that leaves');
select is((select string_agg(first_name || '=' || coalesce(address, '-'), ',' order by position) from public.sent_invite_people where sent_id = :'a_s'::uuid),
  'Marta=marta@example.test,Luca=MARTA@Example.test,Nina=-', 'AC14: same address = one e-mail for both; the card names everybody');
select is(pg_temp.st('fam'), 'false/0/0/true', 'BR16: reserved = the page has the invitation, "Condiviso" not yet');
select is(pg_temp.claim('fam', 'Marta')::jsonb - 'sent_at', jsonb_build_object('state', 'busy', 'send_id', :'a_s', 'status', 'claimed'), 'AC15: one is leaving');
select is(pg_temp.claim('fam', 'Luca')::jsonb ->> 'state', 'busy', 'also for who has the same address');
select is(pg_temp.claim('fam', 'Marta', :'a_s', true)::jsonb ->> 'state', 'busy', 'seen and confirmed: still leaving');

-- ===== The outcome ================================================================================================
select is(pg_temp.settle(:'a_s', 'sent', 'network') || pg_temp.settle(:'a_s', 'failed') || pg_temp.settle(:'a_s', 'failed', 'Mario Rossi'),
  repeat('ERR P0001 invalid_field reason', 3), 'a reason is a code, and only where there is one');
select is(pg_temp.settle(:'a_s', 'claimed'), 'ERR P0001 invalid_field status', 'an outcome is one of three');
update actor set uid = :'pb'::uuid;
select is(pg_temp.settle(:'a_s', 'failed', 'network'), 'false claimed', 'only who reserved it closes it');
update actor set uid = :'w1_founder'::uuid;
-- SEC4-1: the browser's session is the one that reserved, but it has no key
select is(pg_temp.settle(:'a_s', 'failed', 'network', repeat('0', 64)) || ' ' || pg_temp.settle(:'a_s', 'failed', 'network', ''), 'false claimed false claimed', 'who reserved it, without its key: refused');
select is(pg_temp.q(format('select public.invite_email_settle(%L, null, ''failed'', ''network'') ->> ''settled''', :'a_s')), 'false', 'no key at all: the same');
select is(pg_temp.usage() ->> 'used', '1', 'and the place is not given back');
select is((select octet_length(key_hash) = 32 and key_hash = sha256(convert_to(k.key, 'UTF8')) and k.key ~ '^[0-9a-f]{64}$' from private.invite_email_slots t join keys_of k using (send_id) where send_id = :'a_s'::uuid), true, 'only the hash of the key is kept');
select is((select count(*)::int from public.sent_invites s, keys_of k where s::text like '%' || k.key || '%') + (select count(*)::int from public.audit_log a, keys_of k where a::text like '%' || k.key || '%'), 0, 'the key is in no table a session can read');
select is(pg_temp.settle(:'a_s', 'sent'), 'true sent', 'sent');
select is(pg_temp.st('fam'), 'true/1/3/true', 'mark, "Condiviso" and people of the link');
select is((select l.shared_at = s.sent_at and l.shared_by = s.sent_by and l.invite_at = s.mark from public.rsvp_links l join public.sent_invites s on s.link_id = l.id where s.id = :'a_s'::uuid), true, 'of that send');
select is(pg_temp.settle(:'a_s', 'failed', 'network'), 'false sent', 'closed once');
select is(pg_temp.settle(gen_random_uuid()::text, 'sent'), 'false -', 'an unknown one');
select is(pg_temp.claim('fam', 'Marta')::jsonb ->> 'state', 'already', 'AC15: the other partner has sent it meanwhile');
select is(pg_temp.claim('fam', 'Marta', :'a_s')::jsonb ->> 'state', 'already', 'the same invitation again');
select is(pg_temp.claim('fam', 'Marta', p_service => 'resend')::jsonb ->> 'state', 'already', 'the other service changes nothing');
select is(pg_temp.claim('fam', 'Marta', gen_random_uuid()::text, true)::jsonb ->> 'state', 'already', 'nor does an id nobody knows');
select is(pg_temp.undo(:'a_s'), 'ERR P0001 email_not_undoable', 'no undo of an e-mail');
select is((select status from public.sent_invites where id = :'a_s'::uuid), 'sent', 'and it is still there');
select is((select key_hash is null from private.invite_email_slots where send_id = :'a_s'::uuid), true, 'the key is used up');

-- failed: the link by itself as it was, and it can be tried again
select pg_temp.mail('paolo', 'Paolo', 'failed') as s \gset f_
-- SEC4-1: a claim called from the browser gives a key, but of that reservation alone
select pg_temp.claim('mix', 'Anna')::jsonb ->> 'send_id' as s \gset x_
select is(pg_temp.settle(:'x_s', 'failed', 'network', (select key from keys_of where send_id = :'a_s'::uuid)), 'false claimed', 'the key of another reservation closes nothing');
select is(pg_temp.settle(:'x_s', 'failed', 'network') || ' ' || (pg_temp.usage() ->> 'used'), 'true failed 1', 'its own does: no e-mail had left, and the real one still counts');
delete from public.sent_invites where id = :'x_s'::uuid;
select is(pg_temp.st('paolo'), 'false/0/0/false', 'BR16: "Non partita" = the link as before');
select is(pg_temp.claim('paolo', 'Paolo', p_cap => 2)::jsonb - array['send_id', 'card', 'to', 'subject'], '{"state":"claimed","updated":false,"used":2,"cap":2}'::jsonb, 'tried again without a question; a failed one does not count');
select s.id as s from public.sent_invites s where s.link_id = pg_temp.lid('paolo') and s.status = 'claimed' \gset p_

-- a reservation nobody closed
select pg_temp.back(:'p_s', '119 seconds') \g /dev/null
select is(pg_temp.claim('paolo', 'Paolo', :'p_s')::jsonb ->> 'state', 'busy', 'under 2 minutes it is still leaving');
select pg_temp.back(:'p_s', '2 seconds') \g /dev/null
select is(pg_temp.claim('paolo', 'Paolo', :'p_s')::jsonb - 'sent_at', jsonb_build_object('state', 'uncertain', 'send_id', :'p_s', 'status', 'uncertain'), 'AC16: after 2 minutes nobody knows, and the app does not send again');
select is(pg_temp.claim('paolo', 'Paolo', null, true)::jsonb ->> 'state', 'already', 'a yes to something not seen is not a yes');
select is(pg_temp.latest() #>> array['email_latest', pg_temp.id('Paolo')::text], :'p_s', 'it is her last one');
select is((select (e ->> 'status') || ' ' || (e ->> 'reason') from jsonb_array_elements(pg_temp.latest() -> 'emails') e where e ->> 'id' = :'p_s'), 'uncertain interrupted', 'and reads as uncertain');
select is((select status from public.sent_invites where id = :'p_s'::uuid), 'claimed', 'nothing rewrote the row');
select is(pg_temp.st('paolo'), 'false/0/0/true', 'BR16: uncertain leaves the invitation open');
select pg_temp.claim('paolo', 'Paolo', :'p_s', true)::jsonb ->> 'send_id' as s \gset r_
select isnt(:'r_s'::text, ''::text, '"Manda di nuovo", confirmed: it leaves');
select is(pg_temp.settle(:'p_s', 'sent'), 'true sent', 'the true outcome wins, also after 2 minutes and another send');
select is(pg_temp.settle(:'r_s', 'uncertain', 'network'), 'true uncertain', 'and the second one is uncertain');
select is(pg_temp.st('paolo'), 'true/1/1/true', 'one mark: only the sent one writes it');
select is(pg_temp.claim('paolo', 'Paolo', :'r_s')::jsonb ->> 'state', 'uncertain', 'uncertain by the service: the same question');

-- ===== 24 hours, per service (BR8) ================================================================================
-- Counted for gmail until here: Marta's, Paolo's two. Anna is the next.
select is(pg_temp.claim('mix', 'Anna', p_cap => 3)::jsonb ->> 'state', 'limit', 'the uncertain ones count too');
select is((pg_temp.claim('mix', 'Anna', p_cap => 3)::jsonb ->> 'resume_at')::timestamptz, (select min(claimed_at) + interval '24 hours' from public.sent_invites where status <> 'failed'), 'it starts again 24 hours after the oldest');
select is((pg_temp.claim('mix', 'Anna', p_cap => 1)::jsonb ->> 'resume_at')::timestamptz, (select max(claimed_at) + interval '24 hours' from public.sent_invites where status <> 'failed'), 'a lower limit: when there is really a place');
select is(pg_temp.claim('mix', 'Anna', p_cap => 3, p_service => 'resend')::jsonb - array['send_id', 'card', 'to', 'subject'], '{"state":"claimed","updated":false,"used":1,"cap":3}'::jsonb, 'another service has its own count');
delete from public.sent_invites where service = 'resend';
select pg_temp.free() \g /dev/null
select is(pg_temp.usage(3) - 'resume_at', '{"used":3,"cap":3}'::jsonb, 'the screens read the same count');
select is(pg_temp.usage(3) ->> 'resume_at', pg_temp.claim('mix', 'Anna', p_cap => 3)::jsonb ->> 'resume_at', 'and the same hour');
select is(pg_temp.usage(4), '{"used":3,"cap":4,"resume_at":null}'::jsonb, 'with a place free there is no hour');
update private.invite_email_slots set at = clock_timestamp() - interval '24 hours' + interval '30 seconds' where send_id = :'p_s'::uuid;
select is(pg_temp.claim('mix', 'Anna', p_cap => 3)::jsonb ->> 'state', 'limit', 'a little less than 24 hours: it counts');
update private.invite_email_slots set at = clock_timestamp() - interval '24 hours' where send_id = :'p_s'::uuid;
select is(pg_temp.claim('mix', 'Anna', p_cap => 3)::jsonb ->> 'used', '3', '24 hours: it does not');
select is((select count(*)::int from private.invite_email_slots where send_id = :'p_s'::uuid), 0, 'and its slot is gone');
delete from public.sent_invites where link_id = pg_temp.lid('mix');
select pg_temp.free() \g /dev/null
select is(pg_temp.claim('mix', 'Anna', p_service => 'resend', p_cap => 1000)::jsonb ->> 'cap', '80', 'the default of Resend, whatever the caller says');
delete from public.sent_invites where service = 'resend';
insert into public.email_services (wedding_id, service, address, reply_to, guest_daily_cap) values (:'w1_wedding'::uuid, 'gmail', 'sposi@example.test', null, 2);
select is(pg_temp.claim('mix', 'Anna', p_cap => 300)::jsonb - 'resume_at', '{"state":"limit","used":2,"cap":2}'::jsonb, 'BR8: the limit saved in "Servizio email" holds');
select is(pg_temp.usage(300) - 'resume_at', '{"used":2,"cap":2}'::jsonb, 'also for the screens');
delete from public.email_services where wedding_id = :'w1_wedding'::uuid;

-- ===== One link, two invitations (AC5) ============================================================================
select pg_temp.claim('mix', 'Anna') as c \gset m_
select pg_temp.claim('mix', 'Leo', p_event => 'party') as c \gset l_
select is((:'m_c'::jsonb ->> 'state') || (:'m_c'::jsonb #>> '{card,event}') || (:'l_c'::jsonb ->> 'state') || (:'l_c'::jsonb #>> '{card,event}'), 'claimedweddingclaimedparty', 'same address, two events: each gets hers');
select is((select string_agg(part || ':' || first_name || '=' || coalesce(address, '-'), ',' order by position) from public.sent_invite_people where sent_id = (:'l_c'::jsonb ->> 'send_id')::uuid), 'wedding:Anna=-,party:Leo=anna@example.test', 'the wedding first, as in every copy; the address only for hers');
select pg_temp.settle(:'m_c'::jsonb ->> 'send_id', 'sent'), pg_temp.settle(:'l_c'::jsonb ->> 'send_id', 'sent') \g /dev/null

-- ===== What changed (BR11) ========================================================================================
update public.guests set email = 'marta.nuova@example.test' where id = pg_temp.id('Marta');
select pg_temp.claim('fam', 'Marta', :'a_s') as c \gset n_
select is(:'n_c'::jsonb - array['send_id', 'card', 'used', 'cap'], '{"state":"claimed","to":"marta.nuova@example.test","updated":false,"subject":"Il matrimonio di {sposi}"}'::jsonb, 'a new address: sent again, with nothing "Aggiornato"');
select is((select address from public.sent_invite_people where sent_id = :'a_s'::uuid and guest_id = pg_temp.id('Marta')), 'marta@example.test', 'the copy keeps the address used');
select pg_temp.settle(:'n_c'::jsonb ->> 'send_id', 'sent') \g /dev/null
select is(pg_temp.claim('fam', 'Luca', :'a_s')::jsonb ->> 'state', 'already', 'who has kept the old address has it already');
update public.date_scenarios set date_from = '2098-06-19' where wedding_id = :'w1_wedding'::uuid;
select pg_temp.claim('fam', 'Luca', :'a_s') as c \gset u_
select is((:'u_c'::jsonb ->> 'state') || ' ' || (:'u_c'::jsonb ->> 'updated') || ' ' || (:'u_c'::jsonb ->> 'subject'), 'claimed true Aggiornato: Il matrimonio di {sposi}', 'another date: it says so');
select is((select subject from public.sent_invites where id = (:'u_c'::jsonb ->> 'send_id')::uuid), 'Aggiornato: Il matrimonio di {sposi}', 'and so does the copy');
select pg_temp.settle(:'u_c'::jsonb ->> 'send_id', 'failed', 'address_refused') \g /dev/null
select is(pg_temp.claim('fam', 'Luca', :'u_c'::jsonb ->> 'send_id')::jsonb ->> 'updated', 'true', 'a failed one is not what she has');
delete from public.sent_invites where link_id = pg_temp.lid('fam') and status = 'claimed';
select pg_temp.chat('fam', 'message') as s \gset msg_
select is(pg_temp.claim('fam', 'Luca', :'a_s')::jsonb ->> 'updated', 'false', 'AC12: after "Manda solo il messaggio" nothing is out of date');
delete from public.sent_invites where link_id = pg_temp.lid('fam');
update public.rsvp_links set shared_at = null, shared_by = null, invite_at = null, invite_marks = '{}' where token_hash = pg_temp.h('fam');
delete from public.rsvp_link_people where link_id = pg_temp.lid('fam');
select pg_temp.chat('fam') as s \gset v_
update public.guests set first_name = 'Martina' where id = pg_temp.id('Marta');
select is(pg_temp.claim('fam', 'Marta')::jsonb ->> 'updated', 'true', 'the last invitation was a video, with another name');
update public.guests set first_name = 'Marta', email = 'marta@example.test' where id = pg_temp.id('Marta');
delete from public.sent_invites where link_id = pg_temp.lid('fam') and channel = 'email';

-- A new link (BR10, BR16): the e-mail of the old one opens nothing any more, so it is not "the same again".
select pg_temp.mail('fam', 'Marta') as s \gset o_
select is(pg_temp.claim('fam', 'Marta', :'o_s')::jsonb ->> 'state', 'already', 'same link, same card');
update public.rsvp_links set revoked_at = now() where token_hash = pg_temp.h('fam');
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values (gen_random_uuid(), :'w1_wedding'::uuid, 'ec000000-0000-4000-8000-000000000001', pg_temp.h('fam2'));
select is(pg_temp.st('fam2'), 'false/0/0/false', 'a new link starts as not sent');
select pg_temp.claim('fam2', 'Marta', :'o_s')::jsonb ->> 'send_id' as s \gset g_
select isnt(:'g_s'::text, ''::text, 'with the new link it leaves');
-- revoked while the e-mail is leaving: the outcome is written all the same
update public.rsvp_links set revoked_at = now() where token_hash = pg_temp.h('fam2');
select is(pg_temp.settle(:'g_s', 'sent'), 'true sent', 'the link was revoked meanwhile: the outcome is not lost');

-- ===== Chat and e-mail on one link: undo in any order (BR16) =======================================================
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values (gen_random_uuid(), :'w1_wedding'::uuid, 'ec000000-0000-4000-8000-000000000001', pg_temp.h('fam3'));
create function pg_temp.fresh() returns void language sql volatile as $$
  delete from public.sent_invites where link_id = pg_temp.lid('fam3') or channel = 'email';
  delete from public.rsvp_link_people where link_id = pg_temp.lid('fam3');
  update public.rsvp_links set shared_at = null, shared_by = null, invite_at = null, invite_marks = '{}' where token_hash = pg_temp.h('fam3') $$;
create function pg_temp.shared_by_copy(p_sent text) returns boolean language sql volatile as
  $$ select l.shared_at = s.sent_at from public.sent_invites s join public.rsvp_links l on l.id = s.link_id where s.id = p_sent::uuid $$;

select pg_temp.fresh() \g /dev/null
select pg_temp.chat('fam3') as s \gset c1_
select pg_temp.mail('fam3', 'Marta') as s \gset e1_
select is(pg_temp.undo(:'c1_s') || ' ' || pg_temp.st('fam3') || ' ' || pg_temp.shared_by_copy(:'e1_s'), 'true true true/1/3/true true', 'video, e-mail, undo of the video: the e-mail stays');

select pg_temp.fresh() \g /dev/null
select pg_temp.mail('fam3', 'Marta') as s \gset e2_
select pg_temp.chat('fam3') as s \gset c2_
select is(pg_temp.undo(:'c2_s') || ' ' || pg_temp.st('fam3') || ' ' || pg_temp.shared_by_copy(:'e2_s'), 'true true true/1/3/true true', 'e-mail, video, undo of the video: back to the e-mail');

select pg_temp.fresh() \g /dev/null
select pg_temp.claim('fam3', 'Marta')::jsonb ->> 'send_id' as s \gset e3_
select pg_temp.chat('fam3') as s \gset c3_
select is(pg_temp.settle(:'e3_s', 'sent') || ' ' || pg_temp.shared_by_copy(:'c3_s'), 'true sent true', 'a video while the e-mail leaves: "Condiviso" is the later one''s');
select is(pg_temp.st('fam3'), 'true/2/3/true', 'two marks');
select is((select l.invite_at = s.mark from public.rsvp_links l join public.sent_invites s on s.id = :'c3_s'::uuid where l.id = s.link_id), true, 'in the order of the sends');
select is(pg_temp.undo(:'c3_s') || ' ' || pg_temp.st('fam3') || ' ' || pg_temp.shared_by_copy(:'e3_s'), 'true true true/1/3/true true', 'its undo goes back to the e-mail');

select pg_temp.fresh() \g /dev/null
select pg_temp.chat('fam3') as s \gset c4_
select pg_temp.claim('fam3', 'Marta')::jsonb ->> 'send_id' as s \gset e4_
select is(pg_temp.undo(:'c4_s') || ' ' || pg_temp.st('fam3'), 'true true false/0/0/true', 'undo while the e-mail leaves: the answer says the link is still open');
select is(pg_temp.settle(:'e4_s', 'failed', 'network') || ' ' || pg_temp.st('fam3'), 'true failed false/0/0/false', 'not sent: never sent anything');

select pg_temp.fresh() \g /dev/null
select pg_temp.chat('fam3') as s \gset c5_
select pg_temp.mail('fam3', 'Marta', 'failed') as s \gset e5_
select is(pg_temp.undo(:'c5_s') || ' ' || pg_temp.st('fam3'), 'true false false/0/0/false', 'an e-mail that failed after a video does not hold its "Condiviso"');

-- ===== Reading (AC16, AC18) ========================================================================================
select pg_temp.fresh() \g /dev/null
delete from public.sent_invites;
select is(pg_temp.keys(pg_temp.latest()) || ' ' || pg_temp.keys(pg_temp.list('Marta')), 'copies,latest items,next', 'without e-mails: the answers of release 3');
select pg_temp.chat('fam3') as s \gset d1_
select pg_temp.mail('fam3', 'Marta') as s \gset d2_
select pg_temp.mail('fam3', 'Marta', 'failed', :'d2_s', true) as s \gset d3_
select pg_temp.list('Marta') as j \gset li_
select is((select string_agg(e ->> 'id', ',') from jsonb_array_elements(:'li_j'::jsonb -> 'items') e), :'d1_s', 'release 3 finds in `items` only what it can read');
select is((select string_agg(e ->> 'id', ',') from jsonb_array_elements(:'li_j'::jsonb -> 'emails') e), :'d3_s' || ',' || :'d2_s', 'the e-mails beside it, newest first');
select is(pg_temp.keys(:'li_j'::jsonb #> '{emails,0}'), 'channel,couple,date,event,id,link_id,message,message_text,palette,people,phrase,place,reason,sent_at,sent_by,service,status,style,subject,time', 'the keys of an e-mail');
select is(pg_temp.keys(:'li_j'::jsonb #> '{items,0}'), 'channel,couple,date,event,id,link_id,message,message_text,palette,people,phrase,place,sent_at,sent_by,style,time', 'and of a chat send, as before');
select is((:'li_j'::jsonb #>> '{emails,0,status}') || ' ' || (:'li_j'::jsonb #>> '{emails,0,reason}') || ' ' || (:'li_j'::jsonb #>> '{emails,0,people,0,address}'), 'failed network marta@example.test', 'state, reason and address');
select is(jsonb_array_length(pg_temp.list('Marta', null, 1) -> 'items') || ' ' || jsonb_array_length(pg_temp.list('Marta', null, 1) -> 'emails') || ' ' || (pg_temp.list('Marta', null, 1) ->> 'next' is not null), '0 1 true', 'a page of one: the e-mail, and there is more');
select is(pg_temp.list('Marta', (pg_temp.list('Marta', null, 2) ->> 'next')) #>> '{items,0,id}', :'d1_s', 'the next page goes on');
select pg_temp.latest() as j \gset la_
select is(:'la_j'::jsonb -> 'email_latest', jsonb_build_object(pg_temp.id('Marta'), :'d3_s', pg_temp.id('Luca'), :'d3_s'), 'the last one TO each person: not Nina, who has no address');
select is(:'la_j'::jsonb -> 'email_received', jsonb_build_object(pg_temp.id('Marta'), :'d2_s', pg_temp.id('Luca'), :'d2_s'), 'the last one that did not fail');
select is(:'la_j'::jsonb #>> array['latest', pg_temp.id('Marta')::text], :'d1_s', 'the chat has its own, as release 3 reads it');
select is(jsonb_array_length(:'la_j'::jsonb -> 'emails'), 2, 'every one named is there');
select ok(public.rsvp_page(pg_temp.h('fam3'))::text !~ 'example\.test|gmail|claimed|uncertain', 'the public page has nothing of it');

-- ===== The cap of the archive, before reserving ====================================================================
insert into public.sent_invites (wedding_id, channel, event, sent_by, mark, style, palette, couple, phrase)
  select :'w1_wedding'::uuid, 'video', 'wedding', :'w1_founder'::uuid, '2026-01-01', 'fedi', 1, '{Tito}', 'x' from generate_series(1, 4997);
select is(pg_temp.claim('paolo', 'Paolo'), 'ERR P0001 too_many_sent', '5000 copies: refused before anything is reserved');
select is((select count(*)::int from public.sent_invites where wedding_id = :'w1_wedding'::uuid), 5000, 'nothing written');
delete from public.sent_invites where mark = '2026-01-01';

-- ===== Permissions ================================================================================================
create function pg_temp.tries(p_hash text, p_send text) returns text language sql volatile as $$
  select pg_temp.claim('paolo', 'Paolo', p_hash => p_hash) || ' | ' || pg_temp.settle(p_send, 'sent') $$;
select pg_temp.hash('paolo') as h \gset
select pg_temp.claim('paolo', 'Paolo')::jsonb ->> 'send_id' as s \gset z_
update actor set uid = :'w2_founder'::uuid;
select is(pg_temp.tries(:'h', :'z_s'), 'ERR P0001 link_not_found | false -', 'another wedding: as if they did not exist');
select is(pg_temp.undo(:'z_s'), 'false false', 'nor does its undo say it is an e-mail');
select is(pg_temp.latest(), '{"copies":[],"latest":{}}'::jsonb, 'and it reads nothing');
update actor set uid = :'pl'::uuid;
select is(pg_temp.q('select public.invite_email_usage(''gmail'')::text'), 'ERR 42501 forbidden', 'without guests/read there is no count');
insert into private.role_permissions (role, area, action) values ('planner', 'guests', 'read');
select is(pg_temp.usage() ->> 'cap', '300', 'who reads the guests reads it');
select is(pg_temp.tries(:'h', :'z_s'), 'ERR 42501 forbidden | ERR 42501 forbidden', 'who only reads does not send');
update actor set uid = :'w1_founder'::uuid;
select is((select status from public.sent_invites where id = :'z_s'::uuid), 'claimed', 'nobody touched it');
select is((select string_agg(p.pronamespace::regnamespace || '.' || p.proname || ':' || r, ', ' order by p.proname, r) from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.proname in ('invite_email_claim', 'invite_email_settle', 'invite_email_usage', 'invite_email_used', 'invite_email_status', 'invite_same_card', 'rsvp_invitation_json', 'invite_sent_json') and has_function_privilege(r, p.oid, 'execute')),
  'public.invite_email_claim:authenticated, public.invite_email_settle:authenticated, public.invite_email_usage:authenticated', 'three RPCs for the couple''s session; the helpers: nobody');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
  where has_table_privilege(r, 'private.invite_email_slots', p)), 0, 'the slots: nobody');
select is(pg_temp.q('select count(*)::text from private.invite_email_slots'), 'ERR 42501 permission denied for schema private', 'not even by asking');
select is((select count(*)::int from information_schema.column_privileges where table_schema = 'public' and table_name = 'sent_invites' and grantee in ('anon', 'service_role', 'PUBLIC')), 0, 'the new columns: nobody new');
select is((select string_agg(distinct privilege_type, ',') from information_schema.column_privileges where table_schema = 'public' and table_name = 'sent_invites' and grantee = 'authenticated'), 'SELECT', 'and the couple only reads them');

-- What the table refuses, whoever writes.
select throws_ok(format($$update public.sent_invites set status = 'uncertain' where id = %L$$, :'d1_s'), '23514', null, 'a chat send has no outcome');
select throws_ok(format($$update public.sent_invites set status = 'failed' where id = %L$$, :'z_s'), '23514', null, 'a failure has its reason');
select throws_ok(format($$update public.sent_invites set service = null where id = %L$$, :'z_s'), '23514', null, 'an e-mail has its service');

-- ===== "Elimina definitivamente" (BR12, BR18) =======================================================================
update public.guests set deleted_at = now() where id in (pg_temp.id('Luca'), pg_temp.id('Paolo'));
select is(pg_temp.latest() -> 'email_latest', jsonb_build_object(pg_temp.id('Marta'), :'d3_s'), 'in the trash: nothing to send again');
delete from public.guests where id = pg_temp.id('Luca');
select is((select string_agg(coalesce(first_name, '-') || '=' || coalesce(address, '-'), ',' order by position) from public.sent_invite_people where sent_id = :'d2_s'::uuid),
  'Marta=marta@example.test,-=-,Nina=-', 'name and address go, the others stay');
select is((select count(*)::int from public.sent_invite_people where address ilike 'MARTA@Example.test' and guest_id is distinct from pg_temp.id('Marta')), 0, 'in every e-mail');
select pg_temp.usage() ->> 'used' as n \gset used_
delete from public.guests where id = pg_temp.id('Paolo');
select is((select count(*)::int from public.sent_invites where id = :'z_s'::uuid), 0, 'the last person: the e-mail goes, also while it is leaving');
select is(pg_temp.usage() ->> 'used', :'used_n'::text, 'SEC4-4: its place in the 24 hours stays');
select is((select string_agg(a.attname, ',' order by a.attnum) from pg_attribute a where a.attrelid = 'private.invite_email_slots'::regclass and a.attnum > 0 and not a.attisdropped), 'send_id,wedding_id,service,at,key_hash', 'BR12: with nothing of the person');
select is((select count(*)::int from private.invite_email_slots t where t::text ~* ('paolo|example|' || pg_temp.id('Paolo'))), 0, 'not even her id');
select is(pg_temp.settle(:'z_s', 'sent'), 'false -', 'and its outcome writes nothing');
select is(pg_temp.usage() ->> 'used', :'used_n'::text, 'sent: it still counts');
select is((select count(*)::int from public.audit_log a where a.table_name in ('sent_invites', 'sent_invite_people')
  or (a.table_name in ('rsvp_links', 'guests') and coalesce(a.old_data::text, '') || coalesce(a.new_data::text, '') ~* 'example\.test|Luca|Paolo')), 0, 'BR12: no name and no address in the audit');

select * from finish();
rollback;
