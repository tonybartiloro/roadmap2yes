-- Golden seed for the RSVP rules (FEAT-2026-026 T0). Taken on `main` BEFORE migration M1.
-- Run by tests/acceptance/rsvp.golden.test.ts inside ONE transaction that is rolled back, so it can be
-- replayed any number of times; fixed ids and fixed dates, fake names only.
--
-- Ids: wedding 0001/0002 · guests 1xx (W1) 6xx (W2) · groups 2xx · links 3xx · gift items 4xx · reservations 5xx.
-- Every id is 00000000-0000-4000-8000-000000000NNN.
--
-- W1 (Jolanda e Tito): date taken 2027-06-20 (the links expire on 2028-06-20, FEAT-2026-039), deadline 2027-05-15, gifts on.
-- W2: no date, no place, no deadline, the gift list switched off.
--
-- Link  Target                                   What it shows
-- L01   G1 Famiglia Bianchi (together)            group link, shared, answers, order by created_at, infant, child,
--                                                 person added after sharing, a deleted member, gifts (mine)
-- L02   Marta Neri (G2 separate)                  personal link of a "separate" group, gifts (mine)
-- L03   Paolo Neri (G2 separate)                  personal link, gift list without "mine"
-- L04   G2 Amici (separate)                       group link of a "separate" group: covers nobody
-- L05   Anna Bianchi (G1 together)                personal link of a "together" group: covers nobody
-- L06   G3 Colleghi (together, all party-only)    party-only group
-- L07   G4 Mista (together, mixed)                party-only and not
-- L08   G5 Gruppo eliminato (soft deleted)        group link of a deleted group: covers nobody
-- L09   Anna Viola (G5 deleted)                   personal link of a person of a deleted group: works
-- L10   Luca Viola (G5 deleted)                   REVOKED, rotated into L11
-- L11   Luca Viola                                the rotated link: works
-- L12   Marta Rosa (no group)                     person without a group
-- L13   Paolo Rosa (no group, party-only)         person without a group, party-only
-- L14   Sofia Blu (no group, deleted person)      covers nobody
-- L15   spouse A                                  covers nobody (spouses answer by themselves)
-- L16   G1 Famiglia Bianchi                       REVOKED older group link
-- L17   Nina Bianchi (G1 together, infant)        personal link of an infant in a "together" group: covers nobody
-- L21   W2 group (together)                       gifts switched off
-- L22   W2 person without a group                 empty deadline/date/place
-- Unknown and null tokens are asked by the test (neutral answer).

set local session_replication_role = 'origin';
-- jsonb prints timestamps in the session zone: pin it (PostgREST answers in UTC).
set local timezone = 'UTC';

create temp table golden_link (id uuid primary key, label text not null, wedding uuid not null, token text not null);
create temp table golden_now (label text primary key, ts timestamptz not null, ord integer not null);
insert into golden_now (label, ts, ord) values
  ('open',                   '2027-05-01T10:00:00Z', 1),
  ('deadline_last_second',   '2027-05-15T21:59:59Z', 2),
  ('deadline_passed',        '2027-05-15T22:00:00Z', 3),
  ('closed',                 '2027-06-01T10:00:00Z', 4),
  ('expiry_last_second',     '2028-06-20T21:59:59Z', 5),
  ('expired',                '2028-06-20T22:00:00Z', 6);

-- ---------------------------------------------------------------------------------------------
-- Weddings (the trigger adds the wedding-party table and the two spouses, with random ids)
-- ---------------------------------------------------------------------------------------------
insert into public.weddings (id, theme_id) values
  ('00000000-0000-4000-8000-000000000001', 'giardino'),
  ('00000000-0000-4000-8000-000000000002', 'nero-oro');
insert into public.wedding_partners (wedding_id, slot, first_name, last_name, email) values
  ('00000000-0000-4000-8000-000000000001', 'A', 'Jolanda', 'Esempio', 'jolanda@example.test'),
  ('00000000-0000-4000-8000-000000000001', 'B', 'Tito', 'Prova', 'tito@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'A', 'Jolanda', 'Esempio', 'jolanda2@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'B', 'Tito', 'Prova', 'tito2@example.test');

