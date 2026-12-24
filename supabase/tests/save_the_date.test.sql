-- FEAT-2026-028 / T1: the archive of the save the date (AC8, AC9, BR5). All data is FAKE. One transaction, rolled back.
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(55);

select * from tests.make_wedding('std1') \gset w_
select * from tests.make_wedding('std2') \gset o_
select tests.make_user('std1.family@example.test') as fam \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w_wedding'::uuid, :'fam'::uuid, 'family');
update public.wedding_partners set first_name = 'Jolanda' where wedding_id = :'w_wedding'::uuid and slot = 'A';

-- An invitation already sent, so that AC8 compares something.
insert into public.guest_groups (id, wedding_id, name) values ('ed000000-0000-4000-8000-000000000001', :'w_wedding'::uuid, 'Gruppo Prova');
insert into public.guests (id, wedding_id, first_name, group_id, party_only) values
  ('ed000000-0000-4000-8000-0000000000a1', :'w_wedding'::uuid, 'Anna', 'ed000000-0000-4000-8000-000000000001', false),
  ('ed000000-0000-4000-8000-0000000000a2', :'w_wedding'::uuid, 'Luca', 'ed000000-0000-4000-8000-000000000001', false);
insert into public.rsvp_links (id, wedding_id, group_id, token_hash) values
  ('ed000000-0000-4000-8000-0000000000e1', :'w_wedding'::uuid, 'ed000000-0000-4000-8000-000000000001', extensions.digest('std-1', 'sha256'));
select tests.login(:'w_founder'::uuid);
select public.invite_mark_sent('ed000000-0000-4000-8000-0000000000e1', 'video',
  (select jsonb_object_agg(e.key, case when e.value = 'null'::jsonb then e.value else e.value || '{"phrase": "Frase finta"}' end)
   from jsonb_each(public.invite_prepare('ed000000-0000-4000-8000-0000000000e1')) e), 'Ciao {nomi}! {link}');
:su

create function pg_temp.print() returns text language sql volatile as $$
  select md5(concat_ws('#',
    (select string_agg(t::text, '|' order by t.id) from public.rsvp_links t),
    (select string_agg(t::text, '|' order by t.link_id, t.guest_id) from public.rsvp_link_people t),
    (select string_agg(t::text, '|' order by t.id) from public.sent_invites t),
    (select string_agg(t::text, '|' order by t.id) from public.sent_invite_people t))) $$;
create function pg_temp.card(p_change jsonb default '{}') returns jsonb language sql immutable as $$
  select jsonb_build_object('channel', 'video', 'event', 'wedding', 'style', 'fedi', 'palette', 2,
    'couple', jsonb_build_array('Jolanda', 'Tito'), 'date', '2031-06-12', 'town', 'Borgo Finto',
    'phrase', 'Una data da segnare: ci sposiamo!', 'message', 'Ci sposiamo! {data}, {luogo}. {sposi}') || p_change $$;

select is((select count(*)::int from public.sent_invites where wedding_id = :'w_wedding'::uuid), 1, 'an invitation was already sent');
select pg_temp.print() as p, (select count(*) from public.audit_log) as audit, (select count(*) from public.notification_log) as news,
  (select count(*) from public.account_events) as events \gset before_

-- ===== Sending, sending again, undo ==============================================================
select tests.login(:'w_founder'::uuid);
select public.save_the_date_mark_sent('ed000000-0000-4000-8000-0000000000f1', pg_temp.card()) as a \gset first_
select is((:'first_a'::jsonb) ->> 'id', 'ed000000-0000-4000-8000-0000000000f1', 'the answer has the id of the phone');
select isnt((:'first_a'::jsonb) ->> 'sent_at', null, 'and when');
select is(public.save_the_date_mark_sent('ed000000-0000-4000-8000-0000000000f1', pg_temp.card('{"town": "Altrove"}')),
  :'first_a'::jsonb, 'the same id again answers the same');
select is((select count(*)::int from public.sent_save_the_dates), 1, 'the same id twice is one row');
select is((select town from public.sent_save_the_dates), 'Borgo Finto', 'and the row is not changed');
select is((select couple from public.sent_save_the_dates), array['Jolanda', 'Tito'], 'the couple in the order sent');
select is((select sent_by from public.sent_save_the_dates), :'w_founder'::uuid, 'who sent it');
select lives_ok($$select public.save_the_date_mark_sent('ed000000-0000-4000-8000-0000000000f2', pg_temp.card())$$, 'the same card sent again');
select lives_ok($$select public.save_the_date_mark_sent('ed000000-0000-4000-8000-0000000000f3',
  pg_temp.card('{"channel": "message", "event": "party", "style": "luci", "town": null, "couple": ["Tito"], "message": "  Festa! {data}\r\n{sposi}  "}'))$$,
  'party, only the message, without town, one partner');
select is((select message from public.sent_save_the_dates where event = 'party'), E'Festa! {data}\n{sposi}', 'the text is cleaned as the invitations'' one');
select is((select count(*)::int from public.sent_save_the_dates), 3, 'one row per send');
select is(public.save_the_date_unmark_sent('ed000000-0000-4000-8000-0000000000f2'), '{"removed": true}'::jsonb, 'undo');
select is(public.save_the_date_unmark_sent('ed000000-0000-4000-8000-0000000000f2'), '{"removed": false}'::jsonb, 'undo twice');
select is((select string_agg(right(id::text, 2), ',' order by id) from public.sent_save_the_dates), 'f1,f3', 'only that send is gone');
:su

