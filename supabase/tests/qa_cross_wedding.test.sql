-- QA (T17a): cross-wedding isolation and forbidden direct writes, GENERATED per table (psql \gexec)
-- from the oracle below, which qa_catalog_matrix.test.sql proves equal to the catalog. Covers, for
-- EVERY table of public: SELECT / INSERT / UPDATE / DELETE across two weddings, moving a row with a
-- changed wedding_id, children pointing at another wedding's parent, a `family` member without
-- permissions reading nothing, the forbidden direct writes of plan 3.1, and token_hash absent from
-- audit_log. All emails are FAKE (@example.test).
--
-- Actors: W1 founder (member of W1), W2 founder (outsider for W1), stranger (no membership at all),
-- family (member of W1 with role `family`, which has NO rows in private.role_permissions).
begin;
\set su 'reset role; do $x$ begin perform set_config(''request.jwt.claims'','''',true); perform set_config(''request.jwt.claim.sub'','''',true); end $x$;'
select plan(704);-- generated per table: adding a table to the oracle changes this number (and must)

-- Oracle (see qa_catalog_matrix.test.sql for the full grant matrix).
create temp table qx_t (
  name text primary key, keycol text not null, anycol text not null, sel boolean not null,
  upd_col text, del boolean not null default false, ins_sql text, parent text,
  del_soft boolean not null default false  -- hard DELETE only on soft-deleted rows (guests, ADR-0002)
);
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('weddings', 'id', 'id', true, 'comune', false, null, null),
  ('wedding_partners', 'wedding_id', 'wedding_id', true, 'label', false, null, null),
  ('memberships', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('user_wedding_state', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('account_events', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('invitations', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('audit_log', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('heartbeats', 'source', 'source', false, null, false, null, null),
  ('notification_log', 'wedding_id', 'wedding_id', false, null, false, null, null),
  ('decisions', 'wedding_id', 'wedding_id', true, 'question', false, null, null),
  ('decision_options', 'wedding_id', 'wedding_id', true, 'title', false,
    $q$insert into public.decision_options (decision_id, wedding_id, title) values (%2$L, %1$L, 'Extra')$q$, 'decision'),
  ('date_scenarios', 'wedding_id', 'wedding_id', true, 'kind', false,
    $q$insert into public.date_scenarios (option_id, wedding_id, kind, date_from) values (%2$L, %1$L, 'fixed', '2031-06-01')$q$, 'option_free'),
  ('decision_events', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('option_reactions', 'wedding_id', 'wedding_id', true, 'reaction', true,
    $q$insert into public.option_reactions (option_id, wedding_id, user_id, reaction) values (%2$L, %1$L, auth.uid(), 'doubt')$q$, 'option_free'),
  ('task_suggestion_dismissals', 'wedding_id', 'wedding_id', true, null, false,
    $q$insert into public.task_suggestion_dismissals (wedding_id, template_key, kind) values (%1$L, 'zzz-extra', 'add')$q$, null),
  ('tasks', 'wedding_id', 'wedding_id', true, 'title', false,
    $q$insert into public.tasks (wedding_id, title) values (%1$L, 'Extra')$q$, null),
  ('budget_versions', 'wedding_id', 'wedding_id', true, null, false,
    $q$insert into public.budget_versions (wedding_id, total_cents) values (%1$L, 1)$q$, null),
  ('budget_categories', 'wedding_id', 'wedding_id', true, 'name', false,
    $q$insert into public.budget_categories (wedding_id, name) values (%1$L, 'Extra')$q$, null),
  ('budget_items', 'wedding_id', 'wedding_id', true, 'description', false,
    $q$insert into public.budget_items (wedding_id, category_id, description) values (%1$L, %2$L, 'Extra')$q$, 'category'),
  ('payments', 'wedding_id', 'wedding_id', true, 'kind', false,
    $q$insert into public.payments (wedding_id, item_id, amount_cents) values (%1$L, %2$L, 1)$q$, 'item'),
  ('notification_preferences', 'wedding_id', 'wedding_id', true, 'digest_enabled', false,
    $q$insert into public.notification_preferences (user_id, wedding_id) values (auth.uid(), %1$L) on conflict do nothing$q$, null);
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent, del_soft) values
  ('guest_groups', 'wedding_id', 'wedding_id', true, 'name', true,
    $q$insert into public.guest_groups (wedding_id, name) values (%1$L, 'Extra')$q$, null, true),
  ('guest_tables', 'wedding_id', 'wedding_id', true, 'name', true,
    $q$insert into public.guest_tables (wedding_id, name) values (%1$L, 'Extra')$q$, null, true),
  ('guests', 'wedding_id', 'wedding_id', true, 'first_name', true,
    $q$insert into public.guests (wedding_id, first_name, group_id) values (%1$L, 'Extra', %2$L)$q$, 'group', true);
-- FEAT-2026-004: SELECT-only tables (no direct write at all; the RPCs are tested in rsvp_*.test.sql)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('rsvp_links', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('rsvp_link_people', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('rsvp_responses', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-005: the response deadline (SELECT-only; written by rsvp_set_deadline / rsvp_dismiss_date_notice)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('rsvp_settings', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-006: the estimate setting (pk = wedding_id, one row per wedding, no delete). The fixture inserts a row
-- per wedding, so the generic "sanity" insert is an upsert (same payload shape, no pk clash).
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('location_estimates', 'wedding_id', 'wedding_id', true, 'source', false,
    $q$insert into public.location_estimates (wedding_id, source) values (%1$L, 'manual') on conflict (wedding_id) do update set source = excluded.source$q$, null);
-- FEAT-2026-009: wishlist and received gifts (no delete at all; the received gift hangs from a FUND of the fixture)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('gift_items', 'wedding_id', 'wedding_id', true, 'name', false,
    $q$insert into public.gift_items (wedding_id, kind, name) values (%1$L, 'item', 'Extra')$q$, null),
  ('gifts_received', 'wedding_id', 'wedding_id', true, 'giver', false,
    $q$insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on) values (%1$L, %2$L, 'Extra', 100, current_date)$q$, 'gift_fund');
-- FEAT-2026-016: switch of the gift list and the guests' choices (SELECT-only; every write goes through RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('gift_settings', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('gift_reservations', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-013: estimated costs (area budget; no delete at all; hang from the wedding's budget category)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('other_costs', 'wedding_id', 'wedding_id', true, 'name', false,
    $q$insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents) values (%1$L, %2$L, 'Extra', 'one_off', 100)$q$, 'category');
-- FEAT-2026-015: operators of the estimated costs (area budget; no delete; hang from the wedding's cost)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('other_cost_operators', 'wedding_id', 'wedding_id', true, 'role', false,
    $q$insert into public.other_cost_operators (wedding_id, other_cost_id, role) values (%1$L, %2$L, 'Extra')$q$, 'cost');
-- FEAT-2026-020 (QA, from the brief AC15 and ADR-0009): editable email texts (partner area, no delete). The fixture holds the
-- 'invite' row, so the sanity insert uses another kind ('digest'), unique per (wedding, kind).
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('email_texts', 'wedding_id', 'wedding_id', true, 'subject', false,
    $q$insert into public.email_texts (wedding_id, kind, subject) values (%1$L, 'digest', 'Oggetto di prova')$q$, null);
-- FEAT-2026-026 (E1): the e-mail service (SELECT-only: every write goes through RPCs; secret_box is not readable).
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('email_services', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-026 (T1): invitations of a group, their people, the order of the names (SELECT-only: written by RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('rsvp_splits', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('rsvp_split_people', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('rsvp_name_order', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-026 (T2): the choices and the texts of the invitations (SELECT-only: written by RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('invite_settings', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('invite_texts', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-026 (T16): the archive of the invitations sent (SELECT-only: written by RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('sent_invites', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('sent_invite_people', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-028: the archive of the save the date (SELECT-only: written by RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('sent_save_the_dates', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-034: suppliers (area budget; column grants, no delete)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('suppliers', 'wedding_id', 'wedding_id', true, 'name', false,
    $q$insert into public.suppliers (wedding_id, name) values (%1$L, 'Extra')$q$, null);
-- FEAT-2026-037: the programme of the day (area guests; column grants, no delete) and its switch (SELECT-only)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('programme_moments', 'wedding_id', 'wedding_id', true, 'title', false,
    $q$insert into public.programme_moments (wedding_id, starts_at, title) values (%1$L, '18:00', 'Extra')$q$, null),
  ('programme_settings', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-035: guest photos (SELECT-only: written by RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('photo_settings', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('photo_services', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('photo_uploaders', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('photos', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('photo_events', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-039: the wedding page (SELECT-only: written by RPCs)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('wedding_page_parts', 'wedding_id', 'wedding_id', true, null, false, null, null),
  ('wedding_page_images', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- FEAT-2026-039: phone alerts (keys: secret key only; devices: the owner's own, SELECT-only)
insert into qx_t (name, keycol, anycol, sel, upd_col, del, ins_sql, parent) values
  ('push_keys', 'wedding_id', 'wedding_id', false, null, false, null, null),
  ('push_devices', 'wedding_id', 'wedding_id', true, null, false, null, null);
-- column "upd_col" is a granted column; the update below assigns it to itself.
create temp table qx_ids (wedding uuid, kind text, id uuid);
grant select on qx_t, qx_ids to public;
-- rows touched by a statement (a data-modifying CTE cannot sit inside a function argument)
create function tests.qx_rows(p_sql text) returns int language plpgsql as
  $$ declare n int; begin execute p_sql; get diagnostics n = row_count; return n; end $$;
grant usage on schema tests to public;

-- the oracle must cover the catalog (same completeness rule as the matrix file)
select is(
  (select coalesce(array_agg(c.relname::text order by c.relname::text), '{}') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and c.relname::text not in (select name from qx_t)),
  '{}'::text[], 'qx oracle covers every table of public');

-- ---------------------------------------------------------------------------------------------
-- Fixtures: three weddings fully populated, one row in EVERY table (as the real RPCs/owner would).
-- ---------------------------------------------------------------------------------------------
create function pg_temp.qx_fill(p_founder uuid, p_wedding uuid, p_invite text) returns void language plpgsql as $$
declare
  v_date text := (private.rome_today() + 200)::text;  -- computed as the owner, before switching role
begin
  perform tests.login(p_founder);
  -- the texts can only be written by a partner (no direct write by the owner or the secret key): insert as the founder
  insert into public.email_texts (wedding_id, kind, subject, greeting, body)
    values (p_wedding, 'invite', 'Oggetto di prova', 'Ciao {nome}', 'Testo di prova');
  perform public.complete_onboarding(
    jsonb_build_array(jsonb_build_object('kind', 'fixed', 'date_from', v_date, 'label', 'Settembre')),
    jsonb_build_array(jsonb_build_object('template_key', 'scegli-data-e-location', 'template_version', 1, 'title', 'Scegliere data e location', 'offset', null)));
  perform public.record_seen();
  perform public.authorize_account_op('change_own_code', null, null);
  if p_invite is not null then
    perform public.upsert_partner_b(p_invite);
    perform public.create_invitation(p_invite, 'email', null, decode(repeat('ab', 32), 'hex'));
  end if;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  -- the e-mail service: saved only by the secret key, acting for the founder (never activated: one active per installation)
  perform set_config('role', 'service_role', true);
  perform public.email_service_save(p_founder, 'gmail', null, jsonb_build_object('address', 'fixture@example.test'),
    decode(repeat('ab', 40), 'hex'), true);
  reset role;
  insert into public.decision_options (decision_id, wedding_id, title)
    select d.id, p_wedding, 'Villa Esempio' from public.decisions d where d.wedding_id = p_wedding and d.key = 'location';
  insert into public.decision_options (decision_id, wedding_id, title)
    select d.id, p_wedding, 'Libera' from public.decisions d where d.wedding_id = p_wedding and d.key = 'date';
  update public.date_scenarios set location_option_id = (select id from public.decision_options where wedding_id = p_wedding and title = 'Villa Esempio')
    where wedding_id = p_wedding;
  insert into public.budget_versions (wedding_id, total_cents) values (p_wedding, 1000000);
  insert into public.budget_categories (wedding_id, name, assigned_cents) values (p_wedding, 'Location', 500000);
  insert into public.budget_items (wedding_id, category_id, description, planned_cents)
    select p_wedding, id, 'Villa', 400000 from public.budget_categories where wedding_id = p_wedding;
  insert into public.payments (wedding_id, item_id, kind, amount_cents)
    select p_wedding, id, 'deposit', 100000 from public.budget_items where wedding_id = p_wedding;
  insert into public.option_reactions (option_id, wedding_id, user_id, reaction)
    select id, p_wedding, p_founder, 'prefer' from public.decision_options where wedding_id = p_wedding and title = 'Villa Esempio';
  insert into public.notification_preferences (user_id, wedding_id) values (p_founder, p_wedding);
  insert into public.task_suggestion_dismissals (wedding_id, template_key, kind) values (p_wedding, 'scegli-catering', 'add');
  insert into public.guest_groups (wedding_id, name) values (p_wedding, 'Famiglia Prova');
  insert into public.guest_tables (wedding_id, name) values (p_wedding, 'Tavolo 1');
  insert into public.guests (wedding_id, first_name, group_id)
    select p_wedding, 'Mario', id from public.guest_groups where wedding_id = p_wedding;
  insert into public.rsvp_links (id, wedding_id, group_id, shared_at, token_hash)
    select gen_random_uuid(), p_wedding, id, now(), extensions.digest('qx-' || p_wedding, 'sha256')
    from public.guest_groups where wedding_id = p_wedding;
  insert into public.rsvp_link_people (link_id, guest_id, wedding_id)
    select l.id, g.id, p_wedding from public.rsvp_links l join public.guests g on g.wedding_id = l.wedding_id where l.wedding_id = p_wedding and g.spouse is null;
  -- FEAT-2026-010: a new wedding already has its 2 spouses (with a `yes` answer each, no link): leave them out
  insert into public.rsvp_responses (id, wedding_id, status)
    select id, p_wedding, 'yes' from public.guests where wedding_id = p_wedding and spouse is null;
  insert into public.rsvp_settings (wedding_id, responses_until) values (p_wedding, current_date + 100);
  insert into public.rsvp_splits (wedding_id, group_id) select p_wedding, id from public.guest_groups where wedding_id = p_wedding;
  insert into public.rsvp_split_people (guest_id, split_id, wedding_id)
    select g.id, s.id, p_wedding from public.guests g join public.rsvp_splits s on s.group_id = g.group_id where g.wedding_id = p_wedding;
  insert into public.rsvp_name_order (guest_id, wedding_id, position)
    select id, p_wedding, 1 from public.guests where wedding_id = p_wedding and spouse is null;
  insert into public.invite_settings (wedding_id, wedding_style, wedding_palette, party_style, party_palette, first_partner)
    values (p_wedding, 'fedi', 2, 'luci', 3, 1);
  insert into public.invite_texts (wedding_id, event, field, value) values (p_wedding, 'wedding', 'phrase', 'Frase finta');
  insert into public.sent_invites (wedding_id, link_id, channel, event, sent_by, mark, style, palette, couple, phrase, message)
    select p_wedding, id, 'video', 'wedding', p_founder, now(), 'fedi', 2, '{Jolanda,Tito}', 'Frase finta', 'Ciao {nomi} {link}'
    from public.rsvp_links where wedding_id = p_wedding;
  insert into public.sent_invite_people (wedding_id, sent_id, position, part, guest_id, first_name)
    select p_wedding, s.id, 1, 'wedding', g.id, g.first_name from public.sent_invites s join public.guests g on g.wedding_id = s.wedding_id
    where s.wedding_id = p_wedding and g.spouse is null;
  insert into public.sent_save_the_dates (id, wedding_id, channel, event, style, palette, couple, date, phrase, message, sent_by)
    values (gen_random_uuid(), p_wedding, 'video', 'wedding', 'fedi', 2, '{Jolanda,Tito}', '2031-06-12', 'Frase finta', 'Testo finto', p_founder);
  insert into public.location_estimates (wedding_id, source) values (p_wedding, 'guest_list');
  insert into public.gift_items (wedding_id, kind, name, amount_cents) values (p_wedding, 'fund', 'Viaggio', 500000);
  insert into public.gifts_received (wedding_id, item_id, giver, amount_cents, received_on)
    select p_wedding, id, 'Zio Prova', 5000, current_date from public.gift_items where wedding_id = p_wedding;
  insert into public.gift_settings (wedding_id, visible) values (p_wedding, true);
  insert into public.gift_reservations (wedding_id, item_id, kind, group_id)
    select p_wedding, i.id, 'fund', g.id from public.gift_items i, public.guest_groups g where i.wedding_id = p_wedding and g.wedding_id = p_wedding;
  insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents)
    select p_wedding, id, 'Fiori', 'one_off', 50000 from public.budget_categories where wedding_id = p_wedding;
  insert into public.suppliers (wedding_id, name) values (p_wedding, 'Fornitore Finto');
  insert into public.programme_moments (wedding_id, starts_at, title) values (p_wedding, '16:30', 'Momento Finto');
  insert into public.programme_settings (wedding_id, visible) values (p_wedding, true);
  insert into public.wedding_page_parts (wedding_id, part, body) values (p_wedding, 'story', 'Storia finta');
  insert into public.wedding_page_images (wedding_id, slot, large, small, width, height, stamp)
    values (p_wedding, 'cover', '\xffd8ff00', '\xffd8ff00', 10, 10, '0a1b2c3d');
  insert into public.photo_settings (wedding_id) values (p_wedding);
  insert into public.photo_services (wedding_id, kind) values (p_wedding, 'b2');
  insert into public.photo_uploaders (wedding_id, name) values (p_wedding, 'Ospite Finto');
  insert into public.photos (wedding_id, uploader_id, service_id, kind, mime, declared_bytes, fingerprint)
    select p_wedding, u.id, s.id, 'photo', 'image/jpeg', 1, repeat('0', 64)
    from public.photo_uploaders u join public.photo_services s on s.wedding_id = u.wedding_id where u.wedding_id = p_wedding;
  insert into public.photo_events (wedding_id, kind) values (p_wedding, 'qr_created');
  insert into public.push_keys (wedding_id, public_key, secret_box)
    values (p_wedding, '\x04'::bytea || decode(repeat('ab', 64), 'hex'), decode(repeat('ab', 40), 'hex'));
  insert into public.push_devices (wedding_id, user_id, endpoint, p256dh, auth, kind)
    values (p_wedding, p_founder, 'https://fcm.googleapis.com/fcm/send/qx-' || p_wedding,
      '\x04'::bytea || decode(repeat('ab', 64), 'hex'), decode(repeat('ab', 16), 'hex'), 'Mac');
  insert into public.other_cost_operators (wedding_id, other_cost_id, role)
    select p_wedding, id, 'Fotografo' from public.other_costs where wedding_id = p_wedding;
  insert into public.notification_log (wedding_id, user_id, kind, batch_key, status, sent_at, claimed_at)
    values (p_wedding, p_founder, 'reminder', 'qx-' || p_wedding, 'sent', now(), now());
  insert into qx_ids
    select p_wedding, 'decision', id from public.decisions where wedding_id = p_wedding and key = 'date'
    union all select p_wedding, 'option_free', id from public.decision_options where wedding_id = p_wedding and title = 'Libera'
    union all select p_wedding, 'option_loc', id from public.decision_options where wedding_id = p_wedding and title = 'Villa Esempio'
    union all select p_wedding, 'category', id from public.budget_categories where wedding_id = p_wedding
    union all select p_wedding, 'item', id from public.budget_items where wedding_id = p_wedding
    union all select p_wedding, 'group', id from public.guest_groups where wedding_id = p_wedding
    union all select p_wedding, 'gift_fund', id from public.gift_items where wedding_id = p_wedding
    union all select p_wedding, 'cost', id from public.other_costs where wedding_id = p_wedding
    union all select p_wedding, 'task', id from public.tasks where wedding_id = p_wedding limit 100;
end;
$$;

select * from tests.make_wedding('qx1') \gset w1_
select * from tests.make_wedding('qx2') \gset w2_
select * from tests.make_wedding('qx3') \gset w3_
select tests.make_user('qx.stranger@example.test') as stranger \gset
select tests.make_user('qx1.family@example.test') as fam \gset
select tests.make_user('qx3.b@example.test') as w3b \gset
insert into public.memberships (wedding_id, user_id, role) values (:'w1_wedding'::uuid, :'fam'::uuid, 'family');
insert into public.wedding_partners (wedding_id, slot, email, user_id) values (:'w3_wedding'::uuid, 'B', 'qx3.b@example.test', :'w3b'::uuid);
insert into public.memberships (wedding_id, user_id, role, partner_slot) values (:'w3_wedding'::uuid, :'w3b'::uuid, 'partner', 'B');
select pg_temp.qx_fill(:'w1_founder'::uuid, :'w1_wedding'::uuid, 'qx1.invitee@example.test');
select pg_temp.qx_fill(:'w2_founder'::uuid, :'w2_wedding'::uuid, 'qx2.invitee@example.test');
select pg_temp.qx_fill(:'w3_founder'::uuid, :'w3_wedding'::uuid, null);
insert into public.option_reactions (option_id, wedding_id, user_id, reaction)
  select id, wedding, :'w3b'::uuid, 'doubt' from qx_ids where wedding = :'w3_wedding'::uuid and kind = 'option_loc';
insert into public.heartbeats (source) values ('qx');
select id as w1_task from qx_ids where wedding = :'w1_wedding'::uuid and kind = 'task' limit 1 \gset

-- ===== A. The fixtures are not vacuous: the founder sees rows in every readable table. =========
select tests.login(:'w1_founder'::uuid);
select format($$select cmp_ok((select count(*)::int from public.%I where %I = %L), '>', 0, %L)$$,
  t.name, t.keycol, :'w1_wedding', 'fixture: W1 founder sees rows in ' || t.name)
from qx_t t where t.sel order by t.name \gexec
:su

-- ===== B. Cross-wedding SELECT: outsider, stranger and family see nothing of W1. =================
select tests.login(:'w2_founder'::uuid);
select format($$select is((select count(*)::int from public.%I where %I = %L), 0, %L)$$,
  t.name, t.keycol, :'w1_wedding', 'member of W2 reads no ' || t.name || ' of W1')
from qx_t t where t.sel order by t.name \gexec
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('select count(*) from public.%I', t.name), 'no SELECT on service table ' || t.name)
from qx_t t where not t.sel order by t.name \gexec
:su
select tests.login(:'stranger'::uuid);
select format($$select is((select count(*)::int from public.%I where %I = %L), 0, %L)$$,
  t.name, t.keycol, :'w1_wedding', 'user with no membership reads no ' || t.name)
from qx_t t where t.sel order by t.name \gexec
:su
select tests.login(:'fam'::uuid);
select format($$select is((select count(*)::int from public.%I where %I = %L), 0, %L)$$,
  t.name, t.keycol, :'w1_wedding', 'family member without permissions reads no ' || t.name)
from qx_t t where t.sel order by t.name \gexec
:su

-- ===== C. Cross-wedding UPDATE (granted column) touches nothing; ungranted tables refuse. ========
select tests.login(:'w2_founder'::uuid);
select format($$select is(tests.qx_rows(%6$L), 0, %5$L)$$,
  t.name, t.upd_col, t.keycol, :'w1_wedding', 'member of W2 updates 0 rows of ' || t.name || ' in W1',
  format('update public.%1$I set %2$I = %2$I where %3$I = %4$L', t.name, t.upd_col, t.keycol, :'w1_wedding'))
from qx_t t where t.upd_col is not null order by t.name \gexec
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('update public.%1$I set %2$I = %2$I where %3$I = %4$L', t.name, t.anycol, t.keycol, :'w1_wedding'),
  'no UPDATE on ' || t.name || ' at all')
from qx_t t where t.upd_col is null order by t.name \gexec
:su
select tests.login(:'fam'::uuid);
select format($$select is(tests.qx_rows(%6$L), 0, %5$L)$$,
  t.name, t.upd_col, t.keycol, :'w1_wedding', 'family member without permissions updates 0 rows of ' || t.name,
  format('update public.%1$I set %2$I = %2$I where %3$I = %4$L', t.name, t.upd_col, t.keycol, :'w1_wedding'))
from qx_t t where t.upd_col is not null order by t.name \gexec
:su

-- ===== D. DELETE: never allowed (own wedding included), except own reactions. ================
select tests.login(:'w2_founder'::uuid);
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('delete from public.%I where %I = %L', t.name, t.keycol, :'w1_wedding'), 'outsider: no DELETE on ' || t.name)
from qx_t t where not t.del order by t.name \gexec
select is(tests.qx_rows(format('delete from public.option_reactions where wedding_id = %L', :'w1_wedding')),
  0, 'outsider deletes 0 reactions of another wedding');
-- soft-delete tables (guests): the outsider's DELETE removes nothing
select format($$select is(tests.qx_rows(%L), 0, %L)$$,
  format('delete from public.%I where %I = %L', t.name, t.keycol, :'w1_wedding'), 'outsider deletes 0 rows of ' || t.name || ' of W1')
from qx_t t where t.del_soft order by t.name \gexec
:su
select tests.login(:'w1_founder'::uuid);
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('delete from public.%I where %I = %L', t.name, t.keycol, :'w1_wedding'), 'own wedding: no hard DELETE on ' || t.name)
from qx_t t where not t.del order by t.name \gexec
-- own wedding, LIVE rows: the policy lets nothing through (hard DELETE only after a soft delete)
select format($$select is(tests.qx_rows(%L), 0, %L)$$,
  format('delete from public.%I where %I = %L', t.name, t.keycol, :'w1_wedding'), 'own wedding: DELETE of live rows of ' || t.name || ' removes nothing')
from qx_t t where t.del_soft order by t.name \gexec
:su

-- ===== E. Cross-wedding INSERT. ================================================================
select tests.login(:'w2_founder'::uuid);
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('insert into public.%1$I (%2$I) values (null)', t.name, t.anycol), 'no INSERT on ' || t.name || ' at all')
from qx_t t where t.ins_sql is null order by t.name \gexec
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format(t.ins_sql, :'w1_wedding', (select i.id from qx_ids i where i.wedding = :'w1_wedding'::uuid and i.kind = t.parent)),
  'member of W2 cannot INSERT into ' || t.name || ' of W1')
from qx_t t where t.ins_sql is not null order by t.name \gexec
:su
select tests.login(:'fam'::uuid);
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format(t.ins_sql, :'w1_wedding', (select i.id from qx_ids i where i.wedding = :'w1_wedding'::uuid and i.kind = t.parent)),
  'family member without permissions cannot INSERT into ' || t.name)
from qx_t t where t.ins_sql is not null order by t.name \gexec
:su
select tests.login(:'w1_founder'::uuid);
-- own wedding, valid parents: the payload is valid (so the refusals above are about the wedding, not the payload)
select format($$select lives_ok(%L, %L)$$,
  format(t.ins_sql, :'w1_wedding', (select i.id from qx_ids i where i.wedding = :'w1_wedding'::uuid and i.kind = t.parent)),
  'sanity: W1 founder CAN insert the same row into ' || t.name || ' of W1')
from qx_t t where t.ins_sql is not null order by t.name \gexec
-- naming another wedding in the row
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format(t.ins_sql, :'w2_wedding', (select i.id from qx_ids i where i.wedding = :'w2_wedding'::uuid and i.kind = t.parent)),
  'W1 founder cannot INSERT into ' || t.name || ' naming wedding W2')
from qx_t t where t.ins_sql is not null order by t.name \gexec
-- child of ANOTHER wedding's parent: composite FK (23503); date_scenarios' own trigger answers first (P0001)
select format($$select throws_ok(%L, %L, null, %L)$$,
  format(t.ins_sql, :'w1_wedding', (select i.id from qx_ids i where i.wedding = :'w2_wedding'::uuid and i.kind = t.parent)),
  case t.name when 'date_scenarios' then 'P0001' else '23503' end,
  t.name || ': a row of W1 cannot hang from a parent of W2')
from qx_t t where t.parent is not null order by t.name \gexec
select throws_ok(
  format($q$update public.date_scenarios set location_option_id = %L where wedding_id = %L$q$,
    (select id from qx_ids where wedding = :'w2_wedding'::uuid and kind = 'option_loc'), :'w1_wedding'),
  'P0001', 'invalid_location', 'a date of W1 cannot link a location option of W2');
:su

-- ===== F. Moving a row to another wedding (wedding_id / id change). ============================
select tests.login(:'w1_founder'::uuid);
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('update public.%1$I set %2$I = %3$L where %2$I = %4$L', t.name, t.keycol, :'w2_wedding', :'w1_wedding'),
  'cannot change ' || t.name || '.' || t.keycol || ' (no column grant: a row never moves between weddings)')
from qx_t t order by t.name \gexec
:su

-- ===== G. Forbidden direct writes inside the OWN wedding (plan 3.1). ===========================
select tests.login(:'w1_founder'::uuid);
-- version and created_by are never writable, on any table that has them and lets users update
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('update public.%I set version = 99 where %I = %L', t.name, t.keycol, :'w1_wedding'), t.name || ': version is not writable')
from qx_t t where t.upd_col is not null and exists (select 1 from pg_attribute a where a.attrelid = ('public.' || t.name)::regclass and a.attname = 'version')
order by t.name \gexec
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('update public.%I set created_by = null where %I = %L', t.name, t.keycol, :'w1_wedding'), t.name || ': created_by is not writable')
from qx_t t where t.upd_col is not null and exists (select 1 from pg_attribute a where a.attrelid = ('public.' || t.name)::regclass and a.attname = 'created_by')
order by t.name \gexec

select throws_ok($$update public.decision_options set status = 'chosen'$$, '42501', null, 'decision_options.status only through choose_option/reopen_decision');
select throws_ok($$update public.decisions set status = 'taken'$$, '42501', null, 'decisions.status only through the RPCs');
select throws_ok($$update public.decisions set chosen_option_id = null$$, '42501', null, 'decisions.chosen_option_id only through the RPCs');
select throws_ok(format($$insert into public.decision_events (decision_id, wedding_id, kind) values (%L, %L, 'note')$$,
  (select id from qx_ids where wedding = :'w1_wedding'::uuid and kind = 'decision'), :'w1_wedding'), '42501', null, 'decision_events: no direct INSERT');
select throws_ok($$update public.decision_events set reason = 'x'$$, '42501', null, 'decision_events: no direct UPDATE');
select throws_ok(format($$insert into public.memberships (wedding_id, user_id, role, partner_slot) values (%L, %L, 'partner', 'B')$$,
  :'w1_wedding', :'stranger'), '42501', null, 'memberships: no direct INSERT (a user cannot add themselves or anyone)');
select throws_ok($$update public.memberships set role = 'planner'$$, '42501', null, 'memberships: no direct UPDATE');
select throws_ok(format($$insert into public.account_events (wedding_id, kind, actor_id) values (%L, 'temp_code_set', %L)$$,
  :'w1_wedding', :'w1_founder'), '42501', null, 'account_events: no forged event');
select throws_ok(format($$insert into public.invitations (wedding_id, email, method) values (%L, 'x@example.test', 'code')$$, :'w1_wedding'),
  '42501', null, 'invitations: no direct INSERT');
select throws_ok($$update public.invitations set accepted_at = now()$$, '42501', null, 'invitations: no direct UPDATE');
select throws_ok($$select token_hash from public.invitations$$, '42501', null, 'invitations.token_hash is not selectable');
select throws_ok($$select * from public.invitations$$, '42501', null, 'select * on invitations is refused (token_hash)');
select throws_ok($$update public.wedding_partners set email = 'someone.else@example.test'$$, '42501', null, 'wedding_partners.email only through update_partner_email/sync_my_email');
select throws_ok(format($$update public.wedding_partners set user_id = %L$$, :'stranger'), '42501', null, 'wedding_partners.user_id only through accept_pending_invitation');
select throws_ok($$update public.weddings set applied_reference_date = '2030-01-01'$$, '42501', null, 'weddings.applied_reference_date only through the reference RPCs');
select throws_ok($$update public.weddings set onboarding_completed_at = now()$$, '42501', null, 'weddings.onboarding_completed_at only through complete_onboarding');
select throws_ok($$update public.weddings set manual_reference_option_id = null$$, '42501', null, 'weddings.manual_reference_option_id only through set_reference_scenario');
select throws_ok($$update public.budget_versions set total_cents = 1$$, '42501', null, 'budget_versions are append-only (no UPDATE)');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'audit_log: no DELETE for users');

-- tasks: system columns (source, template_*, needs_review, completed_*, due_overridden, deleted_by)
select format($$select throws_ok(%L, '42501', null, %L)$$,
  format('update public.tasks set %s where wedding_id = %L', c.assignment, :'w1_wedding'), 'tasks.' || c.col || ' is not directly writable')
from (values ('source', $a$source = 'user'$a$), ('template_key', $a$template_key = 'x'$a$), ('template_version', 'template_version = 9'),
  ('template_offset', $a$template_offset = null$a$), ('needs_review', 'needs_review = true'), ('completed_at', 'completed_at = now()'),
  ('completed_by', 'completed_by = null'), ('due_overridden', 'due_overridden = true'), ('deleted_by', 'deleted_by = null')) as c(col, assignment) \gexec
select throws_ok(format($$insert into public.tasks (wedding_id, title, source) values (%L, 'T', 'template')$$, :'w1_wedding'),
  '42501', null, 'tasks: a user cannot INSERT a template-sourced task');
select throws_ok(format($$insert into public.tasks (wedding_id, title, needs_review) values (%L, 'T', true)$$, :'w1_wedding'),
  '42501', null, 'tasks: a user cannot INSERT needs_review');
select throws_ok(format($$insert into public.decision_options (decision_id, wedding_id, title, status) values (%L, %L, 'T', 'chosen')$$,
  (select id from qx_ids where wedding = :'w1_wedding'::uuid and kind = 'decision'), :'w1_wedding'), '42501', null,
  'decision_options: a user cannot INSERT a status');

-- tasks: the allowed writes and their triggers (due_date without due_overridden is stamped by the DB)
select lives_ok(format($$update public.tasks set due_date = '2031-01-15' where id = %L$$, :'w1_task'), 'tasks.due_date is directly writable');
select is((select due_overridden from public.tasks where id = :'w1_task'::uuid), true, 'tasks: editing due_date stamps due_overridden (the trigger, not the client)');
select lives_ok(format($$update public.tasks set status = 'done' where id = %L$$, :'w1_task'), 'tasks.status is directly writable');
select is((select completed_by from public.tasks where id = :'w1_task'::uuid), :'w1_founder'::uuid, 'tasks: completed_by stamped with the caller by the trigger');
select isnt((select completed_at from public.tasks where id = :'w1_task'::uuid), null, 'tasks: completed_at stamped by the trigger');
select lives_ok(format($$update public.tasks set deleted_at = now() where id = %L$$, :'w1_task'), 'tasks.deleted_at is directly writable (soft delete)');
select is((select deleted_by from public.tasks where id = :'w1_task'::uuid), :'w1_founder'::uuid, 'tasks: deleted_by stamped with the caller by the trigger');

-- reactions: only the caller's own rows
select throws_ok($$update public.option_reactions set user_id = user_id$$, '42501', null, 'option_reactions.user_id is not updatable');
:su
select tests.login(:'w3_founder'::uuid);
select throws_ok(format($$insert into public.option_reactions (option_id, wedding_id, user_id, reaction) values (%L, %L, %L, 'prefer')$$,
  (select id from qx_ids where wedding = :'w3_wedding'::uuid and kind = 'option_free'), :'w3_wedding', :'w3b'), '42501', null,
  'a partner cannot react in the name of the other partner');
select is(tests.qx_rows(format('update public.option_reactions set reaction = ''prefer'' where user_id = %L', :'w3b')),
  0, 'a partner cannot change the other partner''s reaction');
select is(tests.qx_rows(format('delete from public.option_reactions where user_id = %L', :'w3b')),
  0, 'a partner cannot delete the other partner''s reaction');
select is((select count(*)::int from public.user_wedding_state where user_id <> :'w3_founder'::uuid), 0, 'user_wedding_state: only own rows');
:su
select tests.login(:'w3b'::uuid);
select is((select count(*)::int from public.user_wedding_state where user_id = :'w3_founder'::uuid), 0, 'partner B does not read A''s user_wedding_state');
select is((select count(*)::int from public.notification_preferences where user_id = :'w3_founder'::uuid), 0, 'partner B does not read A''s notification_preferences');
select is((select count(*)::int from public.option_reactions where user_id = :'w3_founder'::uuid), 1, 'partner B reads A''s reactions (shared decisions)');
:su

-- ===== H. A family member (no permissions) cannot use the partner RPCs either. ===============
select tests.login(:'fam'::uuid);
select throws_ok($$select public.create_invitation('qx.x@example.test', 'code')$$, null, null, 'family: create_invitation refused');
select throws_ok($$select public.upsert_partner_b('qx.x@example.test')$$, null, null, 'family: upsert_partner_b refused');
select throws_ok(format($$select public.complete_onboarding()$$), null, null, 'family: complete_onboarding refused');
select is((public.authorize_account_op('set_temp_code', 'B', null))->>'error', 'not_partner', 'family: authorize_account_op answers not_partner (no target returned)');
select is((public.authorize_account_op('change_own_code'))->>'allowed', 'false', 'family: cannot even authorize an own code change');
:su
select is((select count(*)::int from public.account_events where actor_id = :'fam'::uuid), 0, 'family: no account event was written');

-- ===== I. Append-only tables also stop the secret key (service_role) and the owner. ============
select tests.login_service();
select throws_ok($$update public.decision_events set reason = 'x'$$, null, null, 'service key: decision_events UPDATE blocked');
select throws_ok($$delete from public.decision_events$$, null, null, 'service key: decision_events DELETE blocked');
select throws_ok($$update public.budget_versions set total_cents = 2$$, null, null, 'service key: budget_versions UPDATE blocked');
select throws_ok($$delete from public.budget_versions$$, null, null, 'service key: budget_versions DELETE blocked');
select throws_ok($$update public.audit_log set op = 'X'$$, null, null, 'service key: audit_log UPDATE blocked');
select throws_ok($$delete from public.audit_log$$, null, null, 'service key: audit_log DELETE blocked');
select throws_ok($$update public.account_events set kind = 'code_changed'$$, null, null, 'service key: account_events UPDATE blocked');
select throws_ok($$delete from public.account_events$$, null, null, 'service key: account_events DELETE blocked');
:su

-- ===== J. token_hash never reaches audit_log. ===================================================
select cmp_ok((select count(*)::int from public.audit_log where table_name = 'invitations'), '>', 0, 'invitations were audited (not vacuous)');
select is((select count(*)::int from public.audit_log
  where table_name = 'invitations' and (old_data::text || new_data::text) ~* 'token_hash'), 0, 'audit_log never carries the token_hash key');
select is((select count(*)::int from public.audit_log
  where (old_data::text || new_data::text) like '%' || repeat('ab', 32) || '%'), 0, 'audit_log never carries the token hash value');

select * from finish();
rollback;
