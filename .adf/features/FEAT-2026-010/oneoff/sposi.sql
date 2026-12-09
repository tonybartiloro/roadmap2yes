-- One-off R-06 (FEAT-2026-010, T16): turn two EXISTING guest rows of an EXISTING wedding into the spouses.
--
-- NOT an app feature. Production only, by hand, only after `migrate` is green and only with the
-- developer's explicit OK at that moment. Runs through the Supabase MCP `execute_sql` tool (as a role
-- that can call private.admin_*). The repo is public: this file holds NO names, uuids or emails.
--
-- Three standalone blocks, each ONE `execute_sql` call. No psql, no open transaction between calls:
-- a block is one batch, so it commits only if it reaches its end (any failed check RAISES and
-- rolls back everything). Replace the markers before running, e.g. '<<WEDDING>>' with '5d1c...' (keep
-- the quotes). An unreplaced marker fails with an invalid-input error before anything is written.
--
--   1. LOOKUP (read only)      -> pick the wedding and the two guest ids
--   2. MARK + VERIFY (atomic)  -> returns both `previous` values: SAVE THEM in a local file OUTSIDE
--                                 the repo BEFORE doing anything else
--   3. UNDO (atomic, idempotent) -> pastes those two `previous` values back


-- ============================================================================================
-- 1. LOOKUP (read only). Run as is. Look at "STOP_*" first: if a partner first name is empty, stop.
-- ============================================================================================
select w.id as wedding,
       pa.first_name as partner_a, pb.first_name as partner_b,
       (nullif(btrim(coalesce(pa.first_name, '')), '') is null
        or nullif(btrim(coalesce(pb.first_name, '')), '') is null) as "STOP_partner_name_empty",
       (select count(*) from public.guests g where g.wedding_id = w.id and g.deleted_at is null) as live_people
from public.weddings w
left join public.wedding_partners pa on pa.wedding_id = w.id and pa.slot = 'A'
left join public.wedding_partners pb on pb.wedding_id = w.id and pb.slot = 'B'
where not exists (select 1 from public.guests s where s.wedding_id = w.id and s.spouse is not null)
order by w.id;

-- Candidate live guests of those weddings. matches_partner = the slot whose Opzioni first name equals
-- the guest's first name (case-insensitive): a suggestion, the developer confirms the two ids.
select g.wedding_id, g.id as guest_id, g.first_name, g.last_name,
       case when lower(btrim(g.first_name)) = lower(btrim(pa.first_name)) then 'A'
            when lower(btrim(g.first_name)) = lower(btrim(pb.first_name)) then 'B' end as matches_partner,
       gg.name as grp, r.status as answer, t.name as tbl, g.seat,
       exists (select 1 from public.rsvp_links l where l.guest_id = g.id and l.revoked_at is null) as personal_link
from public.guests g
left join public.wedding_partners pa on pa.wedding_id = g.wedding_id and pa.slot = 'A'
left join public.wedding_partners pb on pb.wedding_id = g.wedding_id and pb.slot = 'B'
left join public.guest_groups gg on gg.id = g.group_id
left join public.guest_tables t on t.id = g.table_id
left join public.rsvp_responses r on r.id = g.id
where g.deleted_at is null and g.spouse is null
  and not exists (select 1 from public.guests s where s.wedding_id = g.wedding_id and s.spouse is not null)
order by g.wedding_id, matches_partner nulls last, g.first_name, g.last_name;


-- ============================================================================================
-- 2. MARK + VERIFY (atomic). Replace the three markers. Guards, then admin_mark_spouse for A and B,
--    then every check; any false check or guard raises and nothing is kept. The last SELECT returns
--    ONE row: previous_a, previous_b (SAVE OUTSIDE THE REPO) and the summary.
--    Guard "name": guest A's first name must equal partner A's, guest B's partner B's (trim, case-
--    insensitive). If a nickname makes it fail, the operator decides with the developer and edits
--    that one condition by hand.
-- ============================================================================================
create temp table t16_result (info jsonb) on commit drop;

do $$
declare
  w   uuid := '<<WEDDING>>'::uuid;
  ga  uuid := '<<GUEST_A>>'::uuid;
  gb  uuid := '<<GUEST_B>>'::uuid;
  pa  text; pb text; fa text; fb text;
  live_before integer; live_after integer;
  party uuid; prev_a jsonb; prev_b jsonb;
  c record;