-- Date taken (2027-06-20) and place taken, W1 only. The decision tables have heavy triggers that are not
-- the subject here, so they are bypassed while the rows go in.
set local session_replication_role = 'replica';
insert into public.decisions (id, wedding_id, key, type, question, status) values
  ('00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000001', 'date', 'date', 'Quando?', 'open'),
  ('00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000001', 'location', 'location', 'Dove?', 'open');
insert into public.decision_options (id, decision_id, wedding_id, title, comune, status) values
  ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000001', '20 giugno 2027', null, 'chosen'),
  ('00000000-0000-4000-8000-000000000b02', '00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000001', 'Villa Esempio', 'Esempiopoli', 'chosen');
insert into public.date_scenarios (id, option_id, wedding_id, kind, date_from) values
  ('00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000001', 'fixed', '2027-06-20');
update public.decisions set status = 'taken', chosen_option_id = '00000000-0000-4000-8000-000000000b01', chosen_at = '2027-01-05T10:00:00Z'
  where id = '00000000-0000-4000-8000-000000000a01';
update public.decisions set status = 'taken', chosen_option_id = '00000000-0000-4000-8000-000000000b02', chosen_at = '2027-01-05T10:00:00Z'
  where id = '00000000-0000-4000-8000-000000000a02';
set local session_replication_role = 'origin';

insert into public.rsvp_settings (wedding_id, responses_until) values ('00000000-0000-4000-8000-000000000001', '2027-05-15');
insert into public.gift_settings (wedding_id, visible) values ('00000000-0000-4000-8000-000000000002', false);

-- ---------------------------------------------------------------------------------------------
-- Groups (G5 is soft deleted at the end, once its members are in)
-- ---------------------------------------------------------------------------------------------
insert into public.guest_groups (id, wedding_id, name, rsvp_mode) values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'Famiglia Bianchi', 'together'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'Amici', 'separate'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'Colleghi', 'together'),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000001', 'Mista', 'together'),
  ('00000000-0000-4000-8000-000000000205', '00000000-0000-4000-8000-000000000001', 'Gruppo eliminato', 'together'),
  ('00000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-000000000002', 'Famiglia Verdi', 'together');

