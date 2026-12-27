-- FEAT-2026-031: the estimates count who may still come, the guest list without who answered no.
--
-- location_estimate_counts (from 20261210200000_party_prices.sql): + `no` and `noParty`, who answered no
-- among everyone and among the party-only guests. Additive: `guestList` and the other keys keep their
-- meaning, so the version of the app online before this one reads them as before. Same signature, owner
-- and grants (`create or replace`).

create or replace function public.location_estimate_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_result jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    return null;
  end if;
  select jsonb_build_object(
    'guestList', jsonb_build_object(
      'adult', count(*) filter (where g.category = 'adult'),
      'child', count(*) filter (where g.category = 'child'),
      'infant', count(*) filter (where g.category = 'infant')),
    'yes', jsonb_build_object(
      'adult', count(*) filter (where g.category = 'adult' and r.status = 'yes'),
      'child', count(*) filter (where g.category = 'child' and r.status = 'yes'),
      'infant', count(*) filter (where g.category = 'infant' and r.status = 'yes')),
    'no', jsonb_build_object(
      'adult', count(*) filter (where g.category = 'adult' and r.status = 'no'),
      'child', count(*) filter (where g.category = 'child' and r.status = 'no'),
      'infant', count(*) filter (where g.category = 'infant' and r.status = 'no')),
    'spouses', count(*) filter (where g.spouse is not null),
    'guestListParty', jsonb_build_object(
      'adult', count(*) filter (where g.party_only and g.category = 'adult'),
      'child', count(*) filter (where g.party_only and g.category = 'child'),
      'infant', count(*) filter (where g.party_only and g.category = 'infant')),
    'yesParty', jsonb_build_object(
      'adult', count(*) filter (where g.party_only and g.category = 'adult' and r.status = 'yes'),
      'child', count(*) filter (where g.party_only and g.category = 'child' and r.status = 'yes'),
      'infant', count(*) filter (where g.party_only and g.category = 'infant' and r.status = 'yes')),
    'noParty', jsonb_build_object(
      'adult', count(*) filter (where g.party_only and g.category = 'adult' and r.status = 'no'),
      'child', count(*) filter (where g.party_only and g.category = 'child' and r.status = 'no'),
      'infant', count(*) filter (where g.party_only and g.category = 'infant' and r.status = 'no')))
  into v_result
  from public.guests g
  left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id
  where g.wedding_id = v_wedding and g.deleted_at is null;
  return v_result;
end;
$$;
