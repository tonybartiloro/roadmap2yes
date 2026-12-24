-- FEAT-2026-028 / T1 - Save the date: the archive of the cards sent in chat (AC9, BR5, BR6).
-- ADDITIVE: one table, one private function, two public functions. No existing function, column or row changes.
--
-- Rules (read before touching):
--   * One row per send, DATA only, never a file: version, style, colours, couple, date, town, and the two texts with
--     their placeholders. NO guest data, no link, no link to guests, rsvp_links or sent_invites (AC8).
--   * The id is made on the phone: sending it again after a lost answer writes nothing more.
--   * "The same card" (AC9) is a rule of reading: the app groups equal rows. No row is ever updated; an undo deletes one.
--   * 500 rows per wedding (`too_many_sent`), counted by one send at a time.
--   * Privacy: no audit, no news. SELECT for `authenticated` under RLS (guests/read), no direct write; anon and
--     service_role get NOTHING.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

create table public.sent_save_the_dates (
  id uuid primary key,
  wedding_id uuid not null references public.weddings (id),
  channel text not null constraint sent_save_the_dates_channel_check check (channel in ('video', 'message')),
  event text not null check (event in ('wedding', 'party')),
  style text not null,
  palette smallint not null check (palette between 1 and 4),
  couple text[] not null check (cardinality(couple) between 1 and 2 and char_length(array_to_string(couple, '')) between 1 and 160),
  date date not null,
  town text check (char_length(town) between 1 and 80),
  -- as sent, placeholders included: the default texts too, which may change in the app one day
  phrase text not null check (char_length(phrase) between 1 and 90),
  message text not null check (char_length(message) between 1 and 500),
  sent_at timestamptz not null default now(),
  sent_by uuid not null,
  check ((event = 'wedding' and style in ('ceralacca', 'fioritura', 'fedi'))
      or (event = 'party' and style in ('nero-oro', 'champagne', 'luci')))
);
create index sent_save_the_dates_wedding_idx on public.sent_save_the_dates (wedding_id, sent_at);

alter table public.sent_save_the_dates enable row level security;
create policy sent_save_the_dates_select on public.sent_save_the_dates for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
revoke all on public.sent_save_the_dates from public, anon, authenticated, service_role;
grant select on public.sent_save_the_dates to authenticated;

-- The card of the app, checked and cleaned, or `invalid_card` with the name of the wrong key as detail.
--   { channel, event, style, palette, couple: [1-2 first names], date: "YYYY-MM-DD", town: text | null, phrase, message }
-- Placeholders of the texts: {sposi} {data} {luogo} only (BR1); never the private address of a guest.
create function private.save_the_date_card(p_card jsonb)
returns public.sent_save_the_dates
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v public.sent_save_the_dates;
  v_key text := 'card';
  v_text text;