-- ===== AC8: nothing of the invitations moved. BR5: no audit, no news ==============================
select is(pg_temp.print(), :'before_p', 'AC8: rsvp_links, its people, sent_invites and sent_invite_people identical after send, resend and undo');
select is((select count(*) from public.audit_log), :'before_audit'::bigint, 'BR5: nothing in the audit log');
select is((select count(*) from public.notification_log), :'before_news'::bigint, 'no notification');
select is((select count(*) from public.account_events), :'before_events'::bigint, 'no account event');

-- ===== Wrong cards ================================================================================
select tests.login(:'w_founder'::uuid);
select throws_ok(format($$select public.save_the_date_mark_sent(gen_random_uuid(), %L)$$, c.card), 'P0001', 'invalid_card', 'refused: ' || c.why)
from (values
  ('not an object', '[]'::jsonb),
  ('channel', pg_temp.card('{"channel": "email"}')),
  ('event', pg_temp.card('{"event": "ceremony"}')),
  ('style of the other event', pg_temp.card('{"style": "luci"}')),
  ('palette 5', pg_temp.card('{"palette": 5}')),
  ('no couple', pg_temp.card('{"couple": []}')),
  ('blank name', pg_temp.card('{"couple": [" "]}')),
  ('no date', pg_temp.card() - 'date'),
  ('date infinity', pg_temp.card('{"date": "infinity"}')),
  ('impossible date', pg_temp.card('{"date": "2031-02-30"}')),
  ('blank town', pg_temp.card('{"town": "  "}')),
  ('town of 81', pg_temp.card(jsonb_build_object('town', repeat('a', 81)))),
  ('phrase of 91', pg_temp.card(jsonb_build_object('phrase', repeat('a', 91)))),
  ('message of 501', pg_temp.card(jsonb_build_object('message', repeat('a', 501)))),
  ('empty message', pg_temp.card('{"message": " "}')),
  ('a name placeholder', pg_temp.card('{"message": "Ciao {nomi}"}')),
  ('the time', pg_temp.card('{"phrase": "Alle {ora}"}')),
  ('the link placeholder', pg_temp.card('{"message": "{link}"}')),
  ('a personal address', pg_temp.card('{"message": "https://example.test/rsvp/abcdefgh1234"}'))
) c (why, card);
select throws_ok($$select public.save_the_date_mark_sent(null, pg_temp.card())$$, 'P0001', 'invalid_card', 'refused: no id');
select is((select count(*)::int from public.sent_save_the_dates), 2, 'a refused card writes nothing');
select throws_ok($$delete from public.sent_save_the_dates$$, '42501', null, 'no direct delete');
select throws_ok($$update public.sent_save_the_dates set town = 'x'$$, '42501', null, 'no direct update');
:su

-- ===== The other wedding, read only, anon, the secret key =========================================
select tests.login(:'o_founder'::uuid);
select is((select count(*)::int from public.sent_save_the_dates), 0, 'another wedding reads nothing');
select is(public.save_the_date_unmark_sent('ed000000-0000-4000-8000-0000000000f1'), '{"removed": false}'::jsonb, 'and removes nothing');
select throws_ok($$select public.save_the_date_mark_sent('ed000000-0000-4000-8000-0000000000f1', pg_temp.card())$$, 'P0001', 'invalid_card',
  'an id of another wedding is refused, without its row');
:su

-- read only: the family role gets guests/read for this transaction
insert into private.role_permissions (role, area, action) values ('family', 'guests', 'read');
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.sent_save_the_dates), 2, 'guests/read sees what was sent');
select throws_ok($$select public.save_the_date_mark_sent(gen_random_uuid(), pg_temp.card())$$, '42501', 'forbidden', 'read only: no send');
select throws_ok($$select public.save_the_date_unmark_sent('ed000000-0000-4000-8000-0000000000f1')$$, '42501', 'forbidden', 'read only: no undo');
:su
delete from private.role_permissions where role = 'family';
select tests.login(:'fam'::uuid);
select is((select count(*)::int from public.sent_save_the_dates), 0, 'without the permission: nothing');
:su
select tests.login_anon();
select throws_ok($$select count(*) from public.sent_save_the_dates$$, '42501', null, 'anon: no read');
select throws_ok($$select public.save_the_date_mark_sent(gen_random_uuid(), '{}')$$, '42501', null, 'anon: no send');
:su
select tests.login_service();
select throws_ok($$select count(*) from public.sent_save_the_dates$$, '42501', null, 'service_role: no read');
select throws_ok($$select public.save_the_date_unmark_sent('ed000000-0000-4000-8000-0000000000f1')$$, '42501', null, 'service_role: no undo');
:su

-- ===== The limit ==================================================================================
insert into public.sent_save_the_dates (id, wedding_id, channel, event, style, palette, couple, date, phrase, message, sent_by)
select gen_random_uuid(), :'w_wedding'::uuid, 'video', 'wedding', 'fedi', 1, '{Jolanda}', '2031-06-12', 'Frase', 'Testo', :'w_founder'::uuid
from generate_series(1, 498);
select tests.login(:'w_founder'::uuid);
select throws_ok($$select public.save_the_date_mark_sent(gen_random_uuid(), pg_temp.card())$$, 'P0001', 'too_many_sent', '500 rows at most');
select lives_ok($$select public.save_the_date_mark_sent('ed000000-0000-4000-8000-0000000000f1', pg_temp.card())$$, 'a retry of a row already written still answers');
:su

select * from finish();
rollback;