-- ---------------------------------------------------------------------------------------------
-- Guests (created_at is explicit: the page orders by created_at, id)
-- ---------------------------------------------------------------------------------------------
insert into public.guests (id, wedding_id, first_name, last_name, category, group_id, party_only, email, created_at) values
  -- G1 together: Luca was created BEFORE Anna; Nina (infant) and Leo (child); Paolo deleted; Sofia added after sharing
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 'Luca',  'Bianchi', 'adult',  '00000000-0000-4000-8000-000000000201', false, 'luca.bianchi@example.test', '2027-01-10T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'Anna',  'Bianchi', 'adult',  '00000000-0000-4000-8000-000000000201', false, 'anna.bianchi@example.test', '2027-01-10T09:00:01Z'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001', 'Leo',   'Bianchi', 'child',  '00000000-0000-4000-8000-000000000201', false, null, '2027-01-10T09:00:02Z'),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000001', 'Nina',  'Bianchi', 'infant', '00000000-0000-4000-8000-000000000201', false, null, '2027-01-10T09:00:03Z'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000001', 'Paolo', 'Bianchi', 'adult',  '00000000-0000-4000-8000-000000000201', false, null, '2027-01-10T09:00:04Z'),
  ('00000000-0000-4000-8000-000000000118', '00000000-0000-4000-8000-000000000001', 'Sofia', 'Bianchi', 'adult',  '00000000-0000-4000-8000-000000000201', false, null, '2027-04-01T09:00:00Z'),
  -- G2 separate
  ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000001', 'Marta', 'Neri',    'adult',  '00000000-0000-4000-8000-000000000202', false, 'marta.neri@example.test', '2027-01-11T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-000000000001', 'Paolo', 'Neri',    'adult',  '00000000-0000-4000-8000-000000000202', false, null, '2027-01-11T09:00:01Z'),
  -- G3 together, all party-only
  ('00000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-000000000001', 'Sofia', 'Verdi',   'adult',  '00000000-0000-4000-8000-000000000203', true,  null, '2027-01-12T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000109', '00000000-0000-4000-8000-000000000001', 'Luca',  'Verdi',   'adult',  '00000000-0000-4000-8000-000000000203', true,  null, '2027-01-12T09:00:01Z'),
  -- G4 together, mixed
  ('00000000-0000-4000-8000-000000000110', '00000000-0000-4000-8000-000000000001', 'Marta', 'Gialli',  'adult',  '00000000-0000-4000-8000-000000000204', false, null, '2027-01-13T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000001', 'Sofia', 'Gialli',  'adult',  '00000000-0000-4000-8000-000000000204', true,  null, '2027-01-13T09:00:01Z'),
  ('00000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000001', 'Leo',   'Gialli',  'child',  '00000000-0000-4000-8000-000000000204', false, null, '2027-01-13T09:00:02Z'),
  -- G5 (deleted at the end)
  ('00000000-0000-4000-8000-000000000113', '00000000-0000-4000-8000-000000000001', 'Anna',  'Viola',   'adult',  '00000000-0000-4000-8000-000000000205', false, null, '2027-01-14T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000114', '00000000-0000-4000-8000-000000000001', 'Luca',  'Viola',   'adult',  '00000000-0000-4000-8000-000000000205', false, null, '2027-01-14T09:00:01Z'),
  -- no group
  ('00000000-0000-4000-8000-000000000115', '00000000-0000-4000-8000-000000000001', 'Marta', 'Rosa',    'adult',  null, false, null, '2027-01-15T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000116', '00000000-0000-4000-8000-000000000001', 'Paolo', 'Rosa',    'adult',  null, true,  null, '2027-01-15T09:00:01Z'),
  ('00000000-0000-4000-8000-000000000117', '00000000-0000-4000-8000-000000000001', 'Sofia', 'Blu',     'adult',  null, false, null, '2027-01-15T09:00:02Z'),
  -- W2
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000002', 'Anna',  'Verdi',   'adult',  '00000000-0000-4000-8000-000000000206', false, null, '2027-01-10T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000602', '00000000-0000-4000-8000-000000000002', 'Leo',   'Verdi',   'child',  '00000000-0000-4000-8000-000000000206', false, null, '2027-01-10T09:00:01Z'),
  ('00000000-0000-4000-8000-000000000603', '00000000-0000-4000-8000-000000000002', 'Nina',  'Verdi',   'infant', '00000000-0000-4000-8000-000000000206', false, null, '2027-01-10T09:00:02Z'),
  ('00000000-0000-4000-8000-000000000604', '00000000-0000-4000-8000-000000000002', 'Marta', 'Grigi',   'adult',  null, false, null, '2027-01-11T09:00:00Z');

-- Soft deletes: a member of G1, a person without a group, and the whole G5 (its members stay, pointing at it).
update public.guests set deleted_at = '2027-03-01T09:00:00Z' where id in
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000117');
update public.guest_groups set deleted_at = '2027-03-01T09:00:00Z' where id = '00000000-0000-4000-8000-000000000205';

