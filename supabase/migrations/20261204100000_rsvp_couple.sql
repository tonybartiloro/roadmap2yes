-- FEAT-2026-005 / T9 + T10 - RSVP couple tools: responses written by the couple, undo with origin
-- restore, response deadline, public surface "closed" (plan "PR2", ADR-0004). ADDITIVE ONLY: one new
-- table, new functions, and `create or replace` (same signatures) of rsvp_responses_stamp, rsvp_status,
-- rsvp_page, rsvp_submit. Nothing is dropped or rewritten. Needs 20261203100000 and 20261203200000.
--
-- Rules (read before touching):
--   * The couple writes answers ONLY through the DEFINER RPCs below, each checking `guests/write` on the
--     caller's wedding (never a parameter). No write grant on any table. Business errors P0001 with a
--     stable code, denials 42501.
--   * Concurrency token of an answer = its `updated_at` (null = no row), compared under `for update`.
--     It travels as an opaque string (microseconds): the client never parses it (ADR-0004 point 2).
--   * D7 / ADR-0004 point 3 (the ONE exception to REV-7): the stamp trigger keeps `source` and
--     `answered_at` as written ONLY while the transaction flag `r2y.rsvp_restore` is 'on'. Only
--     rsvp_restore_responses turns it on, around its own writes, and off again; the other writers
--     (set_response, mark_presence, submit) force it off first. A partner can therefore make an answer
--     of their own wedding look "from the guest": accepted risk, documented in ADR-0004.
--   * Health data: answers and preferences never enter the audit (the audit trigger of rsvp_responses
--     is unchanged); rsvp_settings is not personal data and is audited completely.
--   * Clock (P11): `p_now` (server clock, resolveNow()) only where time DECIDES (status, set_deadline,
--     page, submit). Stamped instants (answered_at, chosen_at, updated_at) stay now() of the DB; restore
--     compares answered_at with the DB now(), never with p_now.

-- ---------------------------------------------------------------------------------------------
-- rsvp_settings: one row per wedding, created at the first save
-- ---------------------------------------------------------------------------------------------