begin
  select first_name into pa from public.wedding_partners where wedding_id = w and slot = 'A';
  select first_name into pb from public.wedding_partners where wedding_id = w and slot = 'B';
  if nullif(btrim(coalesce(pa, '')), '') is null or nullif(btrim(coalesce(pb, '')), '') is null then
    raise exception 'STOP: a partner first name in Opzioni is empty (or the wedding is unknown)';
  end if;
  if ga = gb then raise exception 'STOP: guest A and guest B are the same id'; end if;
  if exists (select 1 from public.guests where wedding_id = w and spouse is not null) then
    raise exception 'STOP: the wedding already has spouses';
  end if;
  select first_name into fa from public.guests where id = ga and wedding_id = w and deleted_at is null;
  if not found then raise exception 'STOP: guest A is not a live guest of this wedding'; end if;
  select first_name into fb from public.guests where id = gb and wedding_id = w and deleted_at is null;
  if not found then raise exception 'STOP: guest B is not a live guest of this wedding'; end if;
  if lower(btrim(fa)) <> lower(btrim(pa)) or lower(btrim(fb)) <> lower(btrim(pb)) then
    raise exception 'STOP: first names do not match the partners (swapped A/B or a nickname)';
  end if;

  select count(*) into live_before from public.guests where wedding_id = w and deleted_at is null;
  prev_a := private.admin_mark_spouse(ga, 'A', w);
  prev_b := private.admin_mark_spouse(gb, 'B', w);
  if prev_a ? 'unchanged' or prev_b ? 'unchanged' then raise exception 'STOP: unexpected "unchanged"'; end if;

  select id into party from public.guest_tables where wedding_id = w and spouses;
  select count(*) into live_after from public.guests where wedding_id = w and deleted_at is null;

  for c in
    with s as (select * from public.guests where wedding_id = w and spouse is not null)
    select * from (values
      ('two_spouses_A_and_B', (select count(*) = 2 and count(distinct spouse) = 2 from s)),
      ('two_live_adults',     (select count(*) = 2 from s where deleted_at is null and category = 'adult')),
      ('same_two_guests',     (select count(*) = 2 from s where id in (ga, gb))),
      ('seats_1_2_at_party_table',
         (select count(*) = 2 from s where table_id = party and ((spouse = 'A' and seat = 1) or (spouse = 'B' and seat = 2)))),
      ('answers_yes',
         (select count(*) = 2 from s join public.rsvp_responses r on r.id = s.id where r.status = 'yes')),
      ('no_active_link',
         not exists (select 1 from public.rsvp_links l join s on s.id = l.guest_id where l.revoked_at is null)),
      ('live_total_unchanged', live_after = live_before)
    ) v(name, ok)
  loop
    if c.ok is not true then raise exception 'VERIFY FAILED: % (nothing was kept)', c.name; end if;
  end loop;

  insert into t16_result
  select jsonb_build_object(
    'previous_a', prev_a, 'previous_b', prev_b,
    'summary', (select jsonb_agg(jsonb_build_object('slot', spouse, 'first_name', first_name, 'seat', seat) order by spouse)
                from public.guests where wedding_id = w and spouse is not null),
    'live_before', live_before, 'live_after', live_after, 'all_checks_passed', true);
end
$$;

select jsonb_pretty(info) as result_save_previous_outside_the_repo from t16_result;


-- ============================================================================================
-- 3. UNDO (atomic, idempotent). Paste the wedding and the two `previous` saved at MARK (the JSON
--    objects, inside the quotes). A second run changes nothing. Returns one row with what each call did.
-- ============================================================================================
create temp table t16_undo (info jsonb) on commit drop;

do $$
declare
  w   uuid  := '<<WEDDING>>'::uuid;
  pa  jsonb := '<<PREVIOUS_A>>'::jsonb;
  pb  jsonb := '<<PREVIOUS_B>>'::jsonb;
  live_before integer; live_after integer; ra jsonb; rb jsonb;
begin
  if pa ->> 'wedding' is distinct from w::text or pb ->> 'wedding' is distinct from w::text
     or pa ->> 'slot' is distinct from 'A' or pb ->> 'slot' is distinct from 'B' then
    raise exception 'STOP: previous values do not belong to this wedding / slots';
  end if;
  select count(*) into live_before from public.guests where wedding_id = w and deleted_at is null;
  ra := private.admin_unmark_spouse(pa, w);
  rb := private.admin_unmark_spouse(pb, w);
  select count(*) into live_after from public.guests where wedding_id = w and deleted_at is null;
  if exists (select 1 from public.guests where wedding_id = w and spouse is not null) then
    raise exception 'UNDO FAILED: a spouse is still marked (nothing was kept)';
  end if;
  if live_after <> live_before then
    raise exception 'UNDO FAILED: live total changed (nothing was kept)';
  end if;
  insert into t16_undo values (jsonb_build_object(
    'undo_a', ra, 'undo_b', rb, 'live_before', live_before, 'live_after', live_after, 'no_spouse_left', true));
end
$$;

select jsonb_pretty(info) as undo_result from t16_undo;