-- ---------------------------------------------------------------------------------------------
-- Links (label, target, revoked?, shared?)
-- ---------------------------------------------------------------------------------------------
insert into golden_link (id, label, wedding, token) values
  ('00000000-0000-4000-8000-000000000301', 'L01', '00000000-0000-4000-8000-000000000001', 'golden-L01'),
  ('00000000-0000-4000-8000-000000000302', 'L02', '00000000-0000-4000-8000-000000000001', 'golden-L02'),
  ('00000000-0000-4000-8000-000000000303', 'L03', '00000000-0000-4000-8000-000000000001', 'golden-L03'),
  ('00000000-0000-4000-8000-000000000304', 'L04', '00000000-0000-4000-8000-000000000001', 'golden-L04'),
  ('00000000-0000-4000-8000-000000000305', 'L05', '00000000-0000-4000-8000-000000000001', 'golden-L05'),
  ('00000000-0000-4000-8000-000000000306', 'L06', '00000000-0000-4000-8000-000000000001', 'golden-L06'),
  ('00000000-0000-4000-8000-000000000307', 'L07', '00000000-0000-4000-8000-000000000001', 'golden-L07'),
  ('00000000-0000-4000-8000-000000000308', 'L08', '00000000-0000-4000-8000-000000000001', 'golden-L08'),
  ('00000000-0000-4000-8000-000000000309', 'L09', '00000000-0000-4000-8000-000000000001', 'golden-L09'),
  ('00000000-0000-4000-8000-000000000310', 'L10', '00000000-0000-4000-8000-000000000001', 'golden-L10'),
  ('00000000-0000-4000-8000-000000000311', 'L11', '00000000-0000-4000-8000-000000000001', 'golden-L11'),
  ('00000000-0000-4000-8000-000000000312', 'L12', '00000000-0000-4000-8000-000000000001', 'golden-L12'),
  ('00000000-0000-4000-8000-000000000313', 'L13', '00000000-0000-4000-8000-000000000001', 'golden-L13'),
  ('00000000-0000-4000-8000-000000000314', 'L14', '00000000-0000-4000-8000-000000000001', 'golden-L14'),
  ('00000000-0000-4000-8000-000000000315', 'L15', '00000000-0000-4000-8000-000000000001', 'golden-L15'),
  ('00000000-0000-4000-8000-000000000316', 'L16', '00000000-0000-4000-8000-000000000001', 'golden-L16'),
  ('00000000-0000-4000-8000-000000000317', 'L17', '00000000-0000-4000-8000-000000000001', 'golden-L17'),
  ('00000000-0000-4000-8000-000000000321', 'L21', '00000000-0000-4000-8000-000000000002', 'golden-L21'),
  ('00000000-0000-4000-8000-000000000322', 'L22', '00000000-0000-4000-8000-000000000002', 'golden-L22');

insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash, revoked_at, shared_at, created_at)
select l.id, l.wedding, t.group_id, t.guest_id, extensions.digest(l.token, 'sha256'), t.revoked_at, t.shared_at, '2027-02-01T09:00:00Z'
from golden_link l
join (values
  ('L01', '00000000-0000-4000-8000-000000000201'::uuid, null::uuid, null::timestamptz, '2027-03-15T09:00:00Z'::timestamptz),
  ('L02', null, '00000000-0000-4000-8000-000000000106'::uuid, null, '2027-03-15T09:00:00Z'),
  ('L03', null, '00000000-0000-4000-8000-000000000107', null, null),
  ('L04', '00000000-0000-4000-8000-000000000202', null, null, null),
  ('L05', null, '00000000-0000-4000-8000-000000000101', null, null),
  ('L06', '00000000-0000-4000-8000-000000000203', null, null, '2027-03-15T09:00:00Z'),
  ('L07', '00000000-0000-4000-8000-000000000204', null, null, null),
  ('L08', '00000000-0000-4000-8000-000000000205', null, null, null),
  ('L09', null, '00000000-0000-4000-8000-000000000113', null, null),
  ('L10', null, '00000000-0000-4000-8000-000000000114', '2027-03-20T09:00:00Z', '2027-03-15T09:00:00Z'),
  ('L11', null, '00000000-0000-4000-8000-000000000114', null, null),
  ('L12', null, '00000000-0000-4000-8000-000000000115', null, '2027-03-15T09:00:00Z'),
  ('L13', null, '00000000-0000-4000-8000-000000000116', null, null),
  ('L14', null, '00000000-0000-4000-8000-000000000117', null, null),
  ('L16', '00000000-0000-4000-8000-000000000201', null, '2027-02-20T09:00:00Z', '2027-02-10T09:00:00Z'),
  ('L17', null, '00000000-0000-4000-8000-000000000104', null, null),
  ('L21', '00000000-0000-4000-8000-000000000206', null, null, null),
  ('L22', null, '00000000-0000-4000-8000-000000000604', null, null)
) as t (label, group_id, guest_id, revoked_at, shared_at) on t.label = l.label;
-- L15: the spouse A of W1 (its id is random)
insert into public.rsvp_links (id, wedding_id, guest_id, token_hash, created_at)
select l.id, l.wedding, g.id, extensions.digest(l.token, 'sha256'), '2027-02-01T09:00:00Z'
from golden_link l
join public.guests g on g.wedding_id = l.wedding and g.spouse = 'A'
where l.label = 'L15';

