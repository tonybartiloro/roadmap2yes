-- FEAT-2026-039 - The test page of "Manda una prova" shows what a guest sees. ADDITIVE: two new read-only functions
-- for the secret key, and the SQL of the public reads moved into private functions that both sides call, so the
-- two cannot drift. rsvp_info, rsvp_info_image, rsvp_page, private.rsvp_programme_json and photo_card keep their
-- signature, grants and results. No table and no row is touched.

-- ---------------------------------------------------------------------------------------------
-- Shared reads (private)
-- ---------------------------------------------------------------------------------------------

-- What the couple wrote for the page, shown parts only (from rsvp_info, 20270106100000).
create function private.wedding_page_info_json(p_wedding uuid)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'cover', (select jsonb_build_object('stamp', i.stamp, 'w', i.width, 'h', i.height)
              from public.wedding_page_parts p
              join public.wedding_page_images i on i.wedding_id = p.wedding_id and i.slot = 'cover'
              where p.wedding_id = p_wedding and p.part = 'cover' and p.visible),
    'place', (select jsonb_build_object('address', p.body, 'note', p.note, 'lat', p.lat, 'lon', p.lon, 'map', p.map)
              from public.wedding_page_parts p
              where p.wedding_id = p_wedding and p.part = 'place' and p.visible and p.body is not null
                and p.place_option_id is not distinct from private.wedding_page_place_option(p_wedding)),
    'story', (select jsonb_build_object('text', p.body, 'photo',
                (select jsonb_build_object('stamp', i.stamp, 'w', i.width, 'h', i.height)
                 from public.wedding_page_images i where i.wedding_id = p_wedding and i.slot = 'story'))
              from public.wedding_page_parts p
              where p.wedding_id = p_wedding and p.part = 'story' and p.visible and p.body is not null),
    'dress', (select jsonb_build_object('text', coalesce(p.body, ''), 'colours', coalesce(p.colours, '[]'::jsonb))
              from public.wedding_page_parts p
              where p.wedding_id = p_wedding and p.part = 'dress' and p.visible
                and (p.body is not null or p.colours is not null)));
$$;

-- One photo of a shown part as base64, or null (from rsvp_info_image).
create function private.wedding_page_image_base64(p_wedding uuid, p_slot text, p_size text, p_stamp text)
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select replace(encode(case p_size when 'large' then i.large when 'small' then i.small end, 'base64'), E'\n', '')
  from public.wedding_page_images i
  join public.wedding_page_parts p on p.wedding_id = i.wedding_id and p.part = i.slot and p.visible
  where i.wedding_id = p_wedding and i.slot = p_slot and i.stamp = p_stamp
    and (i.slot = 'cover' or p.body is not null);
$$;

-- The programme for who is coming (from private.rsvp_programme_json, 20261229100000): everything = somebody invited
-- to everything, party = somebody invited to the party only, both = the reader has both kinds of guests.
create function private.programme_shown_json(p_wedding uuid, p_everything boolean, p_party boolean, p_both boolean)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with shown as (
    select jsonb_agg(jsonb_build_object(
        'starts', to_char(m.starts_at, 'HH24:MI'), 'title', m.title, 'place', m.place, 'note', m.note,
        'for', case when p_both and m.audience <> 'all' then m.audience end)
      order by (m.starts_at < '06:00'), m.starts_at, m.created_at, m.id) as moments
    from public.programme_settings s
    join public.programme_moments m on m.wedding_id = p_wedding and m.deleted_at is null
      and ((m.audience = 'all' and (p_everything or p_party))
        or (m.audience = 'wedding' and p_everything)
        or (m.audience = 'party' and p_party))
    where s.wedding_id = p_wedding and s.visible
  )
  select case when x.moments is not null then jsonb_build_object('moments', x.moments) end from shown x;
$$;