create table public.rsvp_settings (
  wedding_id uuid primary key references public.weddings (id),
  -- Last day (Europe/Rome, until 23:59:59) on which the guests can still answer. null = no deadline.
  responses_until date,
  -- chosen_at of the "date" decision for which the couple pressed "Ho capito" (AC14, BR9).
  date_notice_dismissed_for timestamptz,
  version integer not null default 1,
  -- Concurrency token of the DEADLINE only (REV-50/SEC-10): bumped by rsvp_set_deadline and by nothing
  -- else, so "Ho capito" never invalidates an open deadline form. 0 = never set. `version` stays for
  -- the audit/guard of the whole row.
  deadline_version integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create trigger rsvp_settings_set_audit_cols before insert on public.rsvp_settings
  for each row execute function private.set_audit_cols();
create trigger rsvp_settings_bump_version before update on public.rsvp_settings
  for each row execute function private.bump_version();
create trigger rsvp_settings_guard before update on public.rsvp_settings
  for each row execute function private.guard_row();
-- AC15: the deadline is not personal data, so the audit is complete (no excluded column).
create trigger rsvp_settings_audit after insert or update or delete on public.rsvp_settings
  for each row execute function private.audit_row();

alter table public.rsvp_settings enable row level security;
create policy rsvp_settings_select on public.rsvp_settings for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
grant select on public.rsvp_settings to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Rules in SQL
-- ---------------------------------------------------------------------------------------------

-- The one place that says "closed": the Europe/Rome day of p_now is after the deadline (BR6, AC9-AC11).
-- Used by rsvp_status, rsvp_page and rsvp_submit. No deadline = never closed.
create function private.rsvp_deadline_closed(p_wedding uuid, p_now timestamptz default null)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce((coalesce(p_now, now()) at time zone 'Europe/Rome')::date > (
    select s.responses_until from public.rsvp_settings s where s.wedding_id = p_wedding), false);
$$;

-- An answer as the couple sees it (the shape the RPCs return); null when there is no row.
create function private.rsvp_resp_json(r public.rsvp_responses)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case when r.id is null then null else jsonb_build_object(
    'status', r.status, 'diet', to_jsonb(r.diet), 'diet_note', r.diet_note,
    'source', r.source, 'answered_at', r.answered_at, 'updated_at', r.updated_at) end;
$$;

-- Stamp: same as before, except while the restore flag is 'on' (D7): then source and answered_at stay as
-- written (INSERT and UPDATE), and "identical" includes them. Otherwise an identical rewrite is not
-- written at all (AC11 of R-04), and a real change stamps source (auth.uid() null = guest) and, unless
-- the writer set answered_at itself, answered_at = now().
create or replace function private.rsvp_responses_stamp()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if coalesce(current_setting('r2y.rsvp_restore', true), '') = 'on' then
    if tg_op = 'UPDATE' and new.status = old.status and new.diet = old.diet
       and new.diet_note is not distinct from old.diet_note and new.answered_at = old.answered_at
       and new.source = old.source then
      return null;
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.source := case when auth.uid() is null then 'guest' else 'couple' end;
    new.answered_at := now();
    return new;
  end if;
  if new.status = old.status and new.diet = old.diet and new.diet_note is not distinct from old.diet_note
     and new.answered_at = old.answered_at then
    return null;
  end if;
  new.source := case when auth.uid() is null then 'guest' else 'couple' end;
  if new.answered_at = old.answered_at then
    new.answered_at := now();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC for the couple (authenticated, guests/write)
-- ---------------------------------------------------------------------------------------------

-- rsvp_set_response(guest, status, diet, note, expected) -> jsonb   (AC4-AC6)
-- status null = "In attesa" (deletes the row). expected = the updated_at that was read, null if there
-- was no row. A different current row -> { ok:false, conflict:true, current: Resp | null }. Otherwise
-- { ok:true, changed, previous: Resp | null, response: Resp | null }. Works at any time: deadline and
-- link expiry do not matter (AC4). Errors: guest_not_found, guest_deleted, invalid_response.
create function public.rsvp_set_response(
  p_guest_id uuid, p_status text, p_diet text[], p_diet_note text, p_expected timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_guest public.guests;
  v_cur public.rsvp_responses;
  v_new public.rsvp_responses;
  v_found boolean;
  v_diet text[] := coalesce(p_diet, '{}'::text[]);
  v_rows integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('r2y.rsvp_restore', 'off', true);
  select g.* into v_guest from public.guests g where g.id = p_guest_id and g.wedding_id = v_wedding;
  if not found then
    raise exception 'guest_not_found' using errcode = 'P0001';
  end if;
  if v_guest.deleted_at is not null then
    raise exception 'guest_deleted' using errcode = 'P0001';
  end if;
  if (p_status is not null and p_status not in ('yes', 'no'))
     or (p_status is distinct from 'yes' and (cardinality(v_diet) > 0 or p_diet_note is not null))
     or not private.rsvp_diet_ok(v_diet)
     or (p_diet_note is not null and (char_length(btrim(p_diet_note)) < 1 or char_length(p_diet_note) > 200)) then
    raise exception 'invalid_response' using errcode = 'P0001';
  end if;

  select r.* into v_cur from public.rsvp_responses r
  where r.id = p_guest_id and r.wedding_id = v_wedding for update;
  v_found := found;
  if (v_found and p_expected is distinct from v_cur.updated_at) or (not v_found and p_expected is not null) then
    return jsonb_build_object('ok', false, 'conflict', true,
      'current', case when v_found then private.rsvp_resp_json(v_cur) end);
  end if;

  if p_status is null then
    if not v_found then
      return jsonb_build_object('ok', true, 'changed', false, 'previous', null, 'response', null);
    end if;
    delete from public.rsvp_responses where id = p_guest_id and wedding_id = v_wedding;
    return jsonb_build_object('ok', true, 'changed', true, 'previous', private.rsvp_resp_json(v_cur), 'response', null);
  end if;

  if v_found then
    if v_cur.status = p_status and v_cur.diet = v_diet and v_cur.diet_note is not distinct from p_diet_note then
      return jsonb_build_object('ok', true, 'changed', false,
        'previous', private.rsvp_resp_json(v_cur), 'response', private.rsvp_resp_json(v_cur));
    end if;
    update public.rsvp_responses set status = p_status, diet = v_diet, diet_note = p_diet_note
    where id = p_guest_id and wedding_id = v_wedding
    returning * into v_new;
  else
    insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note)
    values (p_guest_id, v_wedding, p_status, v_diet, p_diet_note)
    on conflict (id) do nothing
    returning * into v_new;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      -- somebody inserted the row meanwhile: that is a conflict, never an overwrite
      select r.* into v_cur from public.rsvp_responses r where r.id = p_guest_id and r.wedding_id = v_wedding;
      return jsonb_build_object('ok', false, 'conflict', true,
        'current', case when found then private.rsvp_resp_json(v_cur) end);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'changed', true,
    'previous', case when v_found then private.rsvp_resp_json(v_cur) end,
    'response', private.rsvp_resp_json(v_new));