begin
  if jsonb_typeof(p_card) is distinct from 'object' then
    raise exception 'invalid_card' using errcode = 'P0001', detail = v_key;
  end if;
  begin
    v_key := 'channel';
    v.channel := p_card ->> 'channel';
    if v.channel is null or v.channel not in ('video', 'message') then
      raise data_exception;
    end if;
    v_key := 'event';
    v.event := p_card ->> 'event';
    if v.event is null or v.event not in ('wedding', 'party') then
      raise data_exception;
    end if;
    v_key := 'style';
    v.style := p_card ->> 'style';
    if v.style is null or not v.style = any (case v.event when 'wedding' then array['ceralacca', 'fioritura', 'fedi']
                                                          else array['nero-oro', 'champagne', 'luci'] end) then
      raise data_exception;
    end if;
    v_key := 'palette';
    if jsonb_typeof(p_card -> 'palette') is distinct from 'number' or p_card ->> 'palette' !~ '^[1-4]$' then
      raise data_exception;
    end if;
    v.palette := (p_card ->> 'palette')::smallint;
    v_key := 'couple';
    if jsonb_typeof(p_card -> 'couple') is distinct from 'array'
       or jsonb_array_length(p_card -> 'couple') not between 1 and 2
       or exists (select 1 from jsonb_array_elements(p_card -> 'couple') e
                  where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '[^[:space:]]') then
      raise data_exception;
    end if;
    v.couple := array(select btrim(e.value) from jsonb_array_elements_text(p_card -> 'couple') with ordinality e (value, n) order by e.n);
    if char_length(array_to_string(v.couple, '')) > 160 then
      raise data_exception;
    end if;
    v_key := 'date';
    -- a cast alone takes 'infinity' and 'tomorrow'
    if jsonb_typeof(p_card -> 'date') is distinct from 'string' or p_card ->> 'date' !~ '^(20[0-9]{2}|2100)-[0-9]{2}-[0-9]{2}$' then
      raise data_exception;
    end if;
    v.date := (p_card ->> 'date')::date;
    v_key := 'town';
    v.town := p_card ->> 'town';
    if v.town is not null and (jsonb_typeof(p_card -> 'town') <> 'string' or v.town !~ '[^[:space:]]' or char_length(v.town) > 80) then
      raise data_exception;
    end if;
    foreach v_key in array array['phrase', 'message'] loop
      if jsonb_typeof(p_card -> v_key) is distinct from 'string' then
        raise data_exception;
      end if;
      v_text := private.invite_text_clean(v_key, p_card ->> v_key);
      if v_text is null or v_text ~ '\{(nomi|vi|ora)\}' or v_text ~* '(/|%2f)rsvp(/|%2f)[a-z0-9_-]{8,}' then
        raise data_exception;
      end if;
      if v_key = 'phrase' then
        v.phrase := v_text;
      else
        v.message := v_text;
      end if;
    end loop;
  exception when data_exception or raise_exception then
    raise exception 'invalid_card' using errcode = 'P0001', detail = v_key;
  end;
  return v;
end;
$$;

-- save_the_date_mark_sent(id, card) -> { id, sent_at }. guests/write. One row for a share that left (or "L'ho mandato").
-- The same id again answers with the row already there, unchanged.
-- Errors: forbidden, invalid_card (detail = the wrong key), too_many_sent.
create function public.save_the_date_mark_sent(p_id uuid, p_card jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_row public.sent_save_the_dates;
  v_sent_at timestamptz;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'invalid_card' using errcode = 'P0001', detail = 'id';
  end if;
  v_row := private.save_the_date_card(p_card);
  v_row.id := p_id;
  v_row.wedding_id := v_wedding;
  v_row.sent_at := now();
  v_row.sent_by := auth.uid();

  perform pg_advisory_xact_lock(hashtextextended('sent_save_the_dates:' || v_wedding::text, 0));
  select s.sent_at into v_sent_at from public.sent_save_the_dates s where s.id = p_id and s.wedding_id = v_wedding;
  if not found then
    if (select count(*) from public.sent_save_the_dates s where s.wedding_id = v_wedding) >= 500 then
      raise exception 'too_many_sent' using errcode = 'P0001';
    end if;
    insert into public.sent_save_the_dates select (v_row).* on conflict (id) do nothing returning sent_at into v_sent_at;
    -- the id of a row of another wedding: said as any wrong card
    if v_sent_at is null then
      raise exception 'invalid_card' using errcode = 'P0001', detail = 'id';
    end if;
  end if;
  return jsonb_build_object('id', p_id, 'sent_at', v_sent_at);
end;
$$;

-- save_the_date_unmark_sent(id) -> { removed }. guests/write. removed = false: no such row in this wedding.
create function public.save_the_date_unmark_sent(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.sent_save_the_dates s where s.id = p_id and s.wedding_id = v_wedding;
  return jsonb_build_object('removed', found);
end;
$$;

revoke all on function
  private.save_the_date_card(jsonb),
  public.save_the_date_mark_sent(uuid, jsonb),
  public.save_the_date_unmark_sent(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.save_the_date_mark_sent(uuid, jsonb),
  public.save_the_date_unmark_sent(uuid)
to authenticated;