create or replace function private.rsvp_programme_json(p_link uuid, p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select private.programme_shown_json(p_wedding, w.everything, w.party, w.both_kinds)
  from (
    select coalesce(bool_or(not g.party_only) filter (where r.status = 'yes'), false) as everything,
           coalesce(bool_or(g.party_only) filter (where r.status = 'yes'), false) as party,
           coalesce(bool_or(g.party_only) and bool_or(not g.party_only), false) as both_kinds
    from private.rsvp_cover(p_wedding, p_link, p_now) c
    join public.guests g on g.id = c.guest_id and g.wedding_id = p_wedding
    left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id
  ) w;
$$;

-- Day, place and deadline as a guest is told them now (from rsvp_page).
create function private.rsvp_event_json(p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'date', (select s.date_from from public.decisions d
             join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
             where d.wedding_id = p_wedding and d.key = 'date' and d.status = 'taken'),
    'location', (select jsonb_build_object('name', o.title, 'comune', o.comune) from public.decisions d
                 join public.decision_options o on o.id = d.chosen_option_id and o.wedding_id = d.wedding_id
                 where d.wedding_id = p_wedding and d.key = 'location' and d.status = 'taken'),
    'deadline', private.rsvp_deadline_json(p_wedding, p_now));
$$;

-- The gift list shown now: none after date + 30 (from rsvp_page). p_link null = nobody's list: nothing is "mine".
create function private.rsvp_gifts_shown(p_link uuid, p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case when coalesce((coalesce(p_now, now()) at time zone 'Europe/Rome')::date > private.rsvp_answers_end(p_wedding), false)
    then null else private.rsvp_gifts_json(p_link, p_wedding) end;
$$;

-- What the card of the photos needs, or null when the couple has not switched them on (from photo_card).
create function private.photo_card_json(p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'state', private.photo_state(p_wedding, false, p_now),
    'opens_on', (select w.opens_on from private.photo_window(p_wedding) w),
    'closes_on', (select w.closes_on from private.photo_window(p_wedding) w),
    'gallery', case when private.photo_gallery_on(p_wedding, false, p_now)
      then jsonb_build_object('last_day', private.photo_last_day(p_wedding)) end)
  from public.photo_settings s
  where s.wedding_id = p_wedding and s.enabled;
$$;

-- ---------------------------------------------------------------------------------------------
-- The public reads of a link, same signature and results, now on the shared SQL
-- ---------------------------------------------------------------------------------------------

create or replace function public.rsvp_info(p_token_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
begin
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'info', private.wedding_page_info_json(v_link.wedding_id));
end;
$$;

create or replace function public.rsvp_info_image(p_token_hash bytea, p_ip_key bytea, p_slot text, p_size text,
                                                  p_stamp text, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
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
  return jsonb_build_object('ok', true,
    'data', private.wedding_page_image_base64(v_link.wedding_id, p_slot, p_size, p_stamp));
end;
$$;

create or replace function public.rsvp_page(p_token_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_w uuid;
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
  return jsonb_build_object(
    'ok', true,
    'couple', jsonb_build_array(
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'A'),
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'B')),
    'theme_id', (select w.theme_id from public.weddings w where w.id = v_w),
    'people', private.rsvp_people_json(v_link.link_id, v_w, p_now),
    'gifts', private.rsvp_gifts_shown(v_link.link_id, v_w, p_now),
    'invitation', private.rsvp_invitation_json(v_link.link_id, v_w, p_now))
    || private.rsvp_event_json(v_w, p_now);
end;
$$;

create or replace function public.photo_card(p_token_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_l record;
begin
  select * into v_l from private.photo_link(p_token_hash, v_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true,
    'files', (select count(*) from private.rsvp_cover(v_l.wedding_id, v_l.link_id, v_now) c
      join public.photo_uploaders u on u.wedding_id = v_l.wedding_id and u.guest_id = c.guest_id
      join public.photos p on p.uploader_id = u.id and p.state in ('ready', 'hidden', 'reported')))
    || private.photo_card_json(v_l.wedding_id, v_now);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The test page (secret key only). The wedding id comes from the encrypted ticket. Read-only: what the couple
-- wrote and switched on, never a guest, never who chose a gift, never a file count.
-- ---------------------------------------------------------------------------------------------

-- test_page(wedding, party, now) -> { ok:false } |
--   { ok:true, date, location, deadline, gifts, info, programme, photos }. `programme` is the one of a yes.
create function public.test_page(p_wedding uuid, p_party boolean, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
begin
  if p_party is null or not exists (select 1 from public.weddings w where w.id = p_wedding) then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true,
    'info', private.wedding_page_info_json(p_wedding),
    'programme', private.programme_shown_json(p_wedding, not p_party, p_party, false),
    'photos', private.photo_card_json(p_wedding, v_now),
    'gifts', private.rsvp_gifts_shown(null, p_wedding, v_now))
    || private.rsvp_event_json(p_wedding, v_now);
end;
$$;

-- test_page_image(wedding, slot, size, stamp) -> { ok:true, data: base64 | null }.
create function public.test_page_image(p_wedding uuid, p_slot text, p_size text, p_stamp text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('ok', true,
    'data', private.wedding_page_image_base64(p_wedding, p_slot, p_size, p_stamp));
$$;

revoke all on function
  private.wedding_page_info_json(uuid),
  private.wedding_page_image_base64(uuid, text, text, text),
  private.programme_shown_json(uuid, boolean, boolean, boolean),
  private.rsvp_event_json(uuid, timestamptz),
  private.rsvp_gifts_shown(uuid, uuid, timestamptz),
  private.photo_card_json(uuid, timestamptz),
  public.test_page(uuid, boolean, timestamptz),
  public.test_page_image(uuid, text, text, text)
from public, anon, authenticated, service_role;

grant execute on function
  public.test_page(uuid, boolean, timestamptz),
  public.test_page_image(uuid, text, text, text)
to service_role;

notify pgrst, 'reload schema';