end;
$$;

-- rsvp_mark_presence(ids, status) -> { changed: [{id, previous, token}], unchanged, skipped }   (AC7, BR8, D10)
-- Up to 1000 ids (`too_many_items`). Rows are locked in id order. Whoever already has `status` is left as
-- is (origin and date stay). yes from no / no row -> yes without preferences; no clears them; null deletes
-- the row. Ids of other weddings, deleted or unknown people are counted together in `skipped` (no
-- oracle). `token` = the updated_at the write left (null after a delete): what Annulla must still find.
-- Last write wins (AC7): no concurrency token here.
create function public.rsvp_mark_presence(p_ids uuid[], p_status text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_ids uuid[];
  v_valid uuid[];
  v_id uuid;
  v_cur public.rsvp_responses;
  v_new public.rsvp_responses;
  v_found boolean;
  v_changed jsonb := '[]'::jsonb;
  v_unchanged integer := 0;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('r2y.rsvp_restore', 'off', true);
  if p_ids is null then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  if cardinality(p_ids) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  if p_status is not null and p_status not in ('yes', 'no') then
    raise exception 'invalid_response' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_ids from unnest(p_ids) x where x is not null;
  select coalesce(array_agg(g.id order by g.id), '{}'::uuid[]) into v_valid
  from public.guests g where g.wedding_id = v_wedding and g.deleted_at is null and g.id = any (v_ids);
  perform 1 from public.rsvp_responses r where r.wedding_id = v_wedding and r.id = any (v_valid) order by r.id for update;

  foreach v_id in array v_valid loop
    select r.* into v_cur from public.rsvp_responses r where r.id = v_id and r.wedding_id = v_wedding;
    v_found := found;
    if p_status is null then
      if not v_found then
        v_unchanged := v_unchanged + 1;
        continue;
      end if;
      delete from public.rsvp_responses where id = v_id and wedding_id = v_wedding;
      v_changed := v_changed || jsonb_build_object('id', v_id, 'previous', private.rsvp_resp_json(v_cur), 'token', null);
    elsif v_found and v_cur.status = p_status then
      v_unchanged := v_unchanged + 1;
    else
      insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note)
      values (v_id, v_wedding, p_status, '{}', null)
      on conflict (id) do update set status = excluded.status, diet = '{}', diet_note = null
      returning * into v_new;
      v_changed := v_changed || jsonb_build_object('id', v_id,
        'previous', case when v_found then private.rsvp_resp_json(v_cur) end, 'token', v_new.updated_at);
    end if;
  end loop;
  return jsonb_build_object('changed', v_changed, 'unchanged', v_unchanged,
    'skipped', cardinality(v_ids) - cardinality(v_valid));
end;
$$;

