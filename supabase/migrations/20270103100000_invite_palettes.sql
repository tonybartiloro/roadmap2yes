-- FEAT-2026-039: "Papavero e cachi" is the fifth colour set of the invitations (every style but Fioritura, that has it at 2).
-- Only wider checks: no row is read or written, and the app of before keeps working (it knows 1-4 and saves 1-4).
-- Fioritura with 5 is not refused here, like any choice that the app no longer has: the app falls back to the first one.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

alter table public.invite_settings
  drop constraint invite_settings_wedding_palette_check,
  add constraint invite_settings_wedding_palette_check check (wedding_palette between 1 and 5),
  drop constraint invite_settings_party_palette_check,
  add constraint invite_settings_party_palette_check check (party_palette between 1 and 5);
alter table public.sent_invites
  drop constraint sent_invites_palette_check,
  add constraint sent_invites_palette_check check (palette between 1 and 5);
alter table public.sent_save_the_dates
  drop constraint sent_save_the_dates_palette_check,
  add constraint sent_save_the_dates_palette_check check (palette between 1 and 5);

-- As in 20261223200000_invite_settings.sql, with palette 5.
create or replace function public.invite_settings_save(p_expected_version integer, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_default jsonb := private.invite_settings_json(null);
  v_now jsonb;
  v_new jsonb;
  v_key text;
  v_value jsonb;
  v_ok boolean;
  v_rows integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields';
  end if;
  for v_key, v_value in select e.key, e.value from jsonb_each(p_fields) e loop
    v_ok := case
      when v_key in ('wedding_style', 'party_style', 'wedding_palette', 'party_palette', 'first_partner', 'ceremony_time', 'party_time')
           and v_value = 'null'::jsonb then true
      when v_key = 'wedding_style' then v_value in ('"ceralacca"', '"fioritura"', '"fedi"')
      when v_key = 'party_style' then v_value in ('"nero-oro"', '"champagne"', '"luci"')
      when v_key in ('wedding_palette', 'party_palette') then v_value in ('1', '2', '3', '4', '5')
      when v_key = 'first_partner' then v_value in ('1', '2')
      when v_key in ('ceremony_time', 'party_time') then
        jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      else false end;
    if not v_ok then
      raise exception 'invalid_field' using errcode = 'P0001', detail = left(v_key, 40);
    end if;
  end loop;

  perform 1 from public.invite_settings s where s.wedding_id = v_wedding for update;
  v_now := private.invite_settings_json(v_wedding);
  if coalesce(p_expected_version, 0) <> (v_now ->> 'version')::integer then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  -- null = the default: the key takes the value it has with nothing saved
  select v_now || coalesce(jsonb_object_agg(e.key, coalesce(nullif(e.value, 'null'::jsonb), v_default -> e.key)), '{}'::jsonb)
  into v_new from jsonb_each(p_fields) e;
  if v_new = v_now then
    return v_now;
  end if;

  if (v_now ->> 'version')::integer = 0 then
    insert into public.invite_settings (wedding_id, wedding_style, wedding_palette, party_style, party_palette,
                                        ceremony_time, party_time, first_partner)
    values (v_wedding, v_new ->> 'wedding_style', (v_new ->> 'wedding_palette')::smallint,
            v_new ->> 'party_style', (v_new ->> 'party_palette')::smallint,
            (v_new ->> 'ceremony_time')::time, (v_new ->> 'party_time')::time, (v_new ->> 'first_partner')::smallint)
    on conflict (wedding_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then -- the other partner saved for the first time just now
      raise exception 'changed_elsewhere' using errcode = 'P0001';
    end if;
  else
    update public.invite_settings s
    set wedding_style = v_new ->> 'wedding_style', wedding_palette = (v_new ->> 'wedding_palette')::smallint,
        party_style = v_new ->> 'party_style', party_palette = (v_new ->> 'party_palette')::smallint,
        ceremony_time = (v_new ->> 'ceremony_time')::time, party_time = (v_new ->> 'party_time')::time,
        first_partner = (v_new ->> 'first_partner')::smallint
    where s.wedding_id = v_wedding;
  end if;
  return private.invite_settings_json(v_wedding);
end;
$$;

-- As in 20261226100000_save_the_date.sql, with palette 5.
create or replace function private.save_the_date_card(p_card jsonb)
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
    if jsonb_typeof(p_card -> 'palette') is distinct from 'number' or p_card ->> 'palette' !~ '^[1-5]$' then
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