-- Snapshot taken when L01 was shared: Sofia Bianchi (added later) is not in it.
insert into public.rsvp_link_people (link_id, guest_id, wedding_id)
select '00000000-0000-4000-8000-000000000301', g, '00000000-0000-4000-8000-000000000001'
from unnest(array[
  '00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102',
  '00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000104',
  '00000000-0000-4000-8000-000000000105']::uuid[]) g;

-- ---------------------------------------------------------------------------------------------
-- Answers (answered_at is stamped with now() on insert: set to a fixed value afterwards)
-- ---------------------------------------------------------------------------------------------
insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note) values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'yes', '{vegetarian,lactose_free}', 'niente noci'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 'no',  '{}', null),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001', 'yes', '{}', 'seggiolone'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000001', 'yes', '{}', null),
  ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000001', 'yes', '{vegan}', null),
  ('00000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-000000000001', 'yes', '{gluten_free}', null),
  ('00000000-0000-4000-8000-000000000115', '00000000-0000-4000-8000-000000000001', 'no',  '{}', null),
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000002', 'yes', '{}', null);
update public.rsvp_responses set answered_at = '2027-04-10T08:00:00Z'::timestamptz +(substr(id::text, 33, 4)::integer || ' minutes')::interval
  where id::text like '00000000-0000-4000-8000-%';  -- not the spouses (random ids, always "yes", not rewritable)

-- ---------------------------------------------------------------------------------------------
-- Gifts (created_at explicit: the list is ordered by created_at, id)
-- ---------------------------------------------------------------------------------------------
insert into public.gift_items (id, wedding_id, kind, name, url, amount_cents, promised, promised_by, created_at) values
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000001', 'item', 'Set di bicchieri',  'https://shop.example.test/bicchieri', 8000,  false, null, '2027-02-02T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000001', 'item', 'Macchina del caffe', null, 12000, true, 'Zia Prova', '2027-02-02T09:00:01Z'),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000001', 'item', 'Cesto di vini',      null, 3000,  false, null, '2027-02-02T09:00:02Z'),
  ('00000000-0000-4000-8000-000000000404', '00000000-0000-4000-8000-000000000001', 'item', 'Articolo tolto',     null, 1000,  false, null, '2027-02-02T09:00:03Z'),
  ('00000000-0000-4000-8000-000000000405', '00000000-0000-4000-8000-000000000001', 'fund', 'Viaggio di nozze',   null, null,  false, null, '2027-02-02T09:00:04Z'),
  ('00000000-0000-4000-8000-000000000406', '00000000-0000-4000-8000-000000000001', 'item', 'Lampada',            null, 5000,  false, null, '2027-02-02T09:00:05Z'),
  ('00000000-0000-4000-8000-000000000407', '00000000-0000-4000-8000-000000000001', 'item', 'Piatti',             null, 9000,  false, null, '2027-02-02T09:00:06Z'),
  ('00000000-0000-4000-8000-000000000408', '00000000-0000-4000-8000-000000000002', 'item', 'Vaso',              null, 2000,  false, null, '2027-02-02T09:00:00Z');
update public.gift_items set deleted_at = '2027-03-02T09:00:00Z' where id = '00000000-0000-4000-8000-000000000404';
insert into public.gifts_received (id, wedding_id, item_id, giver, received_on)
values ('00000000-0000-4000-8000-000000000451', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000407', 'Zio Prova', '2027-03-10');
insert into public.gift_reservations (id, wedding_id, item_id, kind, group_id, guest_id) values
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000401', 'item', '00000000-0000-4000-8000-000000000201', null),
  ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000403', 'item', null, '00000000-0000-4000-8000-000000000106'),
  ('00000000-0000-4000-8000-000000000503', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000405', 'fund', '00000000-0000-4000-8000-000000000201', null),
  ('00000000-0000-4000-8000-000000000504', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000405', 'fund', null, '00000000-0000-4000-8000-000000000107');