-- rsvp_restore_responses([{id, token, previous: {status, diet, diet_note, source, answered_at} | null}])
--   -> { restored, left }   (Annulla of AC6/AC7, BR7, D7)
-- Up to 1000 items. A person is restored only if alive in the caller's wedding AND their current
-- updated_at (null = no row) equals `token`; every other item (changed meanwhile, other wedding, unknown,
-- deleted) is counted in `left`, without telling them apart. Restoring writes `previous` with the
-- restore flag on (origin and date kept), or deletes the row when previous is null. Validates
-- source in {guest, couple} and answered_at <= now() of the DB (P11); a malformed or refused item
-- refuses the whole call (`invalid_items`). The flag is on only around each write.
create function public.rsvp_restore_responses(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_item jsonb;
  v_prev jsonb;
  v_id uuid;
  v_token timestamptz;
  v_status text;
  v_diet text[];
  v_note text;
  v_source text;
  v_answered timestamptz;
  v_cur public.rsvp_responses;
  v_found boolean;
  v_restored integer := 0;
  v_left integer := 0;
  v_rows integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('r2y.rsvp_restore', 'off', true);
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  begin
    for v_item in
      select e from jsonb_array_elements(p_items) e
      order by case when jsonb_typeof(e) = 'object' and jsonb_typeof(e -> 'id') = 'string' then (e ->> 'id')::uuid end
    loop
      -- `token` is mandatory (REV-51): a missing key is not "no row now"
      if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item -> 'id') is distinct from 'string'
         or coalesce(jsonb_typeof(v_item -> 'token'), '') not in ('string', 'null') then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      v_id := (v_item ->> 'id')::uuid;
      v_token := case when jsonb_typeof(v_item -> 'token') = 'string' then (v_item ->> 'token')::timestamptz end;
      v_prev := case when jsonb_typeof(v_item -> 'previous') = 'object' then v_item -> 'previous' end;
      if v_item ? 'previous' and jsonb_typeof(v_item -> 'previous') not in ('object', 'null') then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      if v_prev is not null then
        if jsonb_typeof(v_prev -> 'status') is distinct from 'string' or (v_prev ->> 'status') not in ('yes', 'no')
           or jsonb_typeof(v_prev -> 'source') is distinct from 'string' or (v_prev ->> 'source') not in ('guest', 'couple')
           or jsonb_typeof(v_prev -> 'answered_at') is distinct from 'string'
           or coalesce(jsonb_typeof(v_prev -> 'diet'), '') not in ('array', 'null')
           or coalesce(jsonb_typeof(v_prev -> 'diet_note'), '') not in ('string', 'null') then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
        v_status := v_prev ->> 'status';
        v_source := v_prev ->> 'source';
        v_answered := (v_prev ->> 'answered_at')::timestamptz;
        v_note := case when jsonb_typeof(v_prev -> 'diet_note') = 'string' then v_prev ->> 'diet_note' end;
        if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_prev -> 'diet') = 'array' then v_prev -> 'diet' else '[]'::jsonb end) d
                   where jsonb_typeof(d) <> 'string') then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
        v_diet := array(select d #>> '{}' from jsonb_array_elements(case when jsonb_typeof(v_prev -> 'diet') = 'array' then v_prev -> 'diet' else '[]'::jsonb end) d);
        -- the same rules as the table CHECKs, stated here so a bad item is a clear invalid_items (SEC-11);
        -- answered_at must be finite, sane (>= 2000) and not after the DB now() (SEC-12, P11)
        if not isfinite(v_answered) or v_answered < timestamptz '2000-01-01 00:00:00+00' or v_answered > now()
           or not private.rsvp_diet_ok(v_diet)
           or (v_note is not null and (char_length(btrim(v_note)) < 1 or char_length(v_note) > 200))
           or (v_status = 'no' and (cardinality(v_diet) > 0 or v_note is not null)) then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
      end if;

      if not exists (select 1 from public.guests g where g.id = v_id and g.wedding_id = v_wedding and g.deleted_at is null) then
        v_left := v_left + 1;
        continue;
      end if;
      select r.* into v_cur from public.rsvp_responses r where r.id = v_id and r.wedding_id = v_wedding for update;
      v_found := found;
      if v_token is distinct from (case when v_found then v_cur.updated_at end) then
        v_left := v_left + 1;
        continue;
      end if;
      if v_prev is null then
        if v_found then
          delete from public.rsvp_responses where id = v_id and wedding_id = v_wedding;
        end if;
      else
        perform set_config('r2y.rsvp_restore', 'on', true);
        if v_found then
          update public.rsvp_responses
          set status = v_status, diet = v_diet, diet_note = v_note, source = v_source, answered_at = v_answered
          where id = v_id and wedding_id = v_wedding;
        else
          -- a guest's submit may have inserted the row since the check, or the person may be gone: both
          -- are "left", never a failure of the whole chunk (SEC-11). key share keeps the person in place.
          insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note, source, answered_at)
          select v_id, v_wedding, v_status, v_diet, v_note, v_source, v_answered
          from public.guests g
          where g.id = v_id and g.wedding_id = v_wedding and g.deleted_at is null
          for key share of g
          on conflict (id) do nothing;
          get diagnostics v_rows = row_count;
          if v_rows = 0 then
            perform set_config('r2y.rsvp_restore', 'off', true);
            v_left := v_left + 1;
            continue;
          end if;
        end if;
        perform set_config('r2y.rsvp_restore', 'off', true);
      end if;
      v_restored := v_restored + 1;
    end loop;
  exception when data_exception or integrity_constraint_violation then
    perform set_config('r2y.rsvp_restore', 'off', true);
    raise exception 'invalid_items' using errcode = 'P0001';
  end;
  perform set_config('r2y.rsvp_restore', 'off', true);
  return jsonb_build_object('restored', v_restored, 'left', v_left);
