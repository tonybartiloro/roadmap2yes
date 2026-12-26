-- FEAT-2026-039: the music of the opening, one choice each for the wedding, the party and the save the date.
-- ADDITIVE: three columns that start empty (null = "Nessuna musica"), so no invitation changes by itself. No row is
-- rewritten, and the app of before keeps working: it reads and saves the keys it knows.
-- The ids are the ones of src/domain/invites/music.ts and of the files in public/musica; one is never taken away.
-- The guest page gets `music` only when there is one: without it the answer is, key by key, the one of before.
-- What was sent does not depend on the music: it is not in invite_prepare, its hash or the archive.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

alter table public.invite_settings
  add column wedding_music text check (wedding_music in ('mendelssohn', 'wagner', 'canone', 'promessa', 'primo-ballo', 'viva-gli-sposi')),
  add column party_music text check (party_music in ('mendelssohn', 'wagner', 'canone', 'promessa', 'primo-ballo', 'viva-gli-sposi')),
  add column save_the_date_music text
    check (save_the_date_music in ('mendelssohn', 'wagner', 'canone', 'promessa', 'primo-ballo', 'viva-gli-sposi'));

-- As in 20261223200000_invite_settings.sql, with the music.
create or replace function private.invite_settings_json(p_wedding uuid)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'wedding_style', coalesce(s.wedding_style, 'ceralacca'),
    'wedding_palette', coalesce(s.wedding_palette, 1),
    'party_style', coalesce(s.party_style, 'nero-oro'),
    'party_palette', coalesce(s.party_palette, 1),
    'ceremony_time', to_char(s.ceremony_time, 'HH24:MI'),
    'party_time', to_char(s.party_time, 'HH24:MI'),
    'first_partner', coalesce(s.first_partner, 1),
    'wedding_music', s.wedding_music,
    'party_music', s.party_music,
    'save_the_date_music', s.save_the_date_music,
    'version', coalesce(s.version, 0))
  from (select p_wedding as id) w left join public.invite_settings s on s.wedding_id = w.id;
$$;

-- As in 20270103100000_invite_palettes.sql, with the music.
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
      when v_key in ('wedding_style', 'party_style', 'wedding_palette', 'party_palette', 'first_partner', 'ceremony_time', 'party_time',
                     'wedding_music', 'party_music', 'save_the_date_music')
           and v_value = 'null'::jsonb then true
      when v_key = 'wedding_style' then v_value in ('"ceralacca"', '"fioritura"', '"fedi"')
      when v_key = 'party_style' then v_value in ('"nero-oro"', '"champagne"', '"luci"')
      when v_key in ('wedding_palette', 'party_palette') then v_value in ('1', '2', '3', '4', '5')
      when v_key = 'first_partner' then v_value in ('1', '2')
      when v_key in ('wedding_music', 'party_music', 'save_the_date_music') then
        v_value in ('"mendelssohn"', '"wagner"', '"canone"', '"promessa"', '"primo-ballo"', '"viva-gli-sposi"')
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
                                        ceremony_time, party_time, first_partner,
                                        wedding_music, party_music, save_the_date_music)
    values (v_wedding, v_new ->> 'wedding_style', (v_new ->> 'wedding_palette')::smallint,
            v_new ->> 'party_style', (v_new ->> 'party_palette')::smallint,
            (v_new ->> 'ceremony_time')::time, (v_new ->> 'party_time')::time, (v_new ->> 'first_partner')::smallint,
            v_new ->> 'wedding_music', v_new ->> 'party_music', v_new ->> 'save_the_date_music')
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
        first_partner = (v_new ->> 'first_partner')::smallint,
        wedding_music = v_new ->> 'wedding_music', party_music = v_new ->> 'party_music',
        save_the_date_music = v_new ->> 'save_the_date_music'
    where s.wedding_id = v_wedding;
  end if;
  return private.invite_settings_json(v_wedding);
end;
$$;

-- As in 20261225100000_invite_emails.sql, with the music of each part.
create or replace function private.rsvp_invitation_json(p_link uuid, p_wedding uuid, p_now timestamptz)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_set jsonb;
  v_people jsonb;
  v_wedding boolean;
  v_party boolean;
begin
  if not (exists (select 1 from public.rsvp_links l where l.id = p_link and l.invite_at is not null)
          or exists (select 1 from public.sent_invites s where s.link_id = p_link and s.status in ('claimed', 'uncertain')))
     or not private.invite_has_couple(p_wedding) then
    return null;
  end if;
  select jsonb_agg(g.id order by po.ord), bool_or(not g.party_only), bool_or(g.party_only)
  into v_people, v_wedding, v_party
  from private.rsvp_cover(p_wedding, p_link, p_now) c
  join public.guests g on g.id = c.guest_id and g.wedding_id = p_wedding
  join private.rsvp_people_order(p_wedding) po on po.person_id = g.id;
  if v_people is null then
    return null;
  end if;
  v_set := private.invite_settings_json(p_wedding);
  return jsonb_build_object(
    'first', v_set -> 'first_partner',
    'people', v_people,
    'wedding', case when v_wedding then jsonb_build_object(
      'style', v_set -> 'wedding_style', 'palette', v_set -> 'wedding_palette', 'time', v_set -> 'ceremony_time',
      'phrase', (select t.value from public.invite_texts t
                 where t.wedding_id = p_wedding and t.event = 'wedding' and t.field = 'phrase'))
      || jsonb_strip_nulls(jsonb_build_object('music', v_set -> 'wedding_music')) end,
    'party', case when v_party then jsonb_build_object(
      'style', v_set -> 'party_style', 'palette', v_set -> 'party_palette', 'time', v_set -> 'party_time',
      'phrase', (select t.value from public.invite_texts t
                 where t.wedding_id = p_wedding and t.event = 'party' and t.field = 'phrase'))
      || jsonb_strip_nulls(jsonb_build_object('music', v_set -> 'party_music')) end);
end;
$$;
