-- One-off R-06 (FEAT-2026-010, T16): turn two EXISTING guest rows of an EXISTING wedding into the spouses.
--
-- NOT an app feature. Production only, by hand, only after `migrate` is green and only with the
-- developer's explicit OK at that moment. Needs a role that can run private.admin_* (postgres/service).
-- The repo is public: this file holds NO names, uuids or emails. Ids go in as psql variables.
--
-- Use ONE interactive psql session (the transaction of MARK must stay open until VERIFY and the
-- commit). Each section runs on its own with `\set section <name>` then `\i sposi.sql`:
--
--   \set section lookup                       -- read only
--   \set wedding   '<wedding uuid>'  \set guest_a '<uuid>'  \set guest_b '<uuid>'   -- from the lookup
--   \set section mark                         -- opens a transaction, does NOT commit
--   \set section verify                       -- same session; every column must be true
--   commit;   (only if all true)   or   rollback;
--   Save both `previous` values (printed by MARK) in a local file OUTSIDE the repo.
--   \set previous_a '<json>'  \set previous_b '<json>'  \set section undo      -- if ever needed

\if :{?section} \else \set section none \endif

-- ============================================================================================
-- 1. LOOKUP (read only). Pick the two ids; slot A / slot B are the partners of Opzioni.
-- ============================================================================================
select :'section' = 'lookup' as run_lookup \gset
\if :run_lookup
  \echo '--- weddings with no spouse yet, and the partner names of Opzioni'
  select w.id as wedding, p.slot,
         nullif(btrim(coalesce(p.first_name, '')), '') is not null as first_name_ok,
         (nullif(btrim(coalesce(p.first_name, '')), '') is null) as "STOP_first_name_empty",
         p.first_name, p.last_name
  from public.weddings w
  join public.wedding_partners p on p.wedding_id = w.id
  where not exists (select 1 from public.guests g where g.wedding_id = w.id and g.spouse is not null)
  order by w.id, p.slot;
  \echo '--- live people per wedding with no spouse yet (the count VERIFY must find unchanged)'
  select w.id as wedding, count(g.id) filter (where g.deleted_at is null) as live_people
  from public.weddings w left join public.guests g on g.wedding_id = w.id
  where not exists (select 1 from public.guests s where s.wedding_id = w.id and s.spouse is not null)
  group by w.id order by w.id;
  \echo '--- candidate live guests of the weddings with no spouse yet'
  select g.wedding_id, g.id as guest_id, g.first_name, g.last_name, gg.name as grp, r.status as answer,
         t.name as tbl, g.seat,
         exists (select 1 from public.rsvp_links l where l.guest_id = g.id and l.revoked_at is null) as personal_link
  from public.guests g
  left join public.guest_groups gg on gg.id = g.group_id
  left join public.guest_tables t on t.id = g.table_id
  left join public.rsvp_responses r on r.id = g.id
  where g.deleted_at is null and g.spouse is null
    and not exists (select 1 from public.guests s where s.wedding_id = g.wedding_id and s.spouse is not null)
  order by g.wedding_id, g.first_name, g.last_name;
\endif

-- ============================================================================================
-- 2. MARK. Needs :wedding :guest_a :guest_b. Opens a transaction and leaves it OPEN.
--    Stops BEFORE `begin` (prints STOP, marks nothing) if a partner name is empty, the two ids
--    are equal, or the wedding already has a spouse. Do not go on to VERIFY after a STOP.
-- ============================================================================================
select :'section' = 'mark' as run_mark \gset
\if :run_mark
  select (select count(*) = 2 from public.wedding_partners p
          where p.wedding_id = :'wedding'::uuid
            and nullif(btrim(coalesce(p.first_name, '')), '') is not null)
         and :'guest_a'::uuid <> :'guest_b'::uuid
         and not exists (select 1 from public.guests g where g.wedding_id = :'wedding'::uuid and g.spouse is not null)
         as inputs_ok \gset
  \if :inputs_ok
  \else
    \echo 'STOP: a partner name in Opzioni is empty, or the ids are equal, or the wedding already has spouses.'
    \quit
  \endif
  begin;
  select count(*) as live_before from public.guests where wedding_id = :'wedding'::uuid and deleted_at is null \gset
  \echo 'live people before:' :live_before
  select private.admin_mark_spouse(:'guest_a'::uuid, 'A', :'wedding'::uuid)::text as previous_a \gset
  select private.admin_mark_spouse(:'guest_b'::uuid, 'B', :'wedding'::uuid)::text as previous_b \gset
  \echo 'SAVE OUTSIDE THE REPO (needed by UNDO):'
  \echo 'previous_a =' :previous_a
  \echo 'previous_b =' :previous_b
  \echo 'Transaction still OPEN: run VERIFY, then commit only if every column is true, else rollback.'
\endif

-- ============================================================================================
-- 3. VERIFY. Same session and transaction as MARK, before commit. Every column must be true.
--    (rsvp_status itself needs a logged-in user; its resend list excludes spouses by construction,
--    and the "no cover" check below is what makes them "to resend" otherwise.)
-- ============================================================================================
select :'section' = 'verify' as run_verify \gset
\if :run_verify
  with s as (select * from public.guests where wedding_id = :'wedding'::uuid and spouse is not null),
       party as (select id from public.guest_tables where wedding_id = :'wedding'::uuid and spouses)
  select
    (select count(*) = 2 and count(distinct spouse) = 2 from s)                              as two_spouses,
    (select count(*) = 2 from s where deleted_at is null and category = 'adult')            as two_live_adults,
    (select count(*) = 1 from s, party where s.spouse = 'A' and s.seat = 1 and s.table_id = party.id)
      and (select count(*) = 1 from s, party where s.spouse = 'B' and s.seat = 2 and s.table_id = party.id) as seats_1_2,
    (select count(*) = 2 from s join public.rsvp_responses r on r.id = s.id where r.status = 'yes') as answers_yes,
    not exists (select 1 from public.rsvp_links l join s on s.id = l.guest_id where l.revoked_at is null) as no_active_link,
    not exists (select 1 from private.rsvp_cover(:'wedding'::uuid) c join s on s.id = c.guest_id) as no_cover_nothing_to_send,
    (select count(*) from public.guests where wedding_id = :'wedding'::uuid and deleted_at is null) = :live_before as live_total_unchanged;
  \echo 'All true -> commit;   anything false -> rollback;'
\endif

-- ============================================================================================
-- 4. UNDO. Needs :wedding :previous_a :previous_b (the values saved at MARK). Own transaction.
-- ============================================================================================
select :'section' = 'undo' as run_undo \gset
\if :run_undo
  begin;
  select private.admin_unmark_spouse(:'previous_a'::jsonb, :'wedding'::uuid) as undo_a;
  select private.admin_unmark_spouse(:'previous_b'::jsonb, :'wedding'::uuid) as undo_b;
  select (select count(*) = 0 from public.guests where wedding_id = :'wedding'::uuid and spouse is not null) as no_spouse_left,
         (select count(*) from public.guests where wedding_id = :'wedding'::uuid and deleted_at is null) as live_people_now;
  \echo 'no_spouse_left must be true and live_people_now equal to the lookup -> commit; else rollback;'
\endif