end;
$$;

-- rsvp_set_deadline(until, expected_version, now) -> { version, responses_until }   (AC9, BR6)
-- until null removes it. A date before today (Europe/Rome day of p_now) -> `deadline_past`; today is
-- accepted (closes tonight at 23:59:59); a non-finite date or one more than 3 years ahead ->
-- `deadline_invalid`. expected_version = deadline_version read (0 or null = never set); a different one ->
-- `deadline_changed`. Only this function moves deadline_version, so "Ho capito" never causes a false conflict.
create function public.rsvp_set_deadline(p_until date, p_expected_version integer, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_cur public.rsvp_settings;
  v_rows integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_until is not null then
    -- finite and sane (SEC-12): the value is served to the public page; at most 3 years ahead
    if not isfinite(p_until) or p_until > (coalesce(p_now, now()) at time zone 'Europe/Rome')::date + 1096 then
      raise exception 'deadline_invalid' using errcode = 'P0001';
    end if;
    if p_until < (coalesce(p_now, now()) at time zone 'Europe/Rome')::date then
      raise exception 'deadline_past' using errcode = 'P0001';
    end if;
  end if;
  select s.* into v_cur from public.rsvp_settings s where s.wedding_id = v_wedding for update;
  if not found then
    if coalesce(p_expected_version, 0) <> 0 then
      raise exception 'deadline_changed' using errcode = 'P0001';
    end if;
    if p_until is null then
      return jsonb_build_object('version', 0, 'responses_until', null);
    end if;
    insert into public.rsvp_settings (wedding_id, responses_until, deadline_version) values (v_wedding, p_until, 1)
    on conflict (wedding_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'deadline_changed' using errcode = 'P0001';
    end if;
    return jsonb_build_object('version', 1, 'responses_until', p_until);
  end if;
  if coalesce(p_expected_version, 0) <> v_cur.deadline_version then
    raise exception 'deadline_changed' using errcode = 'P0001';
  end if;
  if v_cur.responses_until is not distinct from p_until then
    return jsonb_build_object('version', v_cur.deadline_version, 'responses_until', v_cur.responses_until);
  end if;
  update public.rsvp_settings set responses_until = p_until, deadline_version = deadline_version + 1
  where wedding_id = v_wedding returning * into v_cur;
  return jsonb_build_object('version', v_cur.deadline_version, 'responses_until', v_cur.responses_until);
end;
$$;

-- rsvp_dismiss_date_notice(chosen_at) -> { date_notice_dismissed_for }   (AC14, BR9)
-- Saves the mark only if chosen_at equals the CURRENT chosen_at of the taken "date" decision; otherwise
-- (date reopened or chosen again meanwhile) `date_changed`. Same for both partners (one row per wedding).
create function public.rsvp_dismiss_date_notice(p_chosen_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_chosen timestamptz;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select d.chosen_at into v_chosen from public.decisions d
  where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken';
  if v_chosen is null or p_chosen_at is distinct from v_chosen then
    raise exception 'date_changed' using errcode = 'P0001';
  end if;
  insert into public.rsvp_settings (wedding_id, date_notice_dismissed_for) values (v_wedding, p_chosen_at)
  on conflict (wedding_id) do update set date_notice_dismissed_for = excluded.date_notice_dismissed_for
  where public.rsvp_settings.date_notice_dismissed_for is distinct from excluded.date_notice_dismissed_for;
  return jsonb_build_object('date_notice_dismissed_for', p_chosen_at);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- rsvp_status: the three old keys unchanged (same values) + the new ones (P12: old code ignores them)
-- ---------------------------------------------------------------------------------------------

create or replace function public.rsvp_status(p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_now timestamptz := coalesce(p_now, now());
  v_result jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with cover as materialized (select c.link_id, c.guest_id from private.rsvp_cover(v_wedding, null, v_now) c)
  select jsonb_build_object(
    'expires_on', private.rsvp_expires_on(v_wedding),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'group_id', l.group_id, 'guest_id', l.guest_id,
        'working', exists (select 1 from cover c where c.link_id = l.id),
        'revoked_at', l.revoked_at, 'shared_at', l.shared_at, 'created_at', l.created_at)
        order by l.created_at, l.id)
      from public.rsvp_links l where l.wedding_id = v_wedding), '[]'::jsonb),
    'resend_guest_ids', coalesce((
      select jsonb_agg(x.guest_id order by x.guest_id)
      from (
        select distinct p.guest_id
        from public.rsvp_link_people p
        join public.guests g on g.id = p.guest_id and g.wedding_id = p.wedding_id and g.deleted_at is null
        where p.wedding_id = v_wedding
          and not exists (select 1 from cover c where c.guest_id = p.guest_id)
      ) x), '[]'::jsonb),
    'responses_until', (select s.responses_until from public.rsvp_settings s where s.wedding_id = v_wedding),
    'deadline_closed', private.rsvp_deadline_closed(v_wedding, v_now),
    'deadline_version', coalesce((select s.deadline_version from public.rsvp_settings s where s.wedding_id = v_wedding), 0),
    'wedding_date', (select sc.date_from from public.decisions d
                     join public.date_scenarios sc on sc.option_id = d.chosen_option_id and sc.wedding_id = d.wedding_id
                     where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken'),
    'date_chosen_at', (select d.chosen_at from public.decisions d
                       where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken'),
    'date_notice_dismissed_for', (select s.date_notice_dismissed_for from public.rsvp_settings s where s.wedding_id = v_wedding))
  into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Public surface (T10): rsvp_page + `deadline`, rsvp_submit refuses when closed
-- ---------------------------------------------------------------------------------------------

-- rsvp_page: same closed key set + `deadline: {on, closed} | null` (AC10). Nothing else changes.
create or replace function public.rsvp_page(p_token_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_w uuid;
  v_until date;
begin
  if p_ip_key is not null and octet_length(p_ip_key) <> 32 then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    perform private.rsvp_attempts_gc();
    if p_ip_key is not null then
      perform private.rsvp_hit_ip(p_ip_key);
    end if;
    return jsonb_build_object('ok', false);
  end if;
  v_w := v_link.wedding_id;
  select s.responses_until into v_until from public.rsvp_settings s where s.wedding_id = v_w;
  return jsonb_build_object(
    'ok', true,
    'couple', jsonb_build_array(
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'A'),
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'B')),
    'date', (select s.date_from from public.decisions d
             join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
             where d.wedding_id = v_w and d.key = 'date' and d.status = 'taken'),
    'location', (select jsonb_build_object('name', o.title, 'comune', o.comune) from public.decisions d
                 join public.decision_options o on o.id = d.chosen_option_id and o.wedding_id = d.wedding_id
                 where d.wedding_id = v_w and d.key = 'location' and d.status = 'taken'),
    'theme_id', (select w.theme_id from public.weddings w where w.id = v_w),
    'deadline', case when v_until is null then null
                else jsonb_build_object('on', v_until, 'closed', private.rsvp_deadline_closed(v_w, p_now)) end,
    'people', private.rsvp_people_json(v_link.link_id, v_w, p_now));
end;
$$;

-- rsvp_submit: right after the link is resolved (before validation, limiter and writes) a closed deadline
-- answers { ok:false, closed:true, deadline:{on, closed:true}, people } and writes nothing, so a late and
-- even malformed submit is "closed" and never consumes the limit (P4). The restore flag is forced off
-- first (D7). Everything else is as in 20261203200000.
create or replace function public.rsvp_submit(p_token_hash bytea, p_ip_key bytea, p_answers jsonb, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_hit record;
  v_item jsonb;
  v_ids uuid[];
  v_id uuid;
  v_status text;
  v_diet text[];
  v_note text;
  v_seen timestamptz;
  v_prev timestamptz;
  v_found boolean;
  v_changed uuid[] := '{}';
begin
  perform set_config('r2y.rsvp_restore', 'off', true);
  if p_ip_key is not null and octet_length(p_ip_key) <> 32 then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    perform private.rsvp_attempts_gc();
    if p_ip_key is not null then
      perform private.rsvp_hit_ip(p_ip_key);
    end if;
    return jsonb_build_object('ok', false);
  end if;

  if private.rsvp_deadline_closed(v_link.wedding_id, p_now) then
    return jsonb_build_object('ok', false, 'closed', true,
      'deadline', jsonb_build_object('on', (select s.responses_until from public.rsvp_settings s where s.wedding_id = v_link.wedding_id), 'closed', true),
      'people', private.rsvp_people_json(v_link.link_id, v_link.wedding_id, p_now));
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) not between 1 and 100
     or exists (select 1 from jsonb_array_elements(p_answers) e where not private.rsvp_item_ok(e)) then
    raise exception 'invalid_answers' using errcode = 'P0001';
  end if;

  perform private.rsvp_attempts_gc();
  select * into v_hit from private.rsvp_hit_link(v_link.link_id);
  if not v_hit.allowed then
    return jsonb_build_object('ok', false, 'blocked', true, 'retry_after_seconds', v_hit.retry_after_seconds);
  end if;

  select coalesce(array_agg(c.guest_id), '{}'::uuid[]) into v_ids from private.rsvp_cover(v_link.wedding_id, v_link.link_id, p_now) c;
  for v_item in
    select e.value from jsonb_array_elements(p_answers) with ordinality e (value, n)
    where e.n = (select max(e2.n) from jsonb_array_elements(p_answers) with ordinality e2 (value, n) where e2.value ->> 'id' = e.value ->> 'id')
    order by (e.value ->> 'id')::uuid  -- id order, like the couple's batches: no deadlock between them (SEC-13)
  loop
    v_id := (v_item ->> 'id')::uuid;
    v_status := case when jsonb_typeof(v_item -> 'status') = 'string' then v_item ->> 'status' end;
    if v_status is null or not (v_id = any (v_ids)) then
      continue;
    end if;
    if v_status = 'yes' then
      v_diet := case when jsonb_typeof(v_item -> 'diet') = 'array'
                     then array(select d #>> '{}' from jsonb_array_elements(v_item -> 'diet') d) else '{}'::text[] end;
      v_note := case when jsonb_typeof(v_item -> 'diet_note') = 'string' then v_item ->> 'diet_note' end;
    else
      v_diet := '{}';
      v_note := null;
    end if;
    v_seen := case when jsonb_typeof(v_item -> 'seen_at') = 'string' then (v_item ->> 'seen_at')::timestamptz end;
    select r.answered_at, true into v_prev, v_found from public.rsvp_responses r where r.id = v_id and r.wedding_id = v_link.wedding_id;
    if coalesce(v_found, false) then
      if v_prev is distinct from v_seen then v_changed := v_changed || v_id; end if;
    elsif v_seen is not null then
      v_changed := v_changed || v_id;
    end if;
    v_found := null;
    insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note)
    values (v_id, v_link.wedding_id, v_status, v_diet, v_note)
    on conflict (id) do update set status = excluded.status, diet = excluded.diet, diet_note = excluded.diet_note;
  end loop;

  return jsonb_build_object('ok', true,
    'people', private.rsvp_people_json(v_link.link_id, v_link.wedding_id, p_now),
    'changed_meanwhile', to_jsonb(v_changed));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: the new functions only for who must (create or replace keeps the grants of the old ones).
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.rsvp_deadline_closed(uuid, timestamptz),
  private.rsvp_resp_json(public.rsvp_responses),
  public.rsvp_set_response(uuid, text, text[], text, timestamptz),
  public.rsvp_mark_presence(uuid[], text),
  public.rsvp_restore_responses(jsonb),
  public.rsvp_set_deadline(date, integer, timestamptz),
  public.rsvp_dismiss_date_notice(timestamptz)
from public, anon, authenticated;

grant execute on function
  public.rsvp_set_response(uuid, text, text[], text, timestamptz),
  public.rsvp_mark_presence(uuid[], text),
  public.rsvp_restore_responses(jsonb),
  public.rsvp_set_deadline(date, integer, timestamptz),
  public.rsvp_dismiss_date_notice(timestamptz)
to authenticated;
